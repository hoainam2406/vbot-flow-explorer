// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import RealtimeEventsPanel from '../src/components/RealtimeEventsPanel.vue';
import type { RealtimeEventsRegistryFile } from '../src/data/realtimeEventSchema';

const mockLoadRealtime = vi.fn<() => Promise<RealtimeEventsRegistryFile | null>>();

vi.mock('virtual:realtime-events', () => ({
  defaultRealtimeEventsRegistry: null,
  loadBranchRealtimeEventsRegistry: () => mockLoadRealtime(),
}));

vi.mock('../src/core/downloadHelper', () => ({
  copyTextToClipboard: vi.fn().mockResolvedValue(true),
  downloadTextFile: vi.fn(),
  slugifyFilename: (s: string) => s,
}));

const MOCK_REG: RealtimeEventsRegistryFile = {
  schemaVersion: '1.0',
  branchId: 'Nam-dev',
  scanMeta: {
    mode: 'git_ref',
    scannedAt: '2026-12-29T07:00:00.000Z',
    iosCommit: 'df3082a0',
    androidCommit: '60b63a16',
  },
  entries: [
    {
      id: 'push_key:groupid',
      kind: 'push_key',
      name: 'groupId',
      parityStatus: 'both',
      caseMismatch: true,
      ios: {
        rawNames: ['groupId'],
        count: 2,
        sites: [
          {
            file: 'VBot/AppDelegate/Noti+AppDelegate.swift',
            line: 42,
            snippet: 'let g = userInfo["groupId"]',
          },
        ],
      },
      android: {
        rawNames: ['groupid'],
        count: 1,
        sites: [
          {
            file: 'app/src/main/java/com/vpmedia/vbot/utils/firebase/FirebaseService.kt',
            line: 90,
            snippet: 'data["groupid"]',
          },
        ],
      },
    },
    {
      id: 'socket_event:setup_device_inbound',
      kind: 'socket_event',
      name: 'SETUP_DEVICE_INBOUND',
      parityStatus: 'ios_only',
      ios: {
        rawNames: ['SETUP_DEVICE_INBOUND'],
        count: 1,
        sites: [
          {
            file: 'VBot/Service/WebSocket/VBotSocketManager.swift',
            line: 914,
            snippet: 'payload.eventName == "SETUP_DEVICE_INBOUND"',
          },
        ],
      },
    },
  ],
};

describe('RealtimeEventsPanel', () => {
  it('loads branch snapshot, filters by KPI/kind, shows caseMismatch badge, emits SourcePeek, and copies MD', async () => {
    mockLoadRealtime.mockResolvedValueOnce(MOCK_REG);
    const wrapper = mount(RealtimeEventsPanel, {
      props: { activeBranchId: 'Nam-dev' },
    });
    await new Promise((r) => setTimeout(r, 0));
    await wrapper.vm.$nextTick();

    expect(wrapper.findAll('[data-testid="rt-row"]')).toHaveLength(2);
    expect(wrapper.find('[data-testid="rt-case-mismatch-badge"]').exists()).toBe(true);

    // Filter by ios_only
    await wrapper.find('[data-testid="rt-kpi-ios_only"]').trigger('click');
    expect(wrapper.findAll('[data-testid="rt-row"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('SETUP_DEVICE_INBOUND');

    // Toggle off & filter by kind push_key
    await wrapper.find('[data-testid="rt-kpi-ios_only"]').trigger('click');
    await wrapper.find('[data-testid="rt-kind-push_key"]').trigger('click');
    expect(wrapper.findAll('[data-testid="rt-row"]')).toHaveLength(1);

    // Click row -> open detail -> SourcePeek emit
    await wrapper.find('[data-testid="rt-row"]').trigger('click');
    await wrapper.find('[data-testid="rt-peek-ios-0"]').trigger('click');
    expect(wrapper.emitted('openSourcePeek')?.[0]?.[0]).toMatchObject({
      iosRef: 'VBot/AppDelegate/Noti+AppDelegate.swift',
      iosLine: 42,
    });

    // Copy Markdown
    const dl = await import('../src/core/downloadHelper');
    await wrapper.find('[data-testid="realtime-export-md"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });
});
