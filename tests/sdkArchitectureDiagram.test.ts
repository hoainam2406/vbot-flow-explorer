import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSdkArchitectureDiagram } from '../src/core/sdkDiagramBuilder';
import type { SdkPackage, SdkRegistryFile } from '../src/data/sdkSchema';

function loadRepoRegistry(): SdkRegistryFile {
  return JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'data/sdks.json'), 'utf8'),
  ) as SdkRegistryFile;
}

describe('sdkDiagramBuilder', () => {
  it('builds 3-column architecture diagram with 0.0.1 vs 1.1.11 note and 3 scenarios for call-ios-host', () => {
    const reg = loadRepoRegistry();
    const iosHost = reg.sdks.find((s) => s.id === 'call-ios-host');
    expect(iosHost).toBeDefined();

    const model = buildSdkArchitectureDiagram(iosHost!);
    expect(model.leftNodes.length).toBeGreaterThanOrEqual(2);
    expect(model.centerLayers).toHaveLength(3);
    expect(model.rightNodes).toHaveLength(2);
    expect(model.scenarios.map((s) => s.id)).toEqual(['overview', 'incoming', 'listen-1hash']);
    expect(model.versionCompareNote).toBeDefined();
    expect(model.versionCompareNote?.baseTitle).toContain('0.0.1');
    expect(model.versionCompareNote?.targetTitle).toContain('1.1.11');
  });

  it('builds tailored diagrams for all 7 repository SDKs plus fallback custom SDKs', () => {
    const reg = loadRepoRegistry();
    for (const sdk of reg.sdks) {
      const model = buildSdkArchitectureDiagram(sdk);
      expect(model.leftNodes.length).toBeGreaterThan(0);
      expect(model.centerLayers.length).toBeGreaterThan(0);
      expect(model.rightNodes.length).toBeGreaterThan(0);
      expect(model.scenarios.length).toBeGreaterThan(0);
    }

    const customSdk: SdkPackage = {
      ...reg.sdks[0],
      id: 'call-flutter-custom',
      name: 'VBot Flutter Call SDK',
      platform: 'flutter',
      packageName: 'vbot_phone_sdk',
    };
    const fallback = buildSdkArchitectureDiagram(customSdk);
    expect(fallback.title).toContain('VBot Flutter Call SDK');
    expect(fallback.centerLayers[0].id).toBe('generic-sdk-core');
  });
});
