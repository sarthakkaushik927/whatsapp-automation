import { useState } from 'react';
import type { FormEvent } from 'react';
import type { AppState, ProviderConfig, ProviderKind } from '../shared/types.ts';
import { api } from './client.ts';
import { Card, Field, Select, Toggle } from './ui.tsx';
import type { Run } from './ui.tsx';

function ProviderEditor({ provider, state, run, busy }: { provider: ProviderConfig; state: AppState; run: Run; busy: boolean }) {
  const [key, setKey] = useState('');
  const [endpoint, setEndpoint] = useState(provider.baseUrl);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<string[] | null>(null);
  const [manual, setManual] = useState('');
  const selected = selection ?? provider.models;
  const available = state.models.providerId === provider.id ? state.models.available : [];
  const hasKey = state.providerKeys.includes(provider.id);
  const visible = [...new Set([...selected, ...available])].toSorted()
    .filter(model => model.toLowerCase().includes(query.toLowerCase()));

  async function saveKey(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      await api.setProviderKey(provider.id, key);
      setKey('');
      await api.refreshModels();
    }, 'API key saved and models fetched.');
  }

  function saveProvider(patch: Partial<ProviderConfig>) {
    return api.updateSettings({ providers: state.settings.providers.map(item => item.id === provider.id ? { ...item, ...patch } : item) });
  }

  return <div className="grid-pair">
    <Card title="Credentials" description="Save a key for this provider and fetch the models available to it.">
      <form className="space-y-3" onSubmit={saveKey}>
        <Field label="API key">
          <input type="password" value={key} onChange={event => setKey(event.target.value)}
            autoComplete="off" placeholder={hasKey ? 'Saved • enter a new key to replace it' : 'Paste your API key'} />
        </Field>
        <div className="cluster">
          <button className="button primary" disabled={busy || !key.trim()}>Save key and fetch models</button>
          {hasKey && <button type="button" className="button danger" disabled={busy}
            onClick={() => void run(() => api.setProviderKey(provider.id, null), 'Saved key removed.')}>Remove saved key</button>}
        </div>
      </form>
      <form className="space-y-3 border-t border-line pt-4" onSubmit={event => {
        event.preventDefault();
        void run(() => saveProvider({ baseUrl: endpoint }), 'Endpoint saved.');
      }}>
        <Field label="API endpoint"><input value={endpoint} onChange={event => setEndpoint(event.target.value)} /></Field>
        <button className="button" disabled={busy || endpoint === provider.baseUrl}>Save endpoint</button>
      </form>
      {(provider.kind === 'ollama' || provider.kind === 'lmstudio') && <p className="muted">Local endpoints can fetch models without a key.</p>}
    </Card>
    <Card title="Model selection" description="Check the models to rotate through. Leave the selection empty to use all fetched models.">
      <div className="cluster">
        <button className="button" disabled={busy} onClick={() => void run(api.refreshModels, 'Models refreshed.')}>Fetch available models</button>
        <span className="tag">{available.length} available · {selected.length} selected</span>
      </div>
      <Field label="Filter models"><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by model ID" /></Field>
      {visible.length > 0 ? <div className="max-h-64 overflow-auto rounded-lg border border-line px-3">
        {visible.map(model => <Toggle key={model} label={model} checked={selected.includes(model)} disabled={busy}
          onChange={checked => setSelection(checked ? [...selected, model] : selected.filter(id => id !== model))} />)}
      </div> : <p className="muted">{query ? 'No models match this filter.' : 'Fetch models or enter a model ID below.'}</p>}
      <form className="cluster" onSubmit={event => {
        event.preventDefault();
        const model = manual.trim();
        if (model && !selected.includes(model)) setSelection([...selected, model]);
        setManual('');
      }}>
        <input aria-label="Model ID" className="flex-1" value={manual} onChange={event => setManual(event.target.value)} placeholder="Model ID" />
        <button className="button" disabled={busy || !manual.trim()}>Add model ID</button>
      </form>
      <div className="cluster">
        <button className="button primary" disabled={busy || selection === null} onClick={() => void run(async () => {
          await saveProvider({ models: selected });
          setSelection(null);
        }, 'Model selection saved.')}>Save model selection</button>
        <button className="button" disabled={busy || !selected.length} onClick={() => setSelection([])}>Clear selection</button>
      </div>
      <div className="border-t border-line pt-4">
        <Toggle label="When the selected models are rate-limited, use other available models" checked={state.settings.fallbackModels}
          disabled={busy} onChange={fallbackModels => void run(() => api.updateSettings({ fallbackModels }), 'Settings saved.')} />
        <p className="muted mt-1">Stand-In always tries your selected models first. With this on, a rate limit on all of them
          switches to another chat model from {provider.name} instead of skipping the reply.</p>
      </div>
    </Card>
  </div>;
}

export function Providers({ state, run, busy }: { state: AppState; run: Run; busy: boolean }) {
  const { providers, activeProviderId } = state.settings;
  const provider = providers.find(item => item.id === activeProviderId);
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [reply, setReply] = useState<{ reply: string; model: string } | null>(null);
  return <div className="space-y-5">
    <Card title="AI provider">
      <div className="grid-pair">
        <Field label="Active provider"><Select value={activeProviderId} disabled={busy}
          values={providers.map(item => [item.id, item.name])} onChange={event => {
            const id = event.target.value;
            void run(async () => {
              await api.updateSettings({ activeProviderId: id });
              const next = providers.find(item => item.id === id);
              if (state.providerKeys.includes(id) || next?.kind === 'ollama' || next?.kind === 'lmstudio') await api.refreshModels();
            });
          }} /></Field>
        <div className="flex items-end"><button className="button" onClick={() => setCustom(!custom)}>{custom ? 'Close form' : 'Add custom provider'}</button></div>
      </div>
      {custom && <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        const id = 'custom-' + Date.now();
        const kind: ProviderKind = 'custom';
        void run(async () => {
          await api.updateSettings({ providers: [...providers, { id, kind, name, baseUrl: url, models: [] }], activeProviderId: id });
          setName(''); setUrl(''); setCustom(false);
        }, 'Provider added.');
      }}>
        <div className="grid-pair">
          <Field label="Provider name"><input required value={name} onChange={event => setName(event.target.value)} /></Field>
          <Field label="Base URL"><input required type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://api.example.com/v1" /></Field>
        </div>
        <button className="button primary" disabled={busy}>Add provider</button>
      </form>}
    </Card>
    {provider && <ProviderEditor key={provider.id} {...{ provider, state, run, busy }} />}
    <Card title="Test reply" description="Preview how the active persona and model respond.">
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        setReply(null);
        void run(async () => setReply(await api.testReply({ text })));
      }}>
        <Field label="Message"><textarea value={text} onChange={event => setText(event.target.value)} /></Field>
        <button className="button" disabled={busy || !text.trim()}>Test reply</button>
      </form>
      {reply && <div className="rounded-lg border border-line bg-canvas p-3"><span className="tag">{reply.model}</span><p className="mt-2 whitespace-pre-wrap">{reply.reply}</p></div>}
    </Card>
  </div>;
}
