import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS, IPC_OPEN_EXTERNAL, IPC_RPC, IPC_STATE_CHANGED } from '../shared/api.ts';
import type { StandInBridge } from '../shared/api.ts';

const methods = Object.fromEntries(API_METHODS.map(method => [
  method, (...args: unknown[]) => ipcRenderer.invoke(IPC_RPC, method, args),
])) as unknown as Pick<StandInBridge, typeof API_METHODS[number]>;

const bridge: StandInBridge = {
  ...methods,
  onStateChanged(listener) {
    const forward = () => listener();
    ipcRenderer.on(IPC_STATE_CHANGED, forward);
    return () => ipcRenderer.off(IPC_STATE_CHANGED, forward);
  },
  openExternal: url => ipcRenderer.invoke(IPC_OPEN_EXTERNAL, url),
};

contextBridge.exposeInMainWorld('standin', bridge);
