import { describe, expect, it } from 'vitest';
import { handle, type Env } from './index';

const ORIGIN = 'https://flowsnag.app';
const assets = { fetch: async () => new Response('asset') };

function setup(fail = false) {
  const sent: unknown[] = [];
  const env: Env = {
    ASSETS: assets,
    FEEDBACK_TO: 'owner@example.com',
    EMAIL: {
      send: async (m) => {
        if (fail) throw new Error('nope');
        sent.push(m);
        return { messageId: '1' };
      },
    },
  };
  return { env, sent };
}

const post = (body: unknown, origin = ORIGIN) =>
  new Request(`${ORIGIN}/api/feedback`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('feedback route', () => {
  it('reports whether feedback is set up', async () => {
    expect(await (await handle(new Request(`${ORIGIN}/api/feedback`), setup().env)).json()).toEqual({ enabled: true });
    expect(await (await handle(new Request(`${ORIGIN}/api/feedback`), { ASSETS: assets })).json()).toEqual({ enabled: false });
  });

  it('mails the note to the owner with the visitor as reply-to', async () => {
    const { env, sent } = setup();
    const res = await handle(post({ message: 'Love it\nbut add zoom', email: 'a@b.de', context: 'analysis' }), env);
    expect(res.status).toBe(200);
    expect(sent).toEqual([
      {
        to: 'owner@example.com',
        from: { email: 'feedback@flowsnag.app', name: 'FlowSnag feedback' },
        subject: 'FlowSnag feedback: Love it',
        text: 'Love it\nbut add zoom\n\n---\nReply to: a@b.de\nScreen: analysis\n',
        replyTo: 'a@b.de',
      },
    ]);
  });

  it('rejects other sites, bad input and missing setup', async () => {
    const { env, sent } = setup();
    expect((await handle(post({ message: 'hello' }, 'https://evil.example'), env)).status).toBe(403);
    expect((await handle(post({ message: '' }), env)).status).toBe(400);
    expect((await handle(post({ message: 'x'.repeat(4001) }), env)).status).toBe(400);
    expect((await handle(post({ message: 'hello', email: 'not an email' }), env)).status).toBe(400);
    expect((await handle(post({ message: 'hello' }), { ASSETS: assets })).status).toBe(501);
    expect(sent).toEqual([]);
  });

  it('quietly drops bot submissions that fill the hidden field', async () => {
    const { env, sent } = setup();
    expect((await handle(post({ message: 'buy now', website: 'http://spam' }), env)).status).toBe(200);
    expect(sent).toEqual([]);
  });

  it('reports a failed send', async () => {
    expect((await handle(post({ message: 'hello' }), setup(true).env)).status).toBe(502);
  });
});
