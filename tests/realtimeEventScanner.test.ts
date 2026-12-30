// tests/realtimeEventScanner.test.ts
import { describe, expect, it } from 'vitest';
import {
  computeRealtimeEventStats,
  exportRealtimeEventsMarkdown,
  scanRealtimeEvents,
} from '../src/core/realtimeEventScanner';
import { validateRealtimeEventsRegistry } from '../src/data/realtimeEventSchema';

describe('realtimeEventScanner & schema', () => {
  it('scans socket events, push payload keys, and miniapp events across iOS and Android with parity and caseMismatch', () => {
    const registry = scanRealtimeEvents({
      branchId: 'Nam-dev',
      mode: 'git_ref',
      scannedAt: '2026-12-29T07:00:00.000Z',
      iosFiles: [
        {
          path: 'VBot/Service/WebSocket/VBotSocketManager.swift',
          content: [
            'func handle(_ eventName: String) {',
            '  if eventName == "LOGIN_OTHER_DEVICE" || eventName == "12" {}',
            '  else if eventName == "SETUP_DEVICE_INBOUND" {}',
            '  else if eventName == "vbot.call.hangup" {}',
            '  // if eventName == "COMMENTED_OUT_EVENT" {}',
            '}',
          ].join('\n'),
        },
        {
          path: 'VBot/AppDelegate/Noti+AppDelegate.swift',
          content: [
            'let g = userInfo["groupId"] as? String',
            'let t = userInfo["token"] as? String // Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig',
            'let iosOnly = userInfo["apns_only_key"] as? String',
          ].join('\n'),
        },
        {
          path: 'VBot/Service/MiniAppService.swift',
          content: 'vc.emitEvent("call_context_updated", data: ctx)',
        },
      ],
      androidFiles: [
        {
          path: 'app/src/main/java/com/vpmedia/vbot/utils/manager/VbTwoFactorSocketHandler.kt',
          content: [
            'const val EVENT_SETUP_2FA = "SETUP_2FA"',
            'fun onSocketEvent(event: String) {',
            '  if (event == "LOGIN_OTHER_DEVICE") {}',
            '  if (event.equals("ANDROID_ONLY_EVT")) {}',
            '}',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/utils/firebase/FirebaseService.kt',
          content: [
            'val g = remoteMessage.data["groupid"]',
            'val t = data["token"]',
            'val fcm = intent.getStringExtra("fcm_call_id")',
          ].join('\n'),
        },
        {
          path: 'app/src/main/java/com/vpmedia/vbot/utils/MiniAppHelper.kt',
          content: 'bridge.emitEvent("call_context_updated", payload)',
        },
      ],
    });

    const validation = validateRealtimeEventsRegistry(registry);
    expect(validation.ok).toBe(true);

    const byKey = new Map(registry.entries.map((e) => [e.id.toLowerCase(), e]));

    // Numeric noise and commented events excluded
    expect(byKey.has('socket_event:12')).toBe(false);
    expect(byKey.has('socket_event:commented_out_event')).toBe(false);

    expect(byKey.get('socket_event:login_other_device')?.parityStatus).toBe('both');
    expect(byKey.get('socket_event:setup_device_inbound')?.parityStatus).toBe('ios_only');
    expect(byKey.get('socket_event:setup_2fa')?.parityStatus).toBe('android_only');
    expect(byKey.get('socket_event:android_only_evt')?.parityStatus).toBe('android_only');
    expect(byKey.get('socket_event:vbot.call.hangup')?.parityStatus).toBe('ios_only');

    // Push keys + caseMismatch detection
    const groupKey = byKey.get('push_key:groupid');
    expect(groupKey?.parityStatus).toBe('both');
    expect(groupKey?.caseMismatch).toBe(true);
    expect(byKey.get('push_key:apns_only_key')?.parityStatus).toBe('ios_only');
    expect(byKey.get('push_key:fcm_call_id')?.parityStatus).toBe('android_only');

    // Secret redaction check on snippet
    const tokenKey = byKey.get('push_key:token');
    expect(tokenKey?.ios?.sites[0].snippet).not.toContain('eyJhbGciOiJIUzI1NiJ9');

    // Mini App emitEvent
    expect(byKey.get('miniapp_event:call_context_updated')?.parityStatus).toBe('both');

    const stats = computeRealtimeEventStats(registry.entries);
    expect(stats.total).toBe(registry.entries.length);
    expect(stats.both).toBe(4);
    expect(stats.caseMismatchCount).toBe(1);

    const md = exportRealtimeEventsMarkdown(registry, registry.entries);
    expect(md).toContain('# Báo cáo Parity Realtime & Push');
    expect(md).toContain('LOGIN_OTHER_DEVICE');
    expect(md).toContain('groupId');
  });
});
