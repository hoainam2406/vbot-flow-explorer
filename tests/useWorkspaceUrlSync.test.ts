// @vitest-environment jsdom
import { effectScope, nextTick, ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MiniAppBridgeLaunchContext } from '../src/components/MiniAppBridgeModal.vue';
import type { CodebaseLaunchContext } from '../src/components/CodebaseNavigatorModal.vue';
import type { GovernanceHubTab } from '../src/components/GovernanceHubModal.vue';
import type { SdkDetailSubTab, SdkManagerTab } from '../src/components/SdkManagerModal.vue';
import { createFlowExplorerState } from '../src/composables/useFlowExplorer';
import { useWorkspaceUrlSync } from '../src/composables/useWorkspaceUrlSync';
import { loadSavedExplorerPrefs, saveExplorerPrefs } from '../src/core/explorerPreferences';
import type { MergedFlowDataset } from '../src/data/schema';

const sampleDataset: MergedFlowDataset = {
  app: { name: 'VBot', tagline: 'Test' },
  rootNode: {
    id: 'root',
    label: 'VBot',
    kind: 'module',
    audience: 'all',
    summary: { overview: 'Root' },
  },
  branches: [
    {
      id: 'mod-call',
      label: 'Gọi thoại',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Call overview' },
    },
    {
      id: 'mod-tech',
      label: 'Nội bộ',
      kind: 'module',
      audience: 'tech',
      summary: { overview: 'Tech overview', tech: 'Internal detail' },
    },
  ],
  branchEdges: [
    { id: 'e1', source: 'root', target: 'mod-call' },
    { id: 'e2', source: 'root', target: 'mod-tech' },
  ],
  subtreesByParentId: {
    'mod-call': {
      title: 'Call Subtree',
      layoutHint: 'flow',
      entryNodeIds: ['call-1'],
      nodes: [
        {
          id: 'call-1',
          label: 'Bước gọi 1',
          kind: 'action',
          audience: 'all',
          summary: { overview: 'Step 1' },
        },
        {
          id: 'call-ios',
          label: 'iOS CallKit',
          kind: 'process',
          audience: 'tech',
          platforms: ['ios'],
          summary: { overview: 'iOS only', tech: 'CallKit' },
        },
      ],
      edges: [{ id: 'e-c1', source: 'call-1', target: 'call-ios' }],
    },
  },
};

function createHarness(options: { allowTechMode: boolean; isMiniAppOnlyMode: boolean; branchCount?: number }) {
  const explorer = createFlowExplorerState(sampleDataset, options.allowTechMode);
  const isMiniAppOnlyMode = ref(options.isMiniAppOnlyMode);
  const hydrated = ref(false);
  const miniAppModalOpen = ref(false);
  const miniAppLaunchContext = ref<MiniAppBridgeLaunchContext | null>(null);
  const parityOpen = ref(false);
  const governanceOpen = ref(false);
  const governanceTab = ref<GovernanceHubTab>('dashboard');
  const sdkManagerOpen = ref(false);
  const sdkManagerTab = ref<SdkManagerTab>('catalog');
  const sdkDetailTab = ref<SdkDetailSubTab>('overview');
  const sdkSelectedId = ref('');
  const codebaseNavigatorOpen = ref(false);
  const codebaseLaunchContext = ref<CodebaseLaunchContext | null>(null);

  const openMiniAppBridge = vi.fn((ctx?: MiniAppBridgeLaunchContext) => {
    miniAppLaunchContext.value = ctx ?? null;
    miniAppModalOpen.value = true;
  });
  const openParity = vi.fn(() => {
    parityOpen.value = true;
  });
  const openGovernance = vi.fn((tab?: GovernanceHubTab) => {
    if (tab) governanceTab.value = tab;
    governanceOpen.value = true;
  });
  const openSdkManager = vi.fn((ctx?: { tab?: SdkManagerTab; detailTab?: SdkDetailSubTab; sdkId?: string }) => {
    if (ctx?.tab) sdkManagerTab.value = ctx.tab;
    if (ctx?.detailTab) sdkDetailTab.value = ctx.detailTab;
    if (ctx?.sdkId) sdkSelectedId.value = ctx.sdkId;
    sdkManagerOpen.value = true;
  });
  const openCodebaseNavigator = vi.fn((ctx?: CodebaseLaunchContext) => {
    codebaseLaunchContext.value = ctx ?? { cbView: 'navigator' };
    codebaseNavigatorOpen.value = true;
  });

  const urlSync = useWorkspaceUrlSync({
    allowTechMode: options.allowTechMode,
    explorer,
    isMiniAppOnlyMode,
    hydrated,
    branchCount: options.branchCount ?? 2,
    miniAppModalOpen,
    miniAppLaunchContext,
    parityOpen,
    governanceOpen,
    governanceTab,
    sdkManagerOpen,
    sdkManagerTab,
    sdkDetailTab,
    sdkSelectedId,
    codebaseNavigatorOpen,
    codebaseLaunchContext,
    openMiniAppBridge,
    openParity,
    openGovernance,
    openSdkManager,
    openCodebaseNavigator,
  });

  return {
    explorer,
    isMiniAppOnlyMode,
    hydrated,
    miniAppModalOpen,
    miniAppLaunchContext,
    parityOpen,
    governanceOpen,
    governanceTab,
    sdkManagerOpen,
    sdkManagerTab,
    sdkDetailTab,
    sdkSelectedId,
    codebaseNavigatorOpen,
    codebaseLaunchContext,
    openMiniAppBridge,
    openParity,
    openGovernance,
    openSdkManager,
    openCodebaseNavigator,
    urlSync,
  };
}

describe('useWorkspaceUrlSync', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('public mode (allowTechMode: false) ignores tech deep links, strips known query params, and preserves unrelated ?utm=1', () => {
    window.history.replaceState(
      null,
      '',
      '/?utm=1&mode=tech&platform=ios&view=sdk&sdk=core&node=mod-tech&focus=mod-call',
    );
    const h = createHarness({ allowTechMode: false, isMiniAppOnlyMode: false });

    h.urlSync.applyInitialDeepLink();
    expect(h.hydrated.value).toBe(true);
    expect(h.explorer.audienceMode.value).toBe('overview');
    expect(h.explorer.focusRootId.value).toBe('mod-call');
    // Tech-only node must not be selected in public mode
    expect(h.explorer.selectedNodeId.value).toBeNull();
    expect(h.openSdkManager).not.toHaveBeenCalled();
    expect(h.openMiniAppBridge).not.toHaveBeenCalled();

    h.urlSync.syncStateToUrl();
    expect(window.location.search).toBe('?utm=1');
    expect(window.location.hash).toContain('focus=mod-call');
    expect(window.location.hash).not.toContain('mode=');
    expect(window.location.hash).not.toContain('sdk=');
    expect(window.location.hash).not.toContain('branch=');
  });

  it('internal locked mode (isMiniAppOnlyMode: true) forces Mini App Studio standalone view and strips stale query params', () => {
    window.history.replaceState(
      null,
      '',
      '/?utm=1&view=parity&gtab=qa&bridge=ui-kit&app=vb-ma-2fa-setting&component=btn-primary&node=call-1',
    );
    const h = createHarness({ allowTechMode: true, isMiniAppOnlyMode: true });

    h.urlSync.applyInitialDeepLink();
    expect(h.hydrated.value).toBe(true);
    expect(h.explorer.audienceMode.value).toBe('tech');
    expect(h.explorer.platformMode.value).toBe('compare');
    expect(h.miniAppModalOpen.value).toBe(true);
    expect(h.miniAppLaunchContext.value).toEqual({
      tab: 'ui-kit',
      miniAppId: 'vb-ma-2fa-setting',
      componentId: 'btn-primary',
    });
    expect(h.explorer.selectedNodeId.value).toBeNull();
    expect(h.openParity).not.toHaveBeenCalled();

    h.urlSync.syncStateToUrl();
    expect(window.location.search).toBe('?utm=1');
    expect(window.location.hash).toBe('#/?bridge=ui-kit&app=vb-ma-2fa-setting&component=btn-primary');
  });

  it('internal locked mode falls back to sandbox tab for invalid bridge param', () => {
    window.history.replaceState(null, '', '/?bridge=invalid-tab');
    const h = createHarness({ allowTechMode: true, isMiniAppOnlyMode: true });

    h.urlSync.applyInitialDeepLink();
    expect(h.miniAppLaunchContext.value).toEqual({ tab: 'sandbox' });
    expect(h.miniAppModalOpen.value).toBe(true);

    h.urlSync.syncStateToUrl();
    expect(window.location.hash).toBe('');
  });

  it('internal unlocked mode restores workspace view deep link, focus/node, and syncs URL while keeping ?utm=1', () => {
    window.history.replaceState(
      null,
      '',
      '/?utm=1&mode=tech&platform=ios&focus=mod-call&node=call-ios&view=sdk&tab=releases&detail=compare&sdk=vbot-sip',
    );
    const h = createHarness({ allowTechMode: true, isMiniAppOnlyMode: false, branchCount: 2 });

    h.urlSync.applyInitialDeepLink();
    expect(h.hydrated.value).toBe(true);
    expect(h.explorer.audienceMode.value).toBe('tech');
    expect(h.explorer.platformMode.value).toBe('ios');
    expect(h.explorer.focusRootId.value).toBe('mod-call');
    expect(h.explorer.selectedNodeId.value).toBe('call-ios');
    expect(h.openSdkManager).toHaveBeenCalledWith({
      tab: 'releases',
      detailTab: 'compare',
      sdkId: 'vbot-sip',
    });

    h.urlSync.syncStateToUrl();
    expect(window.location.search).toBe('?utm=1');
    expect(window.location.hash).toContain('view=sdk');
    expect(window.location.hash).toContain('tab=releases');
    expect(window.location.hash).toContain('detail=compare');
    expect(window.location.hash).toContain('sdk=vbot-sip');
    expect(window.location.hash).toContain('platform=ios');
    expect(window.location.hash).toContain('focus=mod-call');
    expect(window.location.hash).toContain('node=call-ios');
  });

  it('internal unlocked mode restores codebase deep link and serializes it accurately', () => {
    window.history.replaceState(
      null,
      '',
      '/?utm=1&view=codebase&cbView=registry&cbTab=files&cbFile=file-1&cbPlaybook=pb-2',
    );
    const h = createHarness({ allowTechMode: true, isMiniAppOnlyMode: false, branchCount: 1 });

    h.urlSync.applyInitialDeepLink();
    expect(h.openCodebaseNavigator).toHaveBeenCalledWith({
      cbView: 'registry',
      cbTab: 'files',
      cbFile: 'file-1',
      cbPlaybook: 'pb-2',
    });

    h.urlSync.syncStateToUrl();
    expect(window.location.search).toBe('?utm=1');
    expect(window.location.hash).toContain('view=codebase');
    expect(window.location.hash).toContain('cbView=registry');
    expect(window.location.hash).toContain('cbTab=files');
    expect(window.location.hash).toContain('cbFile=file-1');
    expect(window.location.hash).toContain('cbPlaybook=pb-2');
    expect(window.location.hash).not.toContain('branch=');
  });

  it('setupUrlSyncWatchers ignores unlock transitions while hydrated is false so saved prefs are not clobbered', async () => {
    saveExplorerPrefs({
      audienceMode: 'overview',
      platformMode: 'ios',
      branchId: 'Nam-dev-SBSI',
    });

    const scope = effectScope();
    const h = createHarness({ allowTechMode: true, isMiniAppOnlyMode: true, branchCount: 2 });
    scope.run(() => {
      h.urlSync.setupUrlSyncWatchers();
    });

    // Simulate unlock flow: pause watcher (hydrated=false), flip locked state & close standalone modal
    h.hydrated.value = false;
    h.miniAppModalOpen.value = false;
    h.isMiniAppOnlyMode.value = false;
    await nextTick();

    // Saved prefs must remain untouched
    expect(loadSavedExplorerPrefs()).toEqual({
      audienceMode: 'overview',
      platformMode: 'ios',
      branchId: 'Nam-dev-SBSI',
    });

    // Now simulate resuming after restoring saved prefs
    h.explorer.setAudienceMode('overview');
    h.explorer.setPlatformMode('ios');
    h.hydrated.value = true;
    h.isMiniAppOnlyMode.value = true;
    await nextTick();
    // Locking while hydrated must NOT overwrite saved admin prefs either
    expect(loadSavedExplorerPrefs()).toEqual({
      audienceMode: 'overview',
      platformMode: 'ios',
      branchId: 'Nam-dev-SBSI',
    });

    scope.stop();
  });
});
