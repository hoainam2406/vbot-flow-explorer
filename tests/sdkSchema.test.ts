import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateSdkRegistry, type SdkRegistryFile } from '../src/data/sdkSchema';

function buildValidRegistry(): SdkRegistryFile {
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
        packageName: 'TelephoneSDK / VBotPhoneSDK.xcframework',
        distribution: 'cocoapods_local',
        lifecycleStatus: 'active',
        currentVersion: '1.1.11',
        publishedVersion: '1.1.11',
        minSupportedVersion: '1.1.10',
        minOsVersion: 'iOS 12.0+',
        owner: 'Mobile iOS Team',
        summary: 'Lõi gọi thoại VoIP cho iOS chạy PJSIP + CallKit + PushKit.',
        coreDependencies: ['PJSIP', 'CallKit', 'PushKit'],
        relatedNodeIds: ['mod-calling', 'call-incoming'],
        releases: [
          {
            version: '1.1.11',
            releaseDate: '2026-11-27',
            channel: 'stable',
            status: 'recommended',
            summary: 'Ổn định audio route CallKit.',
            highlights: ['Tối ưu PushKit handoff'],
            fixes: ['Sửa lỗi mất âm thanh khi đổi Bluetooth'],
            breakingChanges: [],
          },
        ],
        flows: [
          {
            id: 'ios-incoming',
            title: 'Cuộc gọi đến PushKit + CallKit',
            category: 'incoming',
            trigger: 'PushKit VoIP',
            summary: 'Nhận cuộc gọi đến qua CallKit.',
            steps: [
              {
                order: 1,
                title: 'Reset bypass mic',
                layer: 'VBotSIPRuntimePatcher',
                method: 'patchStartIncomingCall()',
                detail: 'Đặt lại cờ bypass và tăng generation.',
              },
            ],
            apiMethods: ['startIncomingCall(payload:)'],
            callbacks: ['callDidAccept()'],
            guards: ['callAttemptGeneration'],
            edgeCases: ['CallKit timeout'],
            codeRefs: ['3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift'],
          },
        ],
        versionSnapshots: [
          {
            id: 'snap-base',
            version: '1.1.10',
            label: 'PJSIP Base',
            era: 'previous',
            releaseDate: '2026-09-11',
            engine: 'PJSIP',
            summary: 'Bản gốc',
            architectureNotes: ['Chưa có patcher'],
            flowSpecs: {
              'ios-incoming': {
                status: 'partial',
                mechanism: 'Gọi trực tiếp VBotPhoneSDK',
                steps: ['PushKit -> CallKit'],
                methods: ['startIncomingCall'],
                guards: [],
                limitations: ['Dính cờ bypass mic'],
                codeRefs: [],
              },
            },
          },
        ],
        capabilities: [
          {
            id: 'cap-incoming',
            title: 'Nhận cuộc gọi đến CallKit',
            domain: 'call_core',
            status: 'patched',
            plainSummary: 'Nhận push VoIP và dựng CallKit.',
            howToUse: 'Gọi startIncomingCall(withPayload:)',
            apiCalls: ['startIncomingCall(withPayload:)'],
            events: ['callDidAccept()'],
            hostUsageRefs: ['3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift'],
            knownLimits: ['Dùng runtime patcher'],
            linkedFlowIds: ['ios-incoming'],
          },
        ],
        mergeDecisions: [
          {
            flowId: 'ios-incoming',
            strategy: 'keep_base',
            risk: 'medium',
            status: 'planned',
            rationale: 'Giữ CallKit ổn định của bản cũ.',
            actionItems: ['Bỏ swizzle'],
          },
        ],
      },
    ],
    compatibilityMatrix: [
      {
        id: 'compat-2-0',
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
        verifiedAt: '2026-11-30',
      },
    ],
  };
}

describe('sdkSchema & validateSdkRegistry', () => {
  it('validates a well-formed SDK registry without errors or warnings', () => {
    const knownNodes = new Set(['mod-calling', 'call-incoming']);
    const result = validateSdkRegistry(buildValidRegistry(), knownNodes);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings).toEqual([]);
      expect(result.data.sdks).toHaveLength(1);
    }
  });

  it('rejects duplicate sdk.id', () => {
    const raw = buildValidRegistry();
    raw.sdks.push({ ...raw.sdks[0], name: 'Duplicate SDK' });
    const result = validateSdkRegistry(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('call-ios'))).toBe(true);
    }
  });

  it('rejects duplicate release version inside the same SDK', () => {
    const raw = buildValidRegistry();
    raw.sdks[0].releases.push({ ...raw.sdks[0].releases[0], summary: 'Dup version' });
    const result = validateSdkRegistry(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('1.1.11'))).toBe(true);
    }
  });

  it('rejects duplicate compatibilityMatrix row id', () => {
    const raw = buildValidRegistry();
    raw.compatibilityMatrix.push({ ...raw.compatibilityMatrix[0], hostRelease: 'Dup Host' });
    const result = validateSdkRegistry(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('compat-2-0'))).toBe(true);
    }
  });

  it('rejects invalid date format and non-http(s) URL', () => {
    const raw = buildValidRegistry();
    raw.updatedAt = '30-11-2026';
    raw.sdks[0].repoUrl = 'ftp://invalid.local/repo';
    const result = validateSdkRegistry(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('emits warnings for missing currentVersion in releases and unknown relatedNodeIds', () => {
    const raw = buildValidRegistry();
    raw.sdks[0].currentVersion = '9.9.9';
    raw.sdks[0].relatedNodeIds = ['mod-calling', 'missing-node'];
    const result = validateSdkRegistry(raw, new Set(['mod-calling']));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings.some((w) => w.includes('9.9.9'))).toBe(true);
      expect(result.warnings.some((w) => w.includes('missing-node'))).toBe(true);
    }
  });

  it('rejects duplicate flow.id and snapshot.id and warns on unknown flowSpecs keys', () => {
    const dupFlow = buildValidRegistry();
    dupFlow.sdks[0].flows.push({ ...dupFlow.sdks[0].flows[0], title: 'Dup flow' });
    const resDupFlow = validateSdkRegistry(dupFlow);
    expect(resDupFlow.ok).toBe(false);

    const dupSnap = buildValidRegistry();
    dupSnap.sdks[0].versionSnapshots.push({
      ...dupSnap.sdks[0].versionSnapshots[0],
      label: 'Dup snap',
    });
    const resDupSnap = validateSdkRegistry(dupSnap);
    expect(resDupSnap.ok).toBe(false);

    const warnSpec = buildValidRegistry();
    warnSpec.sdks[0].versionSnapshots[0].flowSpecs['non-existent-flow'] = {
      status: 'supported',
      mechanism: 'Test',
      steps: [],
      methods: [],
      guards: [],
      limitations: [],
      codeRefs: [],
    };
    const resWarn = validateSdkRegistry(warnSpec);
    expect(resWarn.ok).toBe(true);
    if (resWarn.ok) {
      expect(resWarn.warnings.some((w) => w.includes('non-existent-flow'))).toBe(true);
    }

    const dupCap = buildValidRegistry();
    dupCap.sdks[0].capabilities.push({ ...dupCap.sdks[0].capabilities[0], title: 'Dup cap' });
    expect(validateSdkRegistry(dupCap).ok).toBe(false);

    const dupDecision = buildValidRegistry();
    dupDecision.sdks[0].mergeDecisions.push({
      ...dupDecision.sdks[0].mergeDecisions[0],
      rationale: 'Dup decision',
    });
    expect(validateSdkRegistry(dupDecision).ok).toBe(false);

    const warnLinks = buildValidRegistry();
    warnLinks.sdks[0].capabilities[0].linkedFlowIds.push('missing-linked-flow');
    warnLinks.sdks[0].mergeDecisions[0].flowId = 'missing-decision-flow';
    const resWarnLinks = validateSdkRegistry(warnLinks);
    expect(resWarnLinks.ok).toBe(true);
    if (resWarnLinks.ok) {
      expect(resWarnLinks.warnings.some((w) => w.includes('missing-linked-flow'))).toBe(true);
      expect(resWarnLinks.warnings.some((w) => w.includes('missing-decision-flow'))).toBe(true);
    }
  });

  it('validates the repository data/sdks.json file with zero errors and warnings', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'data/sdks.json'), 'utf8'),
    ) as unknown;
    const result = validateSdkRegistry(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings).toEqual([]);
      expect(result.data.sdks).toHaveLength(7);
      expect(result.data.compatibilityMatrix).toHaveLength(4);
      const distributions = new Set(result.data.sdks.map((s) => s.distribution));
      expect(distributions.has('cloudflare_tgz')).toBe(true);
      expect(distributions.has('github_raw_maven')).toBe(true);
      expect(result.data.sdks.filter((s) => s.visibility === 'public')).toHaveLength(2);

      for (const sdk of result.data.sdks) {
        expect(sdk.flows.length).toBeGreaterThan(0);
        expect(sdk.versionSnapshots.length).toBeGreaterThanOrEqual(2);
        expect(sdk.capabilities.length).toBeGreaterThanOrEqual(3);
      }

      const iosHost = result.data.sdks.find((s) => s.id === 'call-ios-host');
      expect(iosHost).toBeDefined();
      expect(iosHost!.flows).toHaveLength(8);
      expect(iosHost!.mergeDecisions).toHaveLength(8);
      expect(iosHost!.versionSnapshots.map((s) => s.id)).toEqual([
        'ios-host-0.0.1',
        'ios-public-1.1.11',
        'ios-host-1.1.11-patched',
      ]);

      const androidHost = result.data.sdks.find((s) => s.id === 'call-android-private');
      expect(androidHost).toBeDefined();
      expect(androidHost!.flows).toHaveLength(8);
      expect(androidHost!.versionSnapshots).toHaveLength(3);
      const andEras = new Set(androidHost!.versionSnapshots.map((sn) => sn.era));
      expect(andEras).toEqual(new Set(['legacy', 'previous', 'current']));
    }
  });
});
