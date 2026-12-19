import type { ProcessMap } from './analyze';
import { END, START, type Case } from './types';

/** One stretch of a case's journey: it moves along the map edge from → to between t0 and t1. */
export interface ReplaySegment {
  from: string;
  to: string;
  t0: number;
  t1: number;
}

export interface ReplayToken {
  caseId: string;
  segments: ReplaySegment[];
}

/** Everything the flow animation (FR-11) needs, small enough to send from the worker. */
export interface Replay {
  from: number;
  to: number;
  tokens: ReplayToken[];
  /** Cases in the analysis; tokens may be a sample of them. */
  caseCount: number;
}

export interface TokenPosition {
  caseId: string;
  from: string;
  to: string;
  /** 0 at the start of the edge, 1 at its end. */
  progress: number;
}

/** Pick about n items spread evenly over the list, keeping their order. */
function sample<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items;
  const out: T[] = [];
  const step = items.length / n;
  for (let i = 0; i < n; i++) out.push(items[Math.floor(i * step)]!);
  return out;
}

/**
 * Turn cases into moving tokens on the simplified map. A token travels along the edge
 * between two steps while the case waits for the next step, so slow edges look crowded.
 * Steps hidden by the detail level are skipped; edges not on the map are left out
 * (the token is not drawn for that stretch). The virtual start and end edges take a
 * short fixed time, a small share of the whole period.
 */
export function buildReplay(cases: Case[], map: ProcessMap, maxTokens = 400): Replay {
  const visible = new Set(map.nodes.map((n) => n.id));
  const onMap = new Set(map.edges.map((e) => e.from + '\u001f' + e.to));
  let from = Infinity;
  let to = -Infinity;
  for (const c of cases) {
    if (c.start < from) from = c.start;
    if (c.end > to) to = c.end;
  }
  if (cases.length === 0) return { from: 0, to: 0, tokens: [], caseCount: 0 };
  const edgeMs = Math.max(1, (to - from) * 0.01);

  const tokens: ReplayToken[] = [];
  for (const c of sample([...cases].sort((a, b) => a.start - b.start), maxTokens)) {
    const steps = c.events.filter((e) => visible.has(e.activity));
    if (steps.length === 0) continue;
    const segments: ReplaySegment[] = [];
    const add = (f: string, t: string, t0: number, t1: number) => {
      if (f !== t && onMap.has(f + '\u001f' + t)) segments.push({ from: f, to: t, t0, t1 });
    };
    const first = steps[0]!;
    const last = steps[steps.length - 1]!;
    add(START, first.activity, first.timestamp - edgeMs, first.timestamp);
    for (let i = 1; i < steps.length; i++) {
      add(steps[i - 1]!.activity, steps[i]!.activity, steps[i - 1]!.timestamp, steps[i]!.timestamp);
    }
    add(last.activity, END, last.timestamp, last.timestamp + edgeMs);
    if (segments.length > 0) tokens.push({ caseId: c.id, segments });
  }
  return { from: from - edgeMs, to: to + edgeMs, tokens, caseCount: cases.length };
}

/** Where every token is at time t. Tokens between segments (inside a step) are not listed. */
export function tokenPositions(replay: Replay, t: number): TokenPosition[] {
  const out: TokenPosition[] = [];
  for (const token of replay.tokens) {
    const segs = token.segments;
    if (t < segs[0]!.t0 || t > segs[segs.length - 1]!.t1) continue;
    for (const s of segs) {
      if (t < s.t0) break;
      if (t <= s.t1) {
        const span = s.t1 - s.t0;
        out.push({ caseId: token.caseId, from: s.from, to: s.to, progress: span > 0 ? (t - s.t0) / span : 1 });
        break;
      }
    }
  }
  return out;
}
