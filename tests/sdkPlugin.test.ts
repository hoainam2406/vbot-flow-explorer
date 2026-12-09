import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DevPatchError,
  flowDataPlugin,
  loadSdkRegistryForBranch,
  saveSdkRegistryToDisk,
} from '../plugins/flowDataPlugin';
import type { AppManifest, BranchManifest } from '../src/data/schema';
import type { SdkRegistryFile } from '../src/data/sdkSchema';

function buildSampleSdkRegistry(version = '2.1.0'): SdkRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-11-30',
    sdks: [
      {
        id: 'call-ios',
        group: 'call',
        visibility: 'private',
        platform: 'ios',
        role: 'voip_core',
        name: 'VBot Call SDK (iOS)',
        packageName: 'TelephoneSDK',
        distribution: 'xcframework',
        lifecycleStatus: 'active',
        currentVersion: version,
        minSupportedVersion: '2.0.0',
        minOsVersion: 'iOS 14.0+',
        owner: 'Mobile iOS Team',
        summary: 'Call SDK iOS',
        coreDependencies: ['PJSIP'],
        relatedNodeIds: [],
        releases: [
          {
            version,
            releaseDate: '2026-11-30',
            channel: 'stable',
            status: 'recommended',
            summary: 'Release',
            highlights: ['Init'],
            fixes: [],
            breakingChanges: [],
          },
        ],
        flows: [],
        versionSnapshots: [],
        capabilities: [],
        mergeDecisions: [],
      },
    ],
    compatibilityMatrix: [],
  };
}

function setupTempDataWorkspace(): string {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-sdk-plugin-'));
  const dataDir = path.join(tmpRoot, 'data');
  const branchDir = path.join(dataDir, 'branches', 'Feature-X');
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
    id: 'Feature-X',
    label: 'Feature-X',
  };
  fs.writeFileSync(path.join(branchDir, 'branch.json'), JSON.stringify(branchManifest, null, 2));
  fs.writeFileSync(
    path.join(dataDir, 'sdks.json'),
    JSON.stringify(buildSampleSdkRegistry('2.1.0'), null, 2),
  );
  return tmpRoot;
}

describe('flowDataPlugin SDK registry', () => {
  it('loads default sdks.json and falls back when branch override is absent', () => {
    const tmpRoot = setupTempDataWorkspace();
    try {
      const def = loadSdkRegistryForBranch(tmpRoot, 'Nam-dev');
      expect(def.sdks[0].currentVersion).toBe('2.1.0');

      const fallback = loadSdkRegistryForBranch(tmpRoot, 'Feature-X');
      expect(fallback.sdks[0].currentVersion).toBe('2.1.0');

      const branchSave = saveSdkRegistryToDisk(
        tmpRoot,
        buildSampleSdkRegistry('2.2.0-rc1'),
        'Feature-X',
      );
      expect(branchSave.ok).toBe(true);
      expect(branchSave.file).toBe('branches/Feature-X/sdks.json');

      const overridden = loadSdkRegistryForBranch(tmpRoot, 'Feature-X');
      expect(overridden.sdks[0].currentVersion).toBe('2.2.0-rc1');

      // Base remains untouched
      const baseAgain = loadSdkRegistryForBranch(tmpRoot, 'Nam-dev');
      expect(baseAgain.sdks[0].currentVersion).toBe('2.1.0');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('rejects invalid SDK registry and path traversal branch IDs on save', () => {
    const tmpRoot = setupTempDataWorkspace();
    try {
      expect(() =>
        saveSdkRegistryToDisk(tmpRoot, { schemaVersion: '1.0', sdks: [] }, 'Nam-dev'),
      ).toThrowError(DevPatchError);

      expect(() =>
        saveSdkRegistryToDisk(tmpRoot, buildSampleSdkRegistry('2.1.0'), '../evil'),
      ).toThrowError(DevPatchError);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('returns null stubs for virtual:sdk-registry in public build target', () => {
    const plugin = flowDataPlugin('public');
    const resolveId = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;

    const resolved = resolveId('virtual:sdk-registry');
    expect(resolved).toBe('\0virtual:sdk-registry');
    const code = load(resolved!);
    expect(code).toContain('export const defaultSdkRegistry = null');
    expect(code).toContain('return null');
    expect(code).not.toContain('TelephoneSDK');
    expect(code).not.toContain('@vbotma/sdk');
  });
});
