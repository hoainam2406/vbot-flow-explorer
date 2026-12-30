<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  ExternalLink,
  PlayCircle,
} from 'lucide-vue-next';
import { useToast } from '../composables/useToast';
import { copyTextToClipboard, downloadTextFile } from '../core/downloadHelper';
import { buildMiniAppAiContextPrompt } from '../core/aiContextExport';
import {
  buildCommandSdkSnippet,
  buildMiniAppContract,
  buildStarterSdkCode,
  exportAppIntegrationMarkdown,
  FEATURED_STUDIO_APP_IDS,
  type ContractCommandSpec,
} from '../core/miniAppContractBuilder';
import {
  callLocalHostFetchProxy,
  loadHostFetchMockRules,
  saveHostFetchMockRules,
  type HostFetchMockRule,
} from '../core/miniAppHostFetchMock';
import { buildMockRuleFromWireFrame } from '../core/miniAppDevPresets';
import {
  evaluateLiveIframeWireLogs,
  exportContractReportMarkdown,
  runSimulationContractSuite,
  type ContractTestSuiteReport,
  type LiveComplianceCheck,
} from '../core/miniAppContractTestRunner';
import {
  MAX_REPRO_BUNDLE_BYTES,
  parseMiniAppReproBundle,
  replayMiniAppReproBundle,
  reproBundleToWireSession,
  restoreHostConfigFromReproBundle,
  serializeMiniAppReproBundle,
} from '../core/miniAppReproBundle';
import {
  parseWireSessionJson,
  replayWireSessionOnEngine,
  restoreHostConfigFromSession,
  serializeWireSession,
  type WireReplaySummary,
  type WireSessionFile,
} from '../core/miniAppWireSession';
import {
  buildHostPushEvent,
  buildLaunchHashString,
  buildLaunchParamsObject,
  createDefaultHostConfig,
  createInitialHostState,
  executeHostCommand,
  popChildAppFromStack,
  resolveHotlinePicker,
  triggerNativeBackButton,
  type SandboxCommandResult,
  type SandboxFaultId,
  type SandboxHostConfig,
  type SandboxHostState,
  type SandboxPlatform,
  type SandboxWireLogEntry,
} from '../core/miniAppSandboxEngine';
import {
  loadStudioBannerDismissed,
  saveStudioBannerDismissed,
  type StudioQuickRecipe,
  type StudioTourStep,
} from '../core/miniAppStudioGuide';
import { MINI_APP_CATALOG, type MiniAppCatalogEntry } from '../data/miniAppBridgeCatalog';
import {
  createRoleStateFromPreset,
  type RolePresetId,
} from '../data/miniAppPermissionMatrix';
import type { PlatformViewMode } from '../data/schema';
import JsonCodeBlock from './JsonCodeBlock.vue';
import MiniAppContractExportPanel from './MiniAppContractExportPanel.vue';
import MiniAppHostFetchMockPanel from './MiniAppHostFetchMockPanel.vue';
import MiniAppPhonePreview from './MiniAppPhonePreview.vue';
import MiniAppWireDiffPanel from './MiniAppWireDiffPanel.vue';
import StudioCommandBuilderPane from './miniapp/StudioCommandBuilderPane.vue';
import StudioTestSuitePane from './miniapp/StudioTestSuitePane.vue';
import StudioToolbar, { type StudioViewMode } from './miniapp/StudioToolbar.vue';
import StudioWireInspectorPane, { type InspectorTab } from './miniapp/StudioWireInspectorPane.vue';

const props = defineProps<{
  initialAppId?: string;
  platformMode: PlatformViewMode;
  catalog?: readonly MiniAppCatalogEntry[];
  devUrlByAppId?: Record<string, string>;
}>();

const activeCatalog = computed<readonly MiniAppCatalogEntry[]>(() =>
  props.catalog && props.catalog.length > 0 ? props.catalog : MINI_APP_CATALOG,
);

const emit = defineEmits<{
  appChanged: [appId: string];
  openFlow: [flowId: string];
  startTour: [];
  openGuide: [];
  bannerDismissedChange: [dismissed: boolean];
}>();

const { pushToast } = useToast();

const studioView = ref<StudioViewMode>('sandbox');
const inspectorTab = ref<InspectorTab>('response');
const bannerDismissed = ref<boolean>(loadStudioBannerDismissed());
const suiteReport = ref<ContractTestSuiteReport | null>(null);
const studioOpenedAt = ref<number>(Date.now());
const replaySession = ref<WireSessionFile | null>(null);
const replaySummary = ref<WireReplaySummary | null>(null);
const replayStepIndex = ref(0);
const exportBundleOpen = ref(false);
const exportBundleRedact = ref(true);
const exportUnredactedConfirmed = ref(false);
const pendingImportedMockRules = ref<{
  appId: string;
  rules: HostFetchMockRule[];
} | null>(null);
const mockRules = ref<HostFetchMockRule[]>([]);
const proxyAvailable = ref(false);
const proxyEnabled = ref(false);
const allowedOriginsText = ref('https://api-dev.vbot.vn');
const breakpointEnabled = ref(false);
const breakpointFilter = ref('');
const pendingIntercept = ref<{
  id: string;
  method: string;
  payloadText: string;
  spoofResponseText: string;
  mode: 'forward' | 'spoof';
  createdAt: string;
} | null>(null);

function resolveValidAppId(candidate?: string): string {
  const list = props.catalog && props.catalog.length > 0 ? props.catalog : MINI_APP_CATALOG;
  if (candidate && list.some((a) => a.id === candidate)) {
    return candidate;
  }
  return FEATURED_STUDIO_APP_IDS[0] ?? list[0]?.id ?? 'vb-ma-autodial';
}

const selectedAppId = ref<string>(resolveValidAppId(props.initialAppId));
const hostConfig = ref<SandboxHostConfig>({
  ...createDefaultHostConfig(selectedAppId.value),
  platform: props.platformMode === 'android' ? 'android' : 'ios',
});
const hostState = ref<SandboxHostState>(createInitialHostState(hostConfig.value));

const wireLogs = ref<SandboxWireLogEntry[]>([]);
const selectedLogId = ref<string | null>(null);
const lastResult = ref<SandboxCommandResult | null>(null);
const selectedMethod = ref<string>('ready');
const requestJsonText = ref<string>('{}');

const phonePreviewRef = ref<InstanceType<typeof MiniAppPhonePreview> | null>(null);
const copiedKey = ref<string | null>(null);
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

onMounted(async () => {
  if (import.meta.env.DEV) {
    try {
      const resp = await fetch('/__vbot-dev/status');
      if (resp.ok) {
        const data = (await resp.json()) as { capabilities?: { hostFetchProxy?: boolean } };
        proxyAvailable.value = Boolean(data.capabilities?.hostFetchProxy);
      }
    } catch {
      proxyAvailable.value = false;
    }
  }
});

onBeforeUnmount(() => {
  if (copyResetTimer) clearTimeout(copyResetTimer);
  cancelPendingPipelineWork();
});

let sandboxGeneration = 0;
const pendingDelayTimers = new Set<ReturnType<typeof setTimeout>>();

const cancelPendingPipelineWork = () => {
  sandboxGeneration += 1;
  for (const timer of pendingDelayTimers) {
    clearTimeout(timer);
  }
  pendingDelayTimers.clear();
};

const copyValue = async (key: string, text: string, label: string) => {
  const ok = await copyTextToClipboard(text);
  if (!ok) {
    pushToast('Không thể sao chép vào clipboard', 'error');
    return;
  }
  copiedKey.value = key;
  if (copyResetTimer) clearTimeout(copyResetTimer);
  copyResetTimer = setTimeout(() => {
    copiedKey.value = null;
  }, 1800);
  pushToast(`Đã copy ${label}`, 'success');
};

const contract = computed(() => buildMiniAppContract(selectedAppId.value, activeCatalog.value));
const activeDefaultDevUrl = computed(() => props.devUrlByAppId?.[selectedAppId.value]);
const starterCode = computed(() => buildStarterSdkCode(contract.value));
const launchParamsObj = computed(() => buildLaunchParamsObject(hostConfig.value));
const launchHash = computed(() => buildLaunchHashString(hostConfig.value));

const featuredApps = computed(() =>
  activeCatalog.value.filter((app) => FEATURED_STUDIO_APP_IDS.includes(app.id)),
);
const remainingApps = computed(() =>
  activeCatalog.value.filter((app) => !FEATURED_STUDIO_APP_IDS.includes(app.id)),
);

const appSpecificCommands = computed(() => contract.value.outgoingCommands);
const extraCommands = computed(() => {
  const existing = new Set(appSpecificCommands.value.map((c) => c.method));
  return contract.value.allAvailableCommands.filter((c) => !existing.has(c.method));
});

const activeCommandSpec = computed<ContractCommandSpec>(() => {
  return (
    contract.value.allAvailableCommands.find((c) => c.method === selectedMethod.value) ??
    contract.value.outgoingCommands[0]
  );
});

const selectCommand = (method: string, useInvalid = false) => {
  selectedMethod.value = method;
  const spec =
    contract.value.allAvailableCommands.find((c) => c.method === method) ??
    activeCommandSpec.value;
  const exampleObj = useInvalid ? spec.invalidExample : spec.validExample;
  requestJsonText.value = JSON.stringify(exampleObj, null, 2);
};

watch(
  () => props.initialAppId,
  (nextId) => {
    if (!nextId) return;
    const valid = resolveValidAppId(nextId);
    if (valid !== selectedAppId.value) {
      selectedAppId.value = valid;
    }
  },
);

watch(
  selectedAppId,
  (nextAppId) => {
    cancelPendingPipelineWork();
    pendingIntercept.value = null;
    hostConfig.value = {
      ...hostConfig.value,
      appId: nextAppId,
    };
    hostState.value = createInitialHostState(hostConfig.value);
    wireLogs.value = [];
    lastResult.value = null;
    selectedLogId.value = null;
    suiteReport.value = null;
    replaySession.value = null;
    replaySummary.value = null;
    exportBundleOpen.value = false;
    exportBundleRedact.value = true;
    exportUnredactedConfirmed.value = false;
    pendingImportedMockRules.value = null;
    studioOpenedAt.value = Date.now();
    mockRules.value = loadHostFetchMockRules(nextAppId);
    const nextContract = buildMiniAppContract(nextAppId, activeCatalog.value);
    const preferred =
      nextContract.outgoingCommands.find((c) => c.isHostAction)?.method ??
      nextContract.outgoingCommands[0]?.method ??
      'ready';
    selectCommand(preferred);
    emit('appChanged', nextAppId);
  },
  { immediate: true },
);

const parsedRequest = computed<{ valid: boolean; value: Record<string, unknown>; error?: string }>(() => {
  try {
    const parsed: unknown = JSON.parse(requestJsonText.value || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, value: {}, error: 'Payload phải là JSON Object { ... }' };
    }
    return { valid: true, value: parsed as Record<string, unknown> };
  } catch (err) {
    return {
      valid: false,
      value: {},
      error: err instanceof Error ? err.message : 'Lỗi cú pháp JSON',
    };
  }
});

const applyHostResult = (res: SandboxCommandResult) => {
  hostState.value = res.nextState;
  lastResult.value = res;
  wireLogs.value = [...wireLogs.value, ...res.wireFrames];
  const lastFrame = res.wireFrames[res.wireFrames.length - 1];
  if (lastFrame) {
    selectedLogId.value = lastFrame.id;
  }
  phonePreviewRef.value?.postEventToIframe(res.responseEvent, res.responsePayload);
  for (const pushed of res.emittedPushEvents) {
    phonePreviewRef.value?.postEventToIframe(pushed.eventName, pushed.payload);
  }
};

const updateMockRules = (rules: HostFetchMockRule[]) => {
  mockRules.value = saveHostFetchMockRules(selectedAppId.value, rules);
};

const shouldInterceptCommand = (method: string): boolean => {
  if (!breakpointEnabled.value) return false;
  const filterRaw = breakpointFilter.value.trim();
  if (!filterRaw) return true;
  const allowed = filterRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(method.toLowerCase());
};

const runCommandPipeline = async (
  method: string,
  payload: Record<string, unknown>,
) => {
  const gen = sandboxGeneration;
  const res = executeHostCommand(method, payload, hostConfig.value, hostState.value, {
    mockRules: mockRules.value,
  });

  if (
    method === 'host_fetch' &&
    !res.responsePayload.matched_mock_rule &&
    proxyEnabled.value &&
    proxyAvailable.value &&
    hostConfig.value.fault === 'none' &&
    typeof payload.url === 'string'
  ) {
    const origins = allowedOriginsText.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const proxied = await callLocalHostFetchProxy({
      url: payload.url,
      method: typeof payload.method === 'string' ? payload.method : 'GET',
      headers:
        payload.headers && typeof payload.headers === 'object'
          ? (payload.headers as Record<string, string>)
          : undefined,
      body: payload.body,
      allowedOrigins: origins,
    });
    if (gen !== sandboxGeneration) return;
    if (proxied.ok) {
      res.ok = proxied.status >= 200 && proxied.status < 400;
      res.status = res.ok ? 'ok' : 'error';
      res.responsePayload = {
        success: res.ok,
        status: proxied.status,
        url: payload.url,
        proxied_via_local_dev: true,
        data: proxied.data,
      };
      const rxFrame = res.wireFrames[res.wireFrames.length - 1];
      if (rxFrame) {
        rxFrame.status = res.status;
        rxFrame.payload = res.responsePayload;
      }
    } else {
      pushToast(proxied.error, 'error');
    }
  }

  const delayMs = Number(res.responsePayload.delay_ms ?? 0);
  if (delayMs > 0) {
    const timer = setTimeout(() => {
      pendingDelayTimers.delete(timer);
      if (gen !== sandboxGeneration) return;
      applyHostResult(res);
    }, Math.min(delayMs, 10000));
    pendingDelayTimers.add(timer);
    return;
  }

  if (gen !== sandboxGeneration) return;
  applyHostResult(res);
};

const executeCommandWithMocksAndProxy = async (
  method: string,
  payload: Record<string, unknown>,
) => {
  if (shouldInterceptCommand(method)) {
    pendingIntercept.value = {
      id: `bp-${Date.now()}`,
      method,
      payloadText: JSON.stringify(payload, null, 2),
      spoofResponseText: JSON.stringify(
        {
          success: true,
          intercepted_spoof: true,
          method,
        },
        null,
        2,
      ),
      mode: 'forward',
      createdAt: new Date().toTimeString().slice(0, 8),
    };
    pushToast(`Breakpoint đã chặn lệnh "${method}"`, 'info');
    return;
  }
  await runCommandPipeline(method, payload);
};

const resumeInterceptedCommand = async () => {
  const bp = pendingIntercept.value;
  if (!bp) return;
  let parsedPayload: Record<string, unknown> = {};
  try {
    const raw: unknown = JSON.parse(bp.payloadText || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsedPayload = raw as Record<string, unknown>;
    }
  } catch {
    pushToast('Payload JSON trong Breakpoint chưa hợp lệ', 'error');
    return;
  }

  if (bp.mode === 'forward') {
    pendingIntercept.value = null;
    await runCommandPipeline(bp.method, parsedPayload);
    return;
  }

  let parsedResp: Record<string, unknown> = {};
  try {
    const rawResp: unknown = JSON.parse(bp.spoofResponseText || '{}');
    if (rawResp && typeof rawResp === 'object' && !Array.isArray(rawResp)) {
      parsedResp = rawResp as Record<string, unknown>;
    }
  } catch {
    pushToast('Response giả lập JSON chưa hợp lệ', 'error');
    return;
  }

  const baseRes = executeHostCommand(bp.method, parsedPayload, hostConfig.value, hostState.value, {
    mockRules: mockRules.value,
  });
  const spoofOk = parsedResp.success !== false;
  const rxFrame = baseRes.wireFrames[baseRes.wireFrames.length - 1];
  if (rxFrame) {
    rxFrame.status = spoofOk ? 'ok' : 'error';
    rxFrame.payload = parsedResp;
  }
  baseRes.ok = spoofOk;
  baseRes.status = spoofOk ? 'ok' : 'error';
  baseRes.responsePayload = parsedResp;
  pendingIntercept.value = null;
  applyHostResult(baseRes);
  pushToast(`Đã trả Response giả lập cho "${bp.method}"`, 'success');
};

const rejectInterceptedCommand = () => {
  const bp = pendingIntercept.value;
  if (!bp) return;
  const errPayload = {
    success: false,
    error_code: 'INTERCEPT_ABORTED',
    message: `Lệnh "${bp.method}" bị chặn bởi Bridge Breakpoint`,
  };
  const now = new Date().toTimeString().slice(0, 8);
  wireLogs.value = [
    ...wireLogs.value,
    {
      id: `bp-rx-${Date.now()}`,
      timestamp: now,
      direction: 'host_to_miniapp',
      channel: 'Bridge Breakpoint',
      methodOrEvent: `${bp.method}_result`,
      status: 'error',
      payload: errPayload,
    },
  ];
  phonePreviewRef.value?.postEventToIframe(`${bp.method}_result`, errPayload);
  pendingIntercept.value = null;
  pushToast(`Đã hủy lệnh "${bp.method}" và trả lỗi về Mini App`, 'info');
};

const canRecordSelectedWireMock = computed(() => {
  const frame = selectedWireFrame.value;
  return Boolean(frame && frame.methodOrEvent.toLowerCase().includes('host_fetch'));
});

const recordSelectedWireToMock = () => {
  const frame = selectedWireFrame.value;
  if (!frame) return;
  const idx = wireLogs.value.findIndex((f) => f.id === frame.id);
  const prevReq = idx > 0 ? wireLogs.value[idx - 1] : undefined;
  const rule = buildMockRuleFromWireFrame(frame, prevReq);
  if (!rule) {
    pushToast('Chỉ hỗ trợ lưu thành Mock Rule từ frame host_fetch', 'info');
    return;
  }
  updateMockRules([rule, ...mockRules.value]);
  pushToast(`Đã lưu Mock Rule "${rule.name}" (xem tab Mock API)`, 'success');
};

const runSelectedCommand = () => {
  if (!parsedRequest.value.valid) {
    pushToast('Payload JSON chưa hợp lệ', 'error');
    return;
  }
  void executeCommandWithMocksAndProxy(selectedMethod.value, parsedRequest.value.value);
};

const runDirectCommand = (method: string, payload: Record<string, unknown>) => {
  selectCommand(method);
  requestJsonText.value = JSON.stringify(payload, null, 2);
  void executeCommandWithMocksAndProxy(method, payload);
};

const handleResolveHotline = (hotline: string | null) => {
  const res = resolveHotlinePicker(hostConfig.value, hostState.value, hotline);
  applyHostResult(res);
};

const handleResolveClosingModal = (confirmClose: boolean) => {
  if (!confirmClose) {
    hostState.value = { ...hostState.value, closingModalOpen: false };
    return;
  }
  const res = executeHostCommand('close', { force: true }, hostConfig.value, hostState.value);
  applyHostResult(res);
};

const handleHangupCall = () => {
  hostState.value = {
    ...hostState.value,
    activeCall: null,
  };
  wireLogs.value = [
    ...wireLogs.value,
    {
      id: `sys-${Date.now()}`,
      timestamp: new Date().toTimeString().slice(0, 8),
      direction: 'system',
      channel: 'InCall UI',
      methodOrEvent: 'call_ended',
      status: 'ok',
      payload: { reason: 'user_hangup_in_simulator' },
    },
  ];
};

const firePushEvent = (eventName: string, samplePayload: Record<string, unknown>) => {
  const res = buildHostPushEvent(eventName, samplePayload, hostConfig.value, hostState.value);
  hostState.value = res.nextState;
  hostConfig.value = { ...hostConfig.value, theme: res.nextState.theme };
  wireLogs.value = [...wireLogs.value, ...res.wireFrames];
  if (res.wireFrames[0]) {
    selectedLogId.value = res.wireFrames[0].id;
  }
  phonePreviewRef.value?.postEventToIframe(res.eventName, res.payload);
  pushToast(`Host đã đẩy event "${eventName}"`, res.parityAlertNote ? 'info' : 'success');
};

const setPlatform = (platform: SandboxPlatform) => {
  hostConfig.value = { ...hostConfig.value, platform };
};

const handleRoleChange = (presetId: RolePresetId) => {
  hostConfig.value = {
    ...hostConfig.value,
    rolePreset: presetId,
    roleState: createRoleStateFromPreset(presetId),
  };
};

const toggleTheme = () => {
  const nextTheme = hostConfig.value.theme === 'dark' ? 'light' : 'dark';
  hostConfig.value = { ...hostConfig.value, theme: nextTheme };
  hostState.value = { ...hostState.value, theme: nextTheme };
};

const resetHostSandbox = () => {
  cancelPendingPipelineWork();
  pendingIntercept.value = null;
  hostState.value = createInitialHostState(hostConfig.value);
  wireLogs.value = [];
  lastResult.value = null;
  selectedLogId.value = null;
  pushToast('Đã reset trạng thái Virtual Host', 'info');
};

const copyShareLink = () => {
  const url = `${window.location.origin}${window.location.pathname}#/?mode=tech&bridge=sandbox&app=${selectedAppId.value}`;
  void copyValue('share-link', url, 'link Dev Studio cho app này');
};

const downloadAppMarkdown = () => {
  const md = exportAppIntegrationMarkdown(contract.value);
  downloadTextFile(`${selectedAppId.value}-integration-spec.md`, md);
  pushToast(`Đã tải ${selectedAppId.value}-integration-spec.md`, 'success');
};

const runContractTestSuite = () => {
  suiteReport.value = runSimulationContractSuite(contract.value);
  const r = suiteReport.value;
  pushToast(
    `Hoàn tất ${r.total} test: ${r.passed} Pass · ${r.warnings} Cảnh báo · ${r.failed} Fail`,
    r.failed > 0 ? 'error' : 'success',
  );
};

const openTestSuiteView = () => {
  studioView.value = 'testsuite';
  if (!suiteReport.value) {
    suiteReport.value = runSimulationContractSuite(contract.value);
  }
};

const liveComplianceChecks = computed<LiveComplianceCheck[]>(() =>
  evaluateLiveIframeWireLogs(contract.value, wireLogs.value, {
    elapsedMs: Date.now() - studioOpenedAt.value,
  }),
);

const downloadSuiteMarkdown = () => {
  const report = suiteReport.value ?? runSimulationContractSuite(contract.value);
  suiteReport.value = report;
  const md = exportContractReportMarkdown(report, liveComplianceChecks.value);
  downloadTextFile(`${selectedAppId.value}-bridge-test-report.md`, md);
  pushToast('Đã tải biên bản kiểm thử Bridge (.md)', 'success');
};

const downloadSuiteJson = () => {
  const report = suiteReport.value ?? runSimulationContractSuite(contract.value);
  suiteReport.value = report;
  downloadTextFile(
    `${selectedAppId.value}-bridge-test-report.json`,
    JSON.stringify(report, null, 2) + '\n',
    'application/json;charset=utf-8',
  );
  pushToast('Đã tải kết quả kiểm thử (.json)', 'success');
};

const triggerQuickLiveFault = async (fault: SandboxFaultId) => {
  studioView.value = 'sandbox';
  hostConfig.value = { ...hostConfig.value, fault };
  await nextTick();
  phonePreviewRef.value?.switchPreviewMode('iframe', false);
  pushToast(`Đã bật giả lập "${fault}" cho Iframe Live`, 'info');
};

const exportWireSessionJson = () => {
  const json = serializeWireSession(
    hostConfig.value,
    wireLogs.value,
    suiteReport.value
      ? {
          passed: suiteReport.value.passed,
          warnings: suiteReport.value.warnings,
          failed: suiteReport.value.failed,
          total: suiteReport.value.total,
        }
      : undefined,
  );
  downloadTextFile(
    `${selectedAppId.value}-wire-session.json`,
    json,
    'application/json;charset=utf-8',
  );
  pushToast('Đã xuất phiên Wire Log (.json, đã che token)', 'success');
};

const copyWireSessionJson = async () => {
  const json = serializeWireSession(hostConfig.value, wireLogs.value);
  await copyValue('wire-session', json, 'Wire Session JSON (đã che token)');
};

const copyBugReportMarkdown = async () => {
  const recent = wireLogs.value.slice(-8).map(
    (f) => `- \`${f.timestamp}\` **${f.direction}** \`${f.methodOrEvent}\` (${f.status})`,
  );
  const md = [
    `### Bug Report · Mini App \`${selectedAppId.value}\``,
    `- **Nền tảng:** ${hostConfig.value.platform}`,
    `- **Ngôn ngữ:** ${hostConfig.value.language ?? 'vi'}`,
    `- **Fault preset:** \`${hostConfig.value.fault}\``,
    `- **Project / Call Scope:** \`${hostConfig.value.projectCode || '(Pure-SIP)'}\` / \`${hostConfig.value.callProjectCode || '(same)'}\``,
    `- **Role preset:** \`${hostConfig.value.rolePreset}\``,
    `- **Active Call:** ${hostState.value.activeCall ? `\`${hostState.value.activeCall.phone}\` (${hostState.value.activeCall.state})` : 'None'}`,
    `- **Deferred SESSION_EXPIRED:** ${hostState.value.deferredSessionExpiredLogout ? 'Yes' : 'No'}`,
    '',
    '#### Wire Frames gần nhất',
    ...(recent.length ? recent : ['- (Chưa có log)']),
  ].join('\n');
  await copyValue('bug-md', md, 'Bug Report Markdown (VBot Work)');
};

const handlePopChildApp = (resultData: Record<string, unknown>) => {
  const popped = popChildAppFromStack(hostState.value, resultData);
  hostState.value = popped.nextState;
  if (popped.wireFrames.length > 0) {
    wireLogs.value = [...wireLogs.value, ...popped.wireFrames];
    selectedLogId.value = popped.wireFrames[popped.wireFrames.length - 1]?.id ?? null;
  }
  if (popped.emittedEvent) {
    phonePreviewRef.value?.postEventToIframe(popped.emittedEvent.eventName, popped.emittedEvent.payload);
  }
};

const handleNativeBack = () => {
  const pushed = triggerNativeBackButton(hostConfig.value, hostState.value);
  hostState.value = pushed.nextState;
  wireLogs.value = [...wireLogs.value, ...pushed.wireFrames];
  selectedLogId.value = pushed.wireFrames[pushed.wireFrames.length - 1]?.id ?? null;
  phonePreviewRef.value?.postEventToIframe(pushed.eventName, pushed.payload);
};

const openExportReproBundle = () => {
  if (exportBundleOpen.value) {
    exportBundleOpen.value = false;
    exportBundleRedact.value = true;
    exportUnredactedConfirmed.value = false;
    return;
  }
  exportBundleRedact.value = true;
  exportUnredactedConfirmed.value = false;
  exportBundleOpen.value = true;
};

watch(exportBundleRedact, (val) => {
  if (val) {
    exportUnredactedConfirmed.value = false;
  }
});

const downloadReproBundle = () => {
  if (!exportBundleRedact.value && !exportUnredactedConfirmed.value) {
    pushToast('Vui lòng xác nhận cảnh báo bảo mật trước khi xuất bản chưa che dữ liệu.', 'error');
    return;
  }
  const shouldRedact = exportBundleRedact.value;
  const json = serializeMiniAppReproBundle({
    appId: selectedAppId.value,
    hostConfig: hostConfig.value,
    launchParams: launchParamsObj.value,
    wireLogs: wireLogs.value,
    mockRules: mockRules.value,
    complianceChecks: liveComplianceChecks.value,
    redact: shouldRedact,
  });
  downloadTextFile(
    `${selectedAppId.value}-repro-bundle${shouldRedact ? '' : '-UNREDACTED'}.json`,
    json,
    'application/json;charset=utf-8',
  );
  exportBundleOpen.value = false;
  exportBundleRedact.value = true;
  exportUnredactedConfirmed.value = false;
  pushToast(
    shouldRedact
      ? 'Đã xuất Repro Bundle (.json, đã che token & secrets)'
      : 'Đã xuất Repro Bundle CHƯA CHE dữ liệu nhạy cảm',
    shouldRedact ? 'success' : 'info',
  );
};

const handleImportReproBundle = async (file: File) => {
  if (file.size > MAX_REPRO_BUNDLE_BYTES) {
    pushToast('Repro Bundle vượt quá giới hạn 2MB.', 'error');
    return;
  }
  try {
    const raw = await file.text();
    const parsed = parseMiniAppReproBundle(raw);
    if (!parsed.ok) {
      pushToast(parsed.error, 'error');
      return;
    }
    const bundle = parsed.bundle;
    const validApp = resolveValidAppId(bundle.appId);
    if (selectedAppId.value !== validApp) {
      selectedAppId.value = validApp;
      await nextTick();
    }
    hostConfig.value = restoreHostConfigFromReproBundle(bundle);
    hostState.value = createInitialHostState(hostConfig.value);
    wireLogs.value = bundle.wireLogs;
    replaySession.value = reproBundleToWireSession(bundle);
    replaySummary.value = replayMiniAppReproBundle(bundle);
    replayStepIndex.value = 0;
    selectedLogId.value = bundle.wireLogs[0]?.id ?? null;
    studioView.value = 'sandbox';

    if (bundle.mockRules && bundle.mockRules.length > 0) {
      pendingImportedMockRules.value = {
        appId: validApp,
        rules: bundle.mockRules,
      };
    } else {
      pendingImportedMockRules.value = null;
    }

    pushToast(
      `Đã nhập & Replay Repro Bundle (${bundle.wireLogs.length} frames, khớp ${replaySummary.value.matchedCount}/${replaySummary.value.totalCommands})`,
      'success',
    );
  } catch {
    pushToast('Không thể đọc file Repro Bundle JSON', 'error');
  }
};

const confirmApplyImportedMockRules = () => {
  const pending = pendingImportedMockRules.value;
  if (!pending) return;
  updateMockRules(pending.rules);
  pendingImportedMockRules.value = null;
  pushToast(`Đã ghi đè ${pending.rules.length} Mock Rules cho ${pending.appId}`, 'success');
};

const dismissImportedMockRules = () => {
  pendingImportedMockRules.value = null;
};

const handleImportWireSession = async (file: File) => {
  try {
    const raw = await file.text();
    const parsed = parseWireSessionJson(raw);
    if (!parsed.ok) {
      pushToast(parsed.error, 'error');
      return;
    }
    const session = parsed.session;
    const validApp = resolveValidAppId(session.appId);
    if (selectedAppId.value !== validApp) {
      selectedAppId.value = validApp;
      await nextTick();
    }
    hostConfig.value = restoreHostConfigFromSession(session);
    hostState.value = createInitialHostState(hostConfig.value);
    wireLogs.value = session.wireLogs;
    replaySession.value = session;
    replaySummary.value = null;
    replayStepIndex.value = 0;
    selectedLogId.value = session.wireLogs[0]?.id ?? null;
    studioView.value = 'sandbox';
    pushToast(`Đã nạp phiên Replay (${session.wireLogs.length} frames)`, 'success');
  } catch {
    pushToast('Không thể đọc file phiên JSON', 'error');
  }
};

const runReplayEngineComparison = () => {
  if (!replaySession.value) return;
  replaySummary.value = replayWireSessionOnEngine(replaySession.value);
  const r = replaySummary.value;
  pushToast(
    `Replay ${r.totalCommands} lệnh: khớp ${r.matchedCount}, khác ${r.changedCount}`,
    r.changedCount > 0 ? 'info' : 'success',
  );
};

const stepReplayFrame = (delta: number) => {
  if (wireLogs.value.length === 0) return;
  const next = Math.max(0, Math.min(wireLogs.value.length - 1, replayStepIndex.value + delta));
  replayStepIndex.value = next;
  selectedLogId.value = wireLogs.value[next]?.id ?? null;
};

const exitReplayMode = () => {
  replaySession.value = null;
  replaySummary.value = null;
};

const jumpToSandboxWithCommand = (method: string) => {
  selectCommand(method);
  studioView.value = 'sandbox';
};

const jumpToSandboxWithPush = (eventName: string, samplePayload: Record<string, unknown>) => {
  studioView.value = 'sandbox';
  firePushEvent(eventName, samplePayload);
};

const setBannerDismissed = (dismissed: boolean) => {
  bannerDismissed.value = dismissed;
  saveStudioBannerDismissed(dismissed);
  emit('bannerDismissedChange', dismissed);
};

const prepareForTourStep = async (step: StudioTourStep) => {
  studioView.value = step.requiredView;
  if (step.preferredPhoneMode) {
    await nextTick();
    phonePreviewRef.value?.switchPreviewMode(
      step.preferredPhoneMode,
      step.preferredPhoneMode === 'iframe',
    );
  }
};

const runQuickRecipe = async (recipe: StudioQuickRecipe) => {
  studioView.value = 'sandbox';
  const targetAppId = resolveValidAppId(recipe.appId);
  const appChanged = selectedAppId.value !== targetAppId;
  selectedAppId.value = targetAppId;
  if (appChanged) {
    // Đợi watch(selectedAppId) reset state xong trước khi áp dụng cấu hình của kịch bản
    await nextTick();
  }
  hostConfig.value = {
    ...hostConfig.value,
    appId: targetAppId,
    platform: recipe.platform,
    rolePreset: recipe.rolePreset,
    roleState: createRoleStateFromPreset(recipe.rolePreset),
    fault: recipe.fault,
  };
  hostState.value = createInitialHostState(hostConfig.value);
  wireLogs.value = [];
  lastResult.value = null;
  selectedLogId.value = null;

  await nextTick();
  phonePreviewRef.value?.switchPreviewMode(
    recipe.phoneMode,
    recipe.phoneMode === 'iframe',
  );

  if (recipe.command) {
    runDirectCommand(recipe.command.method, recipe.command.payload);
    inspectorTab.value = 'response';
  }
  pushToast(`Đang chạy thử: ${recipe.title}`, 'info');
};

defineExpose({
  prepareForTourStep,
  runQuickRecipe,
  setBannerDismissed,
});

const selectedWireFrame = computed(() =>
  wireLogs.value.find((w) => w.id === selectedLogId.value) ?? wireLogs.value[wireLogs.value.length - 1] ?? null,
);

const inspectedJsonString = computed(() => {
  if (selectedWireFrame.value) {
    return JSON.stringify(selectedWireFrame.value.payload, null, 2);
  }
  return JSON.stringify(activeCommandSpec.value.responseOk, null, 2);
});

const inspectedSdkSnippet = computed(() =>
  buildCommandSdkSnippet(
    activeCommandSpec.value.method,
    parsedRequest.value.valid ? parsedRequest.value.value : activeCommandSpec.value.validExample,
    activeCommandSpec.value.isHostAction,
  ),
);
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50/50 dark:bg-[#090d16]">
    <StudioToolbar
      v-model:selected-app-id="selectedAppId"
      v-model:studio-view="studioView"
      v-model:breakpoint-enabled="breakpointEnabled"
      v-model:breakpoint-filter="breakpointFilter"
      :featured-apps="featuredApps"
      :remaining-apps="remainingApps"
      :enabled-mock-rules-count="mockRules.filter((r) => r.enabled).length"
      :copied-key="copiedKey"
      :banner-dismissed="bannerDismissed"
      :host-config="hostConfig"
      @open-test-suite="openTestSuiteView"
      @copy-share-link="copyShareLink"
      @copy-starter-code="copyValue('starter-ts', starterCode, 'Starter Code .ts')"
      @copy-ai-prompt="copyValue('ai-prompt', buildMiniAppAiContextPrompt(contract), 'AI Context Prompt')"
      @download-spec-md="downloadAppMarkdown"
      @start-tour="emit('startTour')"
      @open-guide="emit('openGuide')"
      @dismiss-banner="setBannerDismissed(true)"
      @set-platform="setPlatform"
      @change-role="handleRoleChange"
      @set-fault="hostConfig.fault = $event"
      @toggle-theme="toggleTheme"
      @set-language="hostConfig.language = $event"
      @set-call-project-code="hostConfig.callProjectCode = $event"
      @reset-host="resetHostSandbox"
    />

    <!-- VIEW 1: INTERACTIVE SANDBOX -->
    <template v-if="studioView === 'sandbox'">
      <!-- Breakpoint Interceptor Banner -->
      <div
        v-if="pendingIntercept"
        class="space-y-2 border-b border-amber-300 bg-amber-50/95 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/12 dark:text-amber-100"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="rounded bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-950">
              PAUSED · {{ pendingIntercept.createdAt }}
            </span>
            <span class="font-bold">
              Đang chặn lệnh <code class="font-mono">{{ pendingIntercept.method }}</code>
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              class="rounded-md px-2 py-1 text-[11px] font-semibold"
              :class="pendingIntercept.mode === 'forward' ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950' : 'border border-amber-300 bg-white dark:border-amber-500/30 dark:bg-slate-900'"
              @click="pendingIntercept.mode = 'forward'"
            >
              Sửa Payload &amp; Chạy Host
            </button>
            <button
              type="button"
              class="rounded-md px-2 py-1 text-[11px] font-semibold"
              :class="pendingIntercept.mode === 'spoof' ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950' : 'border border-amber-300 bg-white dark:border-amber-500/30 dark:bg-slate-900'"
              @click="pendingIntercept.mode = 'spoof'"
            >
              Giả lập Response trực tiếp
            </button>
            <button
              type="button"
              class="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white hover:bg-emerald-500"
              @click="resumeInterceptedCommand"
            >
              {{ pendingIntercept.mode === 'forward' ? 'Tiếp tục (Forward)' : 'Trả Response này' }}
            </button>
            <button
              type="button"
              class="rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white hover:bg-rose-500"
              @click="rejectInterceptedCommand"
            >
              Trả lỗi (Reject)
            </button>
          </div>
        </div>
        <textarea
          v-if="pendingIntercept.mode === 'forward'"
          v-model="pendingIntercept.payloadText"
          rows="4"
          spellcheck="false"
          class="w-full rounded-lg border border-amber-300 bg-[#0b1120] p-2 font-mono text-[11px] text-cyan-100"
        />
        <textarea
          v-else
          v-model="pendingIntercept.spoofResponseText"
          rows="4"
          spellcheck="false"
          class="w-full rounded-lg border border-amber-300 bg-[#0b1120] p-2 font-mono text-[11px] text-emerald-200"
        />
      </div>

      <!-- 3-Column Interactive Studio Grid -->
      <div class="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 xl:grid-cols-12 xl:overflow-hidden">
        <!-- LEFT COLUMN (4 cols): Request Composer + Push Events -->
        <StudioCommandBuilderPane
          v-model:request-json-text="requestJsonText"
          :platform="hostConfig.platform"
          :selected-method="selectedMethod"
          :app-specific-commands="appSpecificCommands"
          :extra-commands="extraCommands"
          :active-command-spec="activeCommandSpec"
          :parsed-request-valid="parsedRequest.valid"
          :parsed-request-error="parsedRequest.error"
          :incoming-events="contract.incomingEvents"
          @select-command="selectCommand"
          @run-command="runSelectedCommand"
          @fire-push-event="firePushEvent"
        />

        <!-- CENTER COLUMN (4 cols): Live Wire Console + Frame Inspector -->
        <StudioWireInspectorPane
          v-model:selected-log-id="selectedLogId"
          v-model:inspector-tab="inspectorTab"
          v-model:export-bundle-redact="exportBundleRedact"
          v-model:export-unredacted-confirmed="exportUnredactedConfirmed"
          :wire-logs="wireLogs"
          :selected-wire-frame="selectedWireFrame"
          :active-command-spec="activeCommandSpec"
          :last-result="lastResult"
          :inspected-json-string="inspectedJsonString"
          :inspected-sdk-snippet="inspectedSdkSnippet"
          :can-record-selected-wire-mock="canRecordSelectedWireMock"
          :export-bundle-open="exportBundleOpen"
          :pending-imported-mock-rules="pendingImportedMockRules"
          :replay-session="replaySession"
          :replay-summary="replaySummary"
          :replay-step-index="replayStepIndex"
          @import-wire-session="handleImportWireSession"
          @import-repro-bundle="handleImportReproBundle"
          @toggle-export-repro-bundle="openExportReproBundle"
          @download-repro-bundle="downloadReproBundle"
          @copy-wire-session="copyWireSessionJson"
          @copy-bug-report="copyBugReportMarkdown"
          @export-wire-session="exportWireSessionJson"
          @clear-wire-logs="wireLogs = []; selectedLogId = null; lastResult = null; exitReplayMode()"
          @confirm-apply-imported-mock-rules="confirmApplyImportedMockRules"
          @dismiss-imported-mock-rules="dismissImportedMockRules"
          @step-replay-frame="stepReplayFrame"
          @run-replay-engine-comparison="runReplayEngineComparison"
          @exit-replay-mode="exitReplayMode"
          @record-mock-rule="recordSelectedWireToMock"
          @copy-value="copyValue"
        />

        <!-- RIGHT COLUMN (4 cols): Mock Phone UI & Localhost Iframe -->
        <div class="flex min-h-[480px] flex-col xl:col-span-4 xl:min-h-0">
          <MiniAppPhonePreview
            ref="phonePreviewRef"
            :contract="contract"
            :config="hostConfig"
            :state="hostState"
            :launch-hash="launchHash"
            :launch-params-obj="launchParamsObj"
            :default-dev-url="activeDefaultDevUrl"
            @send-command="runDirectCommand"
            @resolve-hotline="handleResolveHotline"
            @resolve-closing-modal="handleResolveClosingModal"
            @hangup-call="handleHangupCall"
            @iframe-incoming="runDirectCommand"
            @pop-child-app="handlePopChildApp"
            @native-back="handleNativeBack"
          />
        </div>
      </div>
    </template>

    <!-- VIEW 2: 2-WAY CONTRACT SHEET & STARTER CODE -->
    <div v-else-if="studioView === 'contract'" class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
      <!-- App Contract Header Summary -->
      <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-sm font-bold text-slate-900 dark:text-slate-100">
                {{ contract.app.nameVi }} ({{ contract.app.nameEn }})
              </h3>
              <span class="rounded border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-800 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300">
                {{ contract.app.id }}
              </span>
              <span class="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {{ contract.app.placement }} · {{ contract.app.accessLevel }}
              </span>
            </div>
            <ul class="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <li v-for="note in contract.launchNotes" :key="note">• {{ note }}</li>
            </ul>
          </div>

          <button
            v-if="contract.app.simulatorFlowId"
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
            @click="emit('openFlow', contract.app.simulatorFlowId)"
          >
            Xem Sequence Flow
            <ExternalLink class="h-3 w-3" />
          </button>
        </div>

        <div
          v-if="contract.parityAlerts.length > 0"
          class="mt-3 space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <div class="flex items-center gap-1.5 font-bold">
            <AlertTriangle class="h-3.5 w-3.5" />
            Lưu ý lệch iOS ↔ Android dành cho Dev Mini App:
          </div>
          <div v-for="alert in contract.parityAlerts" :key="alert.id" class="text-[11px]">
            • <strong>{{ alert.title }}:</strong> {{ alert.recommendationForMiniApp }}
          </div>
        </div>
      </div>

      <!-- 2-Column Symmetric Contract Table -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <!-- Column 1: Host -> Mini App -->
        <div class="space-y-3 rounded-xl border border-indigo-200/80 bg-white p-4 dark:border-indigo-500/30 dark:bg-slate-900/80">
          <div class="flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <ArrowDownLeft class="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h4 class="text-xs font-bold tracking-wide text-indigo-800 uppercase dark:text-indigo-300">
              1. Host → Mini App (Host truyền vào &amp; đẩy xuống)
            </h4>
          </div>

          <!-- Launch Params -->
          <div class="space-y-2">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              A. Launch Params khi mở WebView (URL Hash):
            </div>
            <div
              v-for="lp in contract.launchParams"
              :key="lp.key"
              class="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div class="flex flex-wrap items-center justify-between gap-1">
                <code class="font-mono font-bold text-indigo-700 dark:text-indigo-300">{{ lp.key }}</code>
                <span class="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {{ lp.type }} · {{ lp.required ? 'Bắt buộc' : 'Tuỳ chọn' }}
                </span>
              </div>
              <p class="mt-1 text-[11px] text-slate-700 dark:text-slate-300">{{ lp.description }}</p>
              <code class="mt-1 block truncate rounded bg-slate-900 px-2 py-1 font-mono text-[10px] text-cyan-200">
                {{ lp.exampleValue }}
              </code>
              <p v-if="lp.parityNote" class="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                ⚠️ {{ lp.parityNote }}
              </p>
            </div>
          </div>

          <!-- Push Events -->
          <div class="space-y-2 pt-1">
            <div class="text-[11px] font-bold text-slate-700 dark:text-slate-300">
              B. Host Push Events (Nhận qua <code class="font-mono">onEvent(...)</code>):
            </div>
            <div
              v-for="evt in contract.incomingEvents"
              :key="evt.eventName"
              class="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div class="flex items-center justify-between gap-2">
                <div>
                  <code class="font-mono font-bold text-slate-900 dark:text-slate-100">{{ evt.eventName }}</code>
                  <span class="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">— {{ evt.title }}</span>
                </div>
                <button
                  type="button"
                  class="inline-flex shrink-0 items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                  @click="jumpToSandboxWithPush(evt.eventName, evt.samplePayload)"
                >
                  <PlayCircle class="h-3 w-3" />
                  Bắn thử
                </button>
              </div>
              <p class="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{{ evt.summary }}</p>
              <JsonCodeBlock class="mt-1.5" :code="JSON.stringify(evt.samplePayload, null, 2)" />
              <p v-if="evt.parityNote" class="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                ⚠️ {{ evt.parityNote }}
              </p>
            </div>
          </div>
        </div>

        <!-- Column 2: Mini App -> Host -->
        <div class="space-y-3 rounded-xl border border-cyan-200/80 bg-white p-4 dark:border-cyan-500/30 dark:bg-slate-900/80">
          <div class="flex items-center gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
            <ArrowUpRight class="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <h4 class="text-xs font-bold tracking-wide text-cyan-800 uppercase dark:text-cyan-300">
              2. Mini App → Host (Gửi lên &amp; Host trả về)
            </h4>
          </div>

          <div
            v-for="cmd in contract.outgoingCommands"
            :key="cmd.method"
            class="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <code class="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{{ cmd.method }}</code>
                <span
                  class="rounded px-1.5 py-0.5 text-[9px] font-bold"
                  :class="
                    cmd.isHostAction
                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300'
                      : 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300'
                  "
                >
                  {{ cmd.isHostAction ? 'Host Action' : 'Core SDK' }}
                </span>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/35 dark:bg-cyan-500/15 dark:text-cyan-300"
                @click="jumpToSandboxWithCommand(cmd.method)"
              >
                <PlayCircle class="h-3 w-3" />
                Thử lệnh này
              </button>
            </div>
            <p class="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{{ cmd.summary }}</p>
            <code class="mt-1 block font-mono text-[10px] text-cyan-700 dark:text-cyan-300">{{ cmd.sdkCallSummary }}</code>
            <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <div class="mb-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">Request gửi lên</div>
                <JsonCodeBlock :code="JSON.stringify(cmd.validExample, null, 2)" />
              </div>
              <div>
                <div class="mb-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Response Host trả về</div>
                <JsonCodeBlock :code="JSON.stringify(cmd.responseOk, null, 2)" />
              </div>
            </div>
            <p v-if="cmd.parityNote" class="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              ⚠️ {{ cmd.parityNote }}
            </p>
          </div>
        </div>
      </div>

      <!-- Bottom Row: manifest.json + Starter Code -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div class="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/80">
          <div class="mb-2 flex items-center justify-between">
            <h4 class="text-xs font-bold text-slate-900 dark:text-slate-100">
              manifest.json · Khai báo quyền module ({{ contract.app.id }})
            </h4>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              @click="copyValue('manifest-json', contract.manifestPermissionsJson, 'manifest.json')"
            >
              <Copy class="h-2.5 w-2.5" />
              Copy JSON
            </button>
          </div>
          <JsonCodeBlock :code="contract.manifestPermissionsJson" />
        </div>

        <MiniAppContractExportPanel
          :contract="contract"
          :starter-code="starterCode"
        />
      </div>
    </div>

    <!-- VIEW 2B: MOCK API RULES & STAGING PROXY -->
    <MiniAppHostFetchMockPanel
      v-else-if="studioView === 'mockapi'"
      :app-id="selectedAppId"
      :rules="mockRules"
      :proxy-enabled="proxyEnabled"
      :allowed-origins-text="allowedOriginsText"
      :proxy-available="proxyAvailable"
      @update:rules="updateMockRules"
      @update:proxy-enabled="proxyEnabled = $event"
      @update:allowed-origins-text="allowedOriginsText = $event"
    />

    <!-- VIEW 2C: WIRE LOG DIFF -->
    <MiniAppWireDiffPanel
      v-else-if="studioView === 'wirediff'"
      :contract="contract"
      :current-config="hostConfig"
      :current-wire-logs="wireLogs"
    />

    <!-- VIEW 3: AUTOMATED BRIDGE CONTRACT TEST SUITE & LIVE COMPLIANCE -->
    <StudioTestSuitePane
      v-else
      :app-name-vi="contract.app.nameVi"
      :app-id="contract.app.id"
      :suite-report="suiteReport"
      :live-compliance-checks="liveComplianceChecks"
      :wire-logs-count="wireLogs.length"
      @run-suite="runContractTestSuite"
      @download-markdown="downloadSuiteMarkdown"
      @download-json="downloadSuiteJson"
      @trigger-quick-live-fault="triggerQuickLiveFault"
    />
  </div>
</template>
