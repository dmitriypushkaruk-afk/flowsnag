/**
 * POST /api/feedback: a visitor's note is mailed to the owner (ADR 0004).
 * Nothing is stored. The note is plain text, limited in size, and only our own pages may send it.
 * Needs the `EMAIL` send binding (Cloudflare Email Service) and the `FEEDBACK_TO` secret, a verified
 * destination address; without them the route answers 501 and the page offers a mailto link instead.
 */

export interface MailBinding {
  send(message: { to: string; from: string | { email: string; name: string }; subject: string; text: string; replyTo?: string }): Promise<unknown>;
}

export interface FeedbackEnv {
  EMAIL?: MailBinding;
  FEEDBACK_TO?: string;
}

export const FEEDBACK_FROM = 'feedback@flowsnag.app';
const MAX_MESSAGE = 4000;
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } });

export async function feedback(request: Request, env: FeedbackEnv): Promise<Response> {
  if (request.method === 'GET') return json({ enabled: !!(env.EMAIL && env.FEEDBACK_TO) });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, 403);
  if (!env.EMAIL || !env.FEEDBACK_TO) return json({ error: 'not_configured' }, 501);

  let body: { message?: unknown; email?: unknown; website?: unknown; context?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  // Honeypot: the hidden "website" field is empty for people and filled by bots. Pretend success.
  if (typeof body.website === 'string' && body.website !== '') return json({ ok: true });
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message.length < 3 || message.length > MAX_MESSAGE) return json({ error: 'bad_message' }, 400);
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (email && !EMAIL_RE.test(email)) return json({ error: 'bad_email' }, 400);
  const context = typeof body.context === 'string' ? body.context.slice(0, 40).replace(/[^\w -]/g, '') : '';

  const firstLine = message.split('\n')[0]!.slice(0, 60);
  try {
    await env.EMAIL.send({
      to: env.FEEDBACK_TO,
      from: { email: FEEDBACK_FROM, name: 'FlowSnag feedback' },
      subject: `FlowSnag feedback: ${firstLine}`,
      text: `${message}\n\n---\nReply to: ${email || '(not given)'}\nScreen: ${context || '(unknown)'}\n`,
      ...(email ? { replyTo: email } : {}),
    });
  } catch {
    return json({ error: 'send_failed' }, 502);
  }
  return json({ ok: true });
}
