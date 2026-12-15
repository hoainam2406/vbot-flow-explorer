export const MA_UI_BRIDGE_CHANNEL = 'vbot-ma-ui-sandbox/v1' as const;

export type SandboxThemeMode = 'light' | 'dark';
export type StageLayout = 'centered' | 'mobile_page' | 'padded_list';

function nowTimeLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function postToHost(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    return;
  }
  const targetOrigin =
    window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : '*';
  window.parent.postMessage(
    {
      channel: MA_UI_BRIDGE_CHANNEL,
      ...payload,
    },
    targetOrigin,
  );
}

export function emitReady(version: string, supportedIds: string[]): void {
  postToHost({
    type: 'MA_UI_READY',
    version,
    supportedIds,
  });
}

export function emitSandboxEvent(
  source: string,
  eventName: string,
  detail?: unknown,
): void {
  postToHost({
    type: 'MA_UI_EVENT',
    timestamp: nowTimeLabel(),
    source,
    eventName,
    detail,
  });
}

export function emitStateSync(
  componentId: string,
  propsPatch: Record<string, unknown>,
): void {
  postToHost({
    type: 'MA_UI_STATE_SYNC',
    componentId,
    propsPatch,
  });
}

export function isAllowedHostEvent(event: MessageEvent): boolean {
  if (!event.origin || event.origin === 'null') return false;
  if (typeof window === 'undefined') return false;
  return event.origin === window.location.origin;
}
