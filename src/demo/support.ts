import type { XrayEvent } from '../core/types';
import { HOUR, pick, rng, waiter, workTime } from './random';

/**
 * Synthetic sample: a customer support desk, 400 tickets over ~5 months.
 * Ends at Resolved (auto-close is left out: it is a timer, not work). Stories built in: ping-pong between "In Progress" and "Waiting for customer",
 * about 12% of tickets reopened, and escalation to L2 roughly doubles the time.
 */
export function supportDemo(caseCount = 400, seed = 7): XrayEvent[] {
  const r = rng(seed);
  const wait = waiter(r);
  const start0 = Date.UTC(2026, 5, 1, 8);
  const events: XrayEvent[] = [];

  for (let i = 0; i < caseCount; i++) {
    const caseId = `TICKET-DEMO-${String(i + 1).padStart(4, '0')}`;
    const category = pick(r, ['Technical', 'Billing', 'Account'], [5, 3, 2]);
    const priority = pick(r, ['High', 'Normal', 'Low'], [2, 6, 2]);
    const channel = pick(r, ['Email', 'Chat', 'Phone'], [5, 3, 2]);
    const attrs = { category, priority, channel };
    let t = workTime(start0 + r() * 150 * 24 * HOUR);
    const push = (activity: string) => events.push({ caseId, activity, timestamp: Math.round(t), attrs });
    const step = (median: number, spread?: number) => (t = workTime(t + wait(median, spread)));

    push('New');
    step(priority === 'High' ? 0.5 : 3, 0.8);
    push('Triage');
    step(1.5, 0.8);
    const escalated = category === 'Technical' && r() < 0.3;
    if (escalated) {
      push('Escalated to L2');
      step(36, 0.9);
    }
    push('In Progress');
    // Ping-pong with the customer: chat is quicker to answer, email the slowest.
    const askChance = channel === 'Email' ? 0.55 : 0.35;
    for (let round = 0; round < 4 && r() < askChance * (round === 0 ? 1 : 0.6); round++) {
      step(escalated ? 10 : 4);
      push('Waiting for customer');
      step(channel === 'Chat' ? 3 : 26, 1.0);
      push('In Progress');
    }
    step(escalated ? 30 : 5);
    push('Resolved');
    if (r() < 0.12) {
      step(30, 0.8);
      push('Reopened');
      step(3);
      push('In Progress');
      step(escalated ? 12 : 6);
      push('Resolved');
    }
  }
  return events;
}
