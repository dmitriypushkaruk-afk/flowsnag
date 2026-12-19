# ADR 0003: Cookieless visit counter with Cloudflare Web Analytics

*Status: accepted · 19.12.2026 · task T21*

## Context
The owner wants to see whether anyone uses FlowSnag. CLAUDE.md forbids analytics, cookies and third-party scripts without an ADR, and the promise "your data never leaves the browser" must stay true. Options:

| Option | Cost | Cookies | New vendor | Custom events | Dashboard |
|---|---|---|---|---|---|
| Plausible Cloud | from ~9 €/month | no | yes (EU) | yes | yes |
| Umami Cloud (hobby) | free tier | no | yes | yes | yes |
| Own Worker + Analytics Engine | free | no | no | yes | no (SQL API only) |
| **Cloudflare Web Analytics** | **free** | **no** | **no (already our host)** | no | yes, in the Cloudflare dashboard |

## Decision
Use **Cloudflare Web Analytics with automatic setup** on flowsnag.app:
* Cloudflare injects its beacon (`https://static.cloudflareinsights.com/beacon.min.js`) at the edge; nothing is added to the repository except the CSP entry for that one script URL. Beacons go to our own origin (`/cdn-cgi/rum`), already covered by `connect-src 'self'`.
* No cookies, no local storage, no fingerprinting; Cloudflare reports page views, referrers, countries and page-load timings. It never sees analysed data, which stays in the browser.
* Cloudflare is already our hosting processor, so the privacy policy only gains one paragraph, not a new company.

## Consequences
* We count visits and pages, not actions such as "opened demo" or "connected Jira" (the original T21 wording). If action counts become important, add an Analytics Engine endpoint in the Worker in a new ADR.
* Turning the counter on and off is a dashboard switch (Web Analytics → Add site → flowsnag.app), not a deploy.
* FR-14's e2e check runs against the local preview, where no beacon is injected; the CSP keeps the allowed hosts explicit.
