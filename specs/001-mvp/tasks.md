# Tasks: FlowSnag MVP

Legend: [x] done, [ ] to do. Each slice is one PR.

## Slice 1: CSV, map, GitHub (PR #1)
- [x] T01 Project setup: Vite + React + TypeScript, Vitest, CI on GitHub Actions
- [x] T02 `xray-log` event model (`src/core/types.ts`)
- [x] T03 CSV parsing, delimiter detection, column guessing, date formats, row errors (`src/core/csv.ts`)
- [x] T04 Cases, directly-follows graph, time stats, variants, returns, cycle time, insights (`src/core/analyze.ts`)
- [x] T05 Map simplification by detail level (`processMap`)
- [x] T06 Analysis in a Web Worker (`src/core/worker.ts`, `useAnalysis`)
- [x] T07 Synthetic demo dataset (`src/demo/synthetic.ts`)
- [x] T08 GitHub PR connector: REST without token, GraphQL with token, clear rate-limit errors
- [x] T09 UI: import screen, column mapping, analysis view with map, paths, returns, histogram
- [x] T10 Script + Action to pre-build GitHub demo datasets

## Slice 2: export, filters, XES (PR #3)
- [x] T11 Export map as SVG and PNG with legend (FR-12)
- [x] T12 Filters: attribute values and period (FR-10)
- [x] T13 Resource anonymisation by default, "Person 1…N" (FR-13)
- [x] T14 XES import (FR-03), BPI Challenge demo
- [x] T15 GitHub demo datasets selectable on the start screen (vitejs/vite, 100 PRs; PR #9)
- [x] T16 Playwright e2e in CI: demo, CSV, GitHub (mocked), "no requests to our domain" (FR-14)

## Slice 3: Jira (PR #5)
- [x] T17 Jira OAuth 3LO in the browser + Cloudflare Worker for the token exchange
- [x] T18 Jira changelog → xray-log (pagination, status names, issue types)
- [x] T19 `npx flowsnag jira` CLI for big exports and Data Center

## Slice 3 follow-ups
- [x] T19a Register the Atlassian OAuth app, set `JIRA_CLIENT_ID` / `JIRA_CLIENT_SECRET` secrets, enable distribution (owner action)
- [ ] T19b Spike on a real Jira Cloud site: bulk changelog scope, points per 1,000 issues (jira-api.md §7) (first finding: bulkfetch sends `created` as epoch ms, fixed in this PR)
- [ ] T19c Flag automation/bulk transitions as a filter (jira-api.md §4.1)

## Demo gallery (PR #13)
- [x] T24 Example gallery on the start screen: software team, support desk, invoice approval (synthetic, seeded, working hours) + vitejs/vite (real)
- [x] T25 Sample-data banner with Download CSV and "Load your own data"; `?demo=<id>` deep links
- [ ] T26 Online order and Hiring examples (after counter stats)

## Map UX (PR #14)
- [x] T27 Zoom (wheel, buttons), pan (drag), fit (button, double-click), full screen; the frame grows with the map; export always shows the whole map
- [x] T28 Time / Cases switch: colour, arrow colour and labels follow the chosen view; legend follows too
- [x] T29 KPI tiles: cases, cycle time (median, P90), throughput per week, rework, main path share
- [ ] T30 Click a step → details panel with "filter cases through this step"; sparklines; LR layout option

## Slice 4: launch
- [x] T20 Flow animation (FR-11): play, pause, speed, time slider; dots for cases waiting on an arrow (PR #8)
- [x] T21 Cookieless counter: Cloudflare Web Analytics, automatic setup (ADR 0003; owner switches it on in the dashboard)
- [x] T22 Privacy page, Impressum, Datenschutzerklärung (static /privacy, /imprint; footer links; PR #10)
- [ ] T22a Jira for everyone: Atlassian console → Distribution → Sharing, privacy URL https://flowsnag.app/privacy (owner action, after T22)
- [x] T22b Feedback form: footer dialog, /api/feedback mails the note (ADR 0004); mailto fallback until the owner sets up Email Sending
- [ ] T23 Deploy to Cloudflare Pages, then own domain
