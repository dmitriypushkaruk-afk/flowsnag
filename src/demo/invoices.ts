import type { XrayEvent } from '../core/types';
import { HOUR, pick, rng, waiter, workTime } from './random';

/**
 * Synthetic sample: incoming invoice approval (accounts payable), 350 invoices over ~5 months.
 * Stories built in: invoices without a purchase order go back for clarification about three times
 * as often, invoices over 10k wait about a week for the second approval, and a few skip capture.
 */
export function invoiceDemo(caseCount = 350, seed = 11): XrayEvent[] {
  const r = rng(seed);
  const wait = waiter(r);
  const start0 = Date.UTC(2026, 5, 1, 8);
  const events: XrayEvent[] = [];

  for (let i = 0; i < caseCount; i++) {
    const caseId = `INV-DEMO-${String(i + 1).padStart(4, '0')}`;
    const amount = pick(r, ['< 1k', '1k–10k', '> 10k'], [5, 4, 1.5]);
    const order = r() < 0.65 ? 'PO' : 'Non-PO';
    const supplier = pick(r, ['Domestic', 'EU', 'Non-EU'], [6, 3, 1]);
    const attrs = { amount, order, supplier };
    let t = workTime(start0 + r() * 150 * 24 * HOUR);
    const push = (activity: string) => events.push({ caseId, activity, timestamp: Math.round(t), attrs });
    const step = (median: number, spread?: number) => (t = workTime(t + wait(median, spread)));

    push('Received');
    // E-invoices (XRechnung/ZUGFeRD) need no capture; paper and PDF do.
    if (supplier === 'Non-EU' || r() < 0.85) {
      step(4, 0.8);
      push('Captured');
    }
    step(6, 0.8);
    push('Validation');
    let returns = 0;
    while (returns < 3 && r() < (order === 'Non-PO' ? 0.36 : 0.12) * (returns === 0 ? 1 : 0.5)) {
      step(3, 0.8);
      push('Returned for clarification');
      step(40, 0.9);
      push('Validation');
      returns++;
    }
    step(order === 'PO' ? 4 : 10, 0.9);
    push('Approval L1');
    step(order === 'PO' ? 20 : 48, 1.0);
    if (amount === '> 10k') {
      push('Approval L2');
      step(110, 0.6); // the CFO is busy: about a week
    }
    push('Posted');
    step(supplier === 'Non-EU' ? 48 : 20, 0.5); // weekly payment run, on time
    push('Paid');
  }
  return events;
}
