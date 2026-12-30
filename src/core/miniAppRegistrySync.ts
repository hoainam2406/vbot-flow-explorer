// src/core/miniAppRegistrySync.ts
import { z } from 'zod';
import type { MiniAppApiSnapshotDiff } from './auditSyncEngine.ts';
import { cloneMiniAppRegistry } from './miniAppRegistryStore.ts';
import {
  MINI_APP_ID_RE,
  SEMVER_LIKE_RE,
  validateMiniAppRegistry,
  type MiniAppLocalScanReport,
  type MiniAppRegistryFile,
  type MiniAppRegistryRecord,
} from '../data/miniAppRegistrySchema.ts';

export interface RegistrySyncResult {
  registry: MiniAppRegistryFile;
  updatedIds: string[];
  addedIds: string[];
  skippedIds: string[];
  warnings: string[];
}

export const MiniAppApiSnapshotEntrySchema = z
  .object({
    id: z.string().max(128).nullish(),
    app_id: z.string().max(128).nullish(),
    appId: z.string().max(128).nullish(),
    name: z.string().max(256).nullish(),
    title: z.string().max(256).nullish(),
    category: z.string().max(128).nullish(),
    group: z.string().max(128).nullish(),
  })
  .refine(
    (entry) => Boolean(entry.id?.trim() || entry.app_id?.trim() || entry.appId?.trim()),
    'Mỗi entry trong snapshot phải có ít nhất một trường id, app_id hoặc appId không rỗng.',
  );

export const MiniAppApiSnapshotSchema = z.union([
  z.array(MiniAppApiSnapshotEntrySchema),
  z.object({ data: z.array(MiniAppApiSnapshotEntrySchema) }),
  z.object({ apps: z.array(MiniAppApiSnapshotEntrySchema) }),
]);

function assertValidRegistry(registry: MiniAppRegistryFile): MiniAppRegistryFile {
  const checked = validateMiniAppRegistry(registry);
  if (!checked.ok) {
    throw new Error(`Registry sau khi đồng bộ không hợp lệ:\n${checked.errors.join('\n')}`);
  }
  return checked.data;
}

export function applyLocalScanToRegistry(
  registry: MiniAppRegistryFile,
  report: MiniAppLocalScanReport,
  todayYmd: string,
): RegistrySyncResult {
  const next = cloneMiniAppRegistry(registry);
  const byId = new Map<string, MiniAppRegistryRecord>(next.apps.map((a) => [a.id, a]));
  const seenAppIds = new Map<string, string>();
  const updatedIds: string[] = [];
  const addedIds: string[] = [];
  const skippedIds: string[] = [];
  const warnings: string[] = [];

  for (const item of report.items) {
    const appId = item.appId.trim();
    if (!MINI_APP_ID_RE.test(appId)) {
      skippedIds.push(item.appId);
      warnings.push(
        `Bỏ qua repo "${item.repoName}": appId "${item.appId}" không khớp định dạng vb-ma-*.`,
      );
      continue;
    }

    const firstRepo = seenAppIds.get(appId);
    if (firstRepo !== undefined) {
      skippedIds.push(appId);
      warnings.push(
        `Bỏ qua repo trùng appId "${appId}": "${item.repoName}" trùng với "${firstRepo}".`,
      );
      continue;
    }
    seenAppIds.set(appId, item.repoName);

    const existing = byId.get(appId);
    if (existing) {
      const rawManifestVersion = item.manifestVersion?.trim();
      if (rawManifestVersion !== undefined && rawManifestVersion !== '') {
        if (!SEMVER_LIKE_RE.test(rawManifestVersion)) {
          skippedIds.push(appId);
          warnings.push(
            `Bỏ qua cập nhật "${appId}": manifestVersion "${rawManifestVersion}" không đúng định dạng semver.`,
          );
          continue;
        }
        if (rawManifestVersion !== existing.version) {
          existing.version = rawManifestVersion;
          existing.lastVerifiedAt = todayYmd;
          updatedIds.push(appId);
        }
      }
      continue;
    }

    const candidateVersion = item.manifestVersion?.trim() || item.packageVersion?.trim();
    let resolvedVersion = '0.1.0';
    if (candidateVersion) {
      if (!SEMVER_LIKE_RE.test(candidateVersion)) {
        skippedIds.push(appId);
        warnings.push(
          `Bỏ qua repo mới "${appId}": version "${candidateVersion}" không đúng định dạng semver.`,
        );
        continue;
      }
      resolvedVersion = candidateVersion;
    }

    const trimmedRepoName = item.repoName?.trim();
    const placeholder: MiniAppRegistryRecord = {
      id: appId,
      nameVi: appId,
      nameEn: appId,
      category: 'Tiện ích (utility)',
      placement: 'features_hub',
      accessLevel: 'member_perm',
      bridgeTier: 'core_sdk',
      lifecycle: 'beta',
      version: resolvedVersion,
      ...(trimmedRepoName ? { repoName: trimmedRepoName } : {}),
      signatureStatus: 'pending',
      iosPermissionRule: 'Chưa khai báo (tự động thêm từ --scan-local)',
      androidPermissionRule: 'Chưa khai báo (tự động thêm từ --scan-local)',
      customActions: [],
      branchNotes: {},
      lastVerifiedAt: todayYmd,
    };

    next.apps.push(placeholder);
    byId.set(appId, placeholder);
    addedIds.push(appId);
  }

  if (updatedIds.length > 0 || addedIds.length > 0) {
    next.updatedAt = todayYmd;
  }

  return {
    registry: assertValidRegistry(next),
    updatedIds,
    addedIds,
    skippedIds,
    warnings,
  };
}

export function applySnapshotDiffToRegistry(
  registry: MiniAppRegistryFile,
  diff: MiniAppApiSnapshotDiff,
  todayYmd: string,
): RegistrySyncResult {
  const next = cloneMiniAppRegistry(registry);
  const byId = new Map<string, MiniAppRegistryRecord>(next.apps.map((a) => [a.id, a]));
  const updatedIds: string[] = [];
  const addedIds: string[] = [];
  const skippedIds: string[] = [];
  const warnings: string[] = [];

  for (const entry of diff.added) {
    const appId = entry.id.trim();
    if (!MINI_APP_ID_RE.test(appId)) {
      skippedIds.push(entry.id);
      warnings.push(
        `Bỏ qua app mới từ snapshot: id "${entry.id}" không khớp định dạng vb-ma-*.`,
      );
      continue;
    }
    if (byId.has(appId)) {
      continue;
    }

    const displayName = entry.name?.trim() || appId;
    const category = entry.category?.trim() || 'Tiện ích (utility)';
    const placeholder: MiniAppRegistryRecord = {
      id: appId,
      nameVi: displayName,
      nameEn: displayName,
      category,
      placement: 'features_hub',
      accessLevel: 'member_perm',
      bridgeTier: 'core_sdk',
      lifecycle: 'beta',
      version: '0.1.0',
      signatureStatus: 'pending',
      iosPermissionRule: 'Chưa khai báo (tự động thêm từ snapshot API)',
      androidPermissionRule: 'Chưa khai báo (tự động thêm từ snapshot API)',
      customActions: [],
      branchNotes: {},
      lastVerifiedAt: todayYmd,
    };

    next.apps.push(placeholder);
    byId.set(appId, placeholder);
    addedIds.push(appId);
  }

  for (const change of diff.categoryChanged) {
    const appId = change.id.trim();
    if (!MINI_APP_ID_RE.test(appId)) {
      skippedIds.push(change.id);
      warnings.push(
        `Bỏ qua đổi category từ snapshot: id "${change.id}" không khớp định dạng vb-ma-*.`,
      );
      continue;
    }
    const existing = byId.get(appId);
    if (!existing) {
      skippedIds.push(appId);
      warnings.push(`Bỏ qua đổi category: "${appId}" không tồn tại trong registry.`);
      continue;
    }
    const nextCategory = change.apiCategory.trim();
    if (nextCategory && nextCategory !== existing.category) {
      existing.category = nextCategory;
      existing.lastVerifiedAt = todayYmd;
      if (!addedIds.includes(appId) && !updatedIds.includes(appId)) {
        updatedIds.push(appId);
      }
    }
  }

  if (updatedIds.length > 0 || addedIds.length > 0) {
    next.updatedAt = todayYmd;
  }

  return {
    registry: assertValidRegistry(next),
    updatedIds,
    addedIds,
    skippedIds,
    warnings,
  };
}
