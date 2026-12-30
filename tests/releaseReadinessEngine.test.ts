// tests/releaseReadinessEngine.test.ts
import { describe, expect, it } from 'vitest';
import {
  evaluateReleaseReadiness,
  exportReleaseReadinessMarkdown,
} from '../src/core/releaseReadinessEngine';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';
import type { MiniAppRegistryFile } from '../src/data/miniAppRegistrySchema';
import type { MergedFlowDataset } from '../src/data/schema';

function makeCleanDataset(): MergedFlowDataset {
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
    branches: [],
    branchEdges: [],
    subtreesByParentId: {},
  };
}

function makeCleanHostApis(): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId: 'Nam-dev',
    scanMeta: { mode: 'git_ref', scannedAt: '2026-12-29T05:00:00.000Z' },
    entries: [
      {
        id: 'GET /api/Auth/Me',
        method: 'GET',
        path: '/api/Auth/Me',
        domain: 'auth',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'active',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Auth.swift',
              line: 10,
              symbol: 'getMe',
              serviceName: 'APIService+Auth',
              isCommented: false,
            },
          ],
          callerCount: 1,
          callers: [{ file: 'VBot/HomeVC.swift', line: 20, snippet: 'getMe()' }],
          commentedCallerCount: 0,
        },
      },
    ],
  };
}

function makeCleanCodebase(): CodebaseRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-29',
    layers: [],
    files: [],
    playbooks: [],
  };
}

function makeCleanMiniApps(): MiniAppRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-29',
    targetSdkVersions: {
      webSdk: '1.3.3',
      uiKit: '1.8.3',
      iosSdk: '0.1.0-31a4302',
      androidSdk: '1.5.0',
    },
    apps: [
      {
        id: 'vb-ma-test',
        nameVi: 'Mini App Test',
        nameEn: 'Test Mini App',
        category: 'core',
        placement: 'features_hub',
        accessLevel: 'everyone',
        bridgeTier: 'core_sdk',
        lifecycle: 'active',
        version: '1.0.0',
        signatureStatus: 'signed',
        iosPermissionRule: 'all',
        androidPermissionRule: 'all',
        customActions: [],
        branchNotes: {},
      },
    ],
  };
}

describe('releaseReadinessEngine', () => {
  it('returns ready with score 100 when all 6 checks pass', () => {
    const report = evaluateReleaseReadiness({
      branchId: 'Nam-dev',
      dataset: makeCleanDataset(),
      hostApiRegistry: makeCleanHostApis(),
      codebaseRegistry: makeCleanCodebase(),
      miniAppRegistry: makeCleanMiniApps(),
      existingMediaPaths: [],
      missingCodeRefCount: 0,
      referenceDate: '2026-12-29',
      generatedAt: '2026-12-29T07:00:00.000Z',
    });

    expect(report.overallStatus).toBe('ready');
    expect(report.score).toBe(100);
    expect(report.passCount).toBe(6);
    expect(report.warnCount).toBe(0);
    expect(report.failCount).toBe(0);
  });

  it('blocks release when working-tree removedActive > 0 or codeRefs are broken', () => {
    const report = evaluateReleaseReadiness({
      branchId: 'Nam-dev',
      dataset: makeCleanDataset(),
      hostApiRegistry: makeCleanHostApis(),
      hostApiWorkingTreeDiff: {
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
            id: 'POST /api/User/Logout',
            platform: 'ios',
            domain: 'auth',
            reason: 'deleted',
            previousCallerCount: 2,
            previousFiles: ['VBot/Service/API/Endpoints/APIService+Auth.swift:12'],
          },
        ],
        added: [],
        statusChanged: [],
      },
      codebaseRegistry: makeCleanCodebase(),
      miniAppRegistry: makeCleanMiniApps(),
      missingCodeRefCount: 3,
    });

    expect(report.overallStatus).toBe('blocked');
    expect(report.failCount).toBe(2);
    expect(report.score).toBe(60);

    const md = exportReleaseReadinessMarkdown(report);
    expect(md).toContain('# Release Readiness Scorecard — Nam-dev');
    expect(md).toContain('60/100');
    expect(md).toContain('blocked');
  });

  it('returns caution with -8 per warn for parity gaps, unused APIs, and unsigned miniapps', () => {
    const dataset = makeCleanDataset();
    dataset.branches.push({
      id: 'b1',
      label: 'Branch',
      kind: 'module',
      audience: 'all',
      platforms: ['android'],
      summary: { overview: 'b' },
      meta: { status: 'stable', lastVerifiedAt: '2026-12-28' },
      techDetail: {
        parityAssessment: {
          verdict: 'action_needed',
          sameLogic: false,
          sameOutcome: false,
          needsFix: 'yes',
          fixTarget: 'ios',
          explanation: 'missing on iOS',
          recommendation: 'implement on iOS',
        },
      },
    });
    const hostApis = makeCleanHostApis();
    hostApis.entries[0].ios!.detectedStatus = 'unused';
    hostApis.entries[0].ios!.callerCount = 0;
    hostApis.entries[0].ios!.callers = [];
    const miniApps = makeCleanMiniApps();
    miniApps.apps[0].signatureStatus = 'unsigned';

    const report = evaluateReleaseReadiness({
      branchId: 'Nam-dev',
      dataset,
      hostApiRegistry: hostApis,
      codebaseRegistry: makeCleanCodebase(),
      miniAppRegistry: miniApps,
    });

    expect(report.overallStatus).toBe('caution');
    expect(report.warnCount).toBe(3);
    expect(report.score).toBe(76);
  });
});
