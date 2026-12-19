# ADR 0004: Feedback form mailed by the Worker

*Status: accepted · 19.12.2026 · amends ADR 0002 (one more Worker route)*

## Context
The owner wants visitors to send ideas and bug reports without leaving the site. There is no database and should be none. A third-party form service would add a new processor and script.

## Decision
* Footer link **Feedback** opens a small dialog: note (3–4,000 characters), optional reply email, hidden honeypot field.
* `POST /api/feedback` (`worker/feedback.ts`) checks the `Origin`, validates the input and sends one plain-text email with the **Cloudflare Email Service** `send_email` binding `EMAIL` from `feedback@flowsnag.app` to the secret `FEEDBACK_TO` (a verified destination address). The visitor's email, if given, becomes `Reply-To`. Nothing is stored or logged.
* `GET /api/feedback` returns `{ enabled }`. Until the binding and the secret exist, the dialog shows a `mailto:info@flowsnag.app` link instead, so the site works before the setup is done.
* The binding is added to `wrangler.jsonc` only after the domain is onboarded to Email Service, so a deploy can never fail on a missing email setup.

## Consequences
* A note reaches the owner's inbox through Cloudflare; the privacy policy describes this.
* Analysed data is never part of the request; the dialog tells people not to paste their data.
* Spam protection is the origin check plus the honeypot. If spam appears, add a Cloudflare rate-limiting binding or Turnstile in a new ADR.
