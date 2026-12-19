import { expect, test, type Page } from '@playwright/test';

/** FR-14: the app must not send anything to any host except itself and the source system's API. */
function watchRequests(page: Page) {
  const outside: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.origin !== 'http://localhost:4173' && url.hostname !== 'api.github.com' && url.protocol !== 'blob:' && url.protocol !== 'data:') {
      outside.push(r.url());
    }
  });
  return outside;
}

test('demo shows three findings and a map, with no outside requests', async ({ page }) => {
  const outside = watchRequests(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Software team board/ }).click();
  await expect(page.locator('.insight')).toHaveCount(3);
  await expect(page.locator('.insight').first()).toContainText('Code Review');
  expect(await page.locator('.map .node').count()).toBeGreaterThanOrEqual(4);
  expect(outside).toEqual([]);
});

test('filters narrow the cases', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Software team board/ }).click();
  const cases = page.locator('.kpis dd').first();
  await expect(cases).toHaveText('400');
  await page.locator('.filters summary', { hasText: 'type' }).click();
  await page.getByRole('checkbox', { name: /^Bug/ }).check();
  await expect(cases).toContainText('of 400');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(cases).toHaveText('400');
});

test('exports the map as SVG and PNG', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Software team board/ }).click();
  await expect(page.locator('.map .node').first()).toBeVisible();

  const [svg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG' }).click()]);
  expect(svg.suggestedFilename()).toBe('demo-software-team-board-map.svg');
  const text = await (await svg.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(text).toContain('Code Review');
  expect(text).toContain('Made with FlowSnag');
  expect(text).not.toContain('var(--');

  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PNG' }).click()]);
  expect(png.suggestedFilename()).toBe('demo-software-team-board-map.png');
  const bytes = Buffer.concat(await (await png.createReadStream()).toArray());
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
});

test('CSV import with column mapping and a broken row', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'jira.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Issue key;Status;Changed;Assignee\nA-1;Open;02.03.2026 09:14;anna\nA-1;Review;03.03.2026 10:00;bob\nA-1;Done;05.03.2026 10:00;bob\nA-2;Open;02.03.2026 09:14;anna\nA-2;Done;bad;anna\n',
    ),
  });
  await expect(page.getByRole('heading', { name: 'Which column is which?' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Line 6');
  await page.getByRole('button', { name: 'Analyze 4 events' }).click();
  await expect(page.locator('.map .node')).toHaveCount(3);
  // Resources are anonymised by default.
  await page.locator('.filters summary', { hasText: 'Resource' }).click();
  await expect(page.locator('.filters')).toContainText('Person 1');
  await expect(page.locator('.filters')).not.toContainText('anna');
});

test('XES import', async ({ page }) => {
  await page.goto('/');
  const ev = (name: string, t: string) =>
    `<event><string key="concept:name" value="${name}"/><date key="time:timestamp" value="${t}"/></event>`;
  const xes = `<?xml version="1.0"?><log xes.version="1.0">
    <trace><string key="concept:name" value="1"/>${ev('Register', '2026-01-01T09:00:00Z')}${ev('Check', '2026-01-02T09:00:00Z')}${ev('Pay', '2026-01-05T09:00:00Z')}</trace>
    <trace><string key="concept:name" value="2"/>${ev('Register', '2026-01-03T09:00:00Z')}${ev('Pay', '2026-01-04T09:00:00Z')}</trace>
  </log>`;
  await page.locator('input[type=file]').setInputFiles({ name: 'log.xes', mimeType: 'application/xml', buffer: Buffer.from(xes) });
  await expect(page.getByRole('heading', { name: 'log.xes' })).toBeVisible();
  await expect(page.locator('.map .node')).toHaveCount(3);
});

test('GitHub repository (API mocked)', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-remaining' };
  await page.route('https://api.github.com/**', (route) => {
    const url = route.request().url();
    if (url.includes('/pulls?')) {
      return route.fulfill({
        json: [
          { number: 2, created_at: '2026-01-01T10:00:00Z' },
          { number: 1, created_at: '2026-01-01T09:00:00Z' },
        ],
        headers: { ...cors, 'x-ratelimit-remaining': '59' },
      });
    }
    return route.fulfill({
      json: [
        { event: 'review_requested', created_at: '2026-01-02T10:00:00Z' },
        { event: 'reviewed', state: 'approved', submitted_at: '2026-01-03T10:00:00Z' },
        { event: 'merged', created_at: '2026-01-03T12:00:00Z' },
      ],
      headers: cors,
    });
  });
  await page.goto('/');
  await page.getByLabel('Repository').fill('someone/repo');
  await page.getByRole('button', { name: 'Analyze' }).click();
  await expect(page.getByRole('heading', { name: 'GitHub: someone/repo pull requests' })).toBeVisible();
  await expect(page.locator('.map .node')).toHaveCount(4);
});

test('after hitting the rate limit, a token can be added and works', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset' };
  let timeline = 0;
  await page.route('https://api.github.com/**', async (route) => {
    const url = route.request().url();
    if (url.endsWith('/graphql')) {
      expect(route.request().headers().authorization).toBe('bearer ghp_test');
      return route.fulfill({
        headers: cors,
        json: {
          data: { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [
            { number: 3, createdAt: '2026-01-01T00:00:00Z', labels: { nodes: [] }, timelineItems: { nodes: [{ __typename: 'MergedEvent', createdAt: '2026-01-02T00:00:00Z' }] } },
          ] } } },
        },
      });
    }
    if (url.includes('/pulls?')) {
      return route.fulfill({
        json: Array.from({ length: 50 }, (_, i) => ({ number: i + 1, created_at: '2026-01-01T10:00:00Z' })),
        headers: { ...cors, 'x-ratelimit-remaining': '50' },
      });
    }
    // Timelines: limit runs out after a few, the rest are slow.
    if (++timeline > 5) return route.fulfill({ status: 403, json: { message: 'API rate limit exceeded' }, headers: { ...cors, 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' } });
    await new Promise((r) => setTimeout(r, 50));
    return route.fulfill({ json: [], headers: cors });
  });
  await page.goto('/');
  await page.getByLabel('Repository').fill('big/repo');
  await page.getByRole('button', { name: 'Analyze' }).click();
  await expect(page.getByRole('alert')).toContainText('hourly limit');
  // The token field opens by itself and the button is usable again.
  await page.getByLabel('GitHub token').fill('ghp_test');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Analyze' }).click();
  await expect(page.getByRole('heading', { name: 'GitHub: big/repo pull requests' })).toBeVisible();
});

test('plays the flow animation and keeps dots out of the export', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Software team board/ }).click();
  await expect(page.locator('.map .node').first()).toBeVisible();
  await page.getByRole('button', { name: 'Play flow' }).click();
  const player = page.getByRole('group', { name: 'Flow animation' });
  await expect(player).toBeVisible();
  // Scrub to the middle of the period: cases are on their way.
  await player.getByRole('slider', { name: 'Time' }).fill(String(await player.getByRole('slider', { name: 'Time' }).evaluate((el) => {
    const r = el as HTMLInputElement;
    return (Number(r.min) + Number(r.max)) / 2;
  })));
  await expect(player.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect.poll(() => page.locator('.map .tokens circle:visible').count()).toBeGreaterThan(5);

  const [svg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG' }).click()]);
  const text = await (await svg.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(text).not.toContain('<circle r="4.5"');

  await player.getByRole('button', { name: 'Close flow animation' }).click();
  await expect(page.locator('.map .tokens circle')).toHaveCount(0);
});

test('ready-made GitHub demo opens from our own site, without calling GitHub', async ({ page }) => {
  const outside = watchRequests(page);
  const github: string[] = [];
  page.on('request', (r) => r.url().includes('api.github.com') && github.push(r.url()));
  await page.goto('/');
  await page.getByRole('button', { name: /vitejs\/vite pull requests/ }).click();
  await expect(page.getByRole('heading', { name: 'Demo: vitejs/vite pull requests' })).toBeVisible();
  expect(await page.locator('.map .node').count()).toBeGreaterThanOrEqual(3);
  expect(github).toEqual([]);
  expect(outside).toEqual([]);
});

test('legal pages are linked from the footer and complete', async ({ page }) => {
  const outside = watchRequests(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
  // Placeholders like {{NAME}} must be filled in before release.
  expect(await page.content()).not.toContain('{{');
  await page.getByRole('link', { name: 'Legal notice (Impressum)' }).click();
  await expect(page.getByRole('heading', { name: 'Legal notice' })).toBeVisible();
  expect(await page.content()).not.toContain('{{');
  expect(outside).toEqual([]);
});

test('feedback form sends a note, or offers email when not set up', async ({ page }) => {
  let posted: Record<string, string> | null = null;
  await page.route('**/api/feedback', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true } });
    posted = route.request().postDataJSON();
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Feedback' }).click();
  const dialog = page.getByRole('dialog', { name: 'Feedback' });
  await dialog.getByLabel('Your note').fill('Please add zoom');
  await dialog.getByLabel(/Email for a reply/).fill('me@example.com');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Thank you! Your note is on its way.');
  expect(posted).toEqual({ message: 'Please add zoom', email: 'me@example.com', website: '', context: 'start' });

  await page.unroute('**/api/feedback');
  await page.route('**/api/feedback', (route) => route.fulfill({ json: { enabled: false } }));
  await page.reload();
  await page.getByRole('button', { name: 'Feedback' }).click();
  await expect(page.getByRole('dialog', { name: 'Feedback' }).getByRole('link', { name: 'info@flowsnag.app' })).toBeVisible();
});

test('example gallery: open an example, download its CSV, share it as a link', async ({ page }) => {
  const outside = watchRequests(page);
  await page.goto('/');
  await expect(page.locator('button.example')).toHaveCount(4);
  await page.getByRole('button', { name: /Customer support desk/ }).click();
  await expect(page.getByRole('heading', { name: 'Demo: customer support desk' })).toBeVisible();
  await expect(page).toHaveURL(/\?demo=support$/);
  await expect(page.locator('.sample-banner')).toContainText('Sample data');

  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  expect(csv.suggestedFilename()).toBe('flowsnag-example-support.csv');
  const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(text.split(/\r?\n/)[0]).toBe('case_id,activity,timestamp,resource,category,priority,channel');
  expect(text).toContain('TICKET-DEMO-0001,New,');

  await page.getByRole('button', { name: 'Load your own data →' }).click();
  await expect(page).not.toHaveURL(/demo=/);

  await page.goto('/?demo=invoices');
  await expect(page.getByRole('heading', { name: 'Demo: invoice approval' })).toBeVisible();
  await expect(page.locator('.insight').first()).toContainText('Approval L1');
  expect(outside).toEqual([]);
});

test('map: time and cases views, zoom, fit, and the export always shows the whole map', async ({ page }) => {
  await page.goto('/?demo=software-team');
  const map = page.locator('svg.map');
  await expect(map.locator('.node').first()).toBeVisible();
  await expect(map.locator('.node', { hasText: 'Code Review' })).toContainText('median');
  await page.getByRole('radio', { name: 'Cases' }).click();
  await expect(map.locator('.node', { hasText: 'Code Review' })).toContainText('cases');

  const fit = await map.getAttribute('viewBox');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await map.getAttribute('viewBox')).not.toBe(fit);
  await page.getByRole('button', { name: 'Fit to screen' }).click();
  expect(await map.getAttribute('viewBox')).toBe(fit);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  const [svg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'SVG' }).click()]);
  const text = await (await svg.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  const w = await map.getAttribute('data-width');
  const h = await map.getAttribute('data-height');
  expect(text).toContain(`viewBox="0 0 ${w} ${h}"`);
  expect(text).toContain('Arrow width and label: number of cases');
});
