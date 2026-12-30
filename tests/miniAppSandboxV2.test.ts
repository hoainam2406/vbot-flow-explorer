// tests/miniAppSandboxV2.test.ts
import { describe, expect, it } from 'vitest';
import {
  buildHostPushEvent,
  buildLaunchParamsObject,
  createDefaultHostConfig,
  createInitialHostState,
  executeHostCommand,
  popChildAppFromStack,
  SANDBOX_FAULT_OPTIONS,
  triggerNativeBackButton,
} from '../src/core/miniAppSandboxEngine';

describe('miniAppSandboxEngine v2', () => {
  it('supports vi/en/my launch language and new Dec 2026 fault options', () => {
    const cfg = { ...createDefaultHostConfig('vb-ma-user-status'), language: 'my' as const };
    const lp = buildLaunchParamsObject(cfg);
    expect((lp.vbma_data as Record<string, unknown>).language).toBe('my');

    const faultIds = SANDBOX_FAULT_OPTIONS.map((f) => f.id);
    expect(faultIds).toEqual(
      expect.arrayContaining([
        'token_401_transient_5xx',
        'token_401_session_invalidated',
        'socket_disconnected',
        'hotline_outside_schedule',
      ]),
    );
  });

  it('handles user_state_* commands with raw pass-through, 8KB guard, and idempotent capsule time', () => {
    const cfg = createDefaultHostConfig('vb-ma-user-status');
    let state = createInitialHostState(cfg);

    const statusRes = executeHostCommand('user_state_get_socket_status', {}, cfg, state);
    expect(statusRes.ok).toBe(true);
    expect(statusRes.responsePayload.connected).toBe(true);
    state = statusRes.nextState;

    const sendRes = executeHostCommand(
      'user_state_socket_send',
      { method: 'vbot.state', raw_payload: '{"method":"vbot.state","data":{"state":1}}' },
      cfg,
      state,
    );
    expect(sendRes.ok).toBe(true);
    expect(sendRes.emittedPushEvents[0]?.eventName).toBe('user_state_socket_event');
    state = sendRes.nextState;

    const oversized = executeHostCommand(
      'user_state_socket_send',
      { method: 'vbot.state', raw_payload: 'x'.repeat(9000) },
      cfg,
      state,
    );
    expect(oversized.ok).toBe(false);
    expect(oversized.responsePayload.error_code).toBe('PAYLOAD_TOO_LARGE');

    const resumeAt = new Date('2026-12-25T15:30:00+07:00').getTime();
    const sync1 = executeHostCommand(
      'user_state_sync_display',
      { state: 5, label: 'Họp nội bộ', resumeAt, devices: ['mobile', 'web'] },
      cfg,
      state,
    );
    expect(sync1.ok).toBe(true);
    const preview1 = String(sync1.responsePayload.capsulePreview);
    expect(preview1).toContain('Họp nội bộ');
    expect(preview1.match(/\(\d{2}:\d{2}\)/g)?.length).toBe(1);

    const sync2 = executeHostCommand(
      'user_state_sync_display',
      { state: 5, label: preview1, resumeAt },
      cfg,
      sync1.nextState,
    );
    expect(String(sync2.responsePayload.capsulePreview).match(/\(\d{2}:\d{2}\)/g)?.length).toBe(1);
  });

  it('handles user_contact_get_config, customer_created, and 6 native file transfer commands', () => {
    const cfg = { ...createDefaultHostConfig('vb-ma-crm'), platform: 'android' as const };
    let state = createInitialHostState(cfg);

    const contactCfg = executeHostCommand('user_contact_get_config', {}, cfg, state);
    expect(contactCfg.ok).toBe(true);
    expect(contactCfg.responsePayload.showMembersInContacts).toBe(true);

    const pushedCfg = buildHostPushEvent('contact_config_updated', { showMembersInContacts: false }, cfg, contactCfg.nextState);
    expect(pushedCfg.nextState.contactConfig.showMembersInContacts).toBe(false);
    state = pushedCfg.nextState;

    const callRes = executeHostCommand('make_call', { phone: '0909111222', hotline: '02499998888' }, cfg, state);
    state = callRes.nextState;
    const custRes = executeHostCommand(
      'customer_created',
      { customerId: 501, fullName: 'Trần Văn B', phone: '0909111222' },
      cfg,
      state,
    );
    expect(custRes.ok).toBe(true);
    expect(custRes.nextState.activeCall?.name).toBe('Trần Văn B');
    state = custRes.nextState;

    const pick = executeHostCommand('choose_file', { accept: ['audio/*'] }, cfg, state);
    expect(pick.ok).toBe(true);
    expect(pick.parityAlertNote).toContain('MIME');
    const files = pick.responsePayload.files as Array<{ transferId: string }>;
    const trId = files[0]!.transferId;

    const up = executeHostCommand('upload_file', { transferId: trId, url: 'https://api-dev.vbot.vn/upload' }, cfg, pick.nextState);
    expect(up.ok).toBe(true);
    const dl = executeHostCommand('download_file', { url: 'https://api-dev.vbot.vn/file.pdf', fileName: 'file.pdf' }, cfg, up.nextState);
    expect(dl.ok).toBe(true);
    const dlId = String(dl.responsePayload.transferId);
    expect(executeHostCommand('open_downloaded_file', { transferId: dlId }, cfg, dl.nextState).ok).toBe(true);
    expect(executeHostCommand('share_downloaded_file', { transferId: dlId }, cfg, dl.nextState).ok).toBe(true);
    expect(executeHostCommand('cancel_file_transfer', { transferId: dlId }, cfg, dl.nextState).ok).toBe(true);
  });

  it('implements 3-tier auth recovery faults, outside schedule, and child-app stack', () => {
    const baseCfg = createDefaultHostConfig('vb-ma-crm');
    const s0 = createInitialHostState(baseCfg);

    const transientRes = executeHostCommand(
      'request_module_token',
      { module: 'CRM' },
      { ...baseCfg, fault: 'token_401_transient_5xx' },
      s0,
    );
    expect(transientRes.nextState.sessionLogoutTriggered).toBe(false);
    expect(transientRes.responsePayload.code).toBe('transient_error');

    const withCall = {
      ...s0,
      activeCall: { callId: 'c1', phone: '0909', hotline: '024', state: 'connected' as const },
    };
    const deferred = executeHostCommand(
      'request_module_token',
      { module: 'CRM' },
      { ...baseCfg, fault: 'token_401_session_invalidated' },
      withCall,
    );
    expect(deferred.nextState.deferredSessionExpiredLogout).toBe(true);
    expect(deferred.nextState.sessionLogoutTriggered).toBe(false);

    const outside = executeHostCommand(
      'make_call',
      { phone: '0909111222', hotline: '02499998888' },
      { ...baseCfg, fault: 'hotline_outside_schedule' },
      s0,
    );
    expect(outside.ok).toBe(false);
    expect(outside.responsePayload.reason).toBe('OUTSIDE_CALL_SCHEDULE');

    const open1 = executeHostCommand('open_mini_app', { app_id: 'vb-ma-activity-history' }, baseCfg, s0);
    const open2 = executeHostCommand('open_mini_app', { app_id: 'vb-ma-ticket' }, baseCfg, open1.nextState);
    expect(open2.nextState.childAppStack).toHaveLength(2);
    const back = triggerNativeBackButton(baseCfg, open2.nextState);
    expect(back.eventName).toBe('back_button_pressed');
    const popped = popChildAppFromStack(back.nextState, { updated: true });
    expect(popped.closedApp?.appId).toBe('vb-ma-ticket');
    expect(popped.nextState.openedChildApp?.appId).toBe('vb-ma-activity-history');
    expect(popped.emittedEvent?.eventName).toBe('mini_app_closed');
  });
});
