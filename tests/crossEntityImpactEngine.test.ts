// tests/crossEntityImpactEngine.test.ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadMergedDataset } from '../plugins/flowDataPlugin';
import {
  buildCrossEntityImpact,
  buildCrossEntityVbotWorkDraft,
  compareVersionTags,
  exportCrossEntityQaChecklistMarkdown,
} from '../src/core/crossEntityImpactEngine';
import type { CodebaseRegistryFile } from '../src/data/codebaseSchema';
import type { MiniAppRegistryFile } from '../src/data/miniAppRegistrySchema';
import type { SdkRegistryFile } from '../src/data/sdkSchema';

function loadJson<T>(relPath: string): T {
  const fullPath = resolve(process.cwd(), relPath);
  return JSON.parse(readFileSync(fullPath, 'utf-8')) as T;
}

describe('crossEntityImpactEngine', () => {
  const dataset = loadMergedDataset(process.cwd());
  const sdkRegistry = loadJson<SdkRegistryFile>('data/sdks.json');
  const miniAppRegistry = loadJson<MiniAppRegistryFile>('data/miniapps.json');
  const codebaseRegistry = loadJson<CodebaseRegistryFile>('data/codebase.json');

  it('traverses all 4 layers when querying @vbotma/sdk', () => {
    const result = buildCrossEntityImpact({
      query: '@vbotma/sdk',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });

    expect(result.query).toBe('@vbotma/sdk');
    expect(result.sdks.some((s) => s.id === 'miniapp-web')).toBe(true);
    expect(result.miniApps.length).toBeGreaterThan(0);
    expect(result.miniApps.some((m) => Boolean(m.minWebSdk))).toBe(true);
    expect(result.codebaseFiles.length).toBeGreaterThan(0);
    expect(result.playbooks.some((p) => p.relatedSdkIds.includes('miniapp-web'))).toBe(true);
    expect(result.flowNodes.some((n) => n.id === 'mod-miniapp-hub')).toBe(true);
    expect(result.scenarios.length).toBeGreaterThan(0);
  });

  it('traverses all 4 layers when querying an iOS call SDK id/package (vbot-phone-sdk-ios fixture)', () => {
    const customSdkRegistry: SdkRegistryFile = {
      schemaVersion: '1.0',
      updatedAt: '2026-12-25',
      sdks: [
        {
          id: 'vbot-phone-sdk-ios',
          group: 'call',
          visibility: 'private',
          platform: 'ios',
          role: 'voip_core',
          name: 'VBot Phone SDK iOS',
          packageName: 'VBotPhoneSDK',
          distribution: 'xcframework',
          lifecycleStatus: 'active',
          currentVersion: '1.1.11',
          minSupportedVersion: '1.1.0',
          minOsVersion: '14.0',
          owner: 'Mobile Core',
          summary: 'Core VoIP iOS SDK',
          coreDependencies: [],
          relatedNodeIds: ['call-incoming', 'ma-contact-forward'],
          releases: [
            {
              version: '1.1.11',
              releaseDate: '2026-12-01',
              channel: 'stable',
              status: 'recommended',
              summary: 'Stable release',
              highlights: [],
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

    const customCodebase: CodebaseRegistryFile = {
      schemaVersion: '1.0',
      updatedAt: '2026-12-25',
      layers: [
        {
          id: 'sdk-layer',
          name: 'SDK Layer',
          description: 'SDK wrappers',
          order: 1,
          color: 'indigo',
        },
      ],
      files: [
        {
          id: 'ios-call-bridge',
          platform: 'sdk_ios',
          path: 'VBot/Call/VBotCallBridge.swift',
          layerId: 'sdk-layer',
          domain: 'calling',
          criticality: 'core',
          responsibility: 'Wraps VBotPhoneSDK',
          whenToEdit: 'When call SDK updates',
          symbols: [{ name: 'VBotCallBridge', kind: 'class', role: 'Bridge' }],
          counterpartFileIds: [],
          dependsOnFileIds: [],
          pitfalls: [],
          relatedNodeIds: ['call-incoming'],
          relatedSdkIds: ['vbot-phone-sdk-ios'],
        },
      ],
      playbooks: [
        {
          id: 'pb-ios-sdk-upgrade',
          title: 'Upgrade iOS Call SDK',
          category: 'sdk_upgrade',
          summary: 'Upgrade VBotPhoneSDK safely',
          platforms: ['ios'],
          keywords: ['vbot-phone-sdk-ios'],
          steps: [
            {
              order: 1,
              title: 'Update XCFramework',
              action: 'Replace framework binary',
              platform: 'ios',
              targetFileIds: ['ios-call-bridge'],
              targetSymbols: ['VBotCallBridge'],
            },
          ],
          guardrails: [],
          checklist: [],
          relatedNodeIds: ['call-incoming'],
          relatedSdkIds: ['vbot-phone-sdk-ios'],
        },
      ],
    };

    const result = buildCrossEntityImpact({
      query: 'vbot-phone-sdk-ios',
      dataset,
      sdkRegistry: customSdkRegistry,
      miniAppRegistry,
      codebaseRegistry: customCodebase,
    });

    expect(result.sdks.map((s) => s.id)).toEqual(['vbot-phone-sdk-ios']);
    expect(result.miniApps.some((m) => m.relatedNodeId === 'ma-contact-forward')).toBe(true);
    expect(result.codebaseFiles.map((f) => f.id)).toContain('ios-call-bridge');
    expect(result.playbooks.map((p) => p.id)).toContain('pb-ios-sdk-upgrade');
    expect(result.flowNodes.some((n) => n.id === 'call-incoming')).toBe(true);
    expect(result.scenarios.length).toBeGreaterThan(0);
  });

  it('connects all 4 layers cleanly when querying bridge action make_call', () => {
    const result = buildCrossEntityImpact({
      query: 'make_call',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });

    expect(result.miniApps.some((m) => m.customActions.includes('make_call'))).toBe(true);
    expect(result.flowNodes.length).toBeGreaterThan(0);
    expect(result.sdks.length).toBeGreaterThan(0);
    expect(result.codebaseFiles.length).toBeGreaterThan(0);
    expect(result.playbooks.length).toBeGreaterThan(0);
    expect(result.scenarios.length).toBeGreaterThan(0);

    // No duplicate IDs across collections
    expect(new Set(result.sdks.map((s) => s.id)).size).toBe(result.sdks.length);
    expect(new Set(result.miniApps.map((m) => m.id)).size).toBe(result.miniApps.length);
    expect(new Set(result.codebaseFiles.map((f) => f.id)).size).toBe(result.codebaseFiles.length);
    expect(new Set(result.playbooks.map((p) => p.id)).size).toBe(result.playbooks.length);
    expect(new Set(result.flowNodes.map((n) => n.id)).size).toBe(result.flowNodes.length);
    expect(new Set(result.scenarios.map((s) => s.scenario.id)).size).toBe(result.scenarios.length);
  });

  it('handles missing/null optional registries and empty/whitespace queries safely', () => {
    const empty = buildCrossEntityImpact({
      query: '   ',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });
    expect(empty).toEqual({
      query: '   ',
      sdks: [],
      miniApps: [],
      codebaseFiles: [],
      playbooks: [],
      flowNodes: [],
      scenarios: [],
    });

    const noRegistries = buildCrossEntityImpact({
      query: 'make_call',
      dataset,
      sdkRegistry: null,
      miniAppRegistry: undefined,
      codebaseRegistry: null,
    });
    expect(noRegistries.sdks).toEqual([]);
    expect(noRegistries.miniApps).toEqual([]);
    expect(noRegistries.codebaseFiles).toEqual([]);
    expect(noRegistries.playbooks).toEqual([]);
    expect(noRegistries.flowNodes.length).toBeGreaterThan(0);

    const allMiss = buildCrossEntityImpact({
      query: 'non-existent-symbol-xyz-9999',
      dataset,
    });
    expect(allMiss.sdks).toEqual([]);
    expect(allMiss.miniApps).toEqual([]);
    expect(allMiss.codebaseFiles).toEqual([]);
    expect(allMiss.playbooks).toEqual([]);
    expect(allMiss.flowNodes).toEqual([]);
    expect(allMiss.scenarios).toEqual([]);
  });

  it('compares semver and commit-tagged versions safely without throwing', () => {
    expect(compareVersionTags('1.3.3', '1.2.0')).toBeGreaterThan(0);
    expect(compareVersionTags('1.2.0', '1.3.3')).toBeLessThan(0);
    expect(compareVersionTags('1.3.3', '1.3.3')).toBe(0);
    expect(compareVersionTags('0.1.0-31a4302', '0.1.0-31a4302')).toBe(0);
    expect(compareVersionTags('0.1.0-31a4302', '0.2.0')).toBeLessThan(0);
    expect(() => compareVersionTags('0.1.0-31a4302', '0.1.0-a865c87')).not.toThrow();
    expect(() => compareVersionTags('custom-tag', '1.3.3')).not.toThrow();
    expect(compareVersionTags(undefined, '1.3.3')).toBeNull();
  });

  it('exports valid QA checklist Markdown with all 4 sections and checkboxes', () => {
    const result = buildCrossEntityImpact({
      query: 'make_call',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });

    const md = exportCrossEntityQaChecklistMarkdown(result);
    expect(md).toContain('make_call');
    expect(md).toContain('SDK');
    expect(md).toContain('Mini App');
    expect(md).toContain('Codebase');
    expect(md).toContain('Flow');
    expect(md).toContain('- [ ]');
    expect(md.match(/^- \[ \]/gm)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  it('builds a valid VbotWorkTaskDraft with concise title and structured description', () => {
    const result = buildCrossEntityImpact({
      query: '@vbotma/sdk',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });

    const draft = buildCrossEntityVbotWorkDraft(result);
    expect(draft.itemKey).toContain('impact:');
    expect(draft.title.length).toBeGreaterThan(5);
    expect(draft.title.length).toBeLessThanOrEqual(120);
    expect(draft.title).toContain('@vbotma/sdk');
    expect(['no-priority', 'low', 'medium', 'high', 'urgent']).toContain(draft.priority);
    expect(draft.description).toContain('SDK');
    expect(draft.description).toContain('Mini App');
    expect(draft.description).toContain('Codebase');
    expect(draft.description).toContain('Flow');
    expect(draft.description).toContain('- [ ]');
  });

  it('does not fan out from a single Mini App through shared platform SDKs to unrelated Mini Apps', () => {
    const result = buildCrossEntityImpact({
      query: 'vb-ma-user-contact',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
    });

    expect(result.miniApps.map((m) => m.id)).toContain('vb-ma-user-contact');
    expect(result.miniApps.map((m) => m.id)).not.toContain('vb-ma-webhook');
    expect(result.miniApps.length).toBeLessThan(miniAppRegistry.apps.length);
  });

  it('supports sdkOnly seed mode and sanitizes newlines in task draft title', () => {
    const sdkHit = buildCrossEntityImpact({
      query: '@vbotma/sdk',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
      sdkOnly: true,
    });
    expect(sdkHit.sdks.some((s) => s.id === 'miniapp-web')).toBe(true);
    expect(sdkHit.miniApps.length).toBeGreaterThan(0);

    const nonSdkMiss = buildCrossEntityImpact({
      query: 'vb-ma-user-contact',
      dataset,
      sdkRegistry,
      miniAppRegistry,
      codebaseRegistry,
      sdkOnly: true,
    });
    expect(nonSdkMiss.sdks).toEqual([]);
    expect(nonSdkMiss.miniApps).toEqual([]);
    expect(nonSdkMiss.flowNodes).toEqual([]);

    const draft = buildCrossEntityVbotWorkDraft({
      ...sdkHit,
      query: '@vbotma/sdk\n  breaking   update',
    });
    expect(draft.title).not.toContain('\n');
    expect(draft.title).toContain('@vbotma/sdk breaking update');
  });
});
