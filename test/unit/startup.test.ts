import { describe, expect, it } from 'vitest';
import { startupFailure } from '../../src/core/whatsapp.ts';

describe('startupFailure', () => {
  it('explains a slow WhatsApp Web load', () => {
    expect(startupFailure(new Error('Runtime.callFunctionOn timed out. Increase the protocolTimeout'))).toContain('took too long');
  });
  it('explains a session already open in Chrome', () => {
    expect(startupFailure(new Error('The browser is already running for C:\\data\\session'))).toContain('in use by another Chrome window');
  });
  it('explains a missing connection', () => {
    expect(startupFailure(new Error('net::ERR_INTERNET_DISCONNECTED at https://web.whatsapp.com'))).toContain('No connection');
  });
  it('keeps the first line of an unknown error', () => {
    expect(startupFailure(new Error('Something odd\nstack line'))).toBe('WhatsApp could not start: Something odd.');
  });
});
