import { describe, expect, it } from 'vitest';
import {
  computeSdkDashboardStats,
  exportSdkRegistryMarkdown,
  filterSdks,
  flattenSdkReleases,
  sortSdkReleasesDesc,
} from '../src/core/sdkEngine';
import {
  clearSdkDraft,
  deleteCompatibilityRow,
  deleteSdkPackage,
  deleteSdkRelease,
  getSdkDraftStorageKey,
  loadSdkDraft,
  parseImportedSdkRegistryJson,
  saveSdkDraft,
  upsertCompatibilityRow,
  upsertSdkPackage,
  upsertSdkRelease,
} from '../src/core/sdkDraftStore';
import type {
  SdkCompatibilityRow,
  SdkPackage,
  SdkRegistryFile,
  SdkReleaseEntry,
} from '../src/data/sdkSchema';

function buildFixtureRegistry(): SdkRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-11-30',
    sdks: [
      {
        id: 'call-ios',
        group: 'call',
        visibility: 'public',
        platform: 'ios',
        role: 'voip_core',
        name: 'VBot Call SDK (iOS)',
        packageName: 'TelephoneSDK',
        distribution: 'cocoapods_git',
        lifecycleStatus: 'active',
        currentVersion: '1.1.11',
        publishedVersion: '1.1.10',
        minSupportedVersion: '1.1.8',
        minOsVersion: 'iOS 12.0+',
        owner: 'iOS Team',
        summary: 'Call SDK iOS',
        coreDependencies: ['PJSIP', 'CallKit'],
        relatedNodeIds: ['call-incoming'],
        releases: [
          {
            version: '1.1.10',
            releaseDate: '2026-09-01',
            channel: 'stable',
            status: 'supported',
            summary: 'PJSIP migration',
            highlights: [],
            fixes: [],
            breakingChanges: ['Removed LinphoneAPI'],
            migrationNotes: 'Switch to TelephoneSDK',
          },
          {
            version: '1.1.11',
            releaseDate: '2026-11-20',
            channel: 'stable',
            status: 'recommended',
            summary: 'Latest stable',
            highlights: ['Stable CallKit'],
            fixes: [],
            breakingChanges: [],
          },
        ],
        flows: [],
        versionSnapshots: [],
        capabilities: [],
        mergeDecisions: [],
      },
      {
        id: 'miniapp-web',
        group: 'miniapp',
        visibility: 'private',
        platform: 'web',
        role: 'miniapp_client',
        name: 'Mini App Web SDK',
        packageName: '@vbotma/sdk',
        distribution: 'cloudflare_tgz',
        lifecycleStatus: 'deprecated',
        currentVersion: '1.3.3',
        publishedVersion: '1.3.3',
        minSupportedVersion: '1.2.4',
        minOsVersion: 'WebView iOS 15+',
        owner: 'Mini App Team',
        summary: 'Bridge client SDK',
        coreDependencies: ['postEvent'],
        relatedNodeIds: ['mod-miniapp-hub'],
        releases: [
          {
            version: '1.3.3',
            releaseDate: '2026-11-25',
            channel: 'beta',
            status: 'recommended',
            summary: 'Bridge update',
            highlights: ['Added retry'],
            fixes: [],
            breakingChanges: ['Require ready()'],
          },
        ],
        flows: [],
        versionSnapshots: [],
        capabilities: [],
        mergeDecisions: [],
      },
    ],
    compatibilityMatrix: [
      {
        id: 'compat-1',
        hostRelease: 'VBot App 2.0',
        branch: 'Nam-dev',
        status: 'verified',
        callIosVersion: '2.1.0',
        callAndroidVersion: '2.1.0',
        miniAppHostIosVersion: '2.0.3',
        miniAppHostAndroidVersion: '2.0.2',
        miniAppWebSdkRange: '^1.4.0',
        minIosOs: 'iOS 14.0+',
        minAndroidApi: 'API 26',
      },
      {
        id: 'compat-2',
        hostRelease: 'VBot App 1.9',
        status: 'warning',
        callIosVersion: '1.9.0',
        callAndroidVersion: '1.9.0',
        miniAppHostIosVersion: '1.0.0',
        miniAppHostAndroidVersion: '1.0.0',
        miniAppWebSdkRange: '1.2.x',
        minIosOs: 'iOS 13.0+',
        minAndroidApi: 'API 24',
        notes: 'Legacy warning',
      },
    ],
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('sdkEngine', () => {
  it('computes KPI dashboard stats accurately including unpublishedDriftCount', () => {
    const stats = computeSdkDashboardStats(buildFixtureRegistry());
    expect(stats).toEqual({
      totalSdks: 2,
      callSdkCount: 1,
      miniAppSdkCount: 1,
      totalReleases: 3,
      breakingReleaseCount: 2,
      deprecatedSdkCount: 1,
      compatibilityWarningCount: 1,
      unpublishedDriftCount: 1,
      totalAlertCount: 3,
    });
  });

  it('filters SDKs by group, visibility, platform, status, and query', () => {
    const { sdks } = buildFixtureRegistry();
    expect(filterSdks(sdks, { group: 'call' }).map((s) => s.id)).toEqual(['call-ios']);
    expect(filterSdks(sdks, { visibility: 'public' }).map((s) => s.id)).toEqual(['call-ios']);
    expect(filterSdks(sdks, { visibility: 'private' }).map((s) => s.id)).toEqual(['miniapp-web']);
    expect(filterSdks(sdks, { platform: 'web' }).map((s) => s.id)).toEqual(['miniapp-web']);
    expect(filterSdks(sdks, { status: 'deprecated' }).map((s) => s.id)).toEqual(['miniapp-web']);
    expect(filterSdks(sdks, { query: '@vbotma' }).map((s) => s.id)).toEqual(['miniapp-web']);
  });

  it('sorts releases descending by releaseDate and filters breakingOnly', () => {
    const { sdks } = buildFixtureRegistry();
    expect(sortSdkReleasesDesc(sdks[0].releases).map((r) => r.version)).toEqual([
      '1.1.11',
      '1.1.10',
    ]);

    const all = flattenSdkReleases(sdks, {});
    expect(all.map((r) => `${r.sdk.id}@${r.release.version}`)).toEqual([
      'miniapp-web@1.3.3',
      'call-ios@1.1.11',
      'call-ios@1.1.10',
    ]);

    const breakingOnly = flattenSdkReleases(sdks, { breakingOnly: true, group: 'call' });
    expect(breakingOnly.map((r) => r.release.version)).toEqual(['1.1.10']);
  });

  it('exports Markdown report containing overview, matrix, and breaking changes', () => {
    const md = exportSdkRegistryMarkdown(buildFixtureRegistry(), { branchId: 'Nam-dev' });
    expect(md).toContain('# Báo cáo Quản lý SDK VBot');
    expect(md).toContain('Nam-dev');
    expect(md).toContain('TelephoneSDK');
    expect(md).toContain('Removed LinphoneAPI');
    expect(md).toContain('VBot App 1.9');
  });
});

describe('sdkDraftStore', () => {
  it('saves, loads, and clears per-branch drafts in storage', () => {
    const storage = createMemoryStorage();
    const reg = buildFixtureRegistry();
    expect(getSdkDraftStorageKey('Nam-dev')).toBe('vbot-flow:sdk-draft:v1:Nam-dev');

    saveSdkDraft(reg, 'Nam-dev', storage);
    const loaded = loadSdkDraft('Nam-dev', storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.sdks).toHaveLength(2);
    expect(loadSdkDraft('other-branch', storage)).toBeNull();

    clearSdkDraft('Nam-dev', storage);
    expect(loadSdkDraft('Nam-dev', storage)).toBeNull();
  });

  it('parses valid JSON and rejects malformed JSON', () => {
    const reg = buildFixtureRegistry();
    const okRes = parseImportedSdkRegistryJson(JSON.stringify(reg));
    expect(okRes.ok).toBe(true);

    const badJson = parseImportedSdkRegistryJson('{not-json');
    expect(badJson.ok).toBe(false);

    const badSchema = parseImportedSdkRegistryJson(JSON.stringify({ schemaVersion: '2.0' }));
    expect(badSchema.ok).toBe(false);
  });

  it('supports immutable CRUD mutations and prevents invalid deletions or duplicates', () => {
    const base = buildFixtureRegistry();

    const newSdk: SdkPackage = {
      ...base.sdks[0],
      id: 'call-android',
      platform: 'android',
      name: 'VBot Call SDK (Android)',
      packageName: 'vbotphonesdk',
    };
    const addedSdk = upsertSdkPackage(base, newSdk);
    expect(addedSdk.ok).toBe(true);
    if (!addedSdk.ok) return;
    expect(addedSdk.data.sdks).toHaveLength(3);

    const dupSdk = upsertSdkPackage(addedSdk.data, newSdk);
    expect(dupSdk.ok).toBe(false);

    const editedSdk = upsertSdkPackage(
      addedSdk.data,
      { ...newSdk, currentVersion: '2.2.0' },
      'call-android',
    );
    expect(editedSdk.ok).toBe(true);

    const newRel: SdkReleaseEntry = {
      version: '2.2.0',
      releaseDate: '2026-11-30',
      channel: 'stable',
      status: 'recommended',
      summary: 'New release',
      highlights: ['Fast'],
      fixes: [],
      breakingChanges: [],
    };
    const addedRel = upsertSdkRelease(addedSdk.data, 'call-android', newRel, {
      syncCurrentVersion: true,
    });
    expect(addedRel.ok).toBe(true);
    if (!addedRel.ok) return;
    const androidSdk = addedRel.data.sdks.find((s) => s.id === 'call-android');
    expect(androidSdk?.currentVersion).toBe('2.2.0');
    expect(androidSdk?.releases[0].version).toBe('2.2.0');

    // Deleting one release works when >1 releases exist
    const delRel = deleteSdkRelease(addedRel.data, 'call-android', '1.1.10');
    expect(delRel.ok).toBe(true);
    if (!delRel.ok) return;
    // Deleting the last release of miniapp-web is rejected
    const delLastRel = deleteSdkRelease(delRel.data, 'miniapp-web', '1.3.3');
    expect(delLastRel.ok).toBe(false);

    // Compatibility matrix CRUD
    const newRow: SdkCompatibilityRow = {
      id: 'compat-3',
      hostRelease: 'VBot App 2.1',
      status: 'testing',
      callIosVersion: '2.2.0',
      callAndroidVersion: '2.2.0',
      miniAppHostIosVersion: '2.0.3',
      miniAppHostAndroidVersion: '2.0.2',
      miniAppWebSdkRange: '^1.4.2',
      minIosOs: 'iOS 15.0+',
      minAndroidApi: 'API 28',
    };
    const addedRow = upsertCompatibilityRow(base, newRow);
    expect(addedRow.ok).toBe(true);
    if (!addedRow.ok) return;
    const deletedRow = deleteCompatibilityRow(addedRow.data, 'compat-3');
    expect(deletedRow.ok).toBe(true);
    if (!deletedRow.ok) return;
    expect(deletedRow.data.compatibilityMatrix).toHaveLength(2);

    // Deleting SDKs leaves at least 1
    const delOne = deleteSdkPackage(base, 'miniapp-web');
    expect(delOne.ok).toBe(true);
    if (!delOne.ok) return;
    const delLast = deleteSdkPackage(delOne.data, 'call-ios');
    expect(delLast.ok).toBe(false);
  });
});
