// src/data/miniAppRegistrySchema.ts
import { z } from 'zod';

export const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MINI_APP_ID_RE = /^vb-ma-[a-z0-9-]+$/;
export const SEMVER_LIKE_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export type SafeDevUrlResult =
  | { ok: true; url: URL; isRemoteHttps: boolean }
  | { ok: false; reason: string };

export function isSafeDevUrl(raw: string, currentOrigin?: string): SafeDevUrlResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Vui lòng nhập URL Dev Server (ví dụ: http://localhost:5173).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'URL không đúng cú pháp chuẩn (thiếu scheme http:// hoặc https://).' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: `Scheme "${parsed.protocol}" không được phép. Chỉ chấp nhận http://localhost hoặc https://.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      reason: 'URL không được chứa thông tin đăng nhập (username/password).',
    };
  }

  if (currentOrigin && parsed.origin === currentOrigin) {
    return {
      ok: false,
      reason: 'Không được nhúng chính origin của ứng dụng này (chống self-framing).',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { ok: false, reason: 'Hostname không hợp lệ.' };
  }

  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    host.endsWith('.local');

  if (parsed.protocol === 'http:') {
    if (!isLocalHost) {
      return {
        ok: false,
        reason: 'HTTP không mã hoá chỉ được phép cho localhost / 127.0.0.1 / [::1] / *.local. Production vui lòng dùng HTTPS.',
      };
    }
    return { ok: true, url: parsed, isRemoteHttps: false };
  }

  return { ok: true, url: parsed, isRemoteHttps: !isLocalHost };
}

export const MiniAppLifecycleStatusSchema = z.enum([
  'active',
  'beta',
  'deprecated',
  'hidden',
  'in_call_only',
]);

export const MiniAppSignatureStatusSchema = z.enum([
  'signed',
  'unsigned',
  'pending',
]);

export const MiniAppPlacementSchema = z.enum([
  'inline_tab',
  'features_hub',
  'in_call',
  'child_app',
  'hidden_setting',
]);

export const MiniAppAccessLevelSchema = z.enum([
  'everyone',
  'member_perm',
  'admin_only',
]);

export const MiniAppBridgeTierSchema = z.enum(['core_sdk', 'custom_bridge']);

export const MiniAppRegistryRecordSchema = z
  .object({
    id: z.string().regex(MINI_APP_ID_RE, 'Mini App ID phải bắt đầu bằng vb-ma-'),
    nameVi: z.string().trim().min(1),
    nameEn: z.string().trim().min(1),
    category: z.string().trim().min(1),
    placement: MiniAppPlacementSchema,
    accessLevel: MiniAppAccessLevelSchema,
    bridgeTier: MiniAppBridgeTierSchema,
    lifecycle: MiniAppLifecycleStatusSchema,
    version: z
      .string()
      .trim()
      .regex(SEMVER_LIKE_RE, 'version phải theo định dạng semver (vd: 1.0.0 hoặc 0.1.0-31a4302)'),
    repoName: z.string().trim().min(1).optional(),
    owner: z.string().trim().min(1).optional(),
    devUrl: z
      .string()
      .trim()
      .refine(
        (v) => isSafeDevUrl(v).ok,
        'devUrl phải là URL http localhost/loopback hoặc https không chứa credential',
      )
      .optional(),
    minWebSdk: z
      .string()
      .trim()
      .regex(SEMVER_LIKE_RE, 'minWebSdk phải theo định dạng semver (vd: 1.3.0)')
      .optional(),
    minIosSdk: z
      .string()
      .trim()
      .regex(SEMVER_LIKE_RE, 'minIosSdk phải theo định dạng semver (vd: 0.1.0-31a4302)')
      .optional(),
    minAndroidSdk: z
      .string()
      .trim()
      .regex(SEMVER_LIKE_RE, 'minAndroidSdk phải theo định dạng semver (vd: 1.5.0)')
      .optional(),
    signatureStatus: MiniAppSignatureStatusSchema,
    iosPermissionRule: z.string().trim().min(1),
    androidPermissionRule: z.string().trim().min(1),
    customActions: z.array(z.string().trim().min(1)).default([]),
    simulatorFlowId: z.string().trim().min(1).optional(),
    relatedNodeId: z.string().trim().min(1).optional(),
    parityNote: z.string().trim().min(1).optional(),
    branchNotes: z.record(z.string(), z.string()).default({}),
    lastVerifiedAt: z
      .string()
      .regex(DATE_YMD_RE, 'lastVerifiedAt phải theo định dạng YYYY-MM-DD')
      .optional(),
  })
  .strict();

export const MiniAppRegistryFileSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    updatedAt: z.string().regex(DATE_YMD_RE, 'updatedAt phải theo định dạng YYYY-MM-DD'),
    targetSdkVersions: z
      .object({
        webSdk: z.string().trim().min(1),
        uiKit: z.string().trim().min(1),
        iosSdk: z.string().trim().min(1),
        androidSdk: z.string().trim().min(1),
      })
      .strict(),
    apps: z.array(MiniAppRegistryRecordSchema).min(1),
  })
  .strict();

export type MiniAppLifecycleStatus = z.infer<typeof MiniAppLifecycleStatusSchema>;
export type MiniAppSignatureStatus = z.infer<typeof MiniAppSignatureStatusSchema>;
export type MiniAppRegistryRecord = z.infer<typeof MiniAppRegistryRecordSchema>;
export type MiniAppRegistryFile = z.infer<typeof MiniAppRegistryFileSchema>;

export interface MiniAppLocalRepoScanItem {
  repoName: string;
  repoPath: string;
  appId: string;
  hasPackageJson: boolean;
  hasManifestJson: boolean;
  packageVersion?: string;
  manifestVersion?: string;
  webSdkVersion?: string;
  uiKitVersion?: string;
  minSdkVersion?: string;
  hidden?: boolean;
  moduleTokens: string[];
  permissionModules: string[];
  registeredInRegistry: boolean;
  driftIssues: string[];
}

export interface MiniAppLocalScanReport {
  parentDir: string;
  scannedAt: string;
  targetWebSdk?: string;
  targetUiKit?: string;
  items: MiniAppLocalRepoScanItem[];
  issueCount: number;
}

export type MiniAppRegistryValidationResult =
  | { ok: true; data: MiniAppRegistryFile; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

export function validateMiniAppRegistry(
  raw: unknown,
): MiniAppRegistryValidationResult {
  const parsed = MiniAppRegistryFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (iss) => `${iss.path.join('.') || 'root'}: ${iss.message}`,
      ),
      warnings: [],
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const seenIds = new Set<string>();

  for (const app of parsed.data.apps) {
    if (seenIds.has(app.id)) {
      errors.push(`Trùng Mini App ID "${app.id}" trong data/miniapps.json`);
    }
    seenIds.add(app.id);
    if (app.lifecycle === 'deprecated' && !app.parityNote) {
      warnings.push(`Mini App "${app.id}" đang deprecated nhưng thiếu ghi chú thay thế (parityNote).`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return { ok: true, data: parsed.data, warnings };
}
