import { useState } from 'react';
import type { PersonaEditResult, PersonaEditTurn } from '../shared/api.ts';
import type { Persona } from '../shared/types.ts';
import { api } from './client.ts';
import { Card, Field } from './ui.tsx';
import type { Run } from './ui.tsx';

const fields: [keyof Persona, string][] = [
  ['name', 'Name'], ['description', 'Description'], ['voice', 'Voice'], ['ownerName', 'Owner name'],
  ['about', 'Owner context'], ['instructions', 'Agent instructions'], ['styleRules', 'Style rules'],
  ['examples', 'Examples'], ['language', 'Language'], ['replyLength', 'Reply length'],
  ['emoji', 'Emoji use'], ['fallbackLines', 'Fallback replies'],
];

function readable(value: Persona[keyof Persona]) {
  if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? item : item.them + ' → ' + item.you).join('\n');
  return value || '';
}

export function PersonaAssistant({ persona, busy, run, apply }: {
  persona: Persona; busy: boolean; run: Run; apply: (persona: Persona) => void;
}) {
  const [chat, setChat] = useState<PersonaEditTurn[]>([]);
  const [request, setRequest] = useState('');
  const [proposal, setProposal] = useState<{ base: Persona; result: PersonaEditResult } | null>(null);
  const [preview, setPreview] = useState('');
  const [reply, setReply] = useState<{ reply: string; model: string } | null>(null);

  const differences = proposal ? fields.filter(([field]) =>
    readable(proposal.base[field]) !== readable(proposal.result.persona[field])) : [];

  return <aside className="min-w-0 space-y-4 lg:sticky lg:top-7" aria-label="Agent tools">
    <Card title="Modify with AI" description="The active provider and selected models help edit the draft you are working on.">
      {chat.length > 0 && <ol className="max-h-72 space-y-2 overflow-auto" aria-label="Agent editing conversation">
        {chat.map((turn, i) => <li key={i} className={'rounded border border-line p-3 ' + (turn.role === 'user' ? 'bg-panel' : 'bg-raised')}>
          <strong className="text-xs">{turn.role === 'user' ? 'You' : 'AI editor'}</strong>
          <p className="mt-1 whitespace-pre-wrap break-words">{turn.text}</p>
        </li>)}
      </ol>}
      <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        const text = request.trim();
        if (!text) return;
        void run(async () => {
          const result = await api.suggestPersonaEdit({ persona, request: text, history: chat });
          setChat([...chat, { role: 'user', text }, { role: 'assistant', text: result.message }].slice(-12) as PersonaEditTurn[]);
          setProposal({ base: persona, result });
          setRequest('');
        });
      }}>
        <Field label="Describe your changes">
          <textarea value={request} onChange={event => setRequest(event.target.value)} placeholder="Keep replies brief and sound warm but direct." />
        </Field>
        <button className="button primary" disabled={busy || !request.trim()}>Ask AI to modify</button>
      </form>
      {proposal && differences.length > 0 && <div className="space-y-2 rounded border border-line bg-canvas p-3">
        <p className="cluster"><strong>Proposed changes</strong><span className="tag">{proposal.result.model}</span></p>
        <dl>{differences.map(([field, label]) => <div key={field} className="py-1.5">
          <dt className="font-semibold">{label}</dt>
          <dd className="muted whitespace-pre-wrap break-words">{readable(proposal.result.persona[field]) || 'Clear this field'}</dd>
        </div>)}</dl>
        <div className="cluster">
          <button className="button primary" disabled={busy} onClick={() => {
            const edits = Object.fromEntries(differences.map(([field]) => [field, proposal.result.persona[field]]));
            apply({ ...persona, ...edits });
            setProposal(null);
          }}>Apply to draft</button>
          <button className="button" onClick={() => setProposal(null)}>Dismiss</button>
        </div>
      </div>}
    </Card>
    <Card title="Preview agent">
      <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        void run(async () => setReply(await api.testReply({ text: preview, personaDraft: persona })));
      }}>
        <Field label="Sample incoming message"><textarea value={preview} onChange={event => setPreview(event.target.value)} /></Field>
        <button className="button" disabled={busy || !preview.trim()}>Preview reply</button>
      </form>
      {reply && <div className="rounded border border-line bg-canvas p-3">
        <span className="tag">{reply.model}</span><p className="mt-2 whitespace-pre-wrap break-words">{reply.reply}</p>
      </div>}
    </Card>
  </aside>;
}
