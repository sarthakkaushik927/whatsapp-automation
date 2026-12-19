import { API_METHODS } from './api.ts';
import type { ApiMethod, StandInApi } from './api.ts';

export function isApiMethod(value: unknown): value is ApiMethod {
  return typeof value === 'string' && API_METHODS.some(method => method === value);
}

export function invoke(api: StandInApi, method: unknown, args: unknown) {
  if (!isApiMethod(method) || !Array.isArray(args) || args.length > 2) throw new Error('Invalid API call.');
  return Reflect.apply(api[method], api, args) as Promise<unknown>;
}
