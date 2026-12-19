import { guessMapping, mapTable, parseCsv } from '../core/csv';
import type { EventLog } from '../core/types';
import { invoiceDemo } from './invoices';
import { supportDemo } from './support';
import { softwareTeamDemo } from './synthetic';

/** One example in the start-screen gallery, also reachable as ?demo=<id>. */
export interface DemoCase {
  id: string;
  title: string;
  /** The story the map tells, in one line. */
  blurb: string;
  kind: 'sample' | 'real';
  load: () => Promise<EventLog>;
}

const sample = (id: string, name: string, make: () => EventLog['events']) => async (): Promise<EventLog> => ({
  name,
  source: 'demo',
  events: make(),
  demo: id,
});

/** Ready-made GitHub demo in public/demo, built by the "Build GitHub demo data" workflow. */
async function githubCsv(id: string, repo: string, file: string): Promise<EventLog> {
  const res = await fetch(`/demo/${file}`);
  if (!res.ok) throw new Error(`Demo file not found (${res.status})`);
  const table = parseCsv(await res.text());
  const { events } = mapTable(table, guessMapping(table));
  return { name: `Demo: ${repo} pull requests`, source: 'github', events, demo: id };
}

export const DEMOS: DemoCase[] = [
  {
    id: 'software-team',
    title: 'Software team board',
    blurb: 'Code review eats most of the waiting time, and one in five issues comes back from it.',
    kind: 'sample',
    load: sample('software-team', 'Demo: software team board', () => softwareTeamDemo()),
  },
  {
    id: 'support',
    title: 'Customer support desk',
    blurb: 'Tickets bounce between agent and customer; escalated ones take twice as long.',
    kind: 'sample',
    load: sample('support', 'Demo: customer support desk', () => supportDemo()),
  },
  {
    id: 'invoices',
    title: 'Invoice approval',
    blurb: 'Approvals hold invoices longest; ones without a purchase order go back three times as often.',
    kind: 'sample',
    load: sample('invoices', 'Demo: invoice approval', () => invoiceDemo()),
  },
  {
    id: 'github-vite',
    title: 'vitejs/vite pull requests',
    blurb: 'Real data: how the latest 100 pull requests of a popular open-source project moved.',
    kind: 'real',
    load: () => githubCsv('github-vite', 'vitejs/vite', 'github-vitejs-vite.csv'),
  },
];

export const findDemo = (id: string | null) => DEMOS.find((d) => d.id === id) ?? null;
