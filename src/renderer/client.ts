import { API_METHODS } from '../shared/api.ts';
import type { StandInApi, StandInBridge } from '../shared/api.ts';

declare global {
  interface Window {
    standin?: StandInBridge;
  }
}

export async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-StandIn-Request': '1' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'The request failed.');
  return data as T;
}

export const bridge = window.standin;
export const api: StandInApi = bridge ?? Object.fromEntries(API_METHODS.map(method => [
  method,
  async (...args: unknown[]) => (await request<{ result: unknown }>('/api/rpc/' + method, args)).result,
])) as unknown as StandInApi;

export function watch(onChange: () => void) {
  if (bridge) return bridge.onStateChanged(onChange);
  const stream = new EventSource('/api/events');
  stream.addEventListener('message', onChange);
  return () => stream.close();
}

export function errorText(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}
