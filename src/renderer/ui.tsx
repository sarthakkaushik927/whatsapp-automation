import type { ReactNode, SelectHTMLAttributes } from 'react';
import type { AppState } from '../shared/types.ts';

export type Run = (task: () => Promise<unknown>, success?: string) => Promise<boolean>;

export function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="card space-y-4">
    <div><h2>{title}</h2>{description && <p className="muted mt-1">{description}</p>}</div>
    {children}
  </section>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field">{label}{children}</label>;
}

export function Toggle({ label, checked, onChange, disabled }: {
  label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <label className="flex min-h-9 items-center gap-2.5">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />{label}
  </label>;
}

export function Select({ values, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { values: [string, string][] }) {
  return <select {...props}>{values.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
}

const labels: Record<AppState['whatsapp']['status'], string> = {
  disabled: 'Disabled', needs_browser: 'Browser required', starting: 'Connecting', qr: 'Waiting for QR scan',
  authenticated: 'Authenticated', ready: 'Connected', disconnected: 'Disconnected', auth_failure: 'Authentication failed',
  logging_out: 'Logging out', stopped: 'Disconnected', error: 'Connection error',
};

export function Status({ status }: { status: AppState['whatsapp']['status'] }) {
  return <span className="tag inline-flex items-center gap-2">
    <span className={'size-2 rounded-full ' + (status === 'ready' ? 'bg-accent' : 'bg-muted')} aria-hidden="true" />
    {labels[status]}
  </span>;
}

/** In-page tabs. Panels render only the selected tab, so the page stays short. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string; tabs: readonly T[]; value: T; onChange: (tab: T) => void;
}) {
  return <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-line">
    {tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={tab === value} onClick={() => onChange(tab)}
      className={'-mb-px border-b-2 px-3.5 py-2.5 font-medium ' +
        (tab === value ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-copy')}>{tab}</button>)}
  </div>;
}
