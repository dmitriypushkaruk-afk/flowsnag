import { describe, expect, it } from 'vitest';
import { buildCases, processMap } from '../analyze';
import { buildReplay, tokenPositions } from '../replay';
import { END, START, type XrayEvent } from '../types';

const H = 3_600_000;
const ev = (caseId: string, activity: string, hours: number): XrayEvent => ({ caseId, activity, timestamp: hours * H });

const LOG = [
  ev('A', 'Open', 0), ev('A', 'Review', 2), ev('A', 'Done', 6),
  ev('B', 'Open', 1), ev('B', 'Review', 3), ev('B', 'Done', 101),
  // C takes a rare step that a low detail level hides.
  ev('C', 'Open', 0), ev('C', 'Rare', 1), ev('C', 'Done', 2),
];

describe('flow replay', () => {
  const cases = buildCases(LOG);

  it('builds one token per case along the map edges', () => {
    const r = buildReplay(cases, processMap(cases, 1));
    expect(r.tokens).toHaveLength(3);
    expect(r.caseCount).toBe(3);
    const a = r.tokens.find((t) => t.caseId === 'A')!;
    expect(a.segments.map((s) => [s.from, s.to])).toEqual([
      [START, 'Open'],
      ['Open', 'Review'],
      ['Review', 'Done'],
      ['Done', END],
    ]);
    // The case moves along Open → Review while it waits for Review.
    expect(a.segments[1]).toMatchObject({ t0: 0, t1: 2 * H });
    // Start and end edges take 1% of the period (101 h) and widen it.
    expect(a.segments[0]!.t1 - a.segments[0]!.t0).toBeCloseTo(1.01 * H);
    expect(r.from).toBeCloseTo(-1.01 * H);
    expect(r.to).toBeCloseTo(102.01 * H);
  });

  it('skips hidden steps and leaves out edges that are not on the map', () => {
    const map = processMap(cases, 0.3);
    expect(map.nodes.map((n) => n.id)).not.toContain('Rare');
    const onMap = new Set(map.edges.map((e) => `${e.from}>${e.to}`));
    const c = buildReplay(cases, map).tokens.find((t) => t.caseId === 'C');
    for (const s of c?.segments ?? []) {
      expect(s.from).not.toBe('Rare');
      expect(onMap.has(`${s.from}>${s.to}`)).toBe(true);
    }
  });

  it('reports where each case is at a moment in time', () => {
    const r = buildReplay(cases, processMap(cases, 1));
    const at = tokenPositions(r, 2.5 * H);
    // A waits for Done since 2h (0.5h of 4h), B waits for Review since 1h (1.5h of 2h).
    expect(at.find((p) => p.caseId === 'A')).toMatchObject({ from: 'Review', to: 'Done', progress: 0.125 });
    expect(at.find((p) => p.caseId === 'B')).toMatchObject({ from: 'Open', to: 'Review', progress: 0.75 });
    // C reached Done at 2h and is on its short way to the end.
    expect(at.find((p) => p.caseId === 'C')).toMatchObject({ from: 'Done', to: END });
    expect(tokenPositions(r, 5 * H).find((p) => p.caseId === 'C')).toBeUndefined();
    expect(tokenPositions(r, r.to + 1)).toEqual([]);
  });

  it('samples big logs evenly', () => {
    const big = buildCases(Array.from({ length: 1000 }, (_, i) => [ev(`c${i}`, 'Open', i), ev(`c${i}`, 'Done', i + 1)]).flat());
    const r = buildReplay(big, processMap(big, 1), 100);
    expect(r.tokens).toHaveLength(100);
    expect(r.caseCount).toBe(1000);
    expect(r.tokens[0]!.caseId).toBe('c0');
    expect(r.tokens[99]!.caseId).toBe('c990');
  });

  it('handles an empty log', () => {
    expect(buildReplay([], processMap([], 1)).tokens).toEqual([]);
  });
});
