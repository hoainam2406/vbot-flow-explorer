// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import DevDashboardPanel from '../src/components/DevDashboardPanel.vue';
import ImpactAnalysisModal from '../src/components/ImpactAnalysisModal.vue';
import { FLOW_EXPLORER_KEY } from '../src/composables/useFlowExplorer';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';
import type { MergedFlowDataset } from '../src/data/schema';

vi.mock('../src/core/downloadHelper', () => ({
  copyTextToClipboard: vi.fn().mockResolvedValue(true),
  downloadTextFile: vi.fn(),
  slugifyFilename: (s: string) => s,
}));

function makeDataset(): MergedFlowDataset {
  return {
    app: { name: 'VBot', tagline: 'Test', techBranch: 'Nam-dev' },
    rootNode: {
      id: 'root',
      label: 'VBot',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Root' },
      meta: { status: 'stable', lastVerifiedAt: '2026-12-28' },
    },
    branches: [
      {
        id: 'mod-call',
        label: 'Call',
        kind: 'module',
        audience: 'all',
        summary: { overview: 'Call' },
        meta: { status: 'stable', lastVerifiedAt: '2026-12-28' },
      },
    ],
    branchEdges: [{ id: 'e1', source: 'root', target: 'mod-call' }],
    subtreesByParentId: {
      'mod-call': {
        title: 'Call',
        layoutHint: 'flow',
        entryNodeIds: ['n1'],
        nodes: [
          {
            id: 'n1',
            label: 'Dial',
            kind: 'action',
            audience: 'all',
            summary: { overview: 'Dial' },
            meta: { status: 'stable', lastVerifiedAt: '2026-12-28' },
            techDetail: {
              codeRefs: ['app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt'],
            },
          },
        ],
        edges: [],
        scenarios: [
          {
            id: 'sc1',
            name: 'Gọi đi',
            nodeIds: ['n1'],
            edgeIds: [],
          },
        ],
      },
    },
  };
}

function makeHostApiReg(): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId: 'Nam-dev',
    scanMeta: { mode: 'git_ref', scannedAt: '2026-12-29T05:00:00.000Z' },
    entries: [
      {
        id: 'POST /api/Call/Start',
        method: 'POST',
        path: '/api/Call/Start',
        domain: 'system',
        flowNodeIds: ['n1'],
        android: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/domain/api/CallApiService.kt',
              line: 10,
              symbol: 'startCall',
              serviceName: 'CallApiService',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt',
              line: 40,
              snippet: 'api.startCall()',
            },
          ],
          commentedCallerCount: 0,
        },
      },
    ],
  };
}

function makeExplorer() {
  return {
    dataset: makeDataset(),
    activeBranchId: ref('Nam-dev'),
    platformMode: ref('compare'),
    pinnedNodeIds: ref([]),
    devNotesByNodeId: ref({}),
    workboardTasks: ref([]),
    setAudienceMode: vi.fn(),
    setImpactHighlight: vi.fn(),
    jumpToNode: vi.fn(),
    openScenarioDialog: vi.fn(),
  };
}

describe('Wave 2 UI — ImpactAnalysisModal & DevDashboardPanel', () => {
  it('shows affected Host APIs in PR Impact tab and copies Scoped QA Checklist Markdown', async () => {
    const wrapper = mount(ImpactAnalysisModal, {
      global: {
        provide: { [FLOW_EXPLORER_KEY as symbol]: makeExplorer() },
        stubs: { Teleport: true },
      },
      props: {
        open: true,
        hostApiRegistry: makeHostApiReg(),
      },
    });

    // Switch to PR tab (button containing "PR" text)
    const prTabBtn = wrapper.findAll('button').find((b) => b.text().includes('PR'));
    expect(prTabBtn).toBeDefined();
    await prTabBtn!.trigger('click');

    const textarea = wrapper.find('textarea');
    await textarea.setValue('app/src/main/java/com/vpmedia/vbot/ui/call/NewCallActivity.kt');
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="pr-affected-host-apis-badge"]').text()).toContain('1');
    expect(wrapper.find('[data-testid="pr-affected-host-apis-section"]').text()).toContain(
      'POST /api/Call/Start',
    );

    const dl = await import('../src/core/downloadHelper');
    await wrapper.find('[data-testid="pr-copy-scoped-qa-btn"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });

  it('renders Release Readiness Scorecard in DevDashboardPanel and switches to blocked on removedActive', async () => {
    const wrapper = mount(DevDashboardPanel, {
      global: {
        provide: { [FLOW_EXPLORER_KEY as symbol]: makeExplorer() },
      },
      props: {
        hostApiRegistry: makeHostApiReg(),
        hostApiCleanupDiff: {
          branchId: 'Nam-dev',
          baseScannedAt: '2026-12-29T05:00:00.000Z',
          currentScannedAt: '2026-12-29T07:00:00.000Z',
          scannedPlatforms: { ios: true, android: true },
          baseDeadCount: 1,
          currentDeadCount: 0,
          cleanupProgressPercent: 100,
          cleanedDead: [],
          removedActive: [
            {
              id: 'POST /api/Call/Start',
              platform: 'android',
              domain: 'system',
              reason: 'deleted',
              previousCallerCount: 1,
              previousFiles: ['app/src/main/java/com/vpmedia/vbot/domain/api/CallApiService.kt:10'],
            },
          ],
          added: [],
          statusChanged: [],
        },
      },
    });

    const card = wrapper.find('[data-testid="release-readiness-card"]');
    expect(card.exists()).toBe(true);
    expect(card.text()).toContain('Chặn release');
    expect(card.text()).toContain('Host API Lifecycle');

    const dl = await import('../src/core/downloadHelper');
    await wrapper.find('[data-testid="copy-release-readiness-md"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });
});
