import { describe, expect, it } from 'vitest';
import {
  applyBulkHostApiTriage,
  buildBulkHostApiCleanupTaskDraft,
  buildDeadScreensAiCleanupPrompt,
  buildHostApiAiCleanupPrompt,
  buildHostApiCleanupTaskDraft,
  compareHostApiBranches,
  computeHostApiStats,
  diffHostApiRegistries,
  escapeCsvCell,
  exportHostApiBranchDiffMarkdown,
  exportHostApiCsv,
  exportHostApiDiffMarkdown,
  exportHostApiMarkdown,
  filterHostApiEntries,
  groupHostApiEntriesByFile,
  hasPlatformStatusMismatch,
  hasUnreachableActiveChain,
  inferHostApiDomain,
  isHostApiDoneTaskStale,
  mergeHostApiRegistries,
  resolveHostApiDeleteSafety,
  resolveHostApiLifecycleStatus,
  resolveHostApiTaskRef,
} from '../src/core/hostApiEngine';
import type {
  HostApiEntry,
  HostApiPlatformPresence,
  HostApiRegistryFile,
} from '../src/data/hostApiSchema';

function presence(
  detectedStatus: 'active' | 'unused' | 'commented_out',
  overrides?: Partial<HostApiPlatformPresence>,
): HostApiPlatformPresence {
  return {
    detectedStatus,
    declarations: [
      {
        file: 'VBot/Service/API/APIService+Test.swift',
        line: 10,
        symbol: 'testFn',
        serviceName: 'APIService+Test',
        isCommented: detectedStatus === 'commented_out',
      },
    ],
    callerCount: detectedStatus === 'active' ? 1 : 0,
    callers:
      detectedStatus === 'active'
        ? [{ file: 'VBot/TestVC.swift', line: 20, snippet: 'testFn()' }]
        : [],
    commentedCallerCount: 0,
    ...overrides,
  };
}

function makeRegistry(
  entries: HostApiEntry[],
  scannedAt = '2026-12-29T05:00:00.000Z',
): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId: 'Nam-dev',
    scanMeta: {
      mode: 'git_ref',
      scannedAt,
      iosRef: 'Nam-dev',
      androidRef: 'Nam-dev',
    },
    entries,
  };
}

describe('hostApiEngine', () => {
  it('resolves lifecycle status for all override and platform combinations', () => {
    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/a',
        method: 'GET',
        path: '/api/a',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('active'),
        triage: { overrideStatus: 'removed', cleanupStage: 'done' },
      }),
    ).toBe('removed');

    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/b',
        method: 'GET',
        path: '/api/b',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('unused'),
        triage: { overrideStatus: 'keep_exception', cleanupStage: 'none', reason: 'legacy' },
      }),
    ).toBe('keep_exception');

    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/c',
        method: 'GET',
        path: '/api/c',
        domain: 'other',
        flowNodeIds: [],
      }),
    ).toBe('removed');

    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/d',
        method: 'GET',
        path: '/api/d',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('active'),
        android: presence('unused'),
      }),
    ).toBe('active');

    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/e',
        method: 'GET',
        path: '/api/e',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('unused'),
        android: presence('commented_out'),
      }),
    ).toBe('unused');

    expect(
      resolveHostApiLifecycleStatus({
        id: 'GET /api/f',
        method: 'GET',
        path: '/api/f',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('commented_out'),
      }),
    ).toBe('commented_out');
  });

  it('infers domains from paths and service names', () => {
    expect(inferHostApiDomain('/api/User/login')).toBe('auth');
    expect(inferHostApiDomain('/api/two-factor-auth/verify-login')).toBe('auth');
    expect(inferHostApiDomain('/api/project/getAllMember')).toBe('project');
    expect(inferHostApiDomain('/api/Contact/Create')).toBe('contact');
    expect(inferHostApiDomain('/api/Campaign/list')).toBe('campaign');
    expect(inferHostApiDomain('/api/module-crm/Customer/getAllByPhone')).toBe('customer');
    expect(inferHostApiDomain('/api/Hotline/getAllForCallByProject')).toBe('hotline');
    expect(inferHostApiDomain('/api/Shop/getAllConfigCall')).toBe('shop');
    expect(inferHostApiDomain('/api/module-ticket/ticket/create')).toBe('ticket');
    expect(inferHostApiDomain('/api/HistoryMessage/getConversationById')).toBe('chat');
    expect(inferHostApiDomain('/api/config/ConfigApp')).toBe('config');
    expect(inferHostApiDomain('/api/Report/summary')).toBe('report');
    expect(inferHostApiDomain('/api/module-analytics/project/agents/client-info')).toBe(
      'analytics',
    );
    expect(inferHostApiDomain('/api/Extend/AddLogs')).toBe('system');
    expect(inferHostApiDomain('/api/foo/bar')).toBe('other');
  });

  it('merges safely across single-platform scan, preserves triage & casing, and handles vanished/reappeared entries', () => {
    const existing = makeRegistry([
      {
        id: 'POST /api/User/ChangeLanguage',
        method: 'POST',
        path: '/api/User/ChangeLanguage',
        domain: 'auth',
        flowNodeIds: ['n1'],
        ios: presence('active'),
        android: presence('active'),
        triage: { cleanupStage: 'candidate', notes: 'keep note' },
      },
      {
        id: 'GET /api/AndroidOnly/Test',
        method: 'GET',
        path: '/api/AndroidOnly/Test',
        domain: 'other',
        flowNodeIds: [],
        android: presence('active'),
      },
      {
        id: 'GET /api/Vanished/Before',
        method: 'GET',
        path: '/api/Vanished/Before',
        domain: 'other',
        flowNodeIds: [],
        triage: { cleanupStage: 'done', removedAt: '2026-12-20' },
      },
      {
        id: 'GET /api/Manual/Removed',
        method: 'GET',
        path: '/api/Manual/Removed',
        domain: 'other',
        flowNodeIds: [],
        triage: { overrideStatus: 'removed', cleanupStage: 'done' },
      },
    ]);

    const iosOnlyScan = makeRegistry(
      [
        {
          id: 'POST /api/user/changelanguage',
          method: 'POST',
          path: '/api/user/changelanguage',
          domain: 'auth',
          flowNodeIds: ['n2'],
          ios: presence('unused'),
        },
        {
          id: 'GET /api/Vanished/Before',
          method: 'GET',
          path: '/api/Vanished/Before',
          domain: 'other',
          flowNodeIds: [],
          ios: presence('active'),
        },
        {
          id: 'GET /api/Manual/Removed',
          method: 'GET',
          path: '/api/Manual/Removed',
          domain: 'other',
          flowNodeIds: [],
          ios: presence('active'),
        },
      ],
      '2026-12-29T06:00:00.000Z',
    );

    const res = mergeHostApiRegistries(existing, iosOnlyScan, { ios: true, android: false });
    const byId = new Map(res.registry.entries.map((e) => [e.id.toLowerCase(), e]));

    const lang = byId.get('post /api/user/changelanguage')!;
    expect(lang.path).toBe('/api/User/ChangeLanguage');
    expect(lang.ios?.detectedStatus).toBe('unused');
    expect(lang.android?.detectedStatus).toBe('active');
    expect(lang.triage?.notes).toBe('keep note');

    const andOnly = byId.get('get /api/androidonly/test')!;
    expect(andOnly.android?.detectedStatus).toBe('active');
    expect(andOnly.triage?.removedAt).toBeUndefined();

    const reappeared = byId.get('get /api/vanished/before')!;
    expect(reappeared.triage?.removedAt).toBeUndefined();
    expect(res.reappearedIds).toContain('GET /api/Vanished/Before');

    const manualRemoved = byId.get('get /api/manual/removed')!;
    expect(manualRemoved.triage?.overrideStatus).toBe('removed');
    expect(res.reappearedIds).toContain('GET /api/Manual/Removed');
    expect(res.warnings.length).toBeGreaterThan(0);

    // Now scan both platforms with nothing found -> AndroidOnly vanishes & massVanishRatio computed
    const emptyBothScan = makeRegistry([], '2026-12-30T00:00:00.000Z');
    const res2 = mergeHostApiRegistries(existing, emptyBothScan, { ios: true, android: true });
    expect(res2.vanishedIds).toContain('GET /api/AndroidOnly/Test');
    expect(res2.vanishedIds).toContain('POST /api/User/ChangeLanguage');
    expect(res2.existingActiveCount).toBe(2);
    expect(res2.massVanishRatio).toBe(1);
    const vanished = res2.registry.entries.find((e) => e.id === 'GET /api/AndroidOnly/Test')!;
    expect(vanished.ios).toBeUndefined();
    expect(vanished.android).toBeUndefined();
    expect(vanished.triage?.removedAt).toBe('2026-12-30');
  });

  it('handles prototype-like keys safely via Map', () => {
    const existing = makeRegistry([
      {
        id: 'GET /api/__proto__',
        method: 'GET',
        path: '/api/__proto__',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('active'),
      },
    ]);
    const scanned = makeRegistry([
      {
        id: 'GET /api/constructor',
        method: 'GET',
        path: '/api/constructor',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('active'),
      },
    ]);
    const merged = mergeHostApiRegistries(existing, scanned, { ios: true, android: true });
    expect(merged.registry.entries).toHaveLength(2);
    expect(merged.vanishedIds).toEqual(['GET /api/__proto__']);
    expect(merged.addedIds).toEqual(['GET /api/constructor']);
  });

  it('computes stats and applies multi-facet filters accurately', () => {
    const entries: HostApiEntry[] = [
      {
        id: 'GET /api/a',
        method: 'GET',
        path: '/api/a',
        domain: 'auth',
        flowNodeIds: ['n1'],
        ios: presence('active'),
        android: presence('unused'),
      },
      {
        id: 'POST /api/b',
        method: 'POST',
        path: '/api/b',
        domain: 'shop',
        flowNodeIds: [],
        ios: presence('commented_out'),
        triage: { cleanupStage: 'candidate', notes: 'legacy shop' },
      },
      {
        id: 'GET /api/c',
        method: 'GET',
        path: '/api/c',
        domain: 'auth',
        flowNodeIds: [],
        ios: presence('unused'),
        triage: { overrideStatus: 'keep_exception', cleanupStage: 'none', reason: 'compat' },
      },
    ];
    expect(hasPlatformStatusMismatch(entries[0])).toBe(true);
    const stats = computeHostApiStats(entries);
    expect(stats.total).toBe(3);
    expect(stats.byStatus.active).toBe(1);
    expect(stats.byStatus.commented_out).toBe(1);
    expect(stats.byStatus.keep_exception).toBe(1);
    expect(stats.mismatchCount).toBe(3);

    expect(
      filterHostApiEntries(entries, {
        query: 'legacy',
        status: 'all',
        domain: 'shop',
        parity: 'ios_only',
        platformStatus: 'ios_commented',
        cleanupStage: 'candidate',
      }),
    ).toHaveLength(1);

    expect(
      filterHostApiEntries(entries, {
        query: '',
        status: 'all',
        domain: 'all',
        parity: 'mismatch',
        platformStatus: 'android_unused',
        cleanupStage: 'all',
      }),
    ).toHaveLength(1);

    expect(
      filterHostApiEntries(entries, {
        query: '',
        status: 'all',
        domain: 'all',
        parity: 'unmapped_flow',
        platformStatus: 'all',
        cleanupStage: 'all',
      }),
    ).toHaveLength(2);
  });

  it('computes per-platform iOS vs Android breakdown, supports active overlap filters, and exports Markdown table', () => {
    const entries: HostApiEntry[] = [
      {
        id: 'GET /api/shared-active',
        method: 'GET',
        path: '/api/shared-active',
        domain: 'auth',
        flowNodeIds: [],
        ios: presence('active'),
        android: presence('active'),
      },
      {
        id: 'GET /api/ios-only-active',
        method: 'GET',
        path: '/api/ios-only-active',
        domain: 'auth',
        flowNodeIds: [],
        ios: presence('active'),
        android: presence('unused'),
      },
      {
        id: 'GET /api/android-only-active',
        method: 'GET',
        path: '/api/android-only-active',
        domain: 'project',
        flowNodeIds: [],
        android: presence('active'),
      },
      {
        id: 'GET /api/ios-commented',
        method: 'GET',
        path: '/api/ios-commented',
        domain: 'shop',
        flowNodeIds: [],
        ios: presence('commented_out'),
      },
    ];

    const stats = computeHostApiStats(entries);
    expect(stats.byPlatform).toEqual({
      ios: { total: 3, active: 2, unused: 0, commented_out: 1 },
      android: { total: 3, active: 2, unused: 1, commented_out: 0 },
      bothActive: 1,
      iosOnlyActive: 1,
      androidOnlyActive: 1,
    });

    const runFilter = (platformStatus: Parameters<typeof filterHostApiEntries>[1]['platformStatus']) =>
      filterHostApiEntries(entries, {
        query: '',
        status: 'all',
        domain: 'all',
        parity: 'all',
        platformStatus,
        cleanupStage: 'all',
      }).map((e) => e.id);

    expect(runFilter('ios_active')).toEqual(['GET /api/shared-active', 'GET /api/ios-only-active']);
    expect(runFilter('android_active')).toEqual([
      'GET /api/shared-active',
      'GET /api/android-only-active',
    ]);
    expect(runFilter('both_active')).toEqual(['GET /api/shared-active']);
    expect(runFilter('ios_only_active')).toEqual(['GET /api/ios-only-active']);
    expect(runFilter('android_only_active')).toEqual(['GET /api/android-only-active']);

    const md = exportHostApiMarkdown(makeRegistry(entries), entries);
    expect(md).toContain('## Thống kê theo nền tảng (iOS vs Android)');
    expect(md).toContain('| VBot-iOS | 2 | 0 | 1 | 3 |');
    expect(md).toContain('| VBot-Android | 2 | 1 | 0 | 3 |');
  });

  it('classifies delete safety tiers, groups by file, applies bulk triage, and builds bulk task & AI prompt', () => {
    const safeUnused: HostApiEntry = {
      id: 'GET /api/Campaign/Old1',
      method: 'GET',
      path: '/api/Campaign/Old1',
      domain: 'campaign',
      flowNodeIds: [],
      ios: presence('unused', {
        declarations: [
          {
            file: 'VBot/Service/API/Endpoints/APIService+Campaign.swift',
            line: 10,
            symbol: 'oldOne',
            serviceName: 'APIService+Campaign',
            isCommented: false,
          },
        ],
      }),
      android: presence('unused', {
        declarations: [
          {
            file: 'app/src/main/java/com/vpmedia/vbot/domain/api/CampaignApiService.kt',
            line: 20,
            symbol: 'getOldOne',
            serviceName: 'CampaignApiService',
            isCommented: false,
          },
        ],
      }),
    };
    const needsReviewAmbiguous: HostApiEntry = {
      id: 'GET /api/Campaign/Dup',
      method: 'GET',
      path: '/api/Campaign/Dup',
      domain: 'campaign',
      flowNodeIds: [],
      ios: presence('unused', { ambiguousSymbol: true }),
    };
    const needsReviewFlow: HostApiEntry = {
      id: 'GET /api/Campaign/InFlow',
      method: 'GET',
      path: '/api/Campaign/InFlow',
      domain: 'campaign',
      flowNodeIds: ['node-1'],
      ios: presence('unused'),
    };
    const singleGap: HostApiEntry = {
      id: 'POST /api/Campaign/Gap',
      method: 'POST',
      path: '/api/Campaign/Gap',
      domain: 'campaign',
      flowNodeIds: [],
      ios: presence('unused'),
      android: presence('active'),
    };
    const bothActive: HostApiEntry = {
      id: 'GET /api/Auth/Me',
      method: 'GET',
      path: '/api/Auth/Me',
      domain: 'auth',
      flowNodeIds: [],
      ios: presence('active'),
      android: presence('active'),
    };

    expect(resolveHostApiDeleteSafety(safeUnused)).toBe('safe_now');
    expect(resolveHostApiDeleteSafety(needsReviewAmbiguous)).toBe('needs_review');
    expect(resolveHostApiDeleteSafety(needsReviewFlow)).toBe('needs_review');
    expect(resolveHostApiDeleteSafety(singleGap)).toBe('single_platform_gap');
    expect(resolveHostApiDeleteSafety(bothActive)).toBe('not_applicable');

    const all = [safeUnused, needsReviewAmbiguous, needsReviewFlow, singleGap, bothActive];
    const stats = computeHostApiStats(all);
    expect(stats.bySafety).toEqual({
      safe_now: 1,
      single_platform_gap: 1,
      needs_review: 2,
      not_applicable: 1,
    });

    expect(
      filterHostApiEntries(all, {
        query: '',
        status: 'all',
        domain: 'all',
        parity: 'all',
        platformStatus: 'all',
        cleanupStage: 'all',
        safety: 'safe_now',
      }).map((e) => e.id),
    ).toEqual(['GET /api/Campaign/Old1']);

    const groups = groupHostApiEntriesByFile(all);
    expect(groups.length).toBeGreaterThanOrEqual(3);
    const campIos = groups.find(
      (g) => g.file === 'VBot/Service/API/Endpoints/APIService+Campaign.swift',
    );
    expect(campIos?.platform).toBe('ios');
    expect(campIos?.unusedCount).toBe(1);
    expect(campIos?.safeNowCount).toBe(1);

    const reg = makeRegistry(all);
    const updated = applyBulkHostApiTriage(reg, [safeUnused.id, singleGap.id], {
      cleanupStage: 'candidate',
      notes: 'batch',
    });
    expect(
      updated.entries.find((e) => e.id === safeUnused.id)?.triage?.cleanupStage,
    ).toBe('candidate');
    expect(updated.entries.find((e) => e.id === bothActive.id)?.triage).toBeUndefined();

    const bulkTask = buildBulkHostApiCleanupTaskDraft([safeUnused, needsReviewAmbiguous], {
      branchLabel: 'Nam-dev',
    });
    expect(bulkTask.itemKey.startsWith('host-api-bulk:')).toBe(true);
    expect(bulkTask.title).toContain('2');
    expect(bulkTask.description).toContain('APIService+Campaign.swift');
    expect(bulkTask.description).toContain('oldOne');
    expect(bulkTask.description).toContain('CampaignApiService.kt');
    expect(bulkTask.description).toContain('getOldOne');

    const prompt = buildHostApiAiCleanupPrompt([safeUnused, needsReviewAmbiguous], {
      branchLabel: 'Nam-dev',
    });
    expect(prompt).toContain('VBot-iOS');
    expect(prompt).toContain('VBot-Android');
    expect(prompt).toContain('oldOne');
    expect(prompt).toContain('getOldOne');
    expect(prompt).toContain('pnpm run sync:host-apis');
  });

  it('escapes CSV formulas including whitespace/BOM/pipe and exports safe Markdown', () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("\"'=CMD|' /C calc'!A0\"");
    expect(escapeCsvCell('  +1+1')).toBe('"\'  +1+1"');
    expect(escapeCsvCell('\uFEFF-1')).toBe('"\'\uFEFF-1"');
    expect(escapeCsvCell('|calc')).toBe('"\'|calc"');
    expect(escapeCsvCell('\n@SUM(1,2)')).toBe('"\'\n@SUM(1,2)"');
    expect(escapeCsvCell('a,"b"\nc')).toBe('"a,""b""\nc"');

    const entry: HostApiEntry = {
      id: 'GET /api/Shop/old',
      method: 'GET',
      path: '/api/Shop/old',
      domain: 'shop',
      flowNodeIds: [],
      ios: presence('unused', { isDeadWrapper: true, ambiguousSymbol: true }),
      triage: { cleanupStage: 'candidate', reason: '=evil', notes: '<script>x</script> `tick`' },
    };
    const csv = exportHostApiCsv([entry]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"\'=evil"');

    const md = exportHostApiMarkdown(makeRegistry([entry]), [entry]);
    expect(md).not.toContain('<script>');
    expect(md).toContain('&lt;script&gt;');
  });

  it('builds a VBot Work cleanup task draft with host-api itemKey and rich context', () => {
    const entry: HostApiEntry = {
      id: 'GET /api/Shop/getAllConfigCall',
      method: 'GET',
      path: '/api/Shop/getAllConfigCall',
      domain: 'shop',
      flowNodeIds: [],
      ios: presence('commented_out', { isDeadWrapper: true, ambiguousSymbol: true }),
    };
    const draft = buildHostApiCleanupTaskDraft(entry, {
      branchLabel: 'Nam-dev',
      fallbackUrl: 'https://work.vpmedia.vn/custom',
    });
    expect(draft.itemKey).toBe('host-api:GET /api/Shop/getAllConfigCall');
    expect(draft.fallbackUrl).toBe('https://work.vpmedia.vn/custom');
    expect(draft.description).toContain('GET /api/Shop/getAllConfigCall');
    expect(draft.description).toContain('commented_out');
    expect(draft.description).toContain('isDeadWrapper');
    expect(draft.description).toContain('ambiguousSymbol');
  });

  it('handles unreachable active chains in safety tier, stats, filters, task drafts, and AI prompt', () => {
    const unreachableOnly: HostApiEntry = {
      id: 'GET /api/Legacy/HiddenScreen',
      method: 'GET',
      path: '/api/Legacy/HiddenScreen',
      domain: 'other',
      flowNodeIds: [],
      android: presence('active', {
        reachability: 'unreachable_chain',
        unreachableReason:
          'Chỉ gọi từ SetUpHotlineActivity.kt — không tìm thấy đường dẫn từ entry point',
      }),
    };
    const mixedReachability: HostApiEntry = {
      id: 'GET /api/Mixed/Screen',
      method: 'GET',
      path: '/api/Mixed/Screen',
      domain: 'other',
      flowNodeIds: [],
      ios: presence('active', { reachability: 'reachable' }),
      android: presence('active', {
        reachability: 'unreachable_chain',
        unreachableReason: 'Chỉ gọi từ OldAndroid.kt',
      }),
    };
    const normalActive: HostApiEntry = {
      id: 'GET /api/Live/Screen',
      method: 'GET',
      path: '/api/Live/Screen',
      domain: 'other',
      flowNodeIds: [],
      ios: presence('active', { reachability: 'reachable' }),
    };

    expect(hasUnreachableActiveChain(unreachableOnly)).toBe(true);
    expect(hasUnreachableActiveChain(mixedReachability)).toBe(false);
    expect(hasUnreachableActiveChain(normalActive)).toBe(false);
    expect(resolveHostApiDeleteSafety(unreachableOnly)).toBe('needs_review');
    expect(resolveHostApiDeleteSafety(mixedReachability)).toBe('not_applicable');

    const all = [unreachableOnly, mixedReachability, normalActive];
    const stats = computeHostApiStats(all);
    expect(stats.unreachableChainCount).toBe(1);

    expect(
      filterHostApiEntries(all, {
        query: '',
        status: 'all',
        domain: 'all',
        parity: 'all',
        platformStatus: 'all',
        cleanupStage: 'all',
        reachability: 'unreachable_chain',
      }).map((e) => e.id),
    ).toEqual(['GET /api/Legacy/HiddenScreen']);

    const csv = exportHostApiCsv([unreachableOnly]);
    expect(csv).toContain('androidReachability');
    expect(csv).toContain('unreachable_chain');

    const draft = buildHostApiCleanupTaskDraft(unreachableOnly);
    expect(draft.description).toContain('unreachable_chain');
    expect(draft.description).toContain('SetUpHotlineActivity.kt');

    const prompt = buildHostApiAiCleanupPrompt([unreachableOnly]);
    expect(prompt).toContain('unreachable_chain');
    expect(prompt).toContain('SetUpHotlineActivity.kt');
  });

  it('diffs base snapshot against working tree cleanly and exports safe PR Markdown', () => {
    const base = makeRegistry(
      [
        {
          id: 'GET /api/Dead/Cleaned',
          method: 'GET',
          path: '/api/Dead/Cleaned',
          domain: 'campaign',
          flowNodeIds: [],
          ios: presence('unused'),
          android: presence('commented_out'),
        },
        {
          id: 'GET /api/Dead/StillHere',
          method: 'GET',
          path: '/api/Dead/StillHere',
          domain: 'campaign',
          flowNodeIds: [],
          ios: presence('unused'),
        },
        {
          id: 'POST /api/Active/Deleted',
          method: 'POST',
          path: '/api/Active/Deleted',
          domain: 'auth',
          flowNodeIds: [],
          ios: presence('active'),
          android: presence('active'),
        },
        {
          id: 'POST /api/Active/BecameUnused',
          method: 'POST',
          path: '/api/Active/BecameUnused',
          domain: 'auth',
          flowNodeIds: [],
          ios: presence('active'),
        },
        {
          id: 'POST /api/Active/BecameCommented',
          method: 'POST',
          path: '/api/Active/BecameCommented',
          domain: 'auth',
          flowNodeIds: [],
          ios: presence('active'),
        },
        {
          id: 'GET /api/Unused/Promoted',
          method: 'GET',
          path: '/api/Unused/Promoted',
          domain: 'shop',
          flowNodeIds: [],
          ios: presence('unused'),
        },
      ],
      '2026-12-29T05:00:00.000Z',
    );

    const current = makeRegistry(
      [
        {
          id: 'GET /api/Dead/StillHere',
          method: 'GET',
          path: '/api/Dead/StillHere',
          domain: 'campaign',
          flowNodeIds: [],
          ios: presence('unused'),
        },
        {
          id: 'POST /api/Active/BecameUnused',
          method: 'POST',
          path: '/api/Active/BecameUnused',
          domain: 'auth',
          flowNodeIds: [],
          ios: presence('unused'),
        },
        {
          id: 'POST /api/Active/BecameCommented',
          method: 'POST',
          path: '/api/Active/BecameCommented',
          domain: 'auth',
          flowNodeIds: [],
          ios: presence('commented_out'),
        },
        {
          id: 'GET /api/Unused/Promoted',
          method: 'GET',
          path: '/api/Unused/Promoted',
          domain: 'shop',
          flowNodeIds: [],
          ios: presence('active'),
        },
        {
          id: 'GET /api/New/Endpoint',
          method: 'GET',
          path: '/api/New/Endpoint',
          domain: 'other',
          flowNodeIds: [],
          ios: presence('active'),
        },
      ],
      '2026-12-29T08:00:00.000Z',
    );

    // Partial scan (iOS only) must NOT flag Android endpoints as deleted or cleaned
    const iosOnlyDiff = diffHostApiRegistries(base, current, { ios: true, android: false });
    expect(iosOnlyDiff.cleanedDead.map((c) => `${c.platform}:${c.id}`)).toEqual([
      'ios:GET /api/Dead/Cleaned',
    ]);
    expect(iosOnlyDiff.removedActive).toEqual([
      expect.objectContaining({
        id: 'POST /api/Active/BecameCommented',
        platform: 'ios',
        reason: 'became_commented_out',
      }),
      expect.objectContaining({
        id: 'POST /api/Active/BecameUnused',
        platform: 'ios',
        reason: 'became_unused',
      }),
      expect.objectContaining({
        id: 'POST /api/Active/Deleted',
        platform: 'ios',
        reason: 'deleted',
      }),
    ]);
    expect(iosOnlyDiff.added.map((a) => a.id)).toEqual(['GET /api/New/Endpoint']);
    expect(iosOnlyDiff.statusChanged).toEqual([
      expect.objectContaining({
        id: 'GET /api/Unused/Promoted',
        platform: 'ios',
        fromStatus: 'unused',
        toStatus: 'active',
      }),
    ]);
    // Base dead on iOS: Dead/Cleaned, Dead/StillHere, Unused/Promoted = 3; cleaned = 1 -> 33%
    expect(iosOnlyDiff.baseDeadCount).toBe(3);
    expect(iosOnlyDiff.cleanupProgressPercent).toBe(33);

    // When base has zero dead slots, progress should be 100%
    const emptyBaseDiff = diffHostApiRegistries(makeRegistry([]), makeRegistry([]), {
      ios: true,
      android: true,
    });
    expect(emptyBaseDiff.cleanupProgressPercent).toBe(100);

    const md = exportHostApiDiffMarkdown(iosOnlyDiff);
    expect(md).toContain('POST /api/Active/Deleted');
    expect(md).toContain('GET /api/Dead/Cleaned');
    expect(md).toContain('33%');
  });

  it('merges deadScreens per platform, builds Dead Screen AI prompt, compares branches, and checks live VbM task staleness', () => {
    const existing = makeRegistry([]);
    existing.deadScreens = [
      {
        platform: 'ios',
        file: 'VBot/OldVC.swift',
        primaryType: 'OldVC',
        kind: 'view_controller',
        lineCount: 120,
        apiIds: ['GET /api/Old/1'],
      },
      {
        platform: 'android',
        file: 'app/src/main/java/OldActivity.kt',
        primaryType: 'OldActivity',
        kind: 'activity',
        lineCount: 250,
        apiIds: [],
      },
    ];
    const scannedAndroidOnly = makeRegistry([]);
    scannedAndroidOnly.deadScreens = [
      {
        platform: 'android',
        file: 'app/src/main/java/NewDeadFragment.kt',
        primaryType: 'NewDeadFragment',
        kind: 'fragment',
        lineCount: 300,
        apiIds: ['GET /api/NewDead/1'],
      },
    ];
    const merged = mergeHostApiRegistries(existing, scannedAndroidOnly, {
      ios: false,
      android: true,
    });
    expect(merged.registry.deadScreens?.map((d) => d.file)).toEqual([
      'app/src/main/java/NewDeadFragment.kt',
      'VBot/OldVC.swift',
    ]);

    const prompt = buildDeadScreensAiCleanupPrompt(merged.registry.deadScreens ?? [], {
      branchLabel: 'Nam-dev',
    });
    expect(prompt).toContain('NewDeadFragment.kt');
    expect(prompt).toContain('OldVC.swift');
    expect(prompt).toContain('GET /api/NewDead/1');
    expect(prompt).toContain('VBot-iOS');
    expect(prompt).toContain('VBot-Android');

    // Cross-branch comparison
    const baseBranch = makeRegistry([
      {
        id: 'GET /api/Only/Base',
        method: 'GET',
        path: '/api/Only/Base',
        domain: 'other',
        flowNodeIds: [],
        ios: presence('active'),
      },
      {
        id: 'POST /api/Drift/High',
        method: 'POST',
        path: '/api/Drift/High',
        domain: 'auth',
        flowNodeIds: [],
        ios: presence('active'),
        android: presence('active'),
      },
    ]);
    baseBranch.branchId = 'Nam-dev';
    const targetBranch = makeRegistry([
      {
        id: 'GET /api/Only/Target',
        method: 'GET',
        path: '/api/Only/Target',
        domain: 'shop',
        flowNodeIds: [],
        android: presence('unused'),
      },
      {
        id: 'POST /api/Drift/High',
        method: 'POST',
        path: '/api/Drift/High',
        domain: 'auth',
        flowNodeIds: [],
        ios: presence('unused'),
        android: presence('active'),
      },
    ]);
    targetBranch.branchId = 'Nam-dev-SBSI';

    const branchDiff = compareHostApiBranches(baseBranch, targetBranch);
    expect(branchDiff.onlyInBase.map((x) => x.id)).toEqual(['GET /api/Only/Base']);
    expect(branchDiff.onlyInTarget.map((x) => x.id)).toEqual(['GET /api/Only/Target']);
    expect(branchDiff.statusDrift).toEqual([
      {
        id: 'POST /api/Drift/High',
        domain: 'auth',
        platform: 'ios',
        baseStatus: 'active',
        targetStatus: 'unused',
        isHighRisk: true,
      },
    ]);
    expect(branchDiff.highRiskCount).toBe(1);

    const bMd = exportHostApiBranchDiffMarkdown(branchDiff);
    expect(bMd).toContain('Nam-dev');
    expect(bMd).toContain('Nam-dev-SBSI');
    expect(bMd).toContain('POST /api/Drift/High');

    // Live VbM task ref & stale-done alert
    const withUrl: HostApiEntry = {
      id: 'GET /api/Shop/Legacy',
      method: 'GET',
      path: '/api/Shop/Legacy',
      domain: 'shop',
      flowNodeIds: [],
      ios: presence('unused'),
      triage: {
        cleanupStage: 'candidate',
        vbotWorkTaskUrl: 'https://work.vpmedia.vn/projects/vbm/task/task_12345',
      },
    };
    const refFromUrl = resolveHostApiTaskRef(withUrl);
    expect(refFromUrl.taskId).toBe('task_12345');

    const withFallback: HostApiEntry = {
      id: 'GET /api/Shop/Fallback',
      method: 'GET',
      path: '/api/Shop/Fallback',
      domain: 'shop',
      flowNodeIds: [],
      ios: presence('unused'),
    };
    const refFromMap = resolveHostApiTaskRef(withFallback, {
      'host-api:GET /api/Shop/Fallback': {
        id: 'task_99999',
        key: 'VbM-999',
        url: 'https://work.vpmedia.vn/task/task_99999',
      },
    });
    expect(refFromMap).toEqual({
      taskId: 'task_99999',
      key: 'VbM-999',
      url: 'https://work.vpmedia.vn/task/task_99999',
    });

    expect(
      isHostApiDoneTaskStale(withUrl, { taskId: 'task_12345', boardStatus: 'done', status: 'done' }),
    ).toBe(true);
    expect(
      isHostApiDoneTaskStale(withUrl, { taskId: 'task_12345', boardStatus: 'doing', status: 'in-progress' }),
    ).toBe(false);
    expect(
      isHostApiDoneTaskStale(
        {
          ...withUrl,
          triage: { ...withUrl.triage!, overrideStatus: 'removed' },
        },
        { taskId: 'task_12345', boardStatus: 'done', status: 'done' },
      ),
    ).toBe(false);
    expect(
      isHostApiDoneTaskStale(
        {
          ...withUrl,
          triage: { ...withUrl.triage!, overrideStatus: 'keep_exception' },
        },
        { taskId: 'task_12345', boardStatus: 'done', status: 'done' },
      ),
    ).toBe(false);
  });
});
