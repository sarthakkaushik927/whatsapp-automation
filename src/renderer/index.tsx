import { useCallback, useEffect, useState } from 'react';
import logo from './logo.svg';
import { createRoot } from 'react-dom/client';
import { DISCLAIMER, PRODUCT_NAME } from '../shared/api.ts';
import type { AppState, Settings } from '../shared/types.ts';
import { api, bridge, errorText, request, watch } from './client.ts';
import { Activity, Drafts, Overview } from './overview.tsx';
import { Personas } from './personas.tsx';
import { Providers } from './providers.tsx';
import { Rules } from './rules.tsx';
import { Card, Field, Status, Toggle } from './ui.tsx';
import type { Run } from './ui.tsx';
// oxlint-disable-next-line import/no-unassigned-import
import './styles.css';

const pages = [
  ['Overview', 'Set up Stand-In and see whether it is replying.'],
  ['Drafts', 'Review, edit and send replies that are waiting for you.'],
  ['Activity', 'Every reply, skipped message and error, with the reason.'],
  ['AI providers', 'Connect an API key, choose models and try a reply.'],
  ['Agents', 'Create and edit the persona that writes your replies.'],
  ['Reply rules', 'Choose who gets replies, when, and whether they are sent or drafted.'],
  ['Settings', 'Reply tuning, desktop options and updates.'],
] as const;

/** Sidebar sections, in the order a new user works through them. */
const sections: [string, Page[]][] = [
  ['Home', ['Overview', 'Drafts', 'Activity']],
  ['Set up', ['AI providers', 'Agents', 'Reply rules']],
  ['App', ['Settings']],
];

type Page = typeof pages[number][0];
type Notice = { text: string; error: boolean };

function Brand() {
  return <div className="flex items-center gap-3">
    <img className="brand-mark" src={logo} alt="" aria-hidden="true" /><strong className="text-base tracking-tight">{PRODUCT_NAME}</strong>
  </div>;
}

function Login({ authenticated, recover }: { authenticated: () => void; recover: string }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState(recover);
  const [busy, setBusy] = useState(false);
  return <main className="mx-auto mt-[12vh] w-full max-w-md p-5">
    <div className="card space-y-5">
      <Brand /><h1 className="text-2xl">Sign in</h1>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void request('/api/login', { key }).then(authenticated).catch(err => setError(errorText(err))).finally(() => setBusy(false));
      }}>
        <Field label="Admin key"><input required type="password" value={key} autoComplete="current-password" onChange={event => setKey(event.target.value)} /></Field>
        {error && <p className="text-alert" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>Sign in</button>
      </form>
    </div>
  </main>;
}

function Preferences({ state, busy, run, update }: { state: AppState; busy: boolean; run: Run; update: (patch: Partial<Settings>) => void }) {
  const settings = state.settings;
  const tuning: [keyof Pick<Settings, 'historyLength' | 'temperature' | 'maxTokens'>, string, number, number, number][] = [
    ['historyLength', 'Message history per chat', 0, 50, 1], ['temperature', 'Temperature', 0, 2, 0.1], ['maxTokens', 'Maximum reply tokens', 50, 2000, 1],
  ];
  return <div className="grid-pair">
    <Card title="Reply tuning" description="How much each chat remembers and how replies are generated.">
      {tuning.map(([name, label, min, max, step]) => <Field label={label} key={name}>
        <input key={settings[name]} type="number" min={min} max={max} step={step} defaultValue={settings[name]} disabled={busy}
          onBlur={event => {
            const value = event.target.valueAsNumber;
            if (Number.isFinite(value) && value !== settings[name]) update({ [name]: value });
          }} />
      </Field>)}
    </Card>
    {state.app.mode === 'desktop' && <Card title="Desktop preferences">
      {state.app.platform !== 'linux' && <Toggle label="Start at login" checked={settings.launchOnLogin} disabled={busy}
        onChange={launchOnLogin => update({ launchOnLogin })} />}
      <Toggle label="Keep running in the tray when closed" checked={settings.closeToTray} disabled={busy}
        onChange={closeToTray => update({ closeToTray })} />
    </Card>}
    {state.update && <Card title="App updates">
      {state.update.status !== 'unsupported' && <Toggle label="Automatically prepare updates" checked={settings.autoUpdate}
        disabled={busy} onChange={autoUpdate => update({ autoUpdate })} />}
      <p className="muted" role="status" aria-label="Update status">{state.update.message ?? {
        idle: 'Check for a newer version.', checking: 'Checking GitHub for updates…', current: 'Stand-In is up to date.',
        available: 'Version ' + state.update.version + ' is available.',
        downloading: 'Downloading version ' + state.update.version + '… ' + (state.update.progress ?? 0) + '%',
        ready: 'Version ' + state.update.version + ' is ready to install when you quit.',
        unsupported: 'App updates are unavailable for this build.', error: 'The update failed.',
      }[state.update.status]}</p>
      <div className="cluster">
        <button className="button" disabled={busy || ['unsupported', 'checking', 'downloading', 'ready'].includes(state.update.status)}
          onClick={() => void run(api.checkForUpdates)}>Check for updates</button>
        {['available', 'ready'].includes(state.update.status) && <button className="button primary" disabled={busy}
          onClick={() => void run(api.installUpdate)}>{state.update.status === 'ready' ? 'Restart and install update' : 'Download and install update'}</button>}
      </div>
    </Card>}
    <Card title="About Stand-In">
      <p className="muted">Version {state.app.version}</p><p className="muted">{DISCLAIMER}</p>
    </Card>
  </div>;
}

function Dashboard({ signOut }: { signOut: () => void }) {
  const [state, setState] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>('Overview');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const next = await api.getState();
    setState(next);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        void refresh().catch(err => setNotice({ error: true, text: errorText(err) }));
      }, 50);
    };
    load();
    const unsubscribe = watch(load);
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  // Success messages fade on their own; errors stay until the next action or a click.
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const run: Run = async (task, success) => {
    setNotice(null);
    setBusy(true);
    try {
      await task();
      await refresh();
      if (success) setNotice({ error: false, text: success });
      return true;
    } catch (err) {
      setNotice({ error: true, text: errorText(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const update = (patch: Partial<Settings>) => void run(() => api.updateSettings(patch), 'Settings saved.');
  if (!state) return <main className="p-6" role={notice ? 'alert' : 'status'}>{notice?.text ?? 'Loading Stand-In…'}</main>;
  const props = { state, busy, run, update };
  return <div className="min-h-screen md:grid md:grid-cols-[13.75rem_minmax(0,1fr)]">
    <aside className="border-b border-line bg-side px-4 py-4 md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-b-0 md:border-r md:px-5 md:py-6">
      <Brand />
      <nav aria-label="Dashboard" className="mt-5 flex flex-wrap gap-x-4 gap-y-2 md:flex-col md:gap-4">
        {sections.map(([section, names]) => <div key={section} className="flex flex-wrap gap-1 md:flex-col">
          <span className="w-full px-3 text-xs font-semibold uppercase tracking-wide text-muted/80">{section}</span>
          {names.map(name => <button key={name} type="button" aria-current={name === page ? 'page' : undefined}
            onClick={() => { setPage(name); setNotice(null); }}
            className={'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left font-medium hover:bg-raised ' +
              (name === page ? 'bg-raised text-accent' : 'text-muted')}>
            {name}{name === 'Drafts' && state.drafts.length > 0 && <span className="tag">{state.drafts.length}</span>}
          </button>)}
        </div>)}
      </nav>
      <div className="mt-5 space-y-3 md:mt-auto">
        <span className="muted block text-xs">v{state.app.version} · {state.app.mode === 'desktop' ? 'Desktop' : 'Server'}</span>
        {!bridge && <button className="button" onClick={() => void request('/api/logout', {}).then(signOut).catch(err => setNotice({ error: true, text: errorText(err) }))}>Sign out</button>}
      </div>
    </aside>
    <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-7 md:py-8 lg:px-10">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div><h1>{page}</h1><p className="muted mt-1.5">{pages.find(([name]) => name === page)?.[1]}</p></div>
        <Status status={state.whatsapp.status} />
      </header>
      {notice && <div role={notice.error ? 'alert' : 'status'}
        className={'fixed bottom-5 right-5 z-20 flex max-w-sm items-start gap-3 rounded-md border bg-panel px-4 py-3 shadow-lg ' +
          (notice.error ? 'border-alert/40 text-alert' : 'border-accent/30 text-accent')}>
        <span className="flex-1">{notice.text}</span>
        <button type="button" className="text-muted hover:text-copy" aria-label="Dismiss message" onClick={() => setNotice(null)}>×</button>
      </div>}
      {page === 'Overview' && <Overview {...props} go={setPage} />}
      {page === 'Reply rules' && <Rules {...props} />}
      {page === 'AI providers' && <Providers {...props} />}
      {page === 'Agents' && <Personas {...props} />}
      {page === 'Drafts' && <Drafts {...props} />}
      {page === 'Activity' && <Activity {...props} />}
      {page === 'Settings' && <Preferences {...props} />}
    </main>
  </div>;
}

function App() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(bridge ? true : null);
  const [recover, setRecover] = useState('');
  useEffect(() => {
    if (bridge) return;
    void request<{ authenticated: boolean }>('/api/session').then(session => setAuthenticated(session.authenticated)).catch(error => {
      setRecover(errorText(error));
      setAuthenticated(false);
    });
  }, []);
  if (authenticated === null) return <main className="p-5" role="status">Connecting to Stand-In…</main>;
  return authenticated ? <Dashboard signOut={() => setAuthenticated(false)} /> :
    <Login authenticated={() => setAuthenticated(true)} recover={recover} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Dashboard container is missing.');
createRoot(root).render(<App />);
