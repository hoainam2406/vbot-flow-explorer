// src/core/miniAppUiBridgeProtocol.ts
import type { MiniAppUiStageLayout } from '../data/miniAppUiSchema';

export const MA_UI_BRIDGE_CHANNEL = 'vbot-ma-ui-sandbox/v1' as const;

export type SandboxThemeMode = 'light' | 'dark';

export type HostToSandboxMessage =
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_SELECT';
      componentId: string;
      props: Record<string, unknown>;
      theme: SandboxThemeMode;
      stageLayout: MiniAppUiStageLayout;
    }
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_UPDATE_PROPS';
      props: Record<string, unknown>;
    }
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_SET_THEME';
      theme: SandboxThemeMode;
    }
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_TRIGGER_ACTION';
      action: string;
      payload?: Record<string, unknown>;
    };

export type SandboxToHostMessage =
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_READY';
      version: string;
      supportedIds: string[];
    }
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_EVENT';
      timestamp: string;
      source: string;
      eventName: string;
      detail?: unknown;
    }
  | {
      channel: typeof MA_UI_BRIDGE_CHANNEL;
      type: 'MA_UI_STATE_SYNC';
      componentId: string;
      propsPatch: Record<string, unknown>;
    };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isAllowedBridgeOrigin(
  eventOrigin: string,
  expectedOrigin: string,
): boolean {
  if (!eventOrigin || !expectedOrigin) return false;
  if (eventOrigin === 'null' || expectedOrigin === 'null') return false;
  return eventOrigin === expectedOrigin;
}

export function isHostToSandboxMessage(raw: unknown): raw is HostToSandboxMessage {
  if (!isPlainRecord(raw)) return false;
  if (raw.channel !== MA_UI_BRIDGE_CHANNEL) return false;
  switch (raw.type) {
    case 'MA_UI_SELECT':
      return (
        typeof raw.componentId === 'string' &&
        raw.componentId.length > 0 &&
        isPlainRecord(raw.props) &&
        (raw.theme === 'light' || raw.theme === 'dark') &&
        (raw.stageLayout === 'centered' ||
          raw.stageLayout === 'mobile_page' ||
          raw.stageLayout === 'padded_list')
      );
    case 'MA_UI_UPDATE_PROPS':
      return isPlainRecord(raw.props);
    case 'MA_UI_SET_THEME':
      return raw.theme === 'light' || raw.theme === 'dark';
    case 'MA_UI_TRIGGER_ACTION':
      return (
        typeof raw.action === 'string' &&
        raw.action.length > 0 &&
        (raw.payload === undefined || isPlainRecord(raw.payload))
      );
    default:
      return false;
  }
}

export function isSandboxToHostMessage(raw: unknown): raw is SandboxToHostMessage {
  if (!isPlainRecord(raw)) return false;
  if (raw.channel !== MA_UI_BRIDGE_CHANNEL) return false;
  switch (raw.type) {
    case 'MA_UI_READY':
      return (
        typeof raw.version === 'string' &&
        Array.isArray(raw.supportedIds) &&
        raw.supportedIds.every((id) => typeof id === 'string')
      );
    case 'MA_UI_EVENT':
      return (
        typeof raw.timestamp === 'string' &&
        typeof raw.source === 'string' &&
        typeof raw.eventName === 'string'
      );
    case 'MA_UI_STATE_SYNC':
      return (
        typeof raw.componentId === 'string' &&
        raw.componentId.length > 0 &&
        isPlainRecord(raw.propsPatch)
      );
    default:
      return false;
  }
}
