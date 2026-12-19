import { useState } from 'react';
import type { AppState, Persona, Settings } from '../shared/types.ts';
import { api } from './client.ts';
import { Card, Field, Select } from './ui.tsx';
import type { Run } from './ui.tsx';
import { PersonaAssistant } from './persona-assistant.tsx';

const newPersona = (): Persona => ({
  id: 'persona-' + Date.now(), name: 'New agent', description: '', source: 'local', voice: 'assistant',
  ownerName: '', about: '', instructions: '', styleRules: [], examples: [], language: 'match',
  replyLength: 'short', emoji: 'rare', fallbackLines: [],
});

function Editor({ initial, run, busy, close }: { initial: Persona; run: Run; busy: boolean; close: () => void }) {
  const [value, setValue] = useState(initial);
  const edit = (patch: Partial<Persona>) => setValue({ ...value, ...patch });
  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
  <Card title="Agent editor" description="Set the instructions and examples this agent uses when replying.">
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      void run(async () => { await api.savePersona(value); close(); }, 'Persona saved.');
    }}>
      <div className="grid-pair">
      <Field label="Agent name"><input required value={value.name} onChange={event => edit({ name: event.target.value })} /></Field>
        <Field label="Owner name"><input value={value.ownerName} onChange={event => edit({ ownerName: event.target.value })} /></Field>
        <Field label="Description"><input value={value.description} onChange={event => edit({ description: event.target.value })} /></Field>
        <Field label="Voice"><Select value={value.voice} values={[[ 'assistant', 'Speak as the assistant'], ['as-owner', 'Use the owner’s style']]}
          onChange={event => edit({ voice: event.target.value as Persona['voice'] })} /></Field>
        <Field label="Language"><input value={value.language} placeholder="match" onChange={event => edit({ language: event.target.value })} /></Field>
        <Field label="Reply length"><Select value={value.replyLength} values={[[ 'short', 'Short'], ['medium', 'Medium'], ['long', 'Long']]}
          onChange={event => edit({ replyLength: event.target.value as Persona['replyLength'] })} /></Field>
        <Field label="Emoji use"><Select value={value.emoji} values={[[ 'none', 'None'], ['rare', 'Rare'], ['normal', 'Normal']]}
          onChange={event => edit({ emoji: event.target.value as Persona['emoji'] })} /></Field>
      </div>
      <Field label="Agent instructions"><textarea value={value.instructions ?? ''} onChange={event => edit({ instructions: event.target.value })} /></Field>
      <Field label="About the owner"><textarea value={value.about} onChange={event => edit({ about: event.target.value })} /></Field>
      <Field label="Style rules (one per line)"><textarea value={value.styleRules.join('\n')}
        onChange={event => edit({ styleRules: event.target.value.split('\n') })} /></Field>
      <Field label="Fallback replies (one per line)"><textarea value={value.fallbackLines.join('\n')}
        onChange={event => edit({ fallbackLines: event.target.value.split('\n') })} /></Field>
      <h3>Example messages</h3>
      {value.examples.map((example, index) => <fieldset key={index} className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1">Example {index + 1}</legend>
        <div className="grid-pair">
          <Field label="Incoming"><input value={example.them} onChange={event =>
            edit({ examples: value.examples.map((item, i) => i === index ? { ...item, them: event.target.value } : item) })} /></Field>
          <Field label="Reply"><input value={example.you} onChange={event =>
            edit({ examples: value.examples.map((item, i) => i === index ? { ...item, you: event.target.value } : item) })} /></Field>
        </div>
        <button className="button" type="button" onClick={() => edit({ examples: value.examples.filter((_, i) => i !== index) })}>Remove example</button>
      </fieldset>)}
      <div className="cluster">
        <button className="button" type="button" disabled={value.examples.length >= 20}
          onClick={() => edit({ examples: [...value.examples, { them: '', you: '' }] })}>Add example</button>
        <button className="button primary" disabled={busy}>Save agent</button>
        <button className="button" type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  </Card>
  <PersonaAssistant persona={value} {...{ busy, run }} apply={setValue} />
  </div>;
}

export function Personas({ state, busy, run, update }: {
  state: AppState; busy: boolean; run: Run; update: (patch: Partial<Settings>) => void;
}) {
  const [edit, setEdit] = useState<Persona | null>(null);
  return <div className="space-y-5">
    <div className="cluster"><button className="button primary" onClick={() => setEdit(newPersona())}>New agent</button></div>
    {edit && <Editor key={edit.id} initial={edit} {...{ busy, run }} close={() => setEdit(null)} />}
    <div className="grid-pair">{state.personas.map(persona =>
      <Card key={persona.id} title={persona.name} description={persona.description}>
        <div className="cluster">
          {state.settings.activePersonaId === persona.id ? <span className="tag">Active persona</span> :
            <button className="button primary" disabled={busy} onClick={() => update({ activePersonaId: persona.id })}>Set active</button>}
          {persona.source === 'builtin' ?
            <button className="button" onClick={() => setEdit({ ...persona, id: newPersona().id, name: persona.name + ' copy', source: 'local' })}>Create copy</button> :
            <>
              <button className="button" disabled={busy} onClick={() => setEdit(persona)}>Edit agent</button>
              <button className="button danger" disabled={busy} onClick={() => {
                if (window.confirm('Delete this persona?')) void run(() => api.deletePersona(persona.id), 'Persona deleted.');
              }}>Delete persona</button>
            </>}
        </div>
      </Card>)}</div>
  </div>;
}
