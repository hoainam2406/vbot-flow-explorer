import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractSourceSymbols,
  scanLocalCodebaseRepos,
} from '../plugins/devWorkspaceMiddleware';
import {
  DevPatchError,
  flowDataPlugin,
  loadCodebaseRegistryForBranch,
  saveCodebaseRegistryToDisk,
} from '../plugins/flowDataPlugin';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { AppManifest, BranchManifest } from '../src/data/schema';

function buildSampleCodebaseRegistry(updatedAt = '2026-12-09'): CodebaseRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt,
    layers: [
      {
        id: 'service_api',
        name: 'Service & API',
        description: 'Service layer',
        order: 1,
        color: 'emerald',
      },
    ],
    files: [
      {
        id: 'ios-miniapp-service',
        platform: 'ios',
        path: 'VBot/Service/MiniAppService.swift',
        layerId: 'service_api',
        domain: 'miniapp',
        criticality: 'core',
        responsibility: 'MiniApp host service',
        whenToEdit: 'Add bridge action',
        symbols: [
          { name: 'MiniAppService', kind: 'class', role: 'Singleton' },
          { name: 'openMiniApp', kind: 'func', role: 'Open miniapp' },
          { name: 'missingMethod', kind: 'func', role: 'Missing test symbol' },
        ],
        counterpartFileIds: [],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
      {
        id: 'ios-moved-file',
        platform: 'ios',
        path: 'VBot/OldDir/MovedHelper.swift',
        layerId: 'service_api',
        domain: 'app_core',
        criticality: 'normal',
        responsibility: 'Moved helper test',
        whenToEdit: 'Test moved detection',
        symbols: [],
        counterpartFileIds: [],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
      {
        id: 'and-call-helper',
        platform: 'android',
        path: 'VBot-Android/app/src/main/java/com/vpmedia/vbot/CallHelper.kt',
        layerId: 'service_api',
        domain: 'calling',
        criticality: 'high',
        responsibility: 'Android call helper',
        whenToEdit: 'Test kotlin symbol scan',
        symbols: [
          { name: 'CallHelper', kind: 'object', role: 'Helper' },
          { name: 'resolveName', kind: 'func', role: 'Resolve caller name' },
        ],
        counterpartFileIds: [],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
    ],
    playbooks: [],
  };
}

function setupTempDataWorkspace(): string {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-codebase-plugin-'));
  const dataDir = path.join(tmpRoot, 'data');
  const branchDir = path.join(dataDir, 'branches', 'Feature-Y');
  fs.mkdirSync(branchDir, { recursive: true });

  const manifest: AppManifest = {
    schemaVersion: '1.0',
    app: { name: 'VBot', tagline: 'Test', techBranch: 'Nam-dev' },
    rootNode: {
      id: 'root',
      label: 'Root',
      kind: 'module',
      audience: 'all',
      summary: { overview: 'R' },
    },
    branches: [
      {
        id: 'b1',
        label: 'B1',
        kind: 'module',
        audience: 'all',
        summary: { overview: 'B1' },
      },
    ],
    branchEdges: [{ id: 'e1', source: 'root', target: 'b1' }],
    moduleFiles: [],
  };
  fs.writeFileSync(path.join(dataDir, 'app.json'), JSON.stringify(manifest, null, 2));

  const branchManifest: BranchManifest = {
    schemaVersion: '1.0',
    id: 'Feature-Y',
    label: 'Feature-Y',
  };
  fs.writeFileSync(path.join(branchDir, 'branch.json'), JSON.stringify(branchManifest, null, 2));
  fs.writeFileSync(
    path.join(dataDir, 'codebase.json'),
    JSON.stringify(buildSampleCodebaseRegistry('2026-12-08'), null, 2),
  );
  return tmpRoot;
}

describe('flowDataPlugin Codebase registry & local scanner', () => {
  it('loads default codebase.json and supports branch override save/load', () => {
    const tmpRoot = setupTempDataWorkspace();
    try {
      const def = loadCodebaseRegistryForBranch(tmpRoot, 'Nam-dev');
      expect(def.updatedAt).toBe('2026-12-08');

      const fallback = loadCodebaseRegistryForBranch(tmpRoot, 'Feature-Y');
      expect(fallback.updatedAt).toBe('2026-12-08');

      const saveRes = saveCodebaseRegistryToDisk(
        tmpRoot,
        buildSampleCodebaseRegistry('2026-12-09'),
        'Feature-Y',
      );
      expect(saveRes.ok).toBe(true);
      expect(saveRes.file).toBe('branches/Feature-Y/codebase.json');

      const overridden = loadCodebaseRegistryForBranch(tmpRoot, 'Feature-Y');
      expect(overridden.updatedAt).toBe('2026-12-09');

      expect(() =>
        saveCodebaseRegistryToDisk(tmpRoot, buildSampleCodebaseRegistry(), '../escape'),
      ).toThrowError(DevPatchError);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('returns null stubs for virtual:codebase-registry in public build target', () => {
    const plugin = flowDataPlugin('public');
    const resolveId = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;

    const resolved = resolveId('virtual:codebase-registry');
    expect(resolved).toBe('\0virtual:codebase-registry');
    const code = load(resolved!);
    expect(code).toContain('export const defaultCodebaseRegistry = null');
    expect(code).toContain('return null');
    expect(code).not.toContain('MiniAppService');
  });

  it('extracts Swift and Kotlin symbols while ignoring comments', () => {
    const swiftSrc = `
// class CommentedOut {}
/*
func insideBlockComment() {}
*/
@MainActor
public final class MiniAppService {
  func openMiniApp(id: String) {}
}
extension MiniAppService {}
`;
    const swiftSyms = extractSourceSymbols(swiftSrc, 'swift');
    expect(swiftSyms.map((s) => `${s.kind}:${s.name}`)).toEqual([
      'class:MiniAppService',
      'func:openMiniApp',
      'extension:MiniAppService',
    ]);

    const kotlinSrc = `
// object IgnoredObj
object CallHelper {
  suspend fun resolveName(phone: String): String = phone
}
`;
    const ktSyms = extractSourceSymbols(kotlinSrc, 'kotlin');
    expect(ktSyms.map((s) => `${s.kind}:${s.name}`)).toEqual([
      'object:CallHelper',
      'func:resolveName',
    ]);
  });

  it('scans local git repos to detect missing/moved files, missing symbols, and untracked files', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-codebase-scan-'));
    const iosRepo = path.join(tmpRoot, 'VBot-iOS');
    const andRepo = path.join(tmpRoot, 'VBot-Android');

    try {
      fs.mkdirSync(path.join(iosRepo, '.git'), { recursive: true });
      fs.mkdirSync(path.join(iosRepo, 'VBot/Service'), { recursive: true });
      fs.mkdirSync(path.join(iosRepo, 'VBot/NewDir'), { recursive: true });
      fs.writeFileSync(
        path.join(iosRepo, 'VBot/Service/MiniAppService.swift'),
        'class MiniAppService {\n  func openMiniApp() {}\n}\n',
      );
      fs.writeFileSync(
        path.join(iosRepo, 'VBot/NewDir/MovedHelper.swift'),
        'class MovedHelper {}\n',
      );
      fs.writeFileSync(
        path.join(iosRepo, 'VBot/Service/UntrackedFlow.swift'),
        'class UntrackedFlow {\n  func run() {}\n}\n',
      );
      fs.writeFileSync(
        path.join(iosRepo, 'VBot/Service/ExtraRepoFile.swift'),
        'struct ExtraRepoFile {}\n',
      );

      fs.mkdirSync(path.join(andRepo, '.git'), { recursive: true });
      fs.mkdirSync(path.join(andRepo, 'app/src/main/java/com/vpmedia/vbot'), { recursive: true });
      fs.writeFileSync(
        path.join(andRepo, 'app/src/main/java/com/vpmedia/vbot/CallHelper.kt'),
        'object CallHelper {\n  fun resolveName() {}\n}\n',
      );

      const scan = scanLocalCodebaseRepos({
        iosRepoPath: iosRepo,
        androidRepoPath: andRepo,
        registry: buildSampleCodebaseRegistry(),
        flowCodeRefs: ['VBot/Service/UntrackedFlow.swift'],
      });

      expect(scan.checkedIos).toBe(true);
      expect(scan.checkedAndroid).toBe(true);

      const miniAppRes = scan.managedResults.find((r) => r.fileId === 'ios-miniapp-service');
      expect(miniAppRes?.exists).toBe(true);
      expect(miniAppRes?.missingSymbols).toEqual(['missingMethod']);
      expect(miniAppRes?.matchedSymbols.map((m) => m.name)).toEqual([
        'MiniAppService',
        'openMiniApp',
      ]);

      const movedRes = scan.managedResults.find((r) => r.fileId === 'ios-moved-file');
      expect(movedRes?.exists).toBe(false);
      expect(movedRes?.suggestedMovedPath).toBe('VBot/NewDir/MovedHelper.swift');

      const andRes = scan.managedResults.find((r) => r.fileId === 'and-call-helper');
      expect(andRes?.exists).toBe(true);
      expect(andRes?.missingSymbols).toEqual([]);

      expect(scan.untrackedFlowRefs).toHaveLength(1);
      expect(scan.untrackedFlowRefs[0].ref).toBe('VBot/Service/UntrackedFlow.swift');
      expect(scan.untrackedFlowRefs[0].exists).toBe(true);
      expect(scan.untrackedFlowRefs[0].discoveredSymbols.map((s) => s.name)).toContain(
        'UntrackedFlow',
      );

      expect(scan.untrackedRepoFiles.map((u) => u.path)).toContain(
        'VBot/Service/ExtraRepoFile.swift',
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
