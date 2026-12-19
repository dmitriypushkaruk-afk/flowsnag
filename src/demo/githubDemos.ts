import { guessMapping, mapTable, parseCsv } from '../core/csv';
import type { EventLog } from '../core/types';

/** Ready-made GitHub demos in public/demo, built by the "Build GitHub demo data" workflow (T15). */
export const GITHUB_DEMOS = [{ repo: 'vitejs/vite', file: 'github-vitejs-vite.csv' }];

/** Load a pre-built demo from our own site. No GitHub API calls, so no rate limit for visitors. */
export async function loadGithubDemo(repo: string, file: string): Promise<EventLog> {
  const res = await fetch(`/demo/${file}`);
  if (!res.ok) throw new Error(`Demo file not found (${res.status})`);
  const table = parseCsv(await res.text());
  const { events } = mapTable(table, guessMapping(table));
  return { name: `Demo: ${repo} pull requests`, source: 'github', events };
}
