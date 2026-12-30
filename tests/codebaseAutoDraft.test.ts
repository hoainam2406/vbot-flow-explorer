// tests/codebaseAutoDraft.test.ts
import { describe, expect, it } from 'vitest';
import {
  draftMissingCodebaseEntries,
  isSafeCodebaseRelativePath,
} from '../src/core/codebaseAutoDraft';
import type { FlowCodeRefRecord } from '../src/core/codebaseNavigatorEngine';
import type { CodebaseScanReport } from '../src/core/codebaseScanClient';
import {
  CodebaseFileEntrySchema,
  validateCodebaseRegistry,
  type CodebaseRegistryFile,
} from '../src/data/codebaseSchema';

function makeRegistry(files: CodebaseRegistryFile['files'] = []): CodebaseRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-12-25',
    layers: [
      {
        id: 'app_shell',
        name: 'App Shell',
        description: 'App entry points',
        order: 1,
        color: 'indigo',
      },
      {
        id: 'service_api',
        name: 'Service / API',
        description: 'Business services',
        order: 2,
        color: 'cyan',
      },
      {
        id: 'ui_screen',
        name: 'UI Screen',
        description: 'UI screens',
        order: 3,
        color: 'emerald',
      },
    ],
    files,
    playbooks: [],
  };
}

function makeUncoveredRef(
  ref: string,
  platform: 'ios' | 'android',
  nodeIds: string[] = ['node-a'],
): FlowCodeRefRecord {
  return {
    ref,
    normalizedPath: ref.toLowerCase(),
    platform,
    nodeIds,
    nodeLabels: nodeIds,
    parityAlerts: [],
    edgeCases: [],
  };
}

describe('isSafeCodebaseRelativePath', () => {
  it('accepts clean relative iOS and Android source paths', () => {
    expect(isSafeCodebaseRelativePath('VBot/Calls/CallManager.swift')).toBe(true);
    expect(isSafeCodebaseRelativePath('app/src/main/java/CallActivity.kt')).toBe(true);
    expect(isSafeCodebaseRelativePath('VBot-Android/app/src/main/java/com/vpmedia/vbot/Main.kt')).toBe(true);
    expect(isSafeCodebaseRelativePath('VBot/Utils/foo.bar-baz_1.swift')).toBe(true);
  });

  it('rejects traversal, absolute paths, drive letters, backslashes, control chars, percent-encoding, colons, empty/dot segments, and sensitive paths', () => {
    const unsafePaths = [
      '',
      '   ',
      '../secret.swift',
      'VBot/../../etc/passwd',
      'VBot/..',
      'foo/.. /bar',
      '/etc/passwd',
      '/VBot/CallManager.swift',
      'C:\\Users\\dev\\File.kt',
      'D:/repos/VBot/File.swift',
      'file:///etc/passwd',
      'https://example.com/a.swift',
      'a.swift:stream',
      'VBot\\Calls\\CallManager.swift',
      'VBot/Calls/Call\0Manager.swift',
      'VBot/Calls/Call\rManager.swift',
      'VBot/Calls/Call\nManager.swift',
      'VBot/Calls/Call\tManager.swift',
      '%2e%2e/etc/passwd',
      '%252e%252e',
      'VBot/%2fetc/passwd',
      './a.swift',
      'VBot/./a.swift',
      'a//b.swift',
      '.git/config',
      'VBot/.git/HEAD',
      '.env',
      '.env.local',
      'app/.env.production',
      'cert.pem',
      'certs/client.p12',
      'android/release.keystore',
      'android/signing.jks',
    ];
    for (const p of unsafePaths) {
      expect(isSafeCodebaseRelativePath(p), `expected unsafe: ${JSON.stringify(p)}`).toBe(false);
    }
  });

  it('enforces isSafeCodebaseRelativePath directly in CodebaseFileEntrySchema.path', () => {
    const base = {
      id: 'ios-sample',
      platform: 'ios' as const,
      layerId: 'service_api',
      domain: 'calling' as const,
      criticality: 'normal' as const,
      responsibility: 'Test',
      whenToEdit: 'Test',
    };
    expect(
      CodebaseFileEntrySchema.safeParse({ ...base, path: 'VBot/Calls/CallManager.swift' }).success,
    ).toBe(true);
    for (const badPath of [
      '../etc/passwd',
      '%2e%2e/etc/passwd',
      'foo/.. /bar',
      'file:///etc/passwd',
      'VBot/Calls/Call\rManager.swift',
      'VBot/a.swift\n',
      'a.swift:stream',
      './a.swift',
      'a//b.swift',
      '.git/config',
      '.env.local',
      'cert.pem',
    ]) {
      expect(
        CodebaseFileEntrySchema.safeParse({ ...base, path: badPath }).success,
        `schema should reject: ${badPath}`,
      ).toBe(false);
    }
  });
});

describe('draftMissingCodebaseEntries', () => {
  it('drafts schema-valid entries via createQuickFileEntryFromCodeRef and attaches scan symbols', () => {
    const registry = makeRegistry([
      {
        id: 'ios-call-manager',
        platform: 'ios',
        path: 'VBot/Calls/CallManager.swift',
        layerId: 'service_api',
        domain: 'calling',
        criticality: 'core',
        responsibility: 'Quản lý cuộc gọi iOS.',
        whenToEdit: 'Khi sửa call flow.',
        symbols: [],
        counterpartFileIds: [],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
    ]);

    const scanReport: CodebaseScanReport = {
      ok: true,
      checkedIos: true,
      checkedAndroid: true,
      managedResults: [],
      untrackedFlowRefs: [
        {
          ref: 'VBot/Calls/CallForwardService.swift',
          platform: 'ios',
          exists: true,
          resolvedRelPath: 'VBot/Calls/CallForwardService.swift',
          discoveredSymbols: [
            { name: 'CallForwardService', kind: 'class', line: 12 },
            { name: 'forwardCall', kind: 'func', line: 48 },
          ],
        },
      ],
      untrackedRepoFiles: [],
      totalUntrackedRepoCount: 0,
    };

    const uncoveredRefs: FlowCodeRefRecord[] = [
      makeUncoveredRef('VBot/Calls/CallForwardService.swift', 'ios', ['call-forward']),
      makeUncoveredRef('app/src/main/java/CallActivity.kt', 'android', ['call-screen']),
    ];

    const result = draftMissingCodebaseEntries({
      uncoveredRefs,
      registry,
      scanReport,
    });

    expect(result.skipped).toEqual([]);
    expect(result.entries).toHaveLength(2);

    const iosEntry = result.entries[0]!;
    expect(iosEntry.platform).toBe('ios');
    expect(iosEntry.path).toBe('VBot/Calls/CallForwardService.swift');
    expect(iosEntry.relatedNodeIds).toEqual(['call-forward']);
    expect(iosEntry.symbols).toEqual([
      {
        name: 'CallForwardService',
        kind: 'class',
        role: 'Khai báo class tại dòng 12',
        lineHint: 12,
      },
      {
        name: 'forwardCall',
        kind: 'func',
        role: 'Khai báo func tại dòng 48',
        lineHint: 48,
      },
    ]);

    const nextRegistry: CodebaseRegistryFile = {
      ...registry,
      files: [...registry.files, ...result.entries],
    };
    const validation = validateCodebaseRegistry(nextRegistry);
    expect(validation.ok).toBe(true);
  });

  it('skips unsafe paths with clear reason and never emits traversal entries', () => {
    const registry = makeRegistry();
    const result = draftMissingCodebaseEntries({
      uncoveredRefs: [
        makeUncoveredRef('../etc/passwd', 'ios'),
        makeUncoveredRef('/abs/path/Foo.swift', 'ios'),
        makeUncoveredRef('C:\\Windows\\System32\\a.kt', 'android'),
        makeUncoveredRef('VBot/Bad\0Path.swift', 'ios'),
        makeUncoveredRef('VBot/Safe/GoodFile.swift', 'ios'),
      ],
      registry,
    });

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.path).toBe('VBot/Safe/GoodFile.swift');
    expect(result.skipped).toHaveLength(4);
    for (const s of result.skipped) {
      expect(s.reason.length).toBeGreaterThan(0);
    }
  });

  it('deduplicates against registry.files and within uncoveredRefs, and guarantees unique IDs', () => {
    const registry = makeRegistry([
      {
        id: 'ios-call-manager',
        platform: 'ios',
        path: 'VBot/Calls/CallManager.swift',
        layerId: 'service_api',
        domain: 'calling',
        criticality: 'normal',
        responsibility: 'Existing',
        whenToEdit: 'Existing',
        symbols: [],
        counterpartFileIds: [],
        dependsOnFileIds: [],
        pitfalls: [],
        relatedNodeIds: [],
        relatedSdkIds: [],
      },
    ]);

    const result = draftMissingCodebaseEntries({
      uncoveredRefs: [
        // Already in registry (exact + different case)
        makeUncoveredRef('vbot/calls/callmanager.swift', 'ios'),
        // Two different paths sharing same filename -> ID collision must suffix -2
        makeUncoveredRef('VBot/FeatureA/CallManager.swift', 'ios'),
        makeUncoveredRef('VBot/FeatureB/CallManager.swift', 'ios'),
        // Duplicate of FeatureA path
        makeUncoveredRef('VBot/FeatureA/CallManager.swift', 'ios'),
      ],
      registry,
    });

    expect(result.entries).toHaveLength(2);
    expect(result.entries.map((e) => e.id)).toEqual([
      'ios-call-manager-2',
      'ios-call-manager-3',
    ]);
    expect(result.skipped.length).toBeGreaterThanOrEqual(2);

    const validation = validateCodebaseRegistry({
      ...registry,
      files: [...registry.files, ...result.entries],
    });
    expect(validation.ok).toBe(true);
  });
});
