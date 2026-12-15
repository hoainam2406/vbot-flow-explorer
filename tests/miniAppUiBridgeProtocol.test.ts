import { describe, expect, it } from 'vitest';
import {
  isAllowedBridgeOrigin,
  isHostToSandboxMessage,
  isSandboxToHostMessage,
  MA_UI_BRIDGE_CHANNEL,
} from '../src/core/miniAppUiBridgeProtocol';

describe('miniAppUiBridgeProtocol', () => {
  it('validates allowed same-origin checks strictly', () => {
    expect(isAllowedBridgeOrigin('http://localhost:5173', 'http://localhost:5173')).toBe(true);
    expect(isAllowedBridgeOrigin('https://evil.example', 'http://localhost:5173')).toBe(false);
    expect(isAllowedBridgeOrigin('null', 'null')).toBe(false);
    expect(isAllowedBridgeOrigin('', 'http://localhost:5173')).toBe(false);
  });

  it('validates Host -> Sandbox messages', () => {
    expect(
      isHostToSandboxMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_SELECT',
        componentId: 'button',
        props: { label: 'Gửi' },
        theme: 'light',
        stageLayout: 'centered',
      }),
    ).toBe(true);

    expect(
      isHostToSandboxMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_UPDATE_PROPS',
        props: { disabled: true },
      }),
    ).toBe(true);

    expect(
      isHostToSandboxMessage({
        channel: 'wrong-channel',
        type: 'MA_UI_SET_THEME',
        theme: 'dark',
      }),
    ).toBe(false);
  });

  it('validates Sandbox -> Host messages', () => {
    expect(
      isSandboxToHostMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_READY',
        version: '1.8.3',
        supportedIds: ['button', 'header'],
      }),
    ).toBe(true);

    expect(
      isSandboxToHostMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_EVENT',
        timestamp: '14:00:00',
        source: 'Header',
        eventName: 'postEvent',
        detail: { event: 'close' },
      }),
    ).toBe(true);

    expect(
      isSandboxToHostMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_STATE_SYNC',
        componentId: 'switch',
        propsPatch: { checked: true },
      }),
    ).toBe(true);

    expect(
      isSandboxToHostMessage({
        channel: MA_UI_BRIDGE_CHANNEL,
        type: 'MA_UI_STATE_SYNC',
        componentId: '',
        propsPatch: {},
      }),
    ).toBe(false);
  });
});
