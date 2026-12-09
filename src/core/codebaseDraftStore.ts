// src/core/codebaseDraftStore.ts
import {
  normalizeCodebasePath,
  validateCodebaseRegistry,
  type CodebaseDomain,
  type CodebaseFileEntry,
  type CodebasePlatform,
  type CodebaseRegistryFile,
  type CodebaseSymbol,
  type TaskPlaybook,
} from '../data/codebaseSchema';

export const CODEBASE_DRAFT_STORAGE_PREFIX = 'vbot-flow:codebase-draft:v1:';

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

export function getCodebaseDraftStorageKey(branchId?: string): string {
  const clean = branchId?.trim() || 'default';
  return `${CODEBASE_DRAFT_STORAGE_PREFIX}${clean}`;
}

export function loadCodebaseDraft(
  branchId?: string,
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): CodebaseRegistryFile | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getCodebaseDraftStorageKey(branchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateCodebaseRegistry(parsed);
    return validated.ok ? validated.data : null;
  } catch {
    return null;
  }
}

export function saveCodebaseDraft(
  registry: CodebaseRegistryFile,
  branchId?: string,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(getCodebaseDraftStorageKey(branchId), JSON.stringify(registry));
  } catch {
    // Bỏ qua lỗi quota hoặc chế độ ẩn danh
  }
}

export function clearCodebaseDraft(
  branchId?: string,
  storage: Pick<Storage, 'removeItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(getCodebaseDraftStorageKey(branchId));
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export function parseImportedCodebaseRegistryJson(
  rawJson: string,
): { ok: true; data: CodebaseRegistryFile; warnings: string[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File JSON không đúng cú pháp.' };
  }

  const validated = validateCodebaseRegistry(parsed);
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.errors[0] ?? 'Dữ liệu Codebase JSON không đúng định dạng.',
    };
  }
  return { ok: true, data: validated.data, warnings: validated.warnings };
}

export type CodebaseMutationResult =
  | { ok: true; data: CodebaseRegistryFile }
  | { ok: false; error: string };

function finalizeMutation(candidate: CodebaseRegistryFile): CodebaseMutationResult {
  const validated = validateCodebaseRegistry(candidate);
  if (!validated.ok) {
    return { ok: false, error: validated.errors[0] ?? 'Dữ liệu Codebase không hợp lệ.' };
  }
  return { ok: true, data: validated.data };
}

export function upsertCodebaseFile(
  registry: CodebaseRegistryFile,
  entry: CodebaseFileEntry,
  originalId?: string,
): CodebaseMutationResult {
  const targetId = originalId?.trim() || null;
  const existingIdx = targetId ? registry.files.findIndex((f) => f.id === targetId) : -1;

  if (existingIdx === -1) {
    if (registry.files.some((f) => f.id === entry.id)) {
      return { ok: false, error: `File với ID "${entry.id}" đã tồn tại.` };
    }
    return finalizeMutation({
      ...registry,
      updatedAt: todayYmd(),
      files: [...registry.files, entry],
    });
  }

  const prevId = registry.files[existingIdx].id;
  const renamed = prevId !== entry.id;
  const nextFiles = registry.files.map((f, idx) => {
    if (idx === existingIdx) return entry;
    if (!renamed) return f;
    return {
      ...f,
      counterpartFileIds: f.counterpartFileIds.map((cid) => (cid === prevId ? entry.id : cid)),
      dependsOnFileIds: f.dependsOnFileIds.map((did) => (did === prevId ? entry.id : did)),
    };
  });
  const nextPlaybooks = renamed
    ? registry.playbooks.map((pb) => ({
        ...pb,
        steps: pb.steps.map((step) => ({
          ...step,
          targetFileIds: step.targetFileIds.map((fid) => (fid === prevId ? entry.id : fid)),
        })),
      }))
    : registry.playbooks;

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    files: nextFiles,
    playbooks: nextPlaybooks,
  });
}

export function deleteCodebaseFile(
  registry: CodebaseRegistryFile,
  fileId: string,
): CodebaseMutationResult {
  const exists = registry.files.some((f) => f.id === fileId);
  if (!exists) {
    return { ok: false, error: `Không tìm thấy file "${fileId}" để xóa.` };
  }

  const nextFiles = registry.files
    .filter((f) => f.id !== fileId)
    .map((f) => ({
      ...f,
      counterpartFileIds: f.counterpartFileIds.filter((cid) => cid !== fileId),
      dependsOnFileIds: f.dependsOnFileIds.filter((did) => did !== fileId),
    }));

  const nextPlaybooks = registry.playbooks.map((pb) => ({
    ...pb,
    steps: pb.steps.map((step) => ({
      ...step,
      targetFileIds: step.targetFileIds.filter((fid) => fid !== fileId),
    })),
  }));

  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    files: nextFiles,
    playbooks: nextPlaybooks,
  });
}

export function upsertTaskPlaybook(
  registry: CodebaseRegistryFile,
  playbook: TaskPlaybook,
  originalId?: string,
): CodebaseMutationResult {
  const targetId = originalId?.trim() || null;
  const existingIdx = targetId ? registry.playbooks.findIndex((p) => p.id === targetId) : -1;

  if (existingIdx === -1) {
    if (registry.playbooks.some((p) => p.id === playbook.id)) {
      return { ok: false, error: `Playbook với ID "${playbook.id}" đã tồn tại.` };
    }
    return finalizeMutation({
      ...registry,
      updatedAt: todayYmd(),
      playbooks: [...registry.playbooks, playbook],
    });
  }

  const nextPlaybooks = registry.playbooks.map((p, idx) =>
    idx === existingIdx ? playbook : p,
  );
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    playbooks: nextPlaybooks,
  });
}

export function deleteTaskPlaybook(
  registry: CodebaseRegistryFile,
  playbookId: string,
): CodebaseMutationResult {
  if (!registry.playbooks.some((p) => p.id === playbookId)) {
    return { ok: false, error: `Không tìm thấy playbook "${playbookId}" để xóa.` };
  }
  return finalizeMutation({
    ...registry,
    updatedAt: todayYmd(),
    playbooks: registry.playbooks.filter((p) => p.id !== playbookId),
  });
}

function inferPlatformFromPath(rawPath: string): CodebasePlatform {
  const lower = normalizeCodebasePath(rawPath);
  if (lower.includes('telephonesdk/')) return 'sdk_ios';
  if (lower.includes('vbotphonesdk/') || lower.includes('vb-ma-android-sdk/')) return 'sdk_android';
  if (lower.startsWith('vb-ma-') || lower.endsWith('.ts') || lower.endsWith('.svelte')) {
    return 'sdk_web';
  }
  if (lower.endsWith('.kt') || lower.endsWith('.java') || lower.startsWith('vbot-android/')) {
    return 'android';
  }
  return 'ios';
}

function inferLayerIdFromPath(rawPath: string, platform: CodebasePlatform): string {
  const lower = normalizeCodebasePath(rawPath);
  if (platform === 'sdk_ios' || platform === 'sdk_android') {
    return lower.includes('vbma') || lower.includes('miniapp') ? 'miniapp_bridge' : 'voip_sdk';
  }
  if (lower.includes('appdelegate') || lower.includes('mainactivity') || lower.includes('maintabbar')) {
    return 'app_shell';
  }
  if (lower.includes('miniapp') || lower.includes('bridge') || lower.includes('vbma')) {
    return 'miniapp_bridge';
  }
  if (lower.includes('socket') || lower.includes('firebase') || lower.includes('push')) {
    return 'push_socket';
  }
  if (lower.includes('permission')) {
    return 'permission_util';
  }
  if (lower.includes('database') || lower.includes('/db/') || lower.includes('token') || lower.includes('session')) {
    return 'storage_auth';
  }
  if (lower.includes('service') || lower.includes('viewmodel') || lower.includes('manager') || lower.includes('repository')) {
    return 'service_api';
  }
  return 'ui_screen';
}

function inferDomainFromPath(rawPath: string): CodebaseDomain {
  const lower = normalizeCodebasePath(rawPath);
  if (lower.includes('call') || lower.includes('forward') || lower.includes('transfer') || lower.includes('autodial') || lower.includes('pjsip')) {
    return 'calling';
  }
  if (lower.includes('contact')) return 'contacts';
  if (lower.includes('miniapp') || lower.includes('vbma')) return 'miniapp';
  if (lower.includes('auth') || lower.includes('signin') || lower.includes('login') || lower.includes('twofactor') || lower.includes('forgot')) {
    return 'auth';
  }
  if (lower.includes('account') || lower.includes('setting') || lower.includes('permission')) {
    return 'account';
  }
  if (lower.includes('sdk')) return 'sdk';
  return 'app_core';
}

function buildSafeFileId(platform: CodebasePlatform, rawPath: string, existingIds?: ReadonlySet<string>): string {
  const prefix =
    platform === 'android'
      ? 'and'
      : platform === 'sdk_ios'
        ? 'sdk-ios'
        : platform === 'sdk_android'
          ? 'sdk-and'
          : platform === 'sdk_web'
            ? 'sdk-web'
            : 'ios';
  const fileBase = rawPath.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'file';
  const slug = fileBase
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'file';

  const baseId = `${prefix}-${slug}`;
  if (!existingIds || !existingIds.has(baseId)) return baseId;
  let counter = 2;
  while (existingIds.has(`${baseId}-${counter}`)) {
    counter += 1;
  }
  return `${baseId}-${counter}`;
}

export function createQuickFileEntryFromCodeRef(
  codeRef: string,
  options?: {
    existingIds?: ReadonlySet<string>;
    availableLayerIds?: ReadonlySet<string>;
    platform?: CodebasePlatform;
    relatedNodeIds?: string[];
    symbols?: CodebaseSymbol[];
  },
): CodebaseFileEntry {
  const cleanPath = codeRef.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const platform = options?.platform ?? inferPlatformFromPath(cleanPath);
  let layerId = inferLayerIdFromPath(cleanPath, platform);
  if (options?.availableLayerIds && !options.availableLayerIds.has(layerId)) {
    layerId = [...options.availableLayerIds][0] ?? layerId;
  }
  const domain = inferDomainFromPath(cleanPath);
  const fileName = cleanPath.split('/').pop() ?? cleanPath;

  return {
    id: buildSafeFileId(platform, cleanPath, options?.existingIds),
    platform,
    path: cleanPath,
    layerId,
    domain,
    criticality: 'normal',
    responsibility: `Xử lý nghiệp vụ tại ${fileName} (chuẩn hóa từ Flow/Repo).`,
    whenToEdit: `Khi cần chỉnh sửa logic hoặc giao diện liên quan đến ${fileName}.`,
    symbols: options?.symbols ?? [],
    counterpartFileIds: [],
    dependsOnFileIds: [],
    pitfalls: [],
    relatedNodeIds: options?.relatedNodeIds ?? [],
    relatedSdkIds: [],
    lastVerifiedAt: todayYmd(),
  };
}
