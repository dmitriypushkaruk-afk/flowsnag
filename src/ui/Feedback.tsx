import { useEffect, useRef, useState } from 'react';

const CONTACT = 'info@flowsnag.app';

/**
 * Footer "Feedback" link with a small form (ADR 0004). The note goes to /api/feedback, which mails it
 * to the owner; nothing about the analysed data is sent. Where the route is not set up, a mailto link is shown.
 */
export function Feedback({ context }: { context: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const open = () => {
    setState('idle');
    dialog.current?.showModal();
    if (enabled === null) {
      fetch('/api/feedback')
        .then((r) => r.json() as Promise<{ enabled?: boolean }>)
        .then((d) => setEnabled(!!d.enabled))
        .catch(() => setEnabled(false));
    }
  };

  useEffect(() => {
    if (state === 'sent') {
      setMessage('');
      setEmail('');
    }
  }, [state]);

  const send = async () => {
    setState('sending');
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, email, website, context }),
      });
      setState(r.ok ? 'sent' : 'error');
    } catch {
      setState('error');
    }
  };

  return (
    <>
      <button className="link footer-link" onClick={open}>
        Feedback
      </button>
      <dialog ref={dialog} className="feedback" aria-labelledby="feedback-title">
        <h2 id="feedback-title">Feedback</h2>
        {state === 'sent' ? (
          <p role="status">Thank you! Your note is on its way.</p>
        ) : enabled === false ? (
          <p>
            Write to <a href={`mailto:${CONTACT}?subject=FlowSnag%20feedback`}>{CONTACT}</a>. Ideas, bugs and questions are all welcome.
          </p>
        ) : (
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <p className="hint">Ideas, bugs, a process you would like to see? Don't paste your data here.</p>
            <label>
              Your note
              <textarea required minLength={3} maxLength={4000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>
            <label>
              Email for a reply <span className="hint">(optional)</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </label>
            <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
            {state === 'error' && (
              <p className="error" role="alert">
                Sending failed. Please write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
              </p>
            )}
            <div className="row">
              <button type="submit" className="primary" disabled={state === 'sending' || enabled === null}>
                {state === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        )}
        <button className="link feedback-close" onClick={() => dialog.current?.close()} aria-label="Close">
          ✕
        </button>
      </dialog>
    </>
  );
}
