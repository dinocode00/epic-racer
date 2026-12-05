/**
 * "Best times on GitHub" in ⚙ Settings: paste a GitHub token once and the laptop's server
 * uploads the best times board to the repository after races (apps/server/src/timesUpload.ts).
 * Shown only when the game is opened on the laptop itself (localhost).
 */
interface Status {
  on: boolean;
  repo: string | null;
  state: 'off' | 'idle' | 'uploading' | 'ok' | 'error';
  user?: string;
  last?: number;
  error?: string;
  pending: boolean;
}

const esc = (t: string) =>
  t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export class TimesUploadRow {
  readonly enabled = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
  private status: Status | null = null;
  private busy = false;

  constructor(private changed: () => void) {
    if (this.enabled) void this.call();
  }

  private async call(body?: object): Promise<void> {
    try {
      const r = await fetch('/api/times/github', {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        ...(body
          ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
          : {}),
      });
      if (r.ok) this.status = (await r.json()) as Status;
    } catch {
      this.status = null;
    }
    this.changed();
  }

  /** Ask again (the settings menu opened). */
  refresh(): void {
    if (this.enabled && !this.busy) void this.call();
  }

  view(): { action: string; note: string; busy: boolean } {
    const s = this.status;
    if (this.busy) return { action: 'Working…', note: 'Talking to GitHub.', busy: true };
    if (!s)
      return {
        action: '—',
        note: "The game's server on this computer isn't answering.",
        busy: false,
      };
    if (!s.repo)
      return {
        action: '—',
        note: "This copy wasn't installed from GitHub, so there's nowhere to upload to.",
        busy: false,
      };
    if (!s.on)
      return {
        action: s.state === 'error' ? 'Try again' : 'Set up',
        note:
          (s.error ? esc(s.error) + ' ' : '') +
          `Save the best times to GitHub (${esc(s.repo)}) too. Press, then paste a GitHub token (see the README).`,
        busy: false,
      };
    const who = s.user ? ` as ${esc(s.user)}` : '';
    const note =
      s.state === 'error'
        ? esc(s.error ?? 'The upload failed.')
        : s.state === 'uploading'
          ? 'Uploading…'
          : s.last
            ? `On: up to date on GitHub${who} (checked ${ago(s.last)}). Uploads after every race.`
            : 'On: uploads after every race.';
    return { action: 'Upload now', note, busy: s.state === 'uploading' };
  }

  press(): void {
    const s = this.status;
    if (this.busy || !s?.repo) return void this.refresh();
    if (!s.on) {
      const token = window.prompt(
        `Paste a GitHub token that can write to ${s.repo} (fine-grained token, Contents: read and write).\n\n` +
          'It is saved on this computer only. Leave empty to cancel.',
      );
      if (token?.trim()) void this.run({ token: token.trim() });
      return;
    }
    // On: upload now (after a failure, there's the choice to remove the token instead).
    if (
      s.state === 'error' &&
      window.confirm('Remove the saved GitHub token and turn uploads off?')
    )
      return void this.run({ remove: true });
    void this.run({ sync: true });
  }

  private async run(body: object): Promise<void> {
    this.busy = true;
    this.changed();
    await this.call(body);
    this.busy = false;
    this.changed();
  }
}
