// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import ApiAtlasPanel from '../src/components/ApiAtlasPanel.vue';
import HostApiLifecyclePanel from '../src/components/HostApiLifecyclePanel.vue';
import { FLOW_EXPLORER_KEY } from '../src/composables/useFlowExplorer';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';

const mockLoadBranchHostApiRegistry =
  vi.fn<(branchId: string) => Promise<HostApiRegistryFile | null>>();
const mockSyncVbotWorkTasksApi = vi.fn();

vi.mock('virtual:host-api-registry', () => ({
  defaultHostApiRegistry: null,
  loadBranchHostApiRegistry: (branchId: string) => mockLoadBranchHostApiRegistry(branchId),
}));

vi.mock('../src/core/vbotWorkClient', () => ({
  loadCreatedVbotWorkTasks: () => ({}),
  syncVbotWorkTasksApi: (taskIds: string[]) => mockSyncVbotWorkTasksApi(taskIds),
}));

vi.mock('../src/core/downloadHelper', () => ({
  copyTextToClipboard: vi.fn().mockResolvedValue(true),
  downloadTextFile: vi.fn(),
  slugifyFilename: (raw: string) => raw.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
}));

function makeRegistry(): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId: 'Nam-dev',
    scanMeta: {
      mode: 'git_ref',
      scannedAt: '2026-12-29T05:00:00.000Z',
      iosRef: 'Nam-dev',
      iosCommit: 'ec029919abcdef12',
      androidRef: 'Nam-dev',
      androidCommit: '1234567890abcdef',
      iosFileCount: 100,
      androidFileCount: 200,
    },
    entries: [
      {
        id: 'POST /api/User/ChangeLanguage',
        method: 'POST',
        path: '/api/User/ChangeLanguage',
        domain: 'auth',
        flowNodeIds: ['acc-language-theme'],
        ios: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Config.swift',
              line: 12,
              symbol: 'postChangeLanguage',
              serviceName: 'APIService+Config',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [
            {
              file: 'VBot/Controller/LanguageViewController.swift',
              line: 45,
              snippet: 'APIService.postChangeLanguage(UID: uid)',
            },
          ],
          commentedCallerCount: 0,
        },
        android: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/domain/api/AuthApiService.kt',
              line: 30,
              symbol: 'changeLanguage',
              serviceName: 'AuthApiService',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [],
          commentedCallerCount: 0,
        },
      },
      {
        id: 'GET /api/campaignCall/campaign/getDetail',
        method: 'GET',
        path: '/api/campaignCall/campaign/getDetail',
        domain: 'campaign',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'unused',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+CampaignManage.swift',
              line: 55,
              symbol: 'getDetail',
              serviceName: 'APIService+CampaignManage',
              isCommented: false,
            },
          ],
          callerCount: 0,
          callers: [],
          commentedCallerCount: 1,
          isDeadWrapper: true,
          ambiguousSymbol: true,
        },
        triage: {
          cleanupStage: 'candidate',
          vbotWorkTaskUrl: 'https://work.vpmedia.vn/tasks/VbM-100',
        },
      },
      {
        id: 'GET /api/Shop/getConfigCall',
        method: 'GET',
        path: '/api/Shop/getConfigCall',
        domain: 'shop',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'commented_out',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Config.swift',
              line: 42,
              symbol: 'getConfigCall',
              serviceName: 'APIService+Config',
              isCommented: true,
            },
          ],
          callerCount: 0,
          callers: [],
          commentedCallerCount: 0,
        },
      },
      {
        id: 'GET /api/Legacy/UnsafeUrl',
        method: 'GET',
        path: '/api/Legacy/UnsafeUrl',
        domain: 'system',
        flowNodeIds: [],
        triage: {
          overrideStatus: 'keep_exception',
          cleanupStage: 'none',
          reason: 'compat',
          vbotWorkTaskUrl: 'https://work.vpmedia.vn/tasks/VbM-101',
        },
      },
    ],
  };
}

function makeFakeExplorer() {
  return {
    dataset: {
      app: { id: 'vbot', name: 'VBot', version: '1.0' },
      rootNode: { id: 'root', label: 'Root', kind: 'root', audience: 'all' },
      branches: [],
      branchEdges: [],
      subtreesByParentId: {},
    },
    datasetRef: ref(null),
  };
}

describe('HostApiLifecyclePanel & ApiAtlasPanel', () => {
  it('renders empty state when registry is null', () => {
    const wrapper = mount(HostApiLifecyclePanel, {
      props: {
        registry: null,
        activeBranchId: 'Nam-dev-SBSI',
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
      },
    });
    expect(wrapper.text()).toContain('Chưa có snapshot');
    expect(wrapper.text()).toContain('Nam-dev-SBSI');
  });

  it('renders 5 KPI cards, filters rows, opens drawer, emits SourcePeek line, jumpToNode, triage update & task draft', async () => {
    const reg = makeRegistry();
    const wrapper = mount(HostApiLifecyclePanel, {
      props: {
        registry: reg,
        activeBranchId: 'Nam-dev',
        hasDraft: true,
        hasUnsavedScan: true,
        canUndo: true,
        saving: false,
        scanning: false,
        localDevWritable: false,
        canScan: false,
        canSave: false,
        vbotWorkFallbackUrl: 'https://work.vpmedia.vn',
        reappearedIds: ['GET /api/campaignCall/campaign/getDetail'],
        massVanishWarning: 'Cảnh báo biến mất >30%',
      },
    });

    expect(wrapper.text()).toContain('Kết quả quét mới chưa lưu');
    expect(wrapper.text()).toContain('Cảnh báo biến mất >30%');

    // Scan and Save disabled when canScan/canSave false
    const scanBtn = wrapper.find('[data-testid="host-api-scan-btn"]');
    const saveBtn = wrapper.find('[data-testid="host-api-save-btn"]');
    expect((scanBtn.element as HTMLButtonElement).disabled).toBe(true);
    expect((saveBtn.element as HTMLButtonElement).disabled).toBe(true);

    // Filter by unused KPI card
    await wrapper.find('[data-testid="kpi-unused"]').trigger('click');
    const rows = wrapper.findAll('[data-testid="host-api-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].text()).toContain('/api/campaignCall/campaign/getDetail');
    expect(rows[0].text()).toContain('Dead wrapper?');
    expect(rows[0].text()).toContain('Trùng tên');
    expect(rows[0].text()).toContain('Xuất hiện lại');

    // Select row -> open drawer
    await rows[0].trigger('click');
    expect(wrapper.text()).toContain('APIService+CampaignManage.swift:55');

    // Source peek emits exact iosLine
    await wrapper.find('[data-testid="peek-decl-ios-0"]').trigger('click');
    const peekEvents = wrapper.emitted('openSourcePeek');
    expect(peekEvents?.[0]?.[0]).toMatchObject({
      iosRef: 'VBot/Service/API/Endpoints/APIService+CampaignManage.swift',
      iosLine: 55,
    });

    // Create cleanup task emits host-api itemKey
    await wrapper.find('[data-testid="create-cleanup-task-btn"]').trigger('click');
    const taskEvents = wrapper.emitted('createTaskDraft');
    const firstDraft = taskEvents?.[0]?.[0] as { itemKey: string } | undefined;
    expect(firstDraft?.itemKey).toBe('host-api:GET /api/campaignCall/campaign/getDetail');

    // Triage update works even when localDevWritable === false
    await wrapper.find('[data-testid="triage-override-select"]').setValue('keep_exception');
    await wrapper.find('[data-testid="triage-save-draft-btn"]').trigger('click');
    expect(wrapper.emitted('updateRegistry')?.length).toBeGreaterThanOrEqual(1);

    // Switch back to all, select active row, jump to flow node
    await wrapper.find('[data-testid="kpi-active"]').trigger('click');
    await wrapper.findAll('[data-testid="host-api-row"]')[0].trigger('click');
    await wrapper.find('[data-testid="jump-flow-node-0"]').trigger('click');
    expect(wrapper.emitted('jumpToNode')?.[0]).toEqual(['acc-language-theme']);

    // Undo/Discard emit correctly
    await wrapper.find('[data-testid="host-api-undo-btn"]').trigger('click');
    expect(wrapper.emitted('undoDraft')).toHaveLength(1);
    await wrapper.find('[data-testid="host-api-discard-btn"]').trigger('click');
    expect(wrapper.emitted('discardDraft')).toHaveLength(1);

    // Export buttons
    await wrapper.find('[data-testid="host-api-export-md"]').trigger('click');
    await wrapper.find('[data-testid="host-api-export-csv"]').trigger('click');
    const dl = await import('../src/core/downloadHelper');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
    expect(dl.downloadTextFile).toHaveBeenCalled();
  });

  it('blocks unsafe URLs from rendering as clickable anchors and switches sub-tabs inside ApiAtlasPanel', async () => {
    const unsafeReg = makeRegistry();
    unsafeReg.entries[3].triage!.vbotWorkTaskUrl = 'vscode://file/tmp/evil';

    const panel = mount(HostApiLifecyclePanel, {
      props: {
        registry: unsafeReg,
        activeBranchId: 'Nam-dev',
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
      },
    });
    await panel.find('[data-testid="kpi-keep_exception"]').trigger('click');
    await panel.findAll('[data-testid="host-api-row"]')[0].trigger('click');
    const hrefs = panel.findAll('a').map((a) => a.attributes('href'));
    expect(hrefs.some((h) => h?.startsWith('vscode:'))).toBe(false);

    // ApiAtlasPanel sub-tab switcher
    const atlas = mount(ApiAtlasPanel, {
      global: {
        provide: {
          [FLOW_EXPLORER_KEY as symbol]: makeFakeExplorer(),
        },
      },
      props: {
        hostApiRegistry: makeRegistry(),
        activeBranchId: 'Nam-dev',
      },
    });
    expect(atlas.find('[data-testid="atlas-tab-flow"]').exists()).toBe(true);
    expect(atlas.find('[data-testid="atlas-tab-host-api"]').exists()).toBe(true);
    await atlas.find('[data-testid="atlas-tab-host-api"]').trigger('click');
    expect(atlas.text()).toContain('Host API Lifecycle');
  });

  it('renders per-platform iOS vs Android breakdown bar and filters rows when clicking active overlap pills', async () => {
    const reg = makeRegistry();
    // Add an iOS-only active and Android-only active entry so all overlap pills match distinct rows
    reg.entries.push(
      {
        id: 'GET /api/IosOnly/Active',
        method: 'GET',
        path: '/api/IosOnly/Active',
        domain: 'auth',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Test.swift',
              line: 1,
              symbol: 'iosOnlyFn',
              serviceName: 'APIService+Test',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [{ file: 'VBot/VC.swift', line: 2, snippet: 'iosOnlyFn()' }],
          commentedCallerCount: 0,
        },
      },
      {
        id: 'GET /api/AndroidOnly/Active',
        method: 'GET',
        path: '/api/AndroidOnly/Active',
        domain: 'project',
        flowNodeIds: [],
        android: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'app/src/main/java/com/vpmedia/vbot/domain/api/ProjectApiService.kt',
              line: 10,
              symbol: 'androidOnlyFn',
              serviceName: 'ProjectApiService',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [{ file: 'app/src/main/java/com/vpmedia/vbot/ui/Main.kt', line: 5, snippet: 'androidOnlyFn()' }],
          commentedCallerCount: 0,
        },
      },
    );

    const panel = mount(HostApiLifecyclePanel, {
      props: {
        registry: reg,
        activeBranchId: 'Nam-dev',
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
      },
    });

    // Activate a KPI status filter first to ensure clicking platform pills clears statusFilter
    await panel.find('[data-testid="kpi-commented_out"]').trigger('click');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(1);

    // iOS active: ChangeLanguage + IosOnly/Active (2)
    await panel.find('[data-testid="plat-ios-active"]').trigger('click');
    expect(panel.find('[data-testid="plat-ios-active"]').text()).toContain('2');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(2);

    // Android active: ChangeLanguage + AndroidOnly/Active (2)
    await panel.find('[data-testid="plat-android-active"]').trigger('click');
    expect(panel.find('[data-testid="plat-android-active"]').text()).toContain('2');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(2);

    // Both active: ChangeLanguage (1)
    await panel.find('[data-testid="plat-both-active"]').trigger('click');
    expect(panel.find('[data-testid="plat-both-active"]').text()).toContain('1');
    expect(panel.findAll('[data-testid="host-api-row"]').map((r) => r.text()).join(' ')).toContain(
      '/api/User/ChangeLanguage',
    );

    // iOS only active: IosOnly/Active (1)
    await panel.find('[data-testid="plat-ios-only-active"]').trigger('click');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(1);
    expect(panel.findAll('[data-testid="host-api-row"]')[0].text()).toContain('/api/IosOnly/Active');

    // Android only active: AndroidOnly/Active (1)
    await panel.find('[data-testid="plat-android-only-active"]').trigger('click');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(1);
    expect(panel.findAll('[data-testid="host-api-row"]')[0].text()).toContain('/api/AndroidOnly/Active');

    // Toggle off restores full list
    await panel.find('[data-testid="plat-android-only-active"]').trigger('click');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(6);
  });

  it('supports safety tier pills, Group-by-File mode, bulk triage/task/AI prompt, and Open-in-IDE button', async () => {
    const reg = makeRegistry();
    const panel = mount(HostApiLifecyclePanel, {
      props: {
        registry: reg,
        activeBranchId: 'Nam-dev',
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
      },
    });

    // Safe-now pill filters strictly to safe entries (GET /api/Shop/getConfigCall)
    await panel.find('[data-testid="safety-safe_now"]').trigger('click');
    expect(panel.find('[data-testid="safety-safe_now"]').text()).toContain('1');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(1);
    expect(panel.findAll('[data-testid="host-api-row"]')[0].text()).toContain(
      '/api/Shop/getConfigCall',
    );
    // Toggle off
    await panel.find('[data-testid="safety-safe_now"]').trigger('click');
    expect(panel.findAll('[data-testid="host-api-row"]')).toHaveLength(4);

    // Open detail drawer and verify Open-in-IDE button exists next to Source Peek
    await panel.findAll('[data-testid="host-api-row"]')[0].trigger('click');
    expect(panel.find('[data-testid="ide-decl-ios-0"]').exists()).toBe(true);

    // Switch to Group-by-File mode
    await panel.find('[data-testid="view-mode-file"]').trigger('click');
    const firstFileCheckbox = panel.find('[data-testid="select-file-group-0"]');
    expect(firstFileCheckbox.exists()).toBe(true);
    await firstFileCheckbox.setValue(true);

    // Bulk toolbar appears
    expect(panel.find('[data-testid="bulk-action-bar"]').exists()).toBe(true);
    await panel.find('[data-testid="bulk-mark-candidate"]').trigger('click');
    expect(panel.emitted('updateRegistry')?.length).toBeGreaterThanOrEqual(1);

    await panel.find('[data-testid="bulk-create-task-btn"]').trigger('click');
    const bulkDrafts = panel.emitted('createTaskDraft');
    const draft = bulkDrafts?.[0]?.[0] as { itemKey: string } | undefined;
    expect(draft?.itemKey.startsWith('host-api-bulk:')).toBe(true);

    const dl = await import('../src/core/downloadHelper');
    await panel.find('[data-testid="bulk-copy-ai-prompt-btn"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });

  it('filters unreachable_chain entries, renders detail callout, emits diffWorkingTree, and displays cleanup diff panel with PR Markdown copy', async () => {
    const reg = makeRegistry();
    reg.entries.push({
      id: 'GET /api/Hidden/LegacyScreen',
      method: 'GET',
      path: '/api/Hidden/LegacyScreen',
      domain: 'other',
      flowNodeIds: [],
      android: {
        detectedStatus: 'active',
        declarations: [
          {
            file: 'app/src/main/java/com/vpmedia/vbot/domain/api/LegacyApiService.kt',
            line: 12,
            symbol: 'legacyCall',
            serviceName: 'LegacyApiService',
            isCommented: false,
          },
        ],
        callerCount: 1,
        callers: [
          {
            file: 'app/src/main/java/com/vpmedia/vbot/ui/TwoFactorSettingsViewModel.kt',
            line: 20,
            snippet: 'api.legacyCall()',
          },
        ],
        commentedCallerCount: 0,
        reachability: 'unreachable_chain',
        unreachableReason:
          'Chỉ gọi từ TwoFactorSettingsViewModel.kt — không tìm thấy đường dẫn từ entry point',
      },
    });

    const cleanupDiff = {
      branchId: 'Nam-dev',
      baseScannedAt: '2026-12-29T05:00:00.000Z',
      currentScannedAt: '2026-12-29T09:00:00.000Z',
      scannedPlatforms: { ios: true, android: true },
      baseDeadCount: 10,
      currentDeadCount: 6,
      cleanupProgressPercent: 40,
      cleanedDead: [
        {
          id: 'GET /api/Shop/getConfigCall',
          platform: 'ios' as const,
          domain: 'shop' as const,
          previousStatus: 'commented_out' as const,
          previousFiles: ['VBot/Service/API/Endpoints/APIService+Config.swift:42'],
        },
      ],
      removedActive: [
        {
          id: 'POST /api/User/ChangeLanguage',
          platform: 'ios' as const,
          domain: 'auth' as const,
          reason: 'deleted' as const,
          previousCallerCount: 2,
          previousFiles: ['VBot/Service/API/Endpoints/APIService+Config.swift:12'],
        },
      ],
      added: [],
      statusChanged: [],
    };

    const panel = mount(HostApiLifecyclePanel, {
      props: {
        registry: reg,
        activeBranchId: 'Nam-dev',
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
        cleanupDiff,
        diffing: false,
      },
    });

    // Unreachable filter pill shows (1) and filters to hidden screen entry
    const unreachBtn = panel.find('[data-testid="host-api-filter-unreachable"]');
    expect(unreachBtn.text()).toContain('(1)');
    await unreachBtn.trigger('click');
    const rows = panel.findAll('[data-testid="host-api-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].text()).toContain('Màn hình ẩn');

    // Selecting row renders unreachable reason callout
    await rows[0].trigger('click');
    expect(panel.find('[data-testid="unreachable-reason-callout"]').text()).toContain(
      'TwoFactorSettingsViewModel.kt',
    );

    // Diff button emits diffWorkingTree
    await panel.find('[data-testid="host-api-diff-wt-btn"]').trigger('click');
    expect(panel.emitted('diffWorkingTree')).toHaveLength(1);

    // Diff panel renders progress %, cleaned count, red alert removedActive, and copy PR MD works
    const diffPanel = panel.find('[data-testid="host-api-cleanup-diff-panel"]');
    expect(diffPanel.exists()).toBe(true);
    expect(diffPanel.text()).toContain('40%');
    expect(diffPanel.text()).toContain('POST /api/User/ChangeLanguage');
    expect(diffPanel.text()).toContain('Xóa nhầm Active');

    const dl = await import('../src/core/downloadHelper');
    await panel.find('[data-testid="host-api-diff-copy-md"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });

  it('supports Dead Screen Explorer, cross-branch Host API diff, and live VbM task sync with stale-done alert', async () => {
    const reg = makeRegistry();
    reg.deadScreens = [
      {
        platform: 'android',
        file: 'app/src/main/java/com/vpmedia/vbot/ui/store/StoreFragment.kt',
        primaryType: 'StoreFragment',
        kind: 'fragment',
        lineCount: 587,
        apiIds: ['GET /api/Shop/getConfigCall'],
      },
    ];
    reg.entries[1].triage = {
      cleanupStage: 'candidate',
      vbotWorkTaskUrl: 'https://work.vpmedia.vn/projects/vbm/task/task_abc123',
    };

    const sbsiReg = makeRegistry();
    sbsiReg.branchId = 'Nam-dev-SBSI';
    sbsiReg.entries = [
      {
        ...reg.entries[0],
        ios: { ...reg.entries[0].ios!, detectedStatus: 'unused', callerCount: 0, callers: [] },
      },
    ];
    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(sbsiReg);
    mockSyncVbotWorkTasksApi.mockResolvedValueOnce({
      ok: true,
      results: [
        {
          id: 'task_abc123',
          ok: true,
          key: 'VbM-555',
          status: 'done',
          boardStatus: 'done',
          title: 'Dọn API cũ',
        },
      ],
    });

    const panel = mount(HostApiLifecyclePanel, {
      props: {
        registry: reg,
        activeBranchId: 'Nam-dev',
        availableBranches: [
          { id: 'Nam-dev', label: 'Nam-dev', isDefault: true, updatedAt: '2026-12-29' },
          { id: 'Nam-dev-SBSI', label: 'Nam-dev-SBSI', isDefault: false, updatedAt: '2026-12-29' },
        ],
        hasDraft: false,
        hasUnsavedScan: false,
        canUndo: false,
        saving: false,
        scanning: false,
        localDevWritable: true,
        canScan: true,
        canSave: true,
        reappearedIds: [],
        massVanishWarning: null,
      },
    });

    // #3 Sync live VbM status -> displays Done + stale-done alert
    await panel.find('[data-testid="host-api-sync-vbm-btn"]').trigger('click');
    await Promise.resolve();
    await Promise.resolve();
    await panel.vm.$nextTick();
    expect(mockSyncVbotWorkTasksApi).toHaveBeenCalledWith(['task_abc123']);
    expect(panel.find('[data-testid="host-api-stale-done-badge"]').exists()).toBe(true);
    expect(panel.text()).toContain('VbM-555');

    // #2 Compare branches
    await panel.find('[data-testid="host-api-compare-branch-btn"]').trigger('click');
    await new Promise((r) => setTimeout(r, 0));
    await panel.vm.$nextTick();
    const bPanel = panel.find('[data-testid="host-api-branch-diff-panel"]');
    expect(bPanel.exists()).toBe(true);
    expect(bPanel.text()).toContain('Nam-dev-SBSI');
    expect(bPanel.text()).toContain('rủi ro cao');
    const dl = await import('../src/core/downloadHelper');
    await panel.find('[data-testid="host-api-branch-diff-copy-md"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();

    // #1 Dead Screens mode
    await panel.find('[data-testid="view-mode-dead-screens"]').trigger('click');
    expect(panel.find('[data-testid="dead-screens-view"]').exists()).toBe(true);
    expect(panel.text()).toContain('StoreFragment');
    expect(panel.text()).toContain('587 dòng');
    await panel.find('[data-testid="dead-screen-api-chip"]').trigger('click');
    expect(panel.text()).toContain('/api/Shop/getConfigCall');
    await panel.find('[data-testid="dead-screens-copy-prompt"]').trigger('click');
    expect(dl.copyTextToClipboard).toHaveBeenCalled();
  });
});
