import { describe, expect, it } from 'vitest';
import { addTimes, bestTimesKey, mergeBestTimes } from '@epic/shared';

const run = (name: string, time: number, at = 1) => ({ name, vehicle: 'Pod Racer', time, at });

describe('best times board', () => {
  it('keeps the 10 fastest, quickest first', () => {
    const times = Array.from({ length: 14 }, (_, i) => run(`p${i}`, 100 - i * 2, i));
    const list = addTimes([], times);
    expect(list).toHaveLength(10);
    expect(list[0]!.name).toBe('p13');
    expect(list[9]!.name).toBe('p4');
    expect(list.map((t) => t.time)).toEqual([...list.map((t) => t.time)].sort((a, b) => a - b));
  });

  it("merges two boards without counting the same run twice, and drops what isn't a time", () => {
    const k = bestTimesKey('farm', 3);
    const a = { [k]: [run('Rex', 92.3, 5)] };
    const b = { [k]: [run('Rex', 92.3, 5), run('Rose', 99, 6), { name: 'x', time: 'fast' }] };
    const m = mergeBestTimes(a, b);
    expect(m[k]!.map((t) => t.name)).toEqual(['Rex', 'Rose']);
    expect(mergeBestTimes({}, { 'bad key!': [run('a', 1)] })).toEqual({});
    expect(mergeBestTimes({}, 'junk')).toEqual({});
  });
});
