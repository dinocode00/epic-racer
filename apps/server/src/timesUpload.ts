/**
 * Uploading the best times board to GitHub, so it's kept in the repository too
 * (records/best-times.json on the branch this copy follows).
 *
 * It goes through GitHub's API with a token pasted once in the game (⚙ Settings → Best times on
 * GitHub), saved on this computer only (.tools/github-token). Nothing is committed in the local
 * folder, so pulling game updates keeps working as before; the uploaded file arrives with the
 * next update. Times already on GitHub (from another computer, say) are merged in too.
 */
import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type BestTimes, mergeBestTimes } from '@epic/shared';

export const REPO_TIMES_PATH = 'records/best-times.json';
const API = 'https://api.github.com';
const RETRY_MS = 10 * 60_000;

export interface UploadStatus {
  /** A token is saved. */
  on: boolean;
  /** This folder is a clone of a GitHub repository (else there's nowhere to upload to). */
  repo: string | null;
  state: 'off' | 'idle' | 'uploading' | 'ok' | 'error';
  /** GitHub user the token belongs to. */
  user?: string;
  /** When the board last matched GitHub's copy (ms). */
  last?: number;
  error?: string;
  /** Times waiting to go up (offline, or GitHub said no). */
  pending: boolean;
}

/** The board as the file holds it: tracks in a fixed order, so unchanged boards compare equal. */
export function boardFile(b: BestTimes): string {
  const sorted: BestTimes = {};
  for (const k of Object.keys(b).sort()) if (b[k]!.length) sorted[k] = b[k]!;
  return JSON.stringify(sorted, null, 2) + '\n';
}

/** Times in `next` that aren't in `prev`, for the commit message. */
export function newTimes(prev: BestTimes, next: BestTimes): string[] {
  const out: string[] = [];
  for (const [key, list] of Object.entries(next)) {
    const had = new Set((prev[key] ?? []).map((t) => `${t.name}|${t.time}|${t.at}`));
    const [track, laps] = key.split(':');
    for (const t of list)
      if (!had.has(`${t.name}|${t.time}|${t.at}`))
        out.push(`${t.name} ${t.time.toFixed(2)}s on ${track} (${laps} laps)`);
  }
  return out;
}

const git = (root: string, args: string[]) =>
  new Promise<string>((ok, fail) =>
    execFile('git', args, { cwd: root, timeout: 15_000, windowsHide: true }, (e, out) =>
      e ? fail(e) : ok(out.trim()),
    ),
  );

/** Which GitHub repository and branch this folder follows, from git. */
export function parseRepo(url: string): { owner: string; name: string } | null {
  const m = /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? { owner: m[1]!, name: m[2]! } : null;
}

type Fetch = typeof fetch;

export class TimesUpload {
  private token = '';
  private repo: { owner: string; name: string; branch: string } | null = null;
  private status: UploadStatus = { on: false, repo: null, state: 'off', pending: false };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;

  constructor(
    private root: string,
    /** The server's board now. */
    private board: () => BestTimes,
    /** Times found on GitHub that this computer didn't have. */
    private merge: (remote: BestTimes) => void,
    private http: Fetch = fetch,
  ) {}

  private get tokenFile() {
    return join(this.root, '.tools', 'github-token');
  }

  async start(): Promise<void> {
    try {
      const url = await git(this.root, ['remote', 'get-url', 'origin']);
      const up = await git(this.root, ['rev-parse', '--abbrev-ref', '@{u}']);
      const r = parseRepo(url);
      const branch = up.replace(/^[^/]+\//, '');
      if (r && branch) this.repo = { ...r, branch };
    } catch {
      this.repo = null;
    }
    this.status.repo = this.repo ? `${this.repo.owner}/${this.repo.name}` : null;
    try {
      this.token = (await readFile(this.tokenFile, 'utf8')).trim();
    } catch {
      this.token = '';
    }
    if (this.token && this.repo) {
      this.status = { ...this.status, on: true, state: 'idle', pending: true };
      this.soon(2000);
    }
  }

  view(): UploadStatus {
    return { ...this.status };
  }

  /** Check a pasted token can write to the repository, then keep it. */
  async setToken(token: string): Promise<UploadStatus> {
    token = token.trim();
    if (!this.repo)
      return this.fail("This copy wasn't installed from GitHub, so there's nowhere to upload to.");
    if (!/^[\w-]{20,255}$/.test(token)) return this.fail("That doesn't look like a GitHub token.");
    try {
      const r = await this.api(`/repos/${this.repo.owner}/${this.repo.name}`, {}, token);
      if (r.status === 401) return this.fail('GitHub says that token is wrong or has expired.');
      if (!r.ok) return this.fail(`GitHub can't see ${this.status.repo} with that token.`);
      const info = (await r.json()) as { permissions?: { push?: boolean } };
      if (info.permissions && !info.permissions.push)
        return this.fail(
          'That token can only read the repository: it needs Contents: read and write.',
        );
    } catch {
      return this.fail("Couldn't reach GitHub (are you online?).");
    }
    this.token = token;
    await mkdir(dirname(this.tokenFile), { recursive: true });
    await writeFile(this.tokenFile, token, { mode: 0o600 });
    this.status = { ...this.status, on: true, state: 'idle', error: undefined, pending: true };
    await this.sync();
    return this.view();
  }

  async removeToken(): Promise<UploadStatus> {
    this.token = '';
    await rm(this.tokenFile, { force: true });
    this.status = { on: false, repo: this.status.repo, state: 'off', pending: false };
    return this.view();
  }

  /** The board changed: upload it in a moment (a few races' times go up together). */
  changed(): void {
    if (!this.status.on) return;
    this.status.pending = true;
    this.soon(3000);
  }

  private soon(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), ms);
    this.timer.unref?.();
  }

  private fail(error: string): UploadStatus {
    this.status = { ...this.status, state: 'error', error };
    return this.view();
  }

  private api(path: string, init: RequestInit = {}, token = this.token): Promise<Response> {
    return this.http(API + path, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'epic-racer',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
    });
  }

  /** Bring GitHub's copy and ours together, and upload ours if GitHub's is missing anything. */
  async sync(): Promise<void> {
    if (!this.token || !this.repo) return;
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.syncOnce().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.sync();
      }
    });
    return this.running;
  }

  private async syncOnce(): Promise<void> {
    const { owner, name, branch } = this.repo!;
    const path = `/repos/${owner}/${name}/contents/${REPO_TIMES_PATH}`;
    this.status.state = 'uploading';
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const got = await this.api(`${path}?ref=${encodeURIComponent(branch)}`);
        let remote: BestTimes = {};
        let sha: string | undefined;
        if (got.ok) {
          const f = (await got.json()) as { sha: string; content: string };
          sha = f.sha;
          try {
            remote = mergeBestTimes({}, JSON.parse(Buffer.from(f.content, 'base64').toString()));
          } catch {
            remote = {};
          }
        } else if (got.status !== 404) throw new Error(await this.why(got));
        this.merge(remote);
        const mine = mergeBestTimes(remote, this.board());
        const body = boardFile(mine);
        if (sha && body === boardFile(remote)) return this.done();
        const added = newTimes(remote, mine);
        const message =
          'Best times: ' +
          (added.length
            ? added.slice(0, 3).join(', ') +
              (added.length > 3 ? ` and ${added.length - 3} more` : '')
            : 'board updated');
        const put = await this.api(path, {
          method: 'PUT',
          body: JSON.stringify({
            message,
            content: Buffer.from(body).toString('base64'),
            branch,
            ...(sha ? { sha } : {}),
          }),
        });
        if (put.ok) {
          const who = (await put.json().catch(() => ({}))) as {
            commit?: { author?: { name?: string } };
          };
          this.status.user = who.commit?.author?.name ?? this.status.user;
          return this.done();
        }
        // Someone else changed the file meanwhile: read it again and merge.
        if (put.status === 409 || put.status === 422) continue;
        throw new Error(await this.why(put));
      }
      throw new Error('GitHub kept changing under us; will try again.');
    } catch (e) {
      const msg = (e as Error).message;
      this.status = {
        ...this.status,
        state: 'error',
        pending: true,
        error: /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/.test(msg)
          ? "Couldn't reach GitHub (offline?): will try again in a few minutes."
          : msg,
      };
      this.soon(RETRY_MS);
    }
  }

  private done(): void {
    this.status = {
      ...this.status,
      state: 'ok',
      error: undefined,
      pending: false,
      last: Date.now(),
    };
  }

  private async why(r: Response): Promise<string> {
    if (r.status === 401)
      return 'GitHub says the saved token is wrong or has expired: set it up again.';
    if (r.status === 403 || r.status === 404)
      return "The saved token isn't allowed to write to the repository (needs Contents: read and write).";
    const t = await r.text().catch(() => '');
    return `GitHub said ${r.status}${t ? ': ' + t.slice(0, 120) : ''}`;
  }
}
