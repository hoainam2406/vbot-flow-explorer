// @vitest-environment jsdom
// tests/devManagementSuite.test.ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildBranchComparisonSummary,
  exportBranchReleaseMarkdown,
} from '../src/core/branchReleaseSummary';
import {
  buildBulkNodeUpdatePatches,
  buildFlatManageableNodes,
} from '../src/core/bulkNodeManager';
import { applyDraftPatchesToDataset } from '../src/core/datasetDraftStore';
import {
  buildDevDashboardSummary,
  exportDevDashboardMarkdown,
} from '../src/core/devDashboardEngine';
import {
  applyDevProfileBackup,
  exportDevProfileBackup,
  getDevProfileCountsSummary,
  parseDevProfileBackupJson,
} from '../src/core/devProfileBackup';
import {
  applySyncedVbotStatuses,
  collectNodeTaskBadges,
  extractSafeVbotTaskIdFromUrl,
  extractVbotTaskKey,
  isSafeHttpUrl,
  loadDevWorkboard,
  saveDevWorkboard,
  updateWorkboardTaskStatus,
  upsertWorkboardTask,
  type DevWorkboardTask,
} from '../src/core/devWorkboardStore';
import { togglePinNode, setNodeDevNote } from '../src/core/devWorkspacePins';
import { saveDevWorkspaceSettings, createDefaultDevSettings } from '../src/core/workspaceSettings';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { MergedFlowDataset } from '../src/data/schema';

const BASE_DATASET: MergedFlowDataset = {
  app: { name: 'VBot', tagline: 'Test', techBranch: 'Nam-dev' },
  rootNode: {
    id: 'vbot-app',
    label: 'Root',
    kind: 'module',
    audience: 'all',
    summary: { overview: 'Root' },
  },
  branches: [
    {
      id: 'br-call',
      label: 'Calling',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'Calling' },
    },
  ],
  branchEdges: [{ id: 'e-root-call', source: 'vbot-app', target: 'br-call' }],
  subtreesByParentId: {
    'br-call': {
      title: 'Calling',
      layoutHint: 'flow',
      entryNodeIds: ['call-survey'],
      nodes: [
        {
          id: 'call-survey',
          label: 'Khảo sát cuộc gọi',
          kind: 'action',
          audience: 'tech',
          summary: { overview: 'Khảo sát' },
          meta: {
            status: 'wip',
            lastVerifiedAt: '2026-08-01',
            workTaskUrl: 'https://work.vpmedia.vn/dashboard/VbM-832',
          },
          techDetail: {
            platformDiffNote: 'iOS có UI xác nhận; Android chưa gắn dialog',
            apisOrEvents: ['POST /api/call/survey'],
            codeRefs: ['VBot-iOS/Call/Survey.swift'],
            parityAssessment: {
              code: 'CALL-01',
              verdict: 'action_needed',
              sameLogic: false,
              sameOutcome: false,
              needsFix: 'yes',
              fixTarget: 'android',
              explanation: 'Android chưa gắn UI',
              recommendation: 'Gắn dialog xác nhận trên Android',
            },
          },
        },
      ],
      edges: [],
    },
  },
};

const NEXT_DATASET: MergedFlowDataset = {
  ...BASE_DATASET,
  app: { ...BASE_DATASET.app, techBranch: 'Nam-dev-SBSI' },
  subtreesByParentId: {
    'br-call': {
      ...BASE_DATASET.subtreesByParentId['br-call']!,
      nodes: [
        {
          ...BASE_DATASET.subtreesByParentId['br-call']!.nodes[0]!,
          meta: {
            status: 'stable',
            lastVerifiedAt: '2026-11-26',
            workTaskUrl: 'https://work.vpmedia.vn/dashboard/VbM-832',
          },
          techDetail: {
            platformDiffNote: 'Đã đồng bộ confirm dialog trên cả 2 nền tảng',
            apisOrEvents: ['POST /api/call/survey', 'WS vbot.state'],
            codeRefs: ['VBot-iOS/Call/Survey.swift', 'VBot-Android/CallSurvey.kt'],
            parityAssessment: {
              code: 'CALL-01',
              verdict: 'synced',
              sameLogic: true,
              sameOutcome: true,
              needsFix: 'no',
              fixTarget: 'none',
              explanation: 'Đã đồng bộ',
              recommendation: 'Giữ nguyên',
            },
          },
        },
        {
          id: 'call-dtmf-log',
          label: 'Ghi log DTMF',
          kind: 'process',
          audience: 'tech',
          summary: { overview: 'Log DTMF' },
        },
      ],
    },
  },
};

describe('Dev Management Suite (v4)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('manages Dev Workboard tasks, extracts VbM-* keys, and builds Canvas task badges', () => {
    expect(extractVbotTaskKey('https://work.vpmedia.vn/task/VbM-832')).toBe('VbM-832');

    const wb1 = upsertWorkboardTask({
      title: 'Fix CALL-01 Android',
      url: 'https://work.vpmedia.vn/task/VbM-901',
      status: 'doing',
      platform: 'android',
      priority: 'high',
      nodeId: 'call-survey',
    });
    expect(wb1.tasks.length).toBe(1);
    expect(wb1.tasks[0]?.key).toBe('VbM-901');

    const wb2 = updateWorkboardTaskStatus(wb1.tasks[0]!.id, 'done');
    expect(loadDevWorkboard().tasks[0]?.status).toBe('done');

    const badges = collectNodeTaskBadges(BASE_DATASET, wb2);
    expect(badges['call-survey']?.label).toBe('VbM-901');
    expect(badges['call-survey']?.status).toBe('done');
  });

  it('builds flat manageable nodes and valid DraftPatches for bulk updates', () => {
    const rows = buildFlatManageableNodes(BASE_DATASET, {
      referenceDate: '2026-11-27',
      personalNotesByNodeId: { 'call-survey': 'Check DTMF' },
    });
    const surveyRow = rows.find((r) => r.node.id === 'call-survey');
    expect(surveyRow?.isStale).toBe(true);
    expect(surveyRow?.taskKey).toBe('VbM-832');
    expect(surveyRow?.personalNote).toBe('Check DTMF');

    const patches = buildBulkNodeUpdatePatches(BASE_DATASET, ['call-survey'], {
      status: 'stable',
      lastVerifiedAt: '2026-11-27',
      owner: 'Hoài Nam',
    });
    expect(patches.length).toBe(1);

    const applied = applyDraftPatchesToDataset(BASE_DATASET, patches);
    expect(applied.errors).toEqual([]);
    const updatedNode = applied.dataset.subtreesByParentId['br-call']?.nodes[0];
    expect(updatedNode?.meta?.status).toBe('stable');
    expect(updatedNode?.meta?.lastVerifiedAt).toBe('2026-11-27');
    expect(updatedNode?.meta?.owner).toBe('Hoài Nam');
    expect(updatedNode?.meta?.workTaskUrl).toBe('https://work.vpmedia.vn/dashboard/VbM-832');
  });

  it('builds Dev Dashboard summary and exports Markdown report', () => {
    togglePinNode('call-survey');
    setNodeDevNote('call-survey', 'Ưu tiên Android');

    const summary = buildDevDashboardSummary(BASE_DATASET, {
      pinnedNodeIds: ['call-survey'],
      devNotesByNodeId: { 'call-survey': 'Ưu tiên Android' },
      referenceDate: '2026-11-27',
    });
    expect(summary.totals.parityActionNeeded).toBe(1);
    expect(summary.totals.wipCount).toBe(1);
    expect(summary.totals.staleCount).toBe(1);
    expect(summary.parityQueues.android.length).toBe(1);
    expect(summary.pinnedSummaries[0]?.note).toBe('Ưu tiên Android');

    const md = exportDevDashboardMarkdown(summary);
    expect(md).toContain('Báo cáo Quản lý Dev VBot');
    expect(md).toContain('CALL-01');
  });

  it('builds Branch Comparison Summary with module matrix, new APIs, parity delta, and Mermaid', () => {
    const summary = buildBranchComparisonSummary(BASE_DATASET, NEXT_DATASET, {
      baseLabel: 'Nam-dev',
      currentLabel: 'Nam-dev-SBSI',
    });
    expect(summary.moduleMatrix[0]?.nodesAdded).toBe(1);
    expect(summary.moduleMatrix[0]?.nodesModified).toBe(1);
    expect(summary.newApis.some((a) => a.includes('vbot.state'))).toBe(true);
    expect(summary.parityDelta.resolvedCodes[0]?.code).toBe('CALL-01');

    const md = exportBranchReleaseMarkdown(summary);
    expect(md).toContain('Nam-dev → Nam-dev-SBSI');
    expect(md).toContain('```mermaid');
  });

  it('exports, validates, and restores Dev Profile Backup in merge and replace modes', () => {
    saveDevWorkspaceSettings({
      ...createDefaultDevSettings(),
      localIosRepoPath: '/Users/dev/VBot-iOS',
    });
    togglePinNode('call-survey');
    upsertWorkboardTask({
      title: 'Task A',
      status: 'todo',
      platform: 'ios',
      priority: 'medium',
    });

    const backup = exportDevProfileBackup();
    const raw = JSON.stringify(backup);
    const parsed = parseDevProfileBackupJson(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    window.localStorage.clear();
    expect(getDevProfileCountsSummary().pinnedCount).toBe(0);

    const res = applyDevProfileBackup(parsed.backup, 'replace');
    expect(res.restoredSections.length).toBeGreaterThanOrEqual(3);
    expect(getDevProfileCountsSummary().pinnedCount).toBe(1);
    expect(getDevProfileCountsSummary().workboardTaskCount).toBe(1);

    // Verify merge preserves existing pin
    togglePinNode('br-call');
    applyDevProfileBackup(parsed.backup, 'merge');
    expect(getDevProfileCountsSummary().pinnedCount).toBe(2);
  });

  it('preserves remoteTaskId, projectId, and lastSyncedAt across workboard save/load round-trip', () => {
    const saved = upsertWorkboardTask({
      title: 'Sync metadata round-trip',
      key: 'API-42',
      url: 'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123-xyz',
      status: 'todo',
      platform: 'both',
      priority: 'high',
      remoteTaskId: 'abc_123-xyz',
      projectId: 'qlxew83kuxowkqydnksuiphl',
      lastSyncedAt: '2026-12-25T06:00:00.000Z',
    });

    saveDevWorkboard(saved);
    const loaded = loadDevWorkboard();
    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0]?.remoteTaskId).toBe('abc_123-xyz');
    expect(loaded.tasks[0]?.projectId).toBe('qlxew83kuxowkqydnksuiphl');
    expect(loaded.tasks[0]?.lastSyncedAt).toBe('2026-12-25T06:00:00.000Z');
  });

  it('extractSafeVbotTaskIdFromUrl extracts valid IDs and rejects malformed or unsafe URLs', () => {
    expect(
      extractSafeVbotTaskIdFromUrl(
        'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123-xyz',
      ),
    ).toBe('abc_123-xyz');
    expect(
      extractSafeVbotTaskIdFromUrl(
        'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123-xyz?foo=1',
      ),
    ).toBe('abc_123-xyz');

    expect(extractSafeVbotTaskIdFromUrl('https://work.vpmedia.vn/task/../etc')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('https://work.vpmedia.vn/task/%2e%2e%2fetc')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('https://work.vpmedia.vn/task/ab')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('https://work.vpmedia.vn/task/has space id')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('https://work.vpmedia.vn/dashboard/VbM-832')).toBeNull();
    expect(
      extractSafeVbotTaskIdFromUrl(
        'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123/comments',
      ),
    ).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('javascript:alert(1)/task/abc_123')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl('')).toBeNull();
    expect(extractSafeVbotTaskIdFromUrl(undefined)).toBeNull();
  });

  it('upsertWorkboardTask preserves optional metadata on partial update and clears only on explicit empty string', () => {
    const created = upsertWorkboardTask({
      id: 'wb-preserve',
      title: 'Original title',
      key: 'API-42',
      url: 'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123-xyz',
      remoteTaskId: 'abc_123-xyz',
      projectId: 'qlxew83kuxowkqydnksuiphl',
      lastSyncedAt: '2026-12-25T06:00:00.000Z',
      nodeId: 'call-survey',
      note: 'Important note',
      status: 'todo',
      platform: 'ios',
      priority: 'high',
    });
    expect(created.tasks).toHaveLength(1);

    // Partial update omits optional fields -> preserve existing values
    const updated = upsertWorkboardTask({
      id: 'wb-preserve',
      title: 'Renamed title',
      status: 'doing',
      platform: 'ios',
      priority: 'high',
    });
    expect(updated.tasks[0]).toMatchObject({
      id: 'wb-preserve',
      title: 'Renamed title',
      key: 'API-42',
      url: 'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/abc_123-xyz',
      remoteTaskId: 'abc_123-xyz',
      projectId: 'qlxew83kuxowkqydnksuiphl',
      lastSyncedAt: '2026-12-25T06:00:00.000Z',
      nodeId: 'call-survey',
      note: 'Important note',
      status: 'doing',
    });

    // Explicit empty string clears that field while keeping others
    const cleared = upsertWorkboardTask({
      id: 'wb-preserve',
      title: 'Renamed title',
      note: '',
      key: '',
      status: 'doing',
      platform: 'ios',
      priority: 'high',
    });
    expect(cleared.tasks[0]?.note).toBeUndefined();
    expect(cleared.tasks[0]?.key).toBeUndefined();
    expect(cleared.tasks[0]?.remoteTaskId).toBe('abc_123-xyz');
  });

  it('isSafeHttpUrl allows http/https and blocks unsafe schemes or malformed URLs', () => {
    expect(isSafeHttpUrl('https://work.vpmedia.vn/task/abc_123')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:5173/task/abc_123')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('ftp://work.vpmedia.vn/file')).toBe(false);
    expect(isSafeHttpUrl('not-a-url')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
    expect(isSafeHttpUrl(undefined)).toBe(false);
  });

  it('applySyncedVbotStatuses matches by remoteTaskId or URL, skips failed items, preserves fields, and is idempotent', () => {
    const initial: DevWorkboardTask[] = [
      {
        id: 'wb-1',
        key: 'VbM-101',
        title: 'Task by remoteTaskId',
        status: 'todo',
        platform: 'ios',
        priority: 'high',
        nodeId: 'call-survey',
        note: 'Keep this note',
        remoteTaskId: 'remote_task_1',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'wb-2',
        key: 'API-202',
        title: 'Task by URL',
        url: 'https://work.vpmedia.vn/dashboard/workspace/ws1/project/p1/task/url_task_2?ref=flow',
        status: 'doing',
        platform: 'android',
        priority: 'medium',
        nodeId: 'br-call',
        note: 'URL note',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'wb-3',
        key: 'VbM-303',
        title: 'Task that failed sync',
        remoteTaskId: 'failed_task_3',
        status: 'doing',
        platform: 'both',
        priority: 'low',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];

    const syncedItems = [
      { id: 'remote_task_1', ok: true, status: 'in-review' },
      { id: 'url_task_2', ok: true, status: 'done' },
      { id: 'failed_task_3', ok: false, status: 'done' },
    ];
    const syncedAt = '2026-12-25T07:00:00.000Z';

    const firstPass = applySyncedVbotStatuses(initial, syncedItems, syncedAt);
    expect(firstPass.updatedCount).toBe(2);
    expect(firstPass.tasks[0]).toMatchObject({
      id: 'wb-1',
      key: 'VbM-101',
      status: 'review',
      platform: 'ios',
      priority: 'high',
      nodeId: 'call-survey',
      note: 'Keep this note',
      remoteTaskId: 'remote_task_1',
      lastSyncedAt: syncedAt,
    });
    expect(firstPass.tasks[1]).toMatchObject({
      id: 'wb-2',
      key: 'API-202',
      status: 'done',
      platform: 'android',
      priority: 'medium',
      nodeId: 'br-call',
      note: 'URL note',
      lastSyncedAt: syncedAt,
    });
    expect(firstPass.tasks[2]).toMatchObject({
      id: 'wb-3',
      status: 'doing',
    });
    expect(firstPass.tasks[2]?.lastSyncedAt).toBeUndefined();

    // Idempotent on second run with same statuses
    const secondPass = applySyncedVbotStatuses(
      firstPass.tasks,
      syncedItems,
      '2026-12-25T08:00:00.000Z',
    );
    expect(secondPass.updatedCount).toBe(0);
    expect(secondPass.tasks).toEqual(firstPass.tasks);
  });

  it('computes mediaCoverage and codebaseCoverage in buildDevDashboardSummary and exports them in Markdown', () => {
    const datasetWithMediaAndRefs: MergedFlowDataset = {
      ...NEXT_DATASET,
      subtreesByParentId: {
        'br-call': {
          ...NEXT_DATASET.subtreesByParentId['br-call']!,
          nodes: [
            {
              ...NEXT_DATASET.subtreesByParentId['br-call']!.nodes[0]!,
              media: [
                {
                  type: 'image',
                  src: '/media/call-survey-ok.png',
                  caption: 'Màn khảo sát',
                },
                {
                  type: 'image',
                  src: '/media/call-survey-missing.png',
                  caption: 'Ảnh chưa chụp',
                },
              ],
            },
            {
              id: 'call-dtmf-log',
              label: 'Ghi log DTMF',
              kind: 'process',
              audience: 'tech',
              summary: { overview: 'Log DTMF' },
              techDetail: {
                codeRefs: ['VBot-iOS/Call/Dtmf.swift', 'VBot-Android/Dtmf.kt'],
              },
            },
          ],
        },
      },
    };

    const registry: CodebaseRegistryFile = {
      schemaVersion: '1.0',
      updatedAt: '2026-12-25',
      layers: [
        {
          id: 'service_api',
          name: 'Service',
          description: 'Service layer',
          order: 1,
          color: 'cyan',
        },
      ],
      files: [
        {
          id: 'ios-survey',
          platform: 'ios',
          path: 'VBot-iOS/Call/Survey.swift',
          layerId: 'service_api',
          domain: 'calling',
          criticality: 'normal',
          responsibility: 'Survey iOS',
          whenToEdit: 'Survey UI',
          symbols: [],
          counterpartFileIds: [],
          dependsOnFileIds: [],
          pitfalls: [],
          relatedNodeIds: ['call-survey'],
          relatedSdkIds: [],
        },
        {
          id: 'and-survey',
          platform: 'android',
          path: 'VBot-Android/CallSurvey.kt',
          layerId: 'service_api',
          domain: 'calling',
          criticality: 'normal',
          responsibility: 'Survey Android',
          whenToEdit: 'Survey UI',
          symbols: [],
          counterpartFileIds: [],
          dependsOnFileIds: [],
          pitfalls: [],
          relatedNodeIds: ['call-survey'],
          relatedSdkIds: [],
        },
        {
          id: 'ios-dtmf',
          platform: 'ios',
          path: 'VBot-iOS/Call/Dtmf.swift',
          layerId: 'service_api',
          domain: 'calling',
          criticality: 'normal',
          responsibility: 'DTMF iOS',
          whenToEdit: 'DTMF',
          symbols: [],
          counterpartFileIds: [],
          dependsOnFileIds: [],
          pitfalls: [],
          relatedNodeIds: ['call-dtmf-log'],
          relatedSdkIds: [],
        },
      ],
      playbooks: [],
    };

    const summary = buildDevDashboardSummary(datasetWithMediaAndRefs, {
      existingMediaPaths: ['media/call-survey-ok.png'],
      codebaseRegistry: registry,
      referenceDate: '2026-11-27',
    });

    expect(summary.mediaCoverage.present).toBe(1);
    expect(summary.mediaCoverage.total).toBe(2);
    expect(summary.mediaCoverage.missing).toBe(1);
    expect(summary.mediaCoverage.percent).toBe(50);
    expect(summary.mediaCoverage.missingItems).toHaveLength(1);
    expect(summary.mediaCoverage.missingItems[0]?.src).toBe('/media/call-survey-missing.png');

    expect(summary.codebaseCoverage).toEqual({
      covered: 3,
      total: 4,
      percent: 75,
      iosCovered: 2,
      iosTotal: 2,
      androidCovered: 1,
      androidTotal: 2,
    });

    const md = exportDevDashboardMarkdown(summary);
    expect(md).toContain('50%');
    expect(md).toContain('1/2');
    expect(md).toContain('75%');
    expect(md).toContain('3/4');
    expect(md).toContain('iOS 2/2');
    expect(md).toContain('Android 1/2');
  });
});
