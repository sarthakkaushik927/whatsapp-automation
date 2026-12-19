import { useState } from 'react';
import { DISCLAIMER } from '../shared/api.ts';
import type { AppState, Draft, Settings } from '../shared/types.ts';
import { api } from './client.ts';
import { Card, Status, Toggle } from './ui.tsx';
import type { Run } from './ui.tsx';
import { replySummary, setupSteps } from './setup.ts';

export type Go = (page: 'AI providers' | 'Reply rules' | 'Drafts' | 'Agents') => void;

function Checklist({ state, busy, update, go }: { state: AppState; busy: boolean; update: (patch: Partial<Settings>) => void; go: Go }) {
  const steps = setupSteps(state);
  const remaining = steps.filter(step => !step.done).length;
  if (!remaining) return null;
  return <Card title="Get started" description={remaining + ' of ' + steps.length + ' steps left. Do them in order.'}>
    <ol className="divider-list">
      {steps.map((step, index) => <li key={step.id} className="flex flex-wrap items-start gap-3 py-3">
        <span aria-hidden="true" className={'grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ' +
          (step.done ? 'bg-accent text-white' : 'border border-line bg-white text-muted')}>{step.done ? '✓' : index + 1}</span>
        <div className="min-w-0 flex-1">
          <h3>{step.title}<span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span></h3>
          <p className="muted mt-0.5">{step.id === 'notice' && !step.done ? DISCLAIMER : step.detail}</p>
        </div>
        {step.id === 'notice' && !step.done &&
          <button className="button primary" disabled={busy} onClick={() => update({ disclaimerAccepted: true })}>Accept and continue</button>}
        {step.id === 'provider' && !step.done && <button className="button" onClick={() => go('AI providers')}>Open AI providers</button>}
        {step.id === 'rules' && <button className="button" onClick={() => go('Reply rules')}>Review</button>}
      </li>)}
    </ol>
  </Card>;
}

export function Overview({ state, run, busy, update, go }: {
  state: AppState; run: Run; busy: boolean; update: (patch: Partial<Settings>) => void; go: Go;
}) {
  const { browser, whatsapp, settings, stats, models } = state;
  const ready = whatsapp.status === 'ready';
  const accepted = settings.disclaimerAccepted;
  const browserProblem = !browser.path || Boolean(browser.error) || browser.downloadProgress !== null;
  return <div className="space-y-5">
    <Checklist state={state} busy={busy} update={update} go={go} />
    <div className="grid-pair">
      <Card title="WhatsApp">
        <div className="cluster"><Status status={whatsapp.status} />
          {whatsapp.me && <span>{whatsapp.me.name} <span className="muted">+{whatsapp.me.number}</span></span>}
        </div>
        {whatsapp.error && <p className="text-alert">{whatsapp.error}</p>}
        {whatsapp.qr && <div className="space-y-2">
          <img width="220" height="220" className="rounded-lg" src={whatsapp.qr} alt="WhatsApp pairing QR code" />
          <p className="muted">On your phone, open WhatsApp → Linked devices → Link a device and scan this code.</p>
        </div>}
        {browserProblem && <div className="space-y-2 rounded border border-line bg-canvas p-3">
          <h3>Browser</h3>
          <p className="muted">{browser.path ? 'Using ' + browser.path : 'Stand-In needs Chrome, Edge or Chromium to connect. None was found.'}</p>
          {browser.error && <p className="text-alert">{browser.error}</p>}
          {browser.downloadProgress !== null && <progress className="w-full accent-accent" aria-label="Browser download" max={1} value={browser.downloadProgress} />}
          <div className="cluster">
            <button className="button" disabled={busy} onClick={() => void run(api.detectBrowser, 'Browser check completed.')}>Detect browser</button>
            <button className="button" disabled={busy} onClick={() => void run(api.downloadBrowser, 'Browser installed.')}>Download Chrome</button>
          </div>
        </div>}
        <div className="cluster">
          <button className="button" disabled={busy || whatsapp.busy || !accepted || !browser.path || whatsapp.status === 'disabled'}
            onClick={() => void run(api.restartWhatsApp)}>{ready ? 'Restart connection' : 'Connect again'}</button>
          <button className="button danger" disabled={busy || whatsapp.busy || !accepted || whatsapp.status === 'disabled'}
            onClick={() => { if (window.confirm('Unlink WhatsApp and clear pending drafts?')) void run(api.logoutWhatsApp); }}>Unlink account</button>
        </div>
        {!browserProblem && <details className="muted">
          <summary className="cursor-pointer">Browser</summary>
          <p className="mt-2 break-all font-mono text-xs">{browser.path}</p>
          <button className="button mt-2" disabled={busy} onClick={() => void run(api.detectBrowser, 'Browser check completed.')}>Detect browser</button>
        </details>}
      </Card>
      <Card title="Replies">
        <Toggle label="Enable replies" checked={settings.enabled} disabled={busy || !accepted}
          onChange={enabled => update({ enabled })} />
        <p className="muted">{replySummary(settings)}</p>
        <div className="cluster">
          <span className="tag">{models.active.length} active {models.active.length === 1 ? 'model' : 'models'}</span>
          <button className="button" onClick={() => go('Reply rules')}>Change reply rules</button>
          {state.drafts.length > 0 && <button className="button primary" onClick={() => go('Drafts')}>Review {state.drafts.length} {state.drafts.length === 1 ? 'draft' : 'drafts'}</button>}
        </div>
      </Card>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        ['Replies sent', stats.replies], ['Pending drafts', state.drafts.length],
        ['Chats in memory', stats.chatsInMemory], ['Errors', stats.errors],
      ].map(([label, value]) => <div className="card" key={label}>
        <div className="muted text-xs">{label}</div><div className="mt-2 font-mono text-2xl tabular-nums">{value}</div>
      </div>)}
    </div>
  </div>;
}

function DraftCard({ draft, run, busy }: { draft: Draft; run: Run; busy: boolean }) {
  const [reply, setReply] = useState(draft.reply);
  return <Card title={draft.name} description={new Date(draft.createdAt).toLocaleString()}>
    <p className="whitespace-pre-wrap break-words">{draft.incoming}</p>
    <label className="field">Reply<textarea value={reply} readOnly={draft.model === 'disclosure'} onChange={event => setReply(event.target.value)} /></label>
    <div className="cluster">
      <button className="button primary" disabled={busy || !reply.trim()} onClick={() => void run(() => api.approveDraft(draft.id, reply), 'Draft sent.')}>Send reply</button>
      <button className="button" disabled={busy} onClick={() => void run(() => api.discardDraft(draft.id), 'Draft discarded.')}>Discard</button>
    </div>
  </Card>;
}

export function Drafts({ state, run, busy }: { state: AppState; run: Run; busy: boolean }) {
  if (!state.drafts.length) return <div className="card muted">There are no drafts to review.</div>;
  return <div className="grid-pair">{state.drafts.map(draft => <DraftCard key={draft.id} {...{ draft, run, busy }} />)}</div>;
}

export function Activity({ state, run, busy }: { state: AppState; run: Run; busy: boolean }) {
  return <Card title="Recent activity" description="The latest replies, drafts and connection events for this session.">
    <button className="button" disabled={busy} onClick={() => void run(api.clearMemory, 'Chat memory cleared.')}>Clear AI memory</button>
    {state.activity.length === 0 && <p className="muted">No activity yet.</p>}
    <ul className="divider-list">
      {state.activity.map((item, index) => <li className="grid gap-1 py-3" key={item.t + '-' + index}>
        <div className="cluster"><span className="tag">{item.type}</span>
          <span className="muted text-xs">{new Date(item.t).toLocaleTimeString()}</span>
          {item.name && <strong>{item.name}</strong>}{item.model && <code className="muted text-xs">{item.model}</code>}
        </div>
        {item.text && <p className="whitespace-pre-wrap break-words">{item.text}</p>}
        {item.reply && <p className="muted whitespace-pre-wrap break-words">{item.reply}</p>}
      </li>)}
    </ul>
  </Card>;
}
