// src/core/sdkDraftStore.ts
import {
  validateSdkRegistry,
  type SdkCapability,
  type SdkCompatibilityRow,
  type SdkLogicFlow,
  type SdkMergeDecision,
  type SdkPackage,
  type SdkRegistryFile,
  type SdkReleaseEntry,
  type SdkVersionSnapshot,
} from '../data/sdkSchema';

export const SDK_DRAFT_STORAGE_PREFIX = 'vbot-flow:sdk-draft:v1:';

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getSdkDraftStorageKey(branchId?: string): string {
  const clean = branchId?.trim() || 'default';
  return `${SDK_DRAFT_STORAGE_PREFIX}${clean}`;
}

export function loadSdkDraft(
  branchId?: string,
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): SdkRegistryFile | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getSdkDraftStorageKey(branchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateSdkRegistry(parsed);
    return validated.ok ? validated.data : null;
  } catch {
    return null;
  }
}

export function saveSdkDraft(
  registry: SdkRegistryFile,
  branchId?: string,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(getSdkDraftStorageKey(branchId), JSON.stringify(registry));
  } catch {
    // Bỏ qua lỗi quota hoặc chế độ ẩn danh
  }
}

export function clearSdkDraft(
  branchId?: string,
  storage: Pick<Storage, 'removeItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(getSdkDraftStorageKey(branchId));
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export function parseImportedSdkRegistryJson(
  rawJson: string,
): { ok: true; data: SdkRegistryFile; warnings: string[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File JSON không đúng cú pháp.' };
  }

  const validated = validateSdkRegistry(parsed);
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.errors[0] ?? 'Dữ liệu SDK JSON không đúng định dạng.',
    };
  }
  return { ok: true, data: validated.data, warnings: validated.warnings };
}

export type SdkMutationResult =
  | { ok: true; data: SdkRegistryFile }
  | { ok: false; error: string };

function finalizeMutation(candidate: SdkRegistryFile): SdkMutationResult {
  const validated = validateSdkRegistry(candidate);
  if (!validated.ok) {
    return { ok: false, error: validated.errors[0] ?? 'Dữ liệu SDK không hợp lệ.' };
  }
  return { ok: true, data: validated.data };
}

export function upsertSdkPackage(
  registry: SdkRegistryFile,
  pkg: SdkPackage,
  originalId?: string,
): SdkMutationResult {
  const targetId = originalId?.trim() || null;
  const existingIdx = targetId ? registry.sdks.findIndex((s) => s.id === targetId) : -1;

  if (existingIdx === -1) {
    if (registry.sdks.some((s) => s.id === pkg.id)) {
      return { ok: false, error: `SDK với ID "${pkg.id}" đã tồn tại.` };
    }
    return finalizeMutation({
      ...registry,
      updatedAt: todayYmd(),
      sdks: [...registry.sdks, pkg],
    });
  }

  if (pkg.id !== targetId && registry.sdks.some((s) => s.id === pkg.id)) {
    return { ok: false, error: `SDK với ID "${pkg.id}" đã tồn tại.` };
  }

  const nextSdks = registry.sdks.map((s, idx) => (idx === existingIdx ? pkg : s));
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: nextSdks,
  });
}

export function deleteSdkPackage(registry: SdkRegistryFile, sdkId: string): SdkMutationResult {
  if (registry.sdks.length <= 1) {
    return { ok: false, error: 'Cần giữ lại ít nhất 1 gói SDK trong danh mục.' };
  }
  const nextSdks = registry.sdks.filter((s) => s.id !== sdkId);
  if (nextSdks.length === registry.sdks.length) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: nextSdks,
  });
}

export function upsertSdkRelease(
  registry: SdkRegistryFile,
  sdkId: string,
  release: SdkReleaseEntry,
  options?: { syncCurrentVersion?: boolean; originalVersion?: string },
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const origVer = options?.originalVersion?.trim() || null;
  const relIdx = origVer ? targetSdk.releases.findIndex((r) => r.version === origVer) : -1;

  let nextReleases: SdkReleaseEntry[];
  if (relIdx === -1) {
    if (targetSdk.releases.some((r) => r.version === release.version)) {
      return {
        ok: false,
        error: `Phiên bản "${release.version}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextReleases = [release, ...targetSdk.releases];
  } else {
    if (
      release.version !== origVer &&
      targetSdk.releases.some((r) => r.version === release.version)
    ) {
      return {
        ok: false,
        error: `Phiên bản "${release.version}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextReleases = targetSdk.releases.map((r, idx) => (idx === relIdx ? release : r));
  }

  const shouldSync =
    options?.syncCurrentVersion ?? (release.status === 'recommended' && relIdx === -1);
  const nextSdk: SdkPackage = {
    ...targetSdk,
    currentVersion: shouldSync ? release.version : targetSdk.currentVersion,
    minOsVersion:
      shouldSync && release.minOsVersion ? release.minOsVersion : targetSdk.minOsVersion,
    protocolVersion:
      shouldSync && release.protocolVersion ? release.protocolVersion : targetSdk.protocolVersion,
    releases: nextReleases,
  };

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) => (idx === sdkIdx ? nextSdk : s)),
  });
}

export function deleteSdkRelease(
  registry: SdkRegistryFile,
  sdkId: string,
  version: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  if (targetSdk.releases.length <= 1) {
    return { ok: false, error: 'Mỗi SDK cần giữ lại ít nhất 1 bản phát hành.' };
  }
  const nextReleases = targetSdk.releases.filter((r) => r.version !== version);
  if (nextReleases.length === targetSdk.releases.length) {
    return { ok: false, error: `Không tìm thấy release "${version}".` };
  }

  const nextCurrent =
    targetSdk.currentVersion === version ? nextReleases[0].version : targetSdk.currentVersion;

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, currentVersion: nextCurrent, releases: nextReleases } : s,
    ),
  });
}

export function upsertCompatibilityRow(
  registry: SdkRegistryFile,
  row: SdkCompatibilityRow,
  originalId?: string,
): SdkMutationResult {
  const origId = originalId?.trim() || null;
  const idx = origId ? registry.compatibilityMatrix.findIndex((r) => r.id === origId) : -1;

  if (idx === -1) {
    if (registry.compatibilityMatrix.some((r) => r.id === row.id)) {
      return { ok: false, error: `Dòng ma trận với ID "${row.id}" đã tồn tại.` };
    }
    return finalizeMutation({
      ...registry,
      updatedAt: todayYmd(),
      compatibilityMatrix: [row, ...registry.compatibilityMatrix],
    });
  }

  if (row.id !== origId && registry.compatibilityMatrix.some((r) => r.id === row.id)) {
    return { ok: false, error: `Dòng ma trận với ID "${row.id}" đã tồn tại.` };
  }

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    compatibilityMatrix: registry.compatibilityMatrix.map((r, i) => (i === idx ? row : r)),
  });
}

export function deleteCompatibilityRow(
  registry: SdkRegistryFile,
  rowId: string,
): SdkMutationResult {
  const nextRows = registry.compatibilityMatrix.filter((r) => r.id !== rowId);
  if (nextRows.length === registry.compatibilityMatrix.length) {
    return { ok: false, error: `Không tìm thấy dòng ma trận "${rowId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    compatibilityMatrix: nextRows,
  });
}

export function upsertSdkFlow(
  registry: SdkRegistryFile,
  sdkId: string,
  flow: SdkLogicFlow,
  originalFlowId?: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const origId = originalFlowId?.trim() || null;
  const flowIdx = origId ? targetSdk.flows.findIndex((f) => f.id === origId) : -1;

  let nextFlows: SdkLogicFlow[];
  if (flowIdx === -1) {
    if (targetSdk.flows.some((f) => f.id === flow.id)) {
      return { ok: false, error: `Luồng "${flow.id}" đã tồn tại trong SDK "${targetSdk.name}".` };
    }
    nextFlows = [...targetSdk.flows, flow];
  } else {
    if (flow.id !== origId && targetSdk.flows.some((f) => f.id === flow.id)) {
      return { ok: false, error: `Luồng "${flow.id}" đã tồn tại trong SDK "${targetSdk.name}".` };
    }
    nextFlows = targetSdk.flows.map((f, idx) => (idx === flowIdx ? flow : f));
  }

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) => (idx === sdkIdx ? { ...targetSdk, flows: nextFlows } : s)),
  });
}

export function deleteSdkFlow(
  registry: SdkRegistryFile,
  sdkId: string,
  flowId: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const nextFlows = targetSdk.flows.filter((f) => f.id !== flowId);
  if (nextFlows.length === targetSdk.flows.length) {
    return { ok: false, error: `Không tìm thấy luồng "${flowId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) => (idx === sdkIdx ? { ...targetSdk, flows: nextFlows } : s)),
  });
}

export function upsertSdkSnapshot(
  registry: SdkRegistryFile,
  sdkId: string,
  snapshot: SdkVersionSnapshot,
  originalSnapshotId?: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const origId = originalSnapshotId?.trim() || null;
  const snapIdx = origId ? targetSdk.versionSnapshots.findIndex((v) => v.id === origId) : -1;

  let nextSnapshots: SdkVersionSnapshot[];
  if (snapIdx === -1) {
    if (targetSdk.versionSnapshots.some((v) => v.id === snapshot.id)) {
      return {
        ok: false,
        error: `Mốc phiên bản "${snapshot.id}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextSnapshots = [...targetSdk.versionSnapshots, snapshot];
  } else {
    if (
      snapshot.id !== origId &&
      targetSdk.versionSnapshots.some((v) => v.id === snapshot.id)
    ) {
      return {
        ok: false,
        error: `Mốc phiên bản "${snapshot.id}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextSnapshots = targetSdk.versionSnapshots.map((v, idx) => (idx === snapIdx ? snapshot : v));
  }

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, versionSnapshots: nextSnapshots } : s,
    ),
  });
}

export function deleteSdkSnapshot(
  registry: SdkRegistryFile,
  sdkId: string,
  snapshotId: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const nextSnapshots = targetSdk.versionSnapshots.filter((v) => v.id !== snapshotId);
  if (nextSnapshots.length === targetSdk.versionSnapshots.length) {
    return { ok: false, error: `Không tìm thấy mốc phiên bản "${snapshotId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, versionSnapshots: nextSnapshots } : s,
    ),
  });
}

export function upsertSdkCapability(
  registry: SdkRegistryFile,
  sdkId: string,
  capability: SdkCapability,
  originalCapabilityId?: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const origId = originalCapabilityId?.trim() || null;
  const capIdx = origId ? targetSdk.capabilities.findIndex((c) => c.id === origId) : -1;

  let nextCapabilities: SdkCapability[];
  if (capIdx === -1) {
    if (targetSdk.capabilities.some((c) => c.id === capability.id)) {
      return {
        ok: false,
        error: `Chức năng "${capability.id}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextCapabilities = [...targetSdk.capabilities, capability];
  } else {
    if (
      capability.id !== origId &&
      targetSdk.capabilities.some((c) => c.id === capability.id)
    ) {
      return {
        ok: false,
        error: `Chức năng "${capability.id}" đã tồn tại trong SDK "${targetSdk.name}".`,
      };
    }
    nextCapabilities = targetSdk.capabilities.map((c, idx) => (idx === capIdx ? capability : c));
  }

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, capabilities: nextCapabilities } : s,
    ),
  });
}

export function deleteSdkCapability(
  registry: SdkRegistryFile,
  sdkId: string,
  capabilityId: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const nextCapabilities = targetSdk.capabilities.filter((c) => c.id !== capabilityId);
  if (nextCapabilities.length === targetSdk.capabilities.length) {
    return { ok: false, error: `Không tìm thấy chức năng "${capabilityId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, capabilities: nextCapabilities } : s,
    ),
  });
}

export function upsertSdkMergeDecision(
  registry: SdkRegistryFile,
  sdkId: string,
  decision: SdkMergeDecision,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const exists = targetSdk.mergeDecisions.some((d) => d.flowId === decision.flowId);
  const nextDecisions = exists
    ? targetSdk.mergeDecisions.map((d) => (d.flowId === decision.flowId ? decision : d))
    : [...targetSdk.mergeDecisions, decision];

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, mergeDecisions: nextDecisions } : s,
    ),
  });
}

export function deleteSdkMergeDecision(
  registry: SdkRegistryFile,
  sdkId: string,
  flowId: string,
): SdkMutationResult {
  const sdkIdx = registry.sdks.findIndex((s) => s.id === sdkId);
  if (sdkIdx === -1) {
    return { ok: false, error: `Không tìm thấy SDK "${sdkId}".` };
  }
  const targetSdk = registry.sdks[sdkIdx];
  const nextDecisions = targetSdk.mergeDecisions.filter((d) => d.flowId !== flowId);
  if (nextDecisions.length === targetSdk.mergeDecisions.length) {
    return { ok: false, error: `Không tìm thấy quyết định gộp cho luồng "${flowId}".` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    sdks: registry.sdks.map((s, idx) =>
      idx === sdkIdx ? { ...targetSdk, mergeDecisions: nextDecisions } : s,
    ),
  });
}
