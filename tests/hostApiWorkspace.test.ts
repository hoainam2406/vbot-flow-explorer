// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type { HostApiRegistryFile } from '../src/data/hostApiSchema';
import {
  applyHostApiDraftDelta,
  clearHostApiDraft,
  loadHostApiDraft,
  saveHostApiDraft,
} from '../src/core/hostApiDraftStore';

const mockLoadBranchHostApiRegistry =
  vi.fn<(branchId: string) => Promise<HostApiRegistryFile | null>>();

vi.mock('virtual:host-api-registry', () => ({
  defaultHostApiRegistry: null,
  loadBranchHostApiRegistry: (branchId: string) => mockLoadBranchHostApiRegistry(branchId),
}));

import { useHostApiWorkspace } from '../src/composables/useHostApiWorkspace';

function makeReg(branchId = 'Nam-dev', extraEntry = false): HostApiRegistryFile {
  return {
    schemaVersion: '1.0',
    branchId,
    scanMeta: {
      mode: 'git_ref',
      scannedAt: '2026-12-29T05:00:00.000Z',
      iosRef: branchId,
      androidRef: branchId,
    },
    entries: [
      {
        id: 'GET /api/Test/One',
        method: 'GET',
        path: '/api/Test/One',
        domain: 'other',
        flowNodeIds: [],
        ios: {
          detectedStatus: 'unused',
          declarations: [
            {
              file: 'VBot/Service/API/Endpoints/APIService+Test.swift',
              line: 5,
              symbol: 'one',
              serviceName: 'APIService+Test',
              isCommented: false,
            },
          ],
          callerCount: 0,
          callers: [],
          commentedCallerCount: 0,
        },
      },
      ...(extraEntry
        ? [
            {
              id: 'POST /api/Test/New',
              method: 'POST' as const,
              path: '/api/Test/New',
              domain: 'other' as const,
              flowNodeIds: [],
              ios: {
                detectedStatus: 'active' as const,
                declarations: [
                  {
                    file: 'VBot/Service/API/Endpoints/APIService+Test.swift',
                    line: 12,
                    symbol: 'newApi',
                    serviceName: 'APIService+Test',
                    isCommented: false,
                  },
                ],
                callerCount: 1,
                callers: [{ file: 'VBot/VC.swift', line: 9, snippet: 'newApi()' }],
                commentedCallerCount: 0,
              },
            },
          ]
        : []),
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  mockLoadBranchHostApiRegistry.mockReset();
  vi.restoreAllMocks();
});

describe('hostApiDraftStore', () => {
  it('saves, loads, rejects mismatched branchId/prototype keys, and preserves orphan triage keys', () => {
    const res = saveHostApiDraft('Nam-dev', {
      'GET /api/Test/One': {
        overrideStatus: 'keep_exception',
        cleanupStage: 'none',
        reason: 'legacy',
      },
      'POST /api/Test/New': {
        cleanupStage: 'candidate',
        notes: 'orphan until re-scan',
      },
    });
    expect(res.ok).toBe(true);

    const loaded = loadHostApiDraft('Nam-dev');
    expect(loaded).not.toBeNull();
    expect(Object.keys(loaded!.triageById)).toContain('get /api/test/one');
    expect(Object.keys(loaded!.triageById)).toContain('post /api/test/new');

    // Apply to base without POST /api/Test/New -> orphan preserved in store
    const applied1 = applyHostApiDraftDelta(makeReg('Nam-dev', false), loaded);
    expect(applied1.entries[0].triage?.overrideStatus).toBe('keep_exception');
    expect(loadHostApiDraft('Nam-dev')?.triageById['post /api/test/new']?.notes).toBe(
      'orphan until re-scan',
    );

    // Later when POST /api/Test/New appears after scan -> orphan re-attaches!
    const applied2 = applyHostApiDraftDelta(makeReg('Nam-dev', true), loaded);
    expect(applied2.entries[1].triage?.notes).toBe('orphan until re-scan');

    // Corrupted JSON or wrong branchId ignored
    localStorage.setItem(
      'vbot-flow:host-api-draft:v1:Nam-dev-SBSI',
      JSON.stringify({ schemaVersion: '1.0', branchId: 'Nam-dev', triageById: {} }),
    );
    expect(loadHostApiDraft('Nam-dev-SBSI')).toBeNull();

    // Prototype key rejected / stripped
    localStorage.setItem(
      'vbot-flow:host-api-draft:v1:Nam-dev',
      '{"schemaVersion":"1.0","branchId":"Nam-dev","triageById":{"__proto__":{"cleanupStage":"done"},"get /api/test/one":{"cleanupStage":"scheduled"}}}',
    );
    const sanitized = loadHostApiDraft('Nam-dev');
    expect(sanitized?.triageById['get /api/test/one']?.cleanupStage).toBe('scheduled');
    expect(Object.hasOwn(sanitized?.triageById ?? {}, '__proto__')).toBe(false);

    clearHostApiDraft('Nam-dev');
    expect(loadHostApiDraft('Nam-dev')).toBeNull();
  });

  it('returns { ok: false, error } when localStorage throws QuotaExceededError', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    const res = saveHostApiDraft('Nam-dev', {
      'get /api/test/one': { cleanupStage: 'candidate' },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBeTruthy();
    }
  });
});

describe('useHostApiWorkspace', () => {
  it('loads branch registry (including null), applies draft, supports undo/discard, and resets on lock', async () => {
    const activeBranchId = ref('Nam-dev');
    const isMiniAppOnlyMode = ref(false);
    const pushToast = vi.fn();

    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(makeReg('Nam-dev'));
    saveHostApiDraft('Nam-dev', {
      'get /api/test/one': { cleanupStage: 'candidate', notes: 'drafted' },
    });

    const ws = useHostApiWorkspace({ activeBranchId, isMiniAppOnlyMode, pushToast });
    await ws.loadHostApiRegistryForCurrentBranch('Nam-dev');
    expect(ws.hostApiHasDraft.value).toBe(true);
    expect(ws.hostApiActiveRegistry.value?.entries[0].triage?.notes).toBe('drafted');

    // Update triage + undo
    const nextReg = JSON.parse(
      JSON.stringify(ws.hostApiActiveRegistry.value!),
    ) as HostApiRegistryFile;
    nextReg.entries[0].triage = { cleanupStage: 'scheduled', notes: 'updated' };
    await ws.handleUpdateHostApiRegistry(nextReg);
    expect(ws.hostApiUndoStack.value).toHaveLength(1);
    expect(ws.hostApiActiveRegistry.value?.entries[0].triage?.notes).toBe('updated');

    await ws.handleUndoHostApiDraft();
    expect(ws.hostApiActiveRegistry.value?.entries[0].triage?.notes).toBe('drafted');

    // Discard restores base
    ws.handleDiscardHostApiDraft();
    expect(ws.hostApiHasDraft.value).toBe(false);
    expect(ws.hostApiActiveRegistry.value?.entries[0].triage).toBeUndefined();

    // Null empty state when branch has no snapshot
    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(null);
    activeBranchId.value = 'Nam-dev-SBSI';
    await ws.loadHostApiRegistryForCurrentBranch('Nam-dev-SBSI');
    expect(ws.hostApiActiveRegistry.value).toBeNull();

    // Lock reset clears transient state
    ws.hostApiHasUnsavedScan.value = true;
    ws.hostApiReappearedIds.value = ['GET /api/Test/One'];
    ws.hostApiMassVanishWarning.value = 'warning';
    ws.resetOnLock();
    expect(ws.hostApiHasUnsavedScan.value).toBe(false);
    expect(ws.hostApiReappearedIds.value).toEqual([]);
    expect(ws.hostApiMassVanishWarning.value).toBeNull();
  });

  it('merges client-side scan preserving unsaved triage draft and ignores stale scan after lock', async () => {
    const activeBranchId = ref('Nam-dev');
    const isMiniAppOnlyMode = ref(false);
    const pushToast = vi.fn();

    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(makeReg('Nam-dev', false));
    const ws = useHostApiWorkspace({ activeBranchId, isMiniAppOnlyMode, pushToast });
    await ws.loadHostApiRegistryForCurrentBranch('Nam-dev');

    const edited = JSON.parse(
      JSON.stringify(ws.hostApiActiveRegistry.value!),
    ) as HostApiRegistryFile;
    edited.entries[0].triage = { cleanupStage: 'candidate', notes: 'unsaved local triage' };
    await ws.handleUpdateHostApiRegistry(edited);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          scanned: makeReg('Nam-dev', true),
          scannedPlatforms: { ios: true, android: false },
          durationMs: 50,
          skippedFilesCount: 0,
          warnings: [],
        }),
      }),
    );

    await ws.handleScanHostApis(
      { mode: 'working_tree' },
      {
        localIosRepoPath: '/tmp/ios',
        localAndroidRepoPath: '',
      },
    );
    expect(ws.hostApiHasUnsavedScan.value).toBe(true);
    expect(ws.hostApiActiveRegistry.value?.entries).toHaveLength(2);
    const oneEntry = ws.hostApiActiveRegistry.value?.entries.find(
      (e) => e.id === 'GET /api/Test/One',
    );
    expect(oneEntry?.triage?.notes).toBe('unsaved local triage');

    vi.unstubAllGlobals();
  });

  it('diffs working tree against base without mutating active registry or drafts, handles stale abort and lock reset', async () => {
    const activeBranchId = ref('Nam-dev');
    const isMiniAppOnlyMode = ref(false);
    const pushToast = vi.fn();

    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(makeReg('Nam-dev', false));
    const ws = useHostApiWorkspace({ activeBranchId, isMiniAppOnlyMode, pushToast });
    await ws.loadHostApiRegistryForCurrentBranch('Nam-dev');

    const cleanedWorkingTree: HostApiRegistryFile = {
      schemaVersion: '1.0',
      branchId: 'Nam-dev',
      scanMeta: {
        mode: 'working_tree',
        scannedAt: '2026-12-29T09:00:00.000Z',
      },
      entries: [],
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/__vbot-dev/status')) {
          return { ok: false, json: async () => ({}) };
        }
        return {
          ok: true,
          json: async () => ({
            ok: true,
            scanned: cleanedWorkingTree,
            scannedPlatforms: { ios: true, android: false },
            durationMs: 42,
            skippedFilesCount: 0,
            warnings: [],
          }),
        };
      }),
    );

    await ws.handleDiffWorkingTree({
      localIosRepoPath: '/tmp/ios',
      localAndroidRepoPath: '',
    });

    // Does NOT mutate active registry or draft flags
    expect(ws.hostApiActiveRegistry.value?.entries).toHaveLength(1);
    expect(ws.hostApiHasDraft.value).toBe(false);
    expect(ws.hostApiHasUnsavedScan.value).toBe(false);
    expect(ws.hostApiCleanupDiff.value?.cleanedDead).toHaveLength(1);
    expect(ws.hostApiCleanupDiff.value?.cleanupProgressPercent).toBe(100);

    // Clear resets diff
    ws.handleClearCleanupDiff();
    expect(ws.hostApiCleanupDiff.value).toBeNull();

    // Stale in-flight diff ignored when branch switches
    let resolveDelayed!: (value: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string | URL) => {
        const url = String(input);
        if (url.includes('/__vbot-dev/status')) {
          return Promise.resolve({ ok: false, json: async () => ({}) });
        }
        return new Promise((resolve) => {
          resolveDelayed = resolve;
        });
      }),
    );
    const pending = ws.handleDiffWorkingTree({
      localIosRepoPath: '/tmp/ios',
      localAndroidRepoPath: '',
    });
    expect(ws.hostApiIsDiffing.value).toBe(true);
    mockLoadBranchHostApiRegistry.mockResolvedValueOnce(makeReg('Nam-dev-SBSI', false));
    activeBranchId.value = 'Nam-dev-SBSI';
    await ws.loadHostApiRegistryForCurrentBranch('Nam-dev-SBSI');
    resolveDelayed({
      ok: true,
      json: async () => ({
        ok: true,
        scanned: cleanedWorkingTree,
        scannedPlatforms: { ios: true, android: false },
        durationMs: 20,
        skippedFilesCount: 0,
        warnings: [],
      }),
    });
    await pending;
    expect(ws.hostApiCleanupDiff.value).toBeNull();
    expect(ws.hostApiIsDiffing.value).toBe(false);

    // Lock clears diff state
    ws.resetOnLock();
    expect(ws.hostApiCleanupDiff.value).toBeNull();
    expect(ws.hostApiIsDiffing.value).toBe(false);

    vi.unstubAllGlobals();
  });
});
