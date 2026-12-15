import { emitSandboxEvent } from '../bridge';

export function postEvent(event: string, payload?: unknown): void {
  emitSandboxEvent('@vbotma/sdk/svelte', 'postEvent', {
    event,
    ...(payload !== undefined ? { payload } : {}),
  });
}
