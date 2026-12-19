import { useId, useState } from 'react';
import { numberHint } from './numbers.ts';
import type { AppState, ChatOverride, GroupEntry, NumberEntry, Settings } from '../shared/types.ts';
import { api } from './client.ts';
import { Card, Field, Select, Tabs, Toggle } from './ui.tsx';
import type { Run } from './ui.tsx';

interface RulesProps {
  state: AppState;
  busy: boolean;
  run: Run;
  update: (patch: Partial<Settings>) => void;
}

function NumberList({ title, entries, busy, save }: {
  title: string; entries: NumberEntry[]; busy: boolean; save: (values: NumberEntry[]) => void;
}) {
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const hintId = useId();
  return <Card title={title}>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      const digits = number.replace(/\D/g, '');
      if (!/^\d{7,15}$/.test(digits)) return;
      save([...entries.filter(entry => entry.number !== digits), { number: digits, label }]);
      setNumber(''); setLabel('');
    }}>
      <div className="grid-pair">
        <Field label="Number with country code"><input type="tel" inputMode="tel" required value={number}
          onChange={event => setNumber(event.target.value)} placeholder="e.g. 91 98765 43210" aria-describedby={hintId} /></Field>
        <Field label="Name (optional)"><input value={label} onChange={event => setLabel(event.target.value)} placeholder="e.g. Mom" /></Field>
      </div>
      <p id={hintId} className="text-sm text-muted">{numberHint(number, label)}</p>
      <button className="button" disabled={busy || !/^\d{7,15}$/.test(number.replace(/\D/g, ''))}>Save number</button>
    </form>
    <ul className="divider-list">{entries.map(entry => <li key={entry.number} className="flex items-center justify-between gap-2 py-2">
      <span>{entry.label && <strong className="mr-2">{entry.label}</strong>}+{entry.number}</span>
      <button className="button" disabled={busy} aria-label={'Remove ' + entry.number}
        onClick={() => save(entries.filter(item => item.number !== entry.number))}>Remove</button>
    </li>)}</ul>
  </Card>;
}

function GroupList({ state, busy, run, update }: RulesProps) {
  const [groups, setGroups] = useState<GroupEntry[]>([]);
  const { allowedGroups, groupMode, groupTrigger } = state.settings;
  return <Card title="Group replies" description="Groups are off unless you choose them here.">
    <Field label="Group mode"><Select value={groupMode} disabled={busy} values={[
      ['off', 'Off'], ['selected', 'Selected groups'], ['all', 'All groups'],
    ]} onChange={event => update({ groupMode: event.target.value as Settings['groupMode'] })} /></Field>
    <Field label="Group trigger"><Select value={groupTrigger} disabled={busy} values={[
      ['mention', 'When mentioned'], ['all', 'Any message'],
    ]} onChange={event => update({ groupTrigger: event.target.value as Settings['groupTrigger'] })} /></Field>
    <button className="button" disabled={busy || state.whatsapp.status !== 'ready'}
      onClick={() => void run(async () => setGroups(await api.listGroups()), 'Groups loaded.')}>Load WhatsApp groups</button>
    {(groups.length > 0 || allowedGroups.length > 0) && <div className="max-h-64 overflow-auto">
      {[...new Map([...allowedGroups, ...groups].map(group => [group.id, group])).values()].map(group =>
        <Toggle key={group.id} label={group.name} disabled={busy} checked={allowedGroups.some(item => item.id === group.id)}
          onChange={enabled => update({ allowedGroups: enabled ? [...allowedGroups, group] : allowedGroups.filter(item => item.id !== group.id) })} />)}
    </div>}
  </Card>;
}

const emptyOverride: ChatOverride = { id: '', kind: 'contact', label: '' };

function Overrides({ state, busy, run }: RulesProps) {
  const [value, setValue] = useState(emptyOverride);
  const change = (patch: Partial<ChatOverride>) => setValue({ ...value, ...patch });
  return <Card title="Per-chat rules" description="Give one contact or group its own persona, reply rule, delivery mode or instructions.">
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      const id = value.kind === 'contact' ? value.id.replace(/\D/g, '') : value.id.trim();
      void run(async () => { await api.saveOverride({ ...value, id }); setValue(emptyOverride); }, 'Chat override saved.');
    }}>
      <div className="grid-pair">
        <Field label="Chat type"><Select value={value.kind} values={[['contact', 'Contact'], ['group', 'Group']]}
          onChange={event => change({ kind: event.target.value as ChatOverride['kind'] })} /></Field>
        <Field label={value.kind === 'contact' ? 'Contact number' : 'Group ID'}>
          <input required value={value.id} onChange={event => change({ id: event.target.value })} /></Field>
        <Field label="Chat label"><input value={value.label} onChange={event => change({ label: event.target.value })} /></Field>
        <Field label="Persona"><Select value={value.personaId ?? ''}
          values={[[ '', 'Use active persona'], ...state.personas.map(persona => [persona.id, persona.name] as [string, string])]}
          onChange={event => change({ personaId: event.target.value || undefined })} /></Field>
        <Field label="Reply rule"><Select value={value.reply === undefined ? '' : String(value.reply)}
          values={[[ '', 'Follow global rules'], ['true', 'Always reply'], ['false', 'Never reply']]}
          onChange={event => change({ reply: event.target.value ? event.target.value === 'true' : undefined })} /></Field>
        <Field label="Delivery mode"><Select value={value.sendMode ?? ''} values={[[ '', 'Follow global mode'], ['draft', 'Draft'], ['auto', 'Automatic']]}
          onChange={event => change({ sendMode: (event.target.value || undefined) as Settings['sendMode'] | undefined })} /></Field>
      </div>
      <Field label="Extra instructions"><textarea value={value.extraRules ?? ''} onChange={event => change({ extraRules: event.target.value })} /></Field>
      <button className="button primary" disabled={busy}>Save override</button>
    </form>
    <ul className="divider-list">{state.settings.overrides.map(rule => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span>{rule.label || rule.id}</span><div className="cluster">
        <button className="button" disabled={busy} onClick={() => setValue(rule)}>Edit</button>
        <button className="button danger" disabled={busy} onClick={() => void run(() => api.deleteOverride(rule.id), 'Override removed.')}>Remove</button>
      </div>
    </li>)}</ul>
  </Card>;
}

const ruleTabs = ['Who gets replies', 'Groups', 'Per-chat rules', 'Timing & delivery'] as const;

export function Rules(props: RulesProps) {
  const { state, busy, update } = props;
  const { settings } = state;
  const { quietHours, delay } = settings;
  const [tab, setTab] = useState<typeof ruleTabs[number]>('Who gets replies');
  const listOnly = settings.replyMode === 'allowlist';
  return <div className="space-y-5">
    <Tabs label="Reply rule sections" tabs={ruleTabs} value={tab} onChange={setTab} />
    {tab === 'Who gets replies' && <div className="grid-pair">
      <Card title="Private chats" description="Who gets a reply when they message you directly.">
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="sr-only">Reply to</legend>
          <label className="flex items-start gap-2.5"><input type="radio" name="replyMode" className="mt-1 accent-accent"
            checked={!listOnly} onChange={() => update({ replyMode: 'everyone' })} />
            <span>Everyone<span className="muted block font-normal">Except numbers you block.</span></span></label>
          <label className="flex items-start gap-2.5"><input type="radio" name="replyMode" className="mt-1 accent-accent"
            checked={listOnly} onChange={() => update({ replyMode: 'allowlist' })} />
            <span>Only people on my list<span className="muted block font-normal">Everyone else is ignored.</span></span></label>
        </fieldset>
        <Toggle label="Reply in my self chat" checked={settings.selfChat} disabled={busy} onChange={selfChat => update({ selfChat })} />
        <p className="muted">In your own "Message yourself" chat, Stand-In acts as your assistant.</p>
      </Card>
      {listOnly
        ? <NumberList title="Allowed numbers" entries={settings.allowedNumbers} busy={busy} save={allowedNumbers => update({ allowedNumbers })} />
        : <NumberList title="Blocked numbers" entries={settings.blockedNumbers} busy={busy} save={blockedNumbers => update({ blockedNumbers })} />}
    </div>}
    {tab === 'Groups' && <GroupList {...props} />}
    {tab === 'Per-chat rules' && <Overrides {...props} />}
    {tab === 'Timing & delivery' && <div className="grid-pair">
      <Card title="Delivery" description="Drafts wait for you on the Drafts page. Automatic replies are sent right away.">
        <Field label="Default delivery mode"><Select value={settings.sendMode} disabled={busy}
          values={[[ 'draft', 'Save drafts for approval'], ['auto', 'Send automatically']]}
          onChange={event => update({ sendMode: event.target.value as Settings['sendMode'] })} /></Field>
      </Card>
      <Card title="Reply timing" description="A random wait before each reply, so it feels less instant.">
        <div className="grid-pair">
          <Field label="Minimum delay (seconds)"><input type="number" min={0} max={120} key={'min' + delay.minSeconds}
            defaultValue={delay.minSeconds} disabled={busy} onBlur={event => {
              const minSeconds = event.target.valueAsNumber;
              if (Number.isFinite(minSeconds) && minSeconds !== delay.minSeconds) update({ delay: { ...delay, minSeconds } });
            }} /></Field>
          <Field label="Maximum delay (seconds)"><input type="number" min={delay.minSeconds} max={120} key={'max' + delay.maxSeconds}
            defaultValue={delay.maxSeconds} disabled={busy} onBlur={event => {
              const maxSeconds = event.target.valueAsNumber;
              if (Number.isFinite(maxSeconds) && maxSeconds !== delay.maxSeconds) update({ delay: { ...delay, maxSeconds } });
            }} /></Field>
        </div>
        <Toggle label="Show typing during delay" checked={delay.typing} disabled={busy}
          onChange={typing => update({ delay: { ...delay, typing } })} />
      </Card>
      <Card title="Quiet hours" description="Uses the local time of the device running Stand-In.">
        <Toggle label="Enable quiet hours" checked={quietHours.enabled} disabled={busy}
          onChange={enabled => update({ quietHours: { ...quietHours, enabled } })} />
        <div className="grid-pair">
          <Field label="Start"><input type="time" key={'start' + quietHours.start} defaultValue={quietHours.start} disabled={busy}
            onBlur={event => { if (event.target.value !== quietHours.start) update({ quietHours: { ...quietHours, start: event.target.value } }); }} /></Field>
          <Field label="End"><input type="time" key={'end' + quietHours.end} defaultValue={quietHours.end} disabled={busy}
            onBlur={event => { if (event.target.value !== quietHours.end) update({ quietHours: { ...quietHours, end: event.target.value } }); }} /></Field>
        </div>
        <Field label="While quiet"><Select value={quietHours.action} disabled={busy} values={[[ 'skip', 'Skip replies'], ['draft', 'Queue drafts']]}
          onChange={event => update({ quietHours: { ...quietHours, action: event.target.value as 'draft' | 'skip' } })} /></Field>
      </Card>
    </div>}
  </div>;
}
