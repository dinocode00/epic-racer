import { describe, expect, it } from 'vitest';
import type { BestTimes } from '@epic/shared';
import { TimesUpload, boardFile, parseRepo } from '../src/timesUpload.ts';

const t = (name: string, time: number, at: number) => ({ name, vehicle: 'Pod Racer', time, at });

/** A pretend GitHub holding one file; `meddle` changes it under us once. */
function fakeGitHub(start?: BestTimes) {
  let file = start ? { sha: 'a', body: boardFile(start) } : null;
  const puts: { message: string; sha?: string }[] = [];
  let meddle: (() => void) | null = null;
  const http = (async (url: string, init: RequestInit = {}) => {
    const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (!String(url).includes('/contents/records/best-times.json')) return res(404, {});
    if ((init.method ?? 'GET') === 'GET')
      return file
        ? res(200, { sha: file.sha, content: Buffer.from(file.body).toString('base64') })
        : res(404, {});
    const b = JSON.parse(String(init.body)) as { message: string; content: string; sha?: string };
    if (meddle) {
      meddle();
      meddle = null;
    }
    if ((file?.sha ?? undefined) !== b.sha) return res(409, {});
    puts.push(b);
    file = { sha: file ? file.sha + 'x' : 'a', body: Buffer.from(b.content, 'base64').toString() };
    return res(201, { commit: { author: { name: 'dinocode00' } } });
  }) as typeof fetch;
  return {
    http,
    puts,
    board: () => (file ? (JSON.parse(file.body) as BestTimes) : {}),
    meddleOnce: (f: BestTimes) =>
      (meddle = () => (file = { sha: file!.sha + 'm', body: boardFile(f) })),
  };
}

function uploader(local: BestTimes, gh: ReturnType<typeof fakeGitHub>) {
  const merged: BestTimes[] = [];
  const u = new TimesUpload(
    '/nowhere',
    () => local,
    (r) => merged.push(r),
    gh.http,
  );
  Object.assign(u, {
    token: 'github_pat_test_0123456789',
    repo: { owner: 'o', name: 'r', branch: 'main' },
  });
  return { u, merged };
}

describe('uploading the best times to GitHub', () => {
  it('reads the repository from the git remote', () => {
    expect(parseRepo('https://github.com/dinocode00/epic-racer.git')).toEqual({
      owner: 'dinocode00',
      name: 'epic-racer',
    });
    expect(parseRepo('git@github.com:dinocode00/epic-racer')).toEqual({
      owner: 'dinocode00',
      name: 'epic-racer',
    });
    expect(parseRepo('https://example.com/x.git')).toBeNull();
  });

  it('creates the file, then only uploads again when there is something new', async () => {
    const gh = fakeGitHub();
    const local: BestTimes = { 'farm:2': [t('Rex', 92.31, 1)] };
    const { u } = uploader(local, gh);
    await u.sync();
    expect(gh.puts).toHaveLength(1);
    expect(gh.puts[0]!.message).toContain('Rex 92.31s on farm (2 laps)');
    expect(gh.board()['farm:2']).toHaveLength(1);
    expect(u.view().state).toBe('ok');
    await u.sync();
    expect(gh.puts).toHaveLength(1);
    local['farm:2']!.push(t('Rose', 95, 2));
    await u.sync();
    expect(gh.puts).toHaveLength(2);
    expect(gh.board()['farm:2']!.map((x) => x.name)).toEqual(['Rex', 'Rose']);
  });

  it("keeps the times already on GitHub, and hands them to this computer's board", async () => {
    const gh = fakeGitHub({ 'verdigris:2': [t('Westley', 120, 5)] });
    const { u, merged } = uploader({ 'farm:2': [t('Rex', 92.31, 1)] }, gh);
    await u.sync();
    expect(merged[0]!['verdigris:2']).toHaveLength(1);
    expect(Object.keys(gh.board()).sort()).toEqual(['farm:2', 'verdigris:2']);
  });

  it('when the file changes on GitHub meanwhile, it reads it again and merges', async () => {
    const gh = fakeGitHub({ 'farm:2': [t('Rose', 95, 2)] });
    gh.meddleOnce({ 'farm:2': [t('Rose', 95, 2), t('Westley', 99, 3)] });
    const { u } = uploader({ 'farm:2': [t('Rex', 92.31, 1)] }, gh);
    await u.sync();
    expect(gh.board()['farm:2']!.map((x) => x.name)).toEqual(['Rex', 'Rose', 'Westley']);
    expect(u.view().state).toBe('ok');
  });
});
