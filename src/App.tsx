import { useEffect, useState } from 'react';
import { exchangeCode, type Callback } from './connectors/jiraOAuth';
import type { EventLog } from './core/types';
import { findDemo } from './demo/gallery';
import { AnalysisView } from './ui/AnalysisView';
import { Feedback } from './ui/Feedback';
import { ImportScreen } from './ui/ImportScreen';
import { JiraPicker } from './ui/JiraConnect';

export function App({ jiraCallback }: { jiraCallback: Callback }) {
  const [log, setLog] = useState<EventLog | null>(null);
  const [jiraToken, setJiraToken] = useState<string | null>(null);
  const [jiraBusy, setJiraBusy] = useState(!!jiraCallback && 'code' in jiraCallback);
  const [jiraError, setJiraError] = useState<string | null>(jiraCallback && 'error' in jiraCallback ? jiraCallback.error : null);

  useEffect(() => {
    if (!jiraCallback || !('code' in jiraCallback)) return;
    exchangeCode(jiraCallback.code)
      .then(setJiraToken)
      .catch((e: Error) => setJiraError(e.message))
      .finally(() => setJiraBusy(false));
  }, [jiraCallback]);

  // Deep link: ?demo=<id> opens a gallery example directly.
  useEffect(() => {
    const demo = findDemo(new URLSearchParams(location.search).get('demo'));
    if (demo) demo.load().then(setLog, () => undefined);
  }, []);

  // Keep the address shareable: an open example shows as ?demo=<id>.
  useEffect(() => {
    const url = new URL(location.href);
    if (log?.demo) url.searchParams.set('demo', log.demo);
    else url.searchParams.delete('demo');
    if (url.href !== location.href) history.replaceState(null, '', url);
  }, [log]);

  const reset = () => {
    setLog(null);
  };

  let screen;
  if (log) screen = <AnalysisView log={log} onBack={reset} />;
  else if (jiraBusy) screen = <main className="analysis loading">Finishing the Jira sign-in…</main>;
  else if (jiraToken) screen = <JiraPicker token={jiraToken} onLoad={setLog} onCancel={() => setJiraToken(null)} />;
  else screen = <ImportScreen onLoad={setLog} jiraError={jiraError} />;

  return (
    <>
      <nav className="topbar">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            reset();
          }}
        >
          <img src="/favicon.svg" alt="" width={22} height={22} /> FlowSnag
        </a>
        <span className="privacy" title="All analysis runs in this browser tab. Nothing is uploaded.">
          ● Runs in your browser · no upload
        </span>
      </nav>
      {screen}
      <footer className="footer">
        FlowSnag is open source · <a href="https://github.com/dmitriypushkaruk-afk/flowsnag">GitHub</a> ·{' '}
        <Feedback context={log ? 'analysis' : 'start'} /> · <a href="/privacy.html">Privacy</a> · <a href="/imprint.html">Legal notice</a>
      </footer>
    </>
  );
}
