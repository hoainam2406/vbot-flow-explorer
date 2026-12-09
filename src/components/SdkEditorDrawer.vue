<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AlertCircle, Plus, Save, Trash2, X } from 'lucide-vue-next';
import {
  SDK_CAPABILITY_DOMAIN_LABELS,
  SDK_CAPABILITY_STATUS_LABELS,
  SDK_COMPAT_STATUS_LABELS,
  SDK_DISTRIBUTION_LABELS,
  SDK_FLOW_CATEGORY_LABELS,
  SDK_GROUP_LABELS,
  SDK_LIFECYCLE_LABELS,
  SDK_PLATFORM_LABELS,
  SDK_RELEASE_CHANNEL_LABELS,
  SDK_RELEASE_STATUS_LABELS,
  SDK_ROLE_LABELS,
  SDK_SNAPSHOT_ERA_LABELS,
  SDK_SNAPSHOT_FLOW_STATUS_LABELS,
  SDK_VISIBILITY_LABELS,
} from '../core/sdkEngine';
import {
  SdkCapabilitySchema,
  SdkCompatibilityRowSchema,
  SdkLogicFlowSchema,
  SdkPackageSchema,
  SdkReleaseEntrySchema,
  SdkVersionSnapshotSchema,
  type SdkCapability,
  type SdkCapabilityDomain,
  type SdkCapabilityStatus,
  type SdkCompatibilityRow,
  type SdkCompatibilityStatus,
  type SdkDistribution,
  type SdkFlowCategory,
  type SdkFlowSnapshotEntry,
  type SdkGroup,
  type SdkLifecycleStatus,
  type SdkLogicFlow,
  type SdkPackage,
  type SdkPlatform,
  type SdkReleaseChannel,
  type SdkReleaseEntry,
  type SdkReleaseStatus,
  type SdkRole,
  type SdkSnapshotEra,
  type SdkSnapshotFlowStatus,
  type SdkVersionSnapshot,
  type SdkVisibility,
} from '../data/sdkSchema';

export type SdkEditorMode =
  | 'sdk'
  | 'release'
  | 'compatibility'
  | 'flow'
  | 'snapshot'
  | 'capability';

export type SdkEditorPayload =
  | { mode: 'sdk'; pkg: SdkPackage; originalId?: string }
  | {
      mode: 'release';
      sdkId: string;
      release: SdkReleaseEntry;
      syncCurrentVersion: boolean;
      originalVersion?: string;
    }
  | { mode: 'compatibility'; row: SdkCompatibilityRow; originalId?: string }
  | { mode: 'flow'; sdkId: string; flow: SdkLogicFlow; originalFlowId?: string }
  | {
      mode: 'snapshot';
      sdkId: string;
      snapshot: SdkVersionSnapshot;
      originalSnapshotId?: string;
    }
  | {
      mode: 'capability';
      sdkId: string;
      capability: SdkCapability;
      originalCapabilityId?: string;
    };

const props = defineProps<{
  open: boolean;
  mode: SdkEditorMode;
  initialSdk?: SdkPackage | null;
  initialRelease?: SdkReleaseEntry | null;
  targetSdkId?: string;
  targetSdkName?: string;
  targetSdkFlows?: SdkLogicFlow[];
  initialCompatibility?: SdkCompatibilityRow | null;
  initialFlow?: SdkLogicFlow | null;
  initialSnapshot?: SdkVersionSnapshot | null;
  initialCapability?: SdkCapability | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  submit: [payload: SdkEditorPayload];
}>();

const todayStr = () => new Date().toISOString().slice(0, 10);

const parseLines = (raw: string): string[] =>
  raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

const parseCommaOrLines = (raw: string): string[] =>
  raw
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const errorMsg = ref('');

// --- SDK Package fields ---
const sdkId = ref('');
const sdkGroup = ref<SdkGroup>('call');
const sdkVisibility = ref<SdkVisibility>('private');
const sdkPlatform = ref<SdkPlatform>('ios');
const sdkRole = ref<SdkRole>('voip_core');
const sdkName = ref('');
const sdkPackageName = ref('');
const sdkDistribution = ref<SdkDistribution>('cocoapods_local');
const sdkLifecycleStatus = ref<SdkLifecycleStatus>('active');
const sdkCurrentVersion = ref('');
const sdkPublishedVersion = ref('');
const sdkMinSupportedVersion = ref('');
const sdkMinOsVersion = ref('');
const sdkProtocolVersion = ref('');
const sdkOwner = ref('');
const sdkRepoUrl = ref('');
const sdkSourceRepo = ref('');
const sdkPublishRepo = ref('');
const sdkTrackingBranch = ref('');
const sdkSummary = ref('');
const sdkDependenciesText = ref('');
const sdkRelatedNodesText = ref('');

// --- Release fields ---
const relVersion = ref('');
const relDate = ref(todayStr());
const relChannel = ref<SdkReleaseChannel>('stable');
const relStatus = ref<SdkReleaseStatus>('recommended');
const relMinOsVersion = ref('');
const relProtocolVersion = ref('');
const relSummary = ref('');
const relHighlightsText = ref('');
const relFixesText = ref('');
const relBreakingText = ref('');
const relMigrationNotes = ref('');
const relWorkTaskUrl = ref('');
const relSyncCurrentVersion = ref(true);

// --- Compatibility row fields ---
const compatId = ref('');
const compatHostRelease = ref('');
const compatBranch = ref('');
const compatStatus = ref<SdkCompatibilityStatus>('verified');
const compatCallIos = ref('');
const compatCallAndroid = ref('');
const compatMiniAppIos = ref('');
const compatMiniAppAndroid = ref('');
const compatMiniAppWeb = ref('');
const compatMinIosOs = ref('');
const compatMinAndroidApi = ref('');
const compatVerifiedAt = ref(todayStr());
const compatNotes = ref('');

// --- Logic Flow fields ---
interface FlowStepFormItem {
  order: number;
  title: string;
  layer: string;
  method: string;
  detail: string;
  guardCondition: string;
  codeRef: string;
  symbolQuery: string;
}

const createEmptyStep = (order: number): FlowStepFormItem => ({
  order,
  title: '',
  layer: '',
  method: '',
  detail: '',
  guardCondition: '',
  codeRef: '',
  symbolQuery: '',
});

const flowId = ref('');
const flowTitle = ref('');
const flowCategory = ref<SdkFlowCategory>('lifecycle');
const flowTrigger = ref('');
const flowSummary = ref('');
const flowSteps = ref<FlowStepFormItem[]>([createEmptyStep(1)]);
const flowApiMethodsText = ref('');
const flowCallbacksText = ref('');
const flowGuardsText = ref('');
const flowEdgeCasesText = ref('');
const flowCodeRefsText = ref('');

const addFlowStep = () => {
  flowSteps.value.push(createEmptyStep(flowSteps.value.length + 1));
};

const removeFlowStep = (idx: number) => {
  if (flowSteps.value.length <= 1) return;
  flowSteps.value.splice(idx, 1);
  flowSteps.value.forEach((step, index) => {
    step.order = index + 1;
  });
};

// --- Version Snapshot fields ---
interface SnapshotFlowSpecFormItem {
  included: boolean;
  flowId: string;
  flowTitle: string;
  status: SdkSnapshotFlowStatus;
  mechanism: string;
  stepsText: string;
  methodsText: string;
  guardsText: string;
  limitationsText: string;
  codeRefsText: string;
}

const snapId = ref('');
const snapVersion = ref('');
const snapLabel = ref('');
const snapEra = ref<SdkSnapshotEra>('current');
const snapReleaseDate = ref(todayStr());
const snapEngine = ref('');
const snapSummary = ref('');
const snapArchitectureNotesText = ref('');
const snapFlowSpecs = ref<SnapshotFlowSpecFormItem[]>([]);

// --- Capability fields ---
const capId = ref('');
const capTitle = ref('');
const capDomain = ref<SdkCapabilityDomain>('call_core');
const capStatus = ref<SdkCapabilityStatus>('stable');
const capPlainSummary = ref('');
const capHowToUse = ref('');
const capApiCallsText = ref('');
const capEventsText = ref('');
const capHostRefsText = ref('');
const capKnownLimitsText = ref('');
const capLinkedFlowIds = ref<string[]>([]);

const toggleCapLinkedFlow = (flowId: string) => {
  if (capLinkedFlowIds.value.includes(flowId)) {
    capLinkedFlowIds.value = capLinkedFlowIds.value.filter((id) => id !== flowId);
  } else {
    capLinkedFlowIds.value = [...capLinkedFlowIds.value, flowId];
  }
};

const isEditing = computed(() => {
  if (props.mode === 'sdk') return Boolean(props.initialSdk);
  if (props.mode === 'release') return Boolean(props.initialRelease);
  if (props.mode === 'flow') return Boolean(props.initialFlow);
  if (props.mode === 'snapshot') return Boolean(props.initialSnapshot);
  if (props.mode === 'capability') return Boolean(props.initialCapability);
  return Boolean(props.initialCompatibility);
});

const drawerTitle = computed(() => {
  if (props.mode === 'sdk') {
    return props.initialSdk ? `Chỉnh sửa SDK: ${props.initialSdk.name}` : 'Thêm gói SDK mới';
  }
  if (props.mode === 'release') {
    return props.initialRelease
      ? `Chỉnh sửa Release v${props.initialRelease.version}`
      : `Thêm Release mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'flow') {
    return props.initialFlow
      ? `Chỉnh sửa luồng: ${props.initialFlow.title}`
      : `Thêm luồng & logic mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'snapshot') {
    return props.initialSnapshot
      ? `Chỉnh sửa mốc SDK: ${props.initialSnapshot.label}`
      : `Thêm mốc phiên bản SDK${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  if (props.mode === 'capability') {
    return props.initialCapability
      ? `Chỉnh sửa chức năng: ${props.initialCapability.title}`
      : `Thêm chức năng SDK mới${props.targetSdkName ? ` — ${props.targetSdkName}` : ''}`;
  }
  return props.initialCompatibility
    ? `Chỉnh sửa ma trận: ${props.initialCompatibility.hostRelease}`
    : 'Thêm dòng Ma trận tương thích';
});

watch(
  () =>
    [
      props.open,
      props.mode,
      props.initialSdk,
      props.initialRelease,
      props.initialCompatibility,
      props.initialFlow,
      props.initialSnapshot,
      props.initialCapability,
      props.targetSdkFlows,
    ] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    errorMsg.value = '';

    if (props.mode === 'sdk') {
      const s = props.initialSdk;
      sdkId.value = s?.id ?? '';
      sdkGroup.value = s?.group ?? 'call';
      sdkVisibility.value = s?.visibility ?? 'private';
      sdkPlatform.value = s?.platform ?? 'ios';
      sdkRole.value = s?.role ?? (sdkGroup.value === 'call' ? 'voip_core' : 'miniapp_client');
      sdkName.value = s?.name ?? '';
      sdkPackageName.value = s?.packageName ?? '';
      sdkDistribution.value = s?.distribution ?? 'cocoapods_local';
      sdkLifecycleStatus.value = s?.lifecycleStatus ?? 'active';
      sdkCurrentVersion.value = s?.currentVersion ?? '1.0.0';
      sdkPublishedVersion.value = s?.publishedVersion ?? '';
      sdkMinSupportedVersion.value = s?.minSupportedVersion ?? '1.0.0';
      sdkMinOsVersion.value = s?.minOsVersion ?? 'iOS 15.0+';
      sdkProtocolVersion.value = s?.protocolVersion ?? '';
      sdkOwner.value = s?.owner ?? 'Mobile Team';
      sdkRepoUrl.value = s?.repoUrl ?? '';
      sdkSourceRepo.value = s?.sourceRepo ?? '';
      sdkPublishRepo.value = s?.publishRepo ?? '';
      sdkTrackingBranch.value = s?.trackingBranch ?? '';
      sdkSummary.value = s?.summary ?? '';
      sdkDependenciesText.value = (s?.coreDependencies ?? []).join('\n');
      sdkRelatedNodesText.value = (s?.relatedNodeIds ?? []).join(', ');
      return;
    }

    if (props.mode === 'release') {
      const r = props.initialRelease;
      relVersion.value = r?.version ?? '';
      relDate.value = r?.releaseDate ?? todayStr();
      relChannel.value = r?.channel ?? 'stable';
      relStatus.value = r?.status ?? 'recommended';
      relMinOsVersion.value = r?.minOsVersion ?? '';
      relProtocolVersion.value = r?.protocolVersion ?? '';
      relSummary.value = r?.summary ?? '';
      relHighlightsText.value = (r?.highlights ?? []).join('\n');
      relFixesText.value = (r?.fixes ?? []).join('\n');
      relBreakingText.value = (r?.breakingChanges ?? []).join('\n');
      relMigrationNotes.value = r?.migrationNotes ?? '';
      relWorkTaskUrl.value = r?.workTaskUrl ?? '';
      relSyncCurrentVersion.value = r ? r.status === 'recommended' : true;
      return;
    }

    if (props.mode === 'flow') {
      const f = props.initialFlow;
      flowId.value = f?.id ?? '';
      flowTitle.value = f?.title ?? '';
      flowCategory.value = f?.category ?? 'lifecycle';
      flowTrigger.value = f?.trigger ?? '';
      flowSummary.value = f?.summary ?? '';
      flowSteps.value =
        f && f.steps.length > 0
          ? f.steps.map((s, idx) => ({
              order: s.order || idx + 1,
              title: s.title,
              layer: s.layer,
              method: s.method ?? '',
              detail: s.detail,
              guardCondition: s.guardCondition ?? '',
              codeRef: s.codeRef ?? '',
              symbolQuery: s.symbolQuery ?? '',
            }))
          : [createEmptyStep(1)];
      flowApiMethodsText.value = (f?.apiMethods ?? []).join('\n');
      flowCallbacksText.value = (f?.callbacks ?? []).join('\n');
      flowGuardsText.value = (f?.guards ?? []).join('\n');
      flowEdgeCasesText.value = (f?.edgeCases ?? []).join('\n');
      flowCodeRefsText.value = (f?.codeRefs ?? []).join('\n');
      return;
    }

    if (props.mode === 'snapshot') {
      const sn = props.initialSnapshot;
      snapId.value = sn?.id ?? '';
      snapVersion.value = sn?.version ?? '';
      snapLabel.value = sn?.label ?? '';
      snapEra.value = sn?.era ?? 'current';
      snapReleaseDate.value = sn?.releaseDate ?? todayStr();
      snapEngine.value = sn?.engine ?? '';
      snapSummary.value = sn?.summary ?? '';
      snapArchitectureNotesText.value = (sn?.architectureNotes ?? []).join('\n');

      const flows = props.targetSdkFlows ?? [];
      const specMap = sn?.flowSpecs ?? {};
      const seen = new Set<string>();
      const rows: SnapshotFlowSpecFormItem[] = [];
      for (const flow of flows) {
        seen.add(flow.id);
        const existing = specMap[flow.id];
        rows.push({
          included: Boolean(existing),
          flowId: flow.id,
          flowTitle: flow.title,
          status: existing?.status ?? 'supported',
          mechanism: existing?.mechanism ?? '',
          stepsText: (existing?.steps ?? []).join('\n'),
          methodsText: (existing?.methods ?? []).join('\n'),
          guardsText: (existing?.guards ?? []).join('\n'),
          limitationsText: (existing?.limitations ?? []).join('\n'),
          codeRefsText: (existing?.codeRefs ?? []).join('\n'),
        });
      }
      for (const [k, existing] of Object.entries(specMap)) {
        if (seen.has(k)) continue;
        rows.push({
          included: true,
          flowId: k,
          flowTitle: k,
          status: existing.status,
          mechanism: existing.mechanism,
          stepsText: (existing.steps ?? []).join('\n'),
          methodsText: (existing.methods ?? []).join('\n'),
          guardsText: (existing.guards ?? []).join('\n'),
          limitationsText: (existing.limitations ?? []).join('\n'),
          codeRefsText: (existing.codeRefs ?? []).join('\n'),
        });
      }
      snapFlowSpecs.value = rows;
      return;
    }

    if (props.mode === 'capability') {
      const cap = props.initialCapability;
      capId.value = cap?.id ?? '';
      capTitle.value = cap?.title ?? '';
      capDomain.value = cap?.domain ?? 'call_core';
      capStatus.value = cap?.status ?? 'stable';
      capPlainSummary.value = cap?.plainSummary ?? '';
      capHowToUse.value = cap?.howToUse ?? '';
      capApiCallsText.value = (cap?.apiCalls ?? []).join('\n');
      capEventsText.value = (cap?.events ?? []).join('\n');
      capHostRefsText.value = (cap?.hostUsageRefs ?? []).join('\n');
      capKnownLimitsText.value = (cap?.knownLimits ?? []).join('\n');
      capLinkedFlowIds.value = [...(cap?.linkedFlowIds ?? [])];
      return;
    }

    const c = props.initialCompatibility;
    compatId.value = c?.id ?? `compat-${Date.now().toString(36)}`;
    compatHostRelease.value = c?.hostRelease ?? '';
    compatBranch.value = c?.branch ?? '';
    compatStatus.value = c?.status ?? 'testing';
    compatCallIos.value = c?.callIosVersion ?? '2.1.0';
    compatCallAndroid.value = c?.callAndroidVersion ?? '2.1.0';
    compatMiniAppIos.value = c?.miniAppHostIosVersion ?? '2.0.3';
    compatMiniAppAndroid.value = c?.miniAppHostAndroidVersion ?? '2.0.2';
    compatMiniAppWeb.value = c?.miniAppWebSdkRange ?? '^1.4.2';
    compatMinIosOs.value = c?.minIosOs ?? 'iOS 14.0+';
    compatMinAndroidApi.value = c?.minAndroidApi ?? 'API 26';
    compatVerifiedAt.value = c?.verifiedAt ?? todayStr();
    compatNotes.value = c?.notes ?? '';
  },
  { immediate: true },
);

watch(
  () => sdkGroup.value,
  (nextGroup) => {
    if (props.mode === 'sdk' && !props.initialSdk) {
      sdkRole.value = nextGroup === 'call' ? 'voip_core' : 'miniapp_client';
    }
  },
);

const close = () => {
  emit('update:open', false);
};

const handleSubmit = () => {
  errorMsg.value = '';

  if (props.mode === 'sdk') {
    const existingReleases = props.initialSdk?.releases;
    const candidate: SdkPackage = {
      id: sdkId.value.trim(),
      group: sdkGroup.value,
      visibility: sdkVisibility.value,
      platform: sdkPlatform.value,
      role: sdkRole.value,
      name: sdkName.value.trim(),
      packageName: sdkPackageName.value.trim(),
      distribution: sdkDistribution.value,
      lifecycleStatus: sdkLifecycleStatus.value,
      currentVersion: sdkCurrentVersion.value.trim(),
      ...(sdkPublishedVersion.value.trim()
        ? { publishedVersion: sdkPublishedVersion.value.trim() }
        : {}),
      minSupportedVersion: sdkMinSupportedVersion.value.trim(),
      minOsVersion: sdkMinOsVersion.value.trim(),
      ...(sdkProtocolVersion.value.trim() ? { protocolVersion: sdkProtocolVersion.value.trim() } : {}),
      owner: sdkOwner.value.trim(),
      ...(sdkRepoUrl.value.trim() ? { repoUrl: sdkRepoUrl.value.trim() } : {}),
      ...(sdkSourceRepo.value.trim() ? { sourceRepo: sdkSourceRepo.value.trim() } : {}),
      ...(sdkPublishRepo.value.trim() ? { publishRepo: sdkPublishRepo.value.trim() } : {}),
      ...(sdkTrackingBranch.value.trim() ? { trackingBranch: sdkTrackingBranch.value.trim() } : {}),
      summary: sdkSummary.value.trim(),
      coreDependencies: parseCommaOrLines(sdkDependenciesText.value),
      relatedNodeIds: parseCommaOrLines(sdkRelatedNodesText.value),
      releases:
        existingReleases && existingReleases.length > 0
          ? existingReleases
          : [
              {
                version: sdkCurrentVersion.value.trim() || '1.0.0',
                releaseDate: todayStr(),
                channel: 'stable',
                status: 'recommended',
                ...(sdkMinOsVersion.value.trim()
                  ? { minOsVersion: sdkMinOsVersion.value.trim() }
                  : {}),
                ...(sdkProtocolVersion.value.trim()
                  ? { protocolVersion: sdkProtocolVersion.value.trim() }
                  : {}),
                summary: sdkSummary.value.trim() || 'Phiên bản khởi tạo SDK.',
                highlights: [],
                fixes: [],
                breakingChanges: [],
              },
            ],
      flows: props.initialSdk?.flows ?? [],
      versionSnapshots: props.initialSdk?.versionSnapshots ?? [],
      capabilities: props.initialSdk?.capabilities ?? [],
      mergeDecisions: props.initialSdk?.mergeDecisions ?? [],
    };
    const parsed = SdkPackageSchema.safeParse(candidate);
    if (!parsed.success) {
      errorMsg.value = parsed.error.issues[0]?.message ?? 'Thông tin SDK chưa hợp lệ.';
      return;
    }
    emit('submit', {
      mode: 'sdk',
      pkg: parsed.data,
      originalId: props.initialSdk?.id,
    });
    return;
  }

  if (props.mode === 'capability') {
    if (!props.targetSdkId) {
      errorMsg.value = 'Chưa xác định SDK đích cho chức năng.';
      return;
    }
    const candidateCap: SdkCapability = {
      id: capId.value.trim(),
      title: capTitle.value.trim(),
      domain: capDomain.value,
      status: capStatus.value,
      plainSummary: capPlainSummary.value.trim(),
      howToUse: capHowToUse.value.trim(),
      apiCalls: parseLines(capApiCallsText.value),
      events: parseLines(capEventsText.value),
      hostUsageRefs: parseLines(capHostRefsText.value),
      knownLimits: parseLines(capKnownLimitsText.value),
      linkedFlowIds: capLinkedFlowIds.value,
    };
    const parsedCap = SdkCapabilitySchema.safeParse(candidateCap);
    if (!parsedCap.success) {
      errorMsg.value = parsedCap.error.issues[0]?.message ?? 'Thông tin chức năng SDK chưa hợp lệ.';
      return;
    }
    emit('submit', {
      mode: 'capability',
      sdkId: props.targetSdkId,
      capability: parsedCap.data,
      originalCapabilityId: props.initialCapability?.id,
    });
    return;
  }

  if (props.mode === 'flow') {
    if (!props.targetSdkId) {
      errorMsg.value = 'Chưa xác định SDK đích cho luồng logic.';
      return;
    }
    const candidateFlow: SdkLogicFlow = {
      id: flowId.value.trim(),
      title: flowTitle.value.trim(),
      category: flowCategory.value,
      trigger: flowTrigger.value.trim(),
      summary: flowSummary.value.trim(),
      steps: flowSteps.value.map((step, idx) => ({
        order: Number(step.order) > 0 ? Number(step.order) : idx + 1,
        title: step.title.trim(),
        layer: step.layer.trim(),
        ...(step.method.trim() ? { method: step.method.trim() } : {}),
        detail: step.detail.trim(),
        ...(step.guardCondition.trim() ? { guardCondition: step.guardCondition.trim() } : {}),
        ...(step.codeRef.trim() ? { codeRef: step.codeRef.trim() } : {}),
        ...(step.symbolQuery.trim() ? { symbolQuery: step.symbolQuery.trim() } : {}),
      })),
      apiMethods: parseLines(flowApiMethodsText.value),
      callbacks: parseLines(flowCallbacksText.value),
      guards: parseLines(flowGuardsText.value),
      edgeCases: parseLines(flowEdgeCasesText.value),
      codeRefs: parseLines(flowCodeRefsText.value),
    };
    const parsedFlow = SdkLogicFlowSchema.safeParse(candidateFlow);
    if (!parsedFlow.success) {
      errorMsg.value = parsedFlow.error.issues[0]?.message ?? 'Thông tin luồng logic chưa hợp lệ.';
      return;
    }
    emit('submit', {
      mode: 'flow',
      sdkId: props.targetSdkId,
      flow: parsedFlow.data,
      originalFlowId: props.initialFlow?.id,
    });
    return;
  }

  if (props.mode === 'snapshot') {
    if (!props.targetSdkId) {
      errorMsg.value = 'Chưa xác định SDK đích cho mốc phiên bản.';
      return;
    }
    const flowSpecs: Record<string, SdkFlowSnapshotEntry> = {};
    for (const item of snapFlowSpecs.value) {
      if (!item.included) continue;
      flowSpecs[item.flowId] = {
        status: item.status,
        mechanism: item.mechanism.trim(),
        steps: parseLines(item.stepsText),
        methods: parseLines(item.methodsText),
        guards: parseLines(item.guardsText),
        limitations: parseLines(item.limitationsText),
        codeRefs: parseCommaOrLines(item.codeRefsText),
      };
    }
    const candidateSnapshot: SdkVersionSnapshot = {
      id: snapId.value.trim(),
      version: snapVersion.value.trim(),
      label: snapLabel.value.trim(),
      era: snapEra.value,
      releaseDate: snapReleaseDate.value.trim(),
      engine: snapEngine.value.trim(),
      summary: snapSummary.value.trim(),
      architectureNotes: parseLines(snapArchitectureNotesText.value),
      flowSpecs,
    };
    const parsedSnapshot = SdkVersionSnapshotSchema.safeParse(candidateSnapshot);
    if (!parsedSnapshot.success) {
      errorMsg.value = parsedSnapshot.error.issues[0]?.message ?? 'Thông tin mốc phiên bản SDK chưa hợp lệ.';
      return;
    }
    emit('submit', {
      mode: 'snapshot',
      sdkId: props.targetSdkId,
      snapshot: parsedSnapshot.data,
      originalSnapshotId: props.initialSnapshot?.id,
    });
    return;
  }

  if (props.mode === 'release') {
    if (!props.targetSdkId) {
      errorMsg.value = 'Chưa xác định SDK đích cho bản phát hành.';
      return;
    }
    const candidate: SdkReleaseEntry = {
      version: relVersion.value.trim(),
      releaseDate: relDate.value.trim(),
      channel: relChannel.value,
      status: relStatus.value,
      ...(relMinOsVersion.value.trim() ? { minOsVersion: relMinOsVersion.value.trim() } : {}),
      ...(relProtocolVersion.value.trim()
        ? { protocolVersion: relProtocolVersion.value.trim() }
        : {}),
      summary: relSummary.value.trim(),
      highlights: parseLines(relHighlightsText.value),
      fixes: parseLines(relFixesText.value),
      breakingChanges: parseLines(relBreakingText.value),
      ...(relMigrationNotes.value.trim() ? { migrationNotes: relMigrationNotes.value.trim() } : {}),
      ...(relWorkTaskUrl.value.trim() ? { workTaskUrl: relWorkTaskUrl.value.trim() } : {}),
    };
    const parsed = SdkReleaseEntrySchema.safeParse(candidate);
    if (!parsed.success) {
      errorMsg.value = parsed.error.issues[0]?.message ?? 'Thông tin Release chưa hợp lệ.';
      return;
    }
    emit('submit', {
      mode: 'release',
      sdkId: props.targetSdkId,
      release: parsed.data,
      syncCurrentVersion: relSyncCurrentVersion.value,
      originalVersion: props.initialRelease?.version,
    });
    return;
  }

  const candidateRow: SdkCompatibilityRow = {
    id: compatId.value.trim(),
    hostRelease: compatHostRelease.value.trim(),
    ...(compatBranch.value.trim() ? { branch: compatBranch.value.trim() } : {}),
    status: compatStatus.value,
    callIosVersion: compatCallIos.value.trim(),
    callAndroidVersion: compatCallAndroid.value.trim(),
    miniAppHostIosVersion: compatMiniAppIos.value.trim(),
    miniAppHostAndroidVersion: compatMiniAppAndroid.value.trim(),
    miniAppWebSdkRange: compatMiniAppWeb.value.trim(),
    minIosOs: compatMinIosOs.value.trim(),
    minAndroidApi: compatMinAndroidApi.value.trim(),
    ...(compatVerifiedAt.value.trim() ? { verifiedAt: compatVerifiedAt.value.trim() } : {}),
    ...(compatNotes.value.trim() ? { notes: compatNotes.value.trim() } : {}),
  };
  const parsedRow = SdkCompatibilityRowSchema.safeParse(candidateRow);
  if (!parsedRow.success) {
    errorMsg.value = parsedRow.error.issues[0]?.message ?? 'Thông tin ma trận tương thích chưa hợp lệ.';
    return;
  }
  emit('submit', {
    mode: 'compatibility',
    row: parsedRow.data,
    originalId: props.initialCompatibility?.id,
  });
};
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      role="dialog"
      aria-modal="true"
      :aria-label="drawerTitle"
      class="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      @mousedown.self="close"
    >
      <div class="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl lg:max-w-3xl dark:border-slate-800 dark:bg-[#0d1424]">
        <header class="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 class="text-sm font-bold text-slate-900 dark:text-slate-100">
              {{ drawerTitle }}
            </h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Thay đổi được lưu nháp tức thì và có thể ghi xuống data/sdks.json.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng trình chỉnh sửa"
            class="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            @click="close"
          >
            <X class="h-4 w-4" />
          </button>
        </header>

        <form class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" @submit.prevent="handleSubmit">
          <div
            v-if="errorMsg"
            class="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- MODE: SDK -->
          <template v-if="props.mode === 'sdk'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">ID SDK *</span>
                <input
                  v-model="sdkId"
                  type="text"
                  placeholder="vd: call-flutter"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Tên hiển thị *</span>
                <input
                  v-model="sdkName"
                  type="text"
                  placeholder="vd: VBot Call SDK (Flutter)"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm SDK</span>
                <select
                  v-model="sdkGroup"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_GROUP_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Phạm vi</span>
                <select
                  v-model="sdkVisibility"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_VISIBILITY_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nền tảng</span>
                <select
                  v-model="sdkPlatform"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_PLATFORM_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Vai trò</span>
                <select
                  v-model="sdkRole"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_ROLE_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label class="block text-xs sm:col-span-2">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Tên gói / Artifact *</span>
                <input
                  v-model="sdkPackageName"
                  type="text"
                  placeholder="vd: @vbotma/sdk hoặc TelephoneSDK"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Phân phối</span>
                <select
                  v-model="sdkDistribution"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_DISTRIBUTION_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Version source / hiện tại *</span>
                <input
                  v-model="sdkCurrentVersion"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Version đã publish</span>
                <input
                  v-model="sdkPublishedVersion"
                  type="text"
                  placeholder="vd: 1.1.10"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Min hỗ trợ *</span>
                <input
                  v-model="sdkMinSupportedVersion"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs col-span-2">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Min OS *</span>
                <input
                  v-model="sdkMinOsVersion"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
                <select
                  v-model="sdkLifecycleStatus"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_LIFECYCLE_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhánh theo dõi</span>
                <input
                  v-model="sdkTrackingBranch"
                  type="text"
                  placeholder="vd: main / Nam-dev"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Protocol</span>
                <input
                  v-model="sdkProtocolVersion"
                  type="text"
                  placeholder="vd: 2.0"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Team phụ trách *</span>
                <input
                  v-model="sdkOwner"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Repo URL</span>
                <input
                  v-model="sdkRepoUrl"
                  type="url"
                  placeholder="https://..."
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Source Repo / Module</span>
                <input
                  v-model="sdkSourceRepo"
                  type="text"
                  placeholder="vd: VBotDevTeam/VBotPhone-iOS-Public"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Publish Repo / Artifact</span>
                <input
                  v-model="sdkPublishRepo"
                  type="text"
                  placeholder="vd: VBotDevTeam/VBotPhoneSDKiOS-Public"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Mô tả SDK *</span>
              <textarea
                v-model="sdkSummary"
                rows="3"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Thành phần lõi (mỗi dòng 1 mục)</span>
                <textarea
                  v-model="sdkDependenciesText"
                  rows="3"
                  placeholder="PJSIP&#10;CallKit&#10;PushKit"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Node sơ đồ liên kết (phẩy)</span>
                <textarea
                  v-model="sdkRelatedNodesText"
                  rows="3"
                  placeholder="mod-calling, call-incoming"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>
          </template>

          <!-- MODE: RELEASE -->
          <template v-else-if="props.mode === 'release'">
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Phiên bản *</span>
                <input
                  v-model="relVersion"
                  type="text"
                  placeholder="vd: 2.2.0"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày phát hành *</span>
                <input
                  v-model="relDate"
                  type="text"
                  placeholder="YYYY-MM-DD"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Kênh</span>
                <select
                  v-model="relChannel"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_RELEASE_CHANNEL_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
                <select
                  v-model="relStatus"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_RELEASE_STATUS_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Min OS (nếu thay đổi)</span>
                <input
                  v-model="relMinOsVersion"
                  type="text"
                  placeholder="vd: iOS 15.0+"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Protocol Version</span>
                <input
                  v-model="relProtocolVersion"
                  type="text"
                  placeholder="vd: 2.0"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt Release *</span>
              <textarea
                v-model="relSummary"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Điểm mới / Highlights (mỗi dòng 1 mục)</span>
              <textarea
                v-model="relHighlightsText"
                rows="3"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Sửa lỗi / Fixes (mỗi dòng 1 mục)</span>
              <textarea
                v-model="relFixesText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-rose-700 dark:text-rose-300">Breaking Changes (mỗi dòng 1 mục)</span>
              <textarea
                v-model="relBreakingText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-rose-500/30 dark:bg-rose-950/20 dark:text-slate-100"
              />
            </label>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Hướng dẫn nâng cấp (Migration)</span>
                <input
                  v-model="relMigrationNotes"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Link Task (http/https)</span>
                <input
                  v-model="relWorkTaskUrl"
                  type="url"
                  placeholder="https://work.vpmedia.vn/..."
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <input v-model="relSyncCurrentVersion" type="checkbox" class="rounded" />
              <span>Cập nhật phiên bản hiện tại (currentVersion) của SDK thành bản này</span>
            </label>
          </template>

          <!-- MODE: FLOW -->
          <template v-else-if="props.mode === 'flow'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">ID luồng *</span>
                <input
                  v-model="flowId"
                  type="text"
                  placeholder="vd: outgoing-call-pjsip"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Phân loại *</span>
                <select
                  v-model="flowCategory"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option
                    v-for="(label, key) in SDK_FLOW_CATEGORY_LABELS"
                    :key="key"
                    :value="key"
                  >
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Tên luồng logic *</span>
              <input
                v-model="flowTitle"
                type="text"
                placeholder="vd: Cuộc gọi đi (CallKit / Outgoing SIP INVITE)"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Điểm kích hoạt (Trigger) *</span>
              <input
                v-model="flowTrigger"
                type="text"
                placeholder="vd: App gọi TelephoneManager.shared.startCall(...)"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt luồng *</span>
              <textarea
                v-model="flowSummary"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Các bước thực thi ({{ flowSteps.length }}) *
                </span>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25 dark:hover:text-cyan-100"
                  @click="addFlowStep"
                >
                  <Plus class="h-3 w-3" /> Thêm bước
                </button>
              </div>

              <div
                v-for="(step, idx) in flowSteps"
                :key="idx"
                class="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-950/60"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Bước #{{ idx + 1 }}
                  </span>
                  <button
                    v-if="flowSteps.length > 1"
                    type="button"
                    aria-label="Xóa bước"
                    class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
                    @click="removeFlowStep(idx)"
                  >
                    <Trash2 class="h-3 w-3" /> Xóa
                  </button>
                </div>
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    v-model="step.title"
                    type="text"
                    placeholder="Tên bước *"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    v-model="step.layer"
                    type="text"
                    placeholder="Layer / Module *"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    v-model="step.method"
                    type="text"
                    placeholder="Method / API"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    v-model="step.guardCondition"
                    type="text"
                    placeholder="Guard / Điều kiện chặn (nếu có)"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <textarea
                  v-model="step.detail"
                  rows="2"
                  placeholder="Mô tả chi tiết xử lý của bước này *"
                  class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    v-model="step.codeRef"
                    type="text"
                    placeholder="codeRef (vd: VBot-iOS/TelephoneSDK/CallManager.swift:120)"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    v-model="step.symbolQuery"
                    type="text"
                    placeholder="symbolQuery cho Source Peek"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">API / Methods (mỗi dòng 1 mục)</span>
                <textarea
                  v-model="flowApiMethodsText"
                  rows="2"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Callbacks / Events (mỗi dòng 1 mục)</span>
                <textarea
                  v-model="flowCallbacksText"
                  rows="2"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-amber-700 dark:text-amber-300">Điều kiện chặn / Guards (mỗi dòng 1 mục)</span>
              <textarea
                v-model="flowGuardsText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-rose-700 dark:text-rose-300">Edge cases & Lưu ý (mỗi dòng 1 mục)</span>
              <textarea
                v-model="flowEdgeCasesText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-rose-200 bg-rose-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-rose-500/30 dark:bg-rose-950/20 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Source Code Refs (mỗi dòng 1 path:line)</span>
              <textarea
                v-model="flowCodeRefsText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </template>

          <!-- MODE: SNAPSHOT -->
          <template v-else-if="props.mode === 'snapshot'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">ID mốc *</span>
                <input
                  v-model="snapId"
                  type="text"
                  placeholder="vd: ios-host-pjsip-v3"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Phiên bản *</span>
                <input
                  v-model="snapVersion"
                  type="text"
                  placeholder="vd: 2.2.0"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm thế hệ (Era) *</span>
                <select
                  v-model="snapEra"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option
                    v-for="(label, key) in SDK_SNAPSHOT_ERA_LABELS"
                    :key="key"
                    :value="key"
                  >
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhãn hiển thị *</span>
                <input
                  v-model="snapLabel"
                  type="text"
                  placeholder="vd: Host SDK Hiện tại (PJSIP Custom)"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày mốc (YYYY-MM-DD) *</span>
                <input
                  v-model="snapReleaseDate"
                  type="text"
                  placeholder="2026-12-01"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Engine lõi *</span>
              <input
                v-model="snapEngine"
                type="text"
                placeholder="vd: PJSIP 2.x + VBotSIPRuntimePatcher"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Tóm tắt kiến trúc mốc *</span>
              <textarea
                v-model="snapSummary"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Ghi chú kiến trúc (mỗi dòng 1 mục)</span>
              <textarea
                v-model="snapArchitectureNotesText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
                Đặc tả hành vi theo từng luồng ({{ snapFlowSpecs.filter((s) => s.included).length }}/{{ snapFlowSpecs.length }} luồng)
              </div>
              <div
                v-if="snapFlowSpecs.length === 0"
                class="text-xs text-slate-500 dark:text-slate-400"
              >
                SDK chưa có luồng nào được khai báo. Hãy thêm luồng ở tab "Luồng & Logic" trước.
              </div>
              <div
                v-for="item in snapFlowSpecs"
                :key="item.flowId"
                class="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-950/60"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <label class="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <input v-model="item.included" type="checkbox" class="rounded" />
                    <span>{{ item.flowTitle }}</span>
                    <span class="font-mono text-[10px] text-slate-400">({{ item.flowId }})</span>
                  </label>
                  <select
                    v-if="item.included"
                    v-model="item.status"
                    class="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option
                      v-for="(label, key) in SDK_SNAPSHOT_FLOW_STATUS_LABELS"
                      :key="key"
                      :value="key"
                    >
                      {{ label }}
                    </option>
                  </select>
                </div>
                <template v-if="item.included">
                  <input
                    v-model="item.mechanism"
                    type="text"
                    placeholder="Cơ chế xử lý ở mốc này *"
                    class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <textarea
                      v-model="item.stepsText"
                      rows="2"
                      placeholder="Các bước ở mốc này (mỗi dòng 1 bước)"
                      class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      v-model="item.methodsText"
                      rows="2"
                      placeholder="Methods / Symbols (mỗi dòng 1 mục)"
                      class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <textarea
                      v-model="item.guardsText"
                      rows="2"
                      placeholder="Guards / Điều kiện chặn (mỗi dòng 1 mục)"
                      class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      v-model="item.limitationsText"
                      rows="2"
                      placeholder="Giới hạn / Rủi ro ở mốc này (mỗi dòng 1 mục)"
                      class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <input
                    v-model="item.codeRefsText"
                    type="text"
                    placeholder="codeRefs (cách nhau bằng dấu phẩy, vd: VBot-iOS/TelephoneSDK/File.swift:10)"
                    class="w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </template>
              </div>
            </div>
          </template>

          <!-- MODE: CAPABILITY -->
          <template v-else-if="props.mode === 'capability'">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">ID chức năng *</span>
                <input
                  v-model="capId"
                  type="text"
                  placeholder="vd: cap-ios-incoming"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhóm chức năng *</span>
                <select
                  v-model="capDomain"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option
                    v-for="(label, key) in SDK_CAPABILITY_DOMAIN_LABELS"
                    :key="key"
                    :value="key"
                  >
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái *</span>
                <select
                  v-model="capStatus"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option
                    v-for="(label, key) in SDK_CAPABILITY_STATUS_LABELS"
                    :key="key"
                    :value="key"
                  >
                    {{ label }}
                  </option>
                </select>
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Tên chức năng *</span>
              <input
                v-model="capTitle"
                type="text"
                placeholder="vd: Nhận cuộc gọi đến qua PushKit & CallKit"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Giải thích dễ hiểu cho người dùng SDK *</span>
              <textarea
                v-model="capPlainSummary"
                rows="2"
                placeholder="SDK giúp làm việc gì trên app, giải quyết nghiệp vụ gì?"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Cách Host App gọi &amp; sử dụng *</span>
              <textarea
                v-model="capHowToUse"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Hàm API gọi (mỗi dòng 1 hàm)</span>
                <textarea
                  v-model="capApiCallsText"
                  rows="2"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Sự kiện SDK trả về (mỗi dòng 1 mục)</span>
                <textarea
                  v-model="capEventsText"
                  rows="2"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-amber-700 dark:text-amber-300">Lưu ý / Rủi ro (mỗi dòng 1 mục)</span>
              <textarea
                v-model="capKnownLimitsText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-slate-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">File Host App đang dùng (mỗi dòng 1 path)</span>
              <textarea
                v-model="capHostRefsText"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div
              v-if="(props.targetSdkFlows ?? []).length > 0"
              class="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
            >
              <div class="text-xs font-bold text-slate-800 dark:text-slate-200">
                Liên kết với Luồng &amp; Logic kỹ thuật
              </div>
              <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <label
                  v-for="fl in props.targetSdkFlows"
                  :key="fl.id"
                  class="flex items-center gap-2 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950/50"
                >
                  <input
                    type="checkbox"
                    :checked="capLinkedFlowIds.includes(fl.id)"
                    @change="toggleCapLinkedFlow(fl.id)"
                  />
                  <span class="truncate text-slate-800 dark:text-slate-200">{{ fl.title }}</span>
                </label>
              </div>
            </div>
          </template>

          <!-- MODE: COMPATIBILITY -->
          <template v-else>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">ID dòng *</span>
                <input
                  v-model="compatId"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs sm:col-span-2">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Bản phát hành Host App *</span>
                <input
                  v-model="compatHostRelease"
                  type="text"
                  placeholder="vd: VBot App 2.1"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Nhánh đối soát</span>
                <input
                  v-model="compatBranch"
                  type="text"
                  placeholder="Nam-dev"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Trạng thái</span>
                <select
                  v-model="compatStatus"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option v-for="(label, key) in SDK_COMPAT_STATUS_LABELS" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Ngày kiểm duyệt</span>
                <input
                  v-model="compatVerifiedAt"
                  type="text"
                  placeholder="YYYY-MM-DD"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">SDK Call iOS *</span>
                <input
                  v-model="compatCallIos"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">SDK Call Android *</span>
                <input
                  v-model="compatCallAndroid"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">@vbotma/sdk *</span>
                <input
                  v-model="compatMiniAppWeb"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">VbMaSDK iOS *</span>
                <input
                  v-model="compatMiniAppIos"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">vb-ma-android-sdk *</span>
                <input
                  v-model="compatMiniAppAndroid"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label class="block text-xs">
                <span class="font-semibold text-slate-700 dark:text-slate-200">Min iOS *</span>
                <input
                  v-model="compatMinIosOs"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Min Android API *</span>
              <input
                v-model="compatMinAndroidApi"
                type="text"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label class="block text-xs">
              <span class="font-semibold text-slate-700 dark:text-slate-200">Ghi chú kiểm thử / tương thích</span>
              <textarea
                v-model="compatNotes"
                rows="3"
                class="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </template>

          <div class="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              @click="close"
            >
              Hủy
            </button>
            <button
              type="submit"
              class="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            >
              <Save class="h-3.5 w-3.5" />
              {{ isEditing ? 'Cập nhật nháp' : 'Thêm vào nháp' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
