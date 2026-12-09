import { describe, expect, it } from 'vitest';
import {
  deleteSdkCapability,
  deleteSdkFlow,
  deleteSdkMergeDecision,
  deleteSdkSnapshot,
  upsertSdkCapability,
  upsertSdkFlow,
  upsertSdkMergeDecision,
  upsertSdkSnapshot,
} from '../src/core/sdkDraftStore';
import {
  compareSdkSnapshots,
  computeMergePlanSummary,
  exportSdkDiffMarkdown,
  exportSdkMergeBlueprintMarkdown,
  resolveDefaultSnapshotPair,
} from '../src/core/sdkVersionDiff';
import type { SdkPackage, SdkRegistryFile } from '../src/data/sdkSchema';

function buildHostSdkFixture(): SdkPackage {
  return {
    id: 'call-ios-host',
    group: 'call',
    visibility: 'private',
    platform: 'ios',
    role: 'voip_core',
    name: 'TelephoneSDK (VBot-iOS Host)',
    packageName: 'TelephoneSDK',
    distribution: 'cocoapods_local',
    lifecycleStatus: 'active',
    currentVersion: '1.1.11',
    publishedVersion: '1.1.11',
    minSupportedVersion: '1.1.10',
    minOsVersion: 'iOS 12.0+',
    owner: 'Mobile iOS Team',
    summary: 'Host Call SDK iOS',
    coreDependencies: ['PJSIP', 'CallKit'],
    relatedNodeIds: ['call-incoming'],
    releases: [
      {
        version: '1.1.11',
        releaseDate: '2026-11-27',
        channel: 'stable',
        status: 'recommended',
        summary: 'Current',
        highlights: [],
        fixes: [],
        breakingChanges: [],
      },
    ],
    flows: [
      {
        id: 'flow-incoming',
        title: 'Cuộc gọi đến PushKit + CallKit',
        category: 'incoming',
        trigger: 'PushKit VoIP',
        summary: 'Xử lý gọi đến',
        steps: [
          {
            order: 1,
            title: 'Reset bypass mic',
            layer: 'VBotSIPRuntimePatcher',
            method: 'patchStartIncomingCall()',
            detail: 'Reset bypass',
          },
        ],
        apiMethods: ['startIncomingCall'],
        callbacks: ['callDidAccept'],
        guards: ['callAttemptGeneration'],
        edgeCases: [],
        codeRefs: ['3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift'],
      },
      {
        id: 'flow-listen-1',
        title: 'Giám sát 1# miễn quyền Mic',
        category: 'monitoring',
        trigger: 'number.hasPrefix("1#")',
        summary: 'Nghe lén 1 chiều',
        steps: [
          {
            order: 1,
            title: 'Check 1# prefix',
            layer: 'VBotMonitoringPermissionUtils',
            method: 'isReceiveOnlyMonitoringTarget()',
            detail: 'Bypass mic permission',
          },
        ],
        apiMethods: [],
        callbacks: [],
        guards: ['bypassMicrophonePermissionForListenCall'],
        edgeCases: [],
        codeRefs: [],
      },
      {
        id: 'flow-legacy-only',
        title: 'LinphoneAPI cũ',
        category: 'lifecycle',
        trigger: 'App launch',
        summary: 'Đã loại bỏ',
        steps: [
          {
            order: 1,
            title: 'Init Linphone',
            layer: 'LinphoneAPI',
            detail: 'Old init',
          },
        ],
        apiMethods: [],
        callbacks: [],
        guards: [],
        edgeCases: [],
        codeRefs: [],
      },
      {
        id: 'flow-unchanged',
        title: 'Agent State Socket',
        category: 'socket_auth',
        trigger: 'User change state',
        summary: 'Gửi vbot.user.state',
        steps: [
          {
            order: 1,
            title: 'Send state',
            layer: 'TelephoneSDK',
            detail: 'Send JSON',
          },
        ],
        apiMethods: ['sendUserStateSocket'],
        callbacks: [],
        guards: [],
        edgeCases: [],
        codeRefs: [],
      },
    ],
    versionSnapshots: [
      {
        id: 'snap-legacy',
        version: '1.x',
        label: 'Legacy Linphone',
        era: 'legacy',
        releaseDate: '2025-12-01',
        engine: 'Linphone',
        summary: 'Legacy',
        architectureNotes: ['Dùng LinphoneAPI'],
        flowSpecs: {
          'flow-incoming': {
            status: 'partial',
            mechanism: 'CallKitProviderDelegate cũ',
            steps: ['PushKit -> Linphone'],
            methods: ['startIncoming'],
            guards: [],
            limitations: ['Dễ kẹt callEarlied'],
            codeRefs: [],
          },
          'flow-legacy-only': {
            status: 'supported',
            mechanism: 'LinphoneCore',
            steps: ['Boot Linphone'],
            methods: ['LinphoneAPI.init'],
            guards: [],
            limitations: [],
            codeRefs: [],
          },
          'flow-unchanged': {
            status: 'supported',
            mechanism: 'vbot.user.state',
            steps: ['Send state'],
            methods: ['sendUserStateSocket'],
            guards: [],
            limitations: [],
            codeRefs: [],
          },
        },
      },
      {
        id: 'snap-prev',
        version: '1.1.10',
        label: 'PJSIP 1.1.10 Base',
        era: 'previous',
        releaseDate: '2026-09-11',
        engine: 'PJSIP 1.1.10',
        summary: 'Base',
        architectureNotes: ['Chưa có RuntimePatcher'],
        flowSpecs: {
          'flow-incoming': {
            status: 'supported',
            mechanism: 'VBotPhoneSDK trực tiếp',
            steps: ['PushKit -> VBotPhone'],
            methods: ['startIncomingCall'],
            guards: [],
            limitations: ['Dính cờ bypass mic từ cuộc gọi trước'],
            codeRefs: [],
          },
          'flow-unchanged': {
            status: 'supported',
            mechanism: 'vbot.user.state',
            steps: ['Send state'],
            methods: ['sendUserStateSocket'],
            guards: [],
            limitations: [],
            codeRefs: [],
          },
        },
      },
      {
        id: 'snap-current',
        version: '1.1.11',
        label: 'TelephoneSDK 1.1.11 Host',
        era: 'current',
        releaseDate: '2026-11-27',
        engine: 'PJSIP 1.1.11 + VBotSIPRuntimePatcher',
        summary: 'Current',
        architectureNotes: ['13 ObjC Runtime Swizzles'],
        flowSpecs: {
          'flow-incoming': {
            status: 'supported',
            mechanism: 'VBotPhoneSDK + patchStartIncomingCall',
            steps: ['Reset bypass', 'PushKit -> CallKit'],
            methods: ['startIncomingCall', 'patchStartIncomingCall'],
            guards: ['callAttemptGeneration'],
            limitations: [],
            codeRefs: ['3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift'],
          },
          'flow-listen-1': {
            status: 'supported',
            mechanism: 'SPEAKER_ONLY + muted=YES',
            steps: ['Bypass mic permission', 'Open speaker-only device'],
            methods: ['isReceiveOnlyMonitoringTarget'],
            guards: ['bypassMicrophonePermissionForListenCall'],
            limitations: [],
            codeRefs: ['3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift'],
          },
          'flow-unchanged': {
            status: 'supported',
            mechanism: 'vbot.user.state',
            steps: ['Send state'],
            methods: ['sendUserStateSocket'],
            guards: [],
            limitations: [],
            codeRefs: [],
          },
        },
      },
    ],
    capabilities: [],
    mergeDecisions: [],
  };
}

describe('sdkVersionDiff', () => {
  it('resolves default snapshot pair favoring previous -> current', () => {
    const sdk = buildHostSdkFixture();
    expect(resolveDefaultSnapshotPair(sdk)).toEqual({
      baseId: 'snap-prev',
      targetId: 'snap-current',
    });
  });

  it('compares legacy vs current snapshots with accurate added, changed, removed, unchanged & resolvedLimitations', () => {
    const sdk = buildHostSdkFixture();
    const report = compareSdkSnapshots(sdk, 'snap-legacy', 'snap-current');
    expect(report).not.toBeNull();
    if (!report) return;

    expect(report.engineChanged).toBe(true);
    expect(report.counts).toEqual({
      added: 1,
      changed: 1,
      removed: 1,
      unchanged: 1,
      total: 4,
    });

    const incoming = report.items.find((i) => i.flowId === 'flow-incoming');
    expect(incoming?.change).toBe('changed');
    expect(incoming?.addedGuards).toEqual(['callAttemptGeneration']);
    expect(incoming?.addedMethods).toContain('patchStartIncomingCall');
    expect(incoming?.resolvedLimitations).toEqual(['Dễ kẹt callEarlied']);

    const listen = report.items.find((i) => i.flowId === 'flow-listen-1');
    expect(listen?.change).toBe('added');

    const legacyOnly = report.items.find((i) => i.flowId === 'flow-legacy-only');
    expect(legacyOnly?.change).toBe('removed');

    const md = exportSdkDiffMarkdown(sdk, report);
    expect(md).toContain('# So sánh phiên bản SDK: TelephoneSDK (VBot-iOS Host)');
    expect(md).toContain('Legacy Linphone');
    expect(md).toContain('TelephoneSDK 1.1.11 Host');
    expect(md).toContain('Dễ kẹt callEarlied');
  });

  it('supports flow and snapshot CRUD in sdkDraftStore', () => {
    const sdk = buildHostSdkFixture();
    const registry: SdkRegistryFile = {
      schemaVersion: '1.0',
      updatedAt: '2026-12-01',
      sdks: [sdk],
      compatibilityMatrix: [],
    };

    const addFlowRes = upsertSdkFlow(registry, sdk.id, {
      ...sdk.flows[0],
      id: 'flow-extra',
      title: 'Extra Flow',
    });
    expect(addFlowRes.ok).toBe(true);
    if (!addFlowRes.ok) return;
    expect(addFlowRes.data.sdks[0].flows).toHaveLength(5);

    const delFlowRes = deleteSdkFlow(addFlowRes.data, sdk.id, 'flow-extra');
    expect(delFlowRes.ok).toBe(true);
    if (!delFlowRes.ok) return;
    expect(delFlowRes.data.sdks[0].flows).toHaveLength(4);

    const addSnapRes = upsertSdkSnapshot(delFlowRes.data, sdk.id, {
      ...sdk.versionSnapshots[0],
      id: 'snap-ref',
      era: 'reference',
      label: 'Reference Snapshot',
    });
    expect(addSnapRes.ok).toBe(true);
    if (!addSnapRes.ok) return;
    expect(addSnapRes.data.sdks[0].versionSnapshots).toHaveLength(4);

    const delSnapRes = deleteSdkSnapshot(addSnapRes.data, sdk.id, 'snap-ref');
    expect(delSnapRes.ok).toBe(true);
    if (!delSnapRes.ok) return;
    expect(delSnapRes.data.sdks[0].versionSnapshots).toHaveLength(3);
  });

  it('computes merge plan summary, exports Merge Blueprint Markdown, and mutates capabilities & mergeDecisions', () => {
    const sdk = buildHostSdkFixture();
    const registry: SdkRegistryFile = {
      schemaVersion: '1.0',
      updatedAt: '2026-12-01',
      sdks: [sdk],
      compatibilityMatrix: [],
    };

    const capRes = upsertSdkCapability(registry, sdk.id, {
      id: 'cap-incoming',
      title: 'Nhận cuộc gọi đến',
      domain: 'call_core',
      status: 'patched',
      plainSummary: 'Nhận cuộc gọi đến PushKit.',
      howToUse: 'Gọi startIncomingCall()',
      apiCalls: ['startIncomingCall'],
      events: ['callDidAccept'],
      hostUsageRefs: [],
      knownLimits: [],
      linkedFlowIds: ['flow-incoming'],
    });
    expect(capRes.ok).toBe(true);
    if (!capRes.ok) return;
    expect(capRes.data.sdks[0].capabilities).toHaveLength(1);

    const decRes1 = upsertSdkMergeDecision(capRes.data, sdk.id, {
      flowId: 'flow-incoming',
      strategy: 'keep_base',
      risk: 'high',
      status: 'in_progress',
      rationale: 'Giữ luồng CallKit ổn định của bản cũ.',
      actionItems: ['Bỏ swizzle'],
      owner: 'iOS Team',
    });
    expect(decRes1.ok).toBe(true);
    if (!decRes1.ok) return;

    const decRes2 = upsertSdkMergeDecision(decRes1.data, sdk.id, {
      flowId: 'flow-listen-1',
      strategy: 'hybrid',
      risk: 'medium',
      status: 'done',
      rationale: 'Đưa logic 1# vào core.',
      actionItems: [],
    });
    expect(decRes2.ok).toBe(true);
    if (!decRes2.ok) return;

    const updatedSdk = decRes2.data.sdks[0];
    const report = compareSdkSnapshots(updatedSdk, 'snap-legacy', 'snap-current');
    expect(report).not.toBeNull();
    if (!report) return;

    const summary = computeMergePlanSummary(report.items, updatedSdk.mergeDecisions);
    expect(summary).toEqual({
      total: 4,
      keepBase: 1,
      takeTarget: 0,
      hybrid: 1,
      drop: 0,
      undecided: 2,
      done: 1,
      highRisk: 1,
    });

    const md = exportSdkMergeBlueprintMarkdown(updatedSdk, report, updatedSdk.mergeDecisions);
    expect(md).toContain('# Đặc tả Kế hoạch Gộp SDK: TelephoneSDK (VBot-iOS Host)');
    expect(md).toContain('Giữ bản cũ');
    expect(md).toContain('Gộp cả hai');
    expect(md).toContain('Bỏ swizzle');

    const delDecRes = deleteSdkMergeDecision(decRes2.data, sdk.id, 'flow-listen-1');
    expect(delDecRes.ok).toBe(true);
    if (!delDecRes.ok) return;
    expect(delDecRes.data.sdks[0].mergeDecisions).toHaveLength(1);

    const delCapRes = deleteSdkCapability(delDecRes.data, sdk.id, 'cap-incoming');
    expect(delCapRes.ok).toBe(true);
    if (!delCapRes.ok) return;
    expect(delCapRes.data.sdks[0].capabilities).toHaveLength(0);
  });
});
