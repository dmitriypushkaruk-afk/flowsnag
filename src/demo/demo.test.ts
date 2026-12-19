import { describe, expect, it } from 'vitest';
import { analyze, buildCases } from '../core/analyze';
import { percentile } from '../core/stats';
import { invoiceDemo } from './invoices';
import { supportDemo } from './support';
import { workTime } from './random';

const DAY = 86_400_000;
const median = (xs: number[]) => percentile([...xs].sort((a, b) => a - b), 50);

describe('example data sets', () => {
  it('are deterministic and fall in working hours', () => {
    for (const make of [supportDemo, invoiceDemo]) {
      const events = make();
      expect(make()).toEqual(events);
      for (const e of events) {
        const d = new Date(e.timestamp);
        expect(d.getUTCDay()).toBeGreaterThanOrEqual(1);
        expect(d.getUTCDay()).toBeLessThanOrEqual(5);
        expect(d.getUTCHours()).toBeGreaterThanOrEqual(8);
        expect(d.getUTCHours()).toBeLessThan(18);
      }
    }
  });

  it('workTime moves weekends and nights to the next morning', () => {
    expect(new Date(workTime(Date.UTC(2026, 11, 19, 12))).toISOString()).toBe('2026-12-21T08:00:00.000Z'); // Saturday
    expect(new Date(workTime(Date.UTC(2026, 11, 17, 20))).toISOString()).toBe('2026-12-18T08:00:00.000Z'); // Thursday night
    expect(workTime(Date.UTC(2026, 11, 17, 10))).toBe(Date.UTC(2026, 11, 17, 10));
  });

  it('support desk: ping-pong, about 12% reopened, escalation doubles the time', () => {
    const cases = buildCases(supportDemo());
    const a = analyze(supportDemo());
    const edge = (f: string, t: string) => a.edges.find((e) => e.from === f && e.to === t)?.count ?? 0;
    expect(edge('Waiting for customer', 'In Progress')).toBeGreaterThan(100);
    const reopened = cases.filter((c) => c.events.some((e) => e.activity === 'Reopened')).length / cases.length;
    expect(reopened).toBeGreaterThan(0.08);
    expect(reopened).toBeLessThan(0.17);
    const cycle = (esc: boolean) =>
      median(cases.filter((c) => c.events.some((e) => e.activity === 'Escalated to L2') === esc).map((c) => c.end - c.start));
    expect(cycle(true) / cycle(false)).toBeGreaterThan(1.5);
  });

  it('invoices: non-PO goes back about three times as often; big ones wait about a week for L2', () => {
    const cases = buildCases(invoiceDemo());
    const returnRate = (order: string) => {
      const group = cases.filter((c) => c.events[0]!.attrs!.order === order);
      return group.filter((c) => c.events.some((e) => e.activity === 'Returned for clarification')).length / group.length;
    };
    const ratio = returnRate('Non-PO') / returnRate('PO');
    expect(ratio).toBeGreaterThan(2);
    expect(ratio).toBeLessThan(4.5);
    const l2Waits = cases.flatMap((c) => {
      const i = c.events.findIndex((e) => e.activity === 'Approval L2');
      return i >= 0 ? [c.events[i + 1]!.timestamp - c.events[i]!.timestamp] : [];
    });
    expect(l2Waits.length).toBeGreaterThan(20);
    expect(median(l2Waits) / DAY).toBeGreaterThan(4);
    expect(median(l2Waits) / DAY).toBeLessThan(10);
  });
});
