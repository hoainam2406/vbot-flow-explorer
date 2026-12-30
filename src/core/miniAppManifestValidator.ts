// src/core/miniAppManifestValidator.ts
import {
  MINI_APP_CATALOG,
  type MiniAppCatalogEntry,
} from '../data/miniAppBridgeCatalog';
import {
  MINI_APP_PERMISSION_PROFILES,
  PERMISSION_MODULES,
  type MiniAppPermissionProfile,
} from '../data/miniAppPermissionMatrix';

export type ManifestIssueSeverity = 'error' | 'warning' | 'pass';

export interface ManifestValidationIssue {
  severity: ManifestIssueSeverity;
  code: string;
  field: string;
  message: string;
  recommendation?: string;
}

export interface HostCompatibilityResult {
  minWebSdk: string;
  minIosSdk: string;
  minAndroidSdk: string;
  requiresSupportedActionsCheck: boolean;
  reasons: string[];
}

export interface ManifestValidationReport {
  validJson: boolean;
  status: 'ready' | 'needs_attention' | 'blocked';
  readinessScore: number;
  appId?: string;
  version?: string;
  manifest?: Record<string, unknown>;
  issues: ManifestValidationIssue[];
  compatibility: HostCompatibilityResult;
}

export interface ActionHostRequirement {
  id: string;
  label: string;
  minWebSdk?: string;
  minIosSdk?: string;
  minAndroidSdk?: string;
  requiresSupportedActionsCheck?: boolean;
  note: string;
}

export const ACTION_HOST_REQUIREMENTS: readonly ActionHostRequirement[] = [
  {
    id: 'choose_file',
    label: 'File Transfer (choose/upload/download/open/share/cancel)',
    minWebSdk: '1.3.3',
    minIosSdk: '0.1.0-31a4302',
    minAndroidSdk: '1.5.0',
    requiresSupportedActionsCheck: true,
    note: 'Cần kiểm tra get_supported_actions để tránh timeout trên Host cũ.',
  },
  {
    id: 'user_state_socket_send',
    label: 'User Status WebSocket Bridge (user_state_*)',
    minWebSdk: '1.3.0',
    minIosSdk: '0.1.0-31a4302',
    minAndroidSdk: '1.5.0',
    requiresSupportedActionsCheck: true,
    note: 'Yêu cầu Host tích hợp UserStatusMiniAppBridge (VbM-920 / VbM-921).',
  },
  {
    id: 'user_contact_get_config',
    label: 'Contact Config Sync (user_contact_get_config)',
    minWebSdk: '1.3.0',
    minIosSdk: '0.1.0-31a4302',
    minAndroidSdk: '1.5.0',
    note: 'Đồng bộ contact.config.v1 từ Host (VbM-909).',
  },
  {
    id: 'customer_created',
    label: 'Call Automation v2 (customer_created)',
    minWebSdk: '1.3.0',
    minIosSdk: '0.1.0-31a4302',
    minAndroidSdk: '1.5.0',
    note: 'Đồng bộ KH mới tạo trong cuộc gọi về CallAutomationCoordinator.',
  },
  {
    id: 'monitor_call_whisper',
    label: 'Monitoring Whisper (monitor_call mode=5)',
    minWebSdk: '1.2.0',
    minIosSdk: '0.1.0-a865c87',
    minAndroidSdk: '0.1.0-6eeebb5',
    note: 'Chế độ Whisper cần VbMaSDK đã whitelist action whisper.',
  },
  {
    id: 'make_call',
    label: 'Calling (make_call)',
    minWebSdk: '1.2.0',
    minIosSdk: '0.1.0-a865c87',
    minAndroidSdk: '0.1.0-6eeebb5',
    note: 'Hỗ trợ ACK ngay và single-flight lock.',
  },
];

const MODULE_ALIASES: Record<string, string> = {
  CRM: 'KHACH_HANG',
  CALL: 'CUOC_GOI',
  MEMBER: 'THANH_VIEN',
  REPORT: 'BAO_CAO',
};

const ACTION_ALIASES: Record<string, string> = {
  VIEW: 'XEM',
  SHOW: 'XEM',
  ADD: 'THEM',
  EDIT: 'SUA',
  DELETE: 'XOA',
};

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const APP_ID_RE = /^vb-ma-[a-z0-9-]+$/;

export function parseSemverTuple(raw: string): [number, number, number] {
  const clean = raw.trim().replace(/^[^0-9]*/, '').split('-')[0] ?? '';
  const parts = clean.split('.').map((p) => Number(p) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compareSemver(a: string, b: string): number {
  const ta = parseSemverTuple(a);
  const tb = parseSemverTuple(b);
  for (let i = 0; i < 3; i++) {
    if (ta[i] !== tb[i]) return ta[i] - tb[i];
  }
  return 0;
}

function pickHigherVersion(current: string, candidate?: string): string {
  if (!candidate) return current;
  if (candidate.startsWith('0.1.0-') && current.startsWith('0.1.0-')) {
    return candidate === '0.1.0-31a4302' ? candidate : current;
  }
  return compareSemver(candidate, current) > 0 ? candidate : current;
}

export function validateMiniAppManifestJson(
  rawJson: string,
  options?: {
    usedActions?: readonly string[];
    catalog?: readonly MiniAppCatalogEntry[];
    profiles?: Record<string, MiniAppPermissionProfile>;
  },
): ManifestValidationReport {
  const issues: ManifestValidationIssue[] = [];
  const usedActions = options?.usedActions ?? [];
  const catalog = options?.catalog ?? MINI_APP_CATALOG;
  const profiles = options?.profiles ?? MINI_APP_PERMISSION_PROFILES;

  let compatibility: HostCompatibilityResult = {
    minWebSdk: '1.2.0',
    minIosSdk: '0.1.0-a865c87',
    minAndroidSdk: '0.1.0-6eeebb5',
    requiresSupportedActionsCheck: false,
    reasons: [],
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    issues.push({
      severity: 'error',
      code: 'INVALID_JSON',
      field: 'root',
      message: `JSON không hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
    });
    return {
      validJson: false,
      status: 'blocked',
      readinessScore: 0,
      issues,
      compatibility,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_ROOT_TYPE',
      field: 'root',
      message: 'manifest.json phải là một JSON Object.',
    });
    return {
      validJson: false,
      status: 'blocked',
      readinessScore: 0,
      issues,
      compatibility,
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.schemaVersion !== 1) {
    issues.push({
      severity: 'error',
      code: 'INVALID_SCHEMA_VERSION',
      field: 'schemaVersion',
      message: `schemaVersion phải là số 1 (nhận được: ${JSON.stringify(obj.schemaVersion)}).`,
    });
  } else {
    issues.push({
      severity: 'pass',
      code: 'SCHEMA_OK',
      field: 'schemaVersion',
      message: 'schemaVersion = 1 hợp lệ.',
    });
  }

  const appId = typeof obj.appId === 'string' ? obj.appId.trim() : '';
  if (!APP_ID_RE.test(appId)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_APP_ID',
      field: 'appId',
      message: `appId "${appId}" không đúng chuẩn ^vb-ma-[a-z0-9-]+$.`,
    });
  } else {
    issues.push({
      severity: 'pass',
      code: 'APP_ID_OK',
      field: 'appId',
      message: `appId "${appId}" đúng quy ước.`,
    });
  }

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) {
    issues.push({
      severity: 'error',
      code: 'MISSING_NAME',
      field: 'name',
      message: 'Thiếu trường "name" (tên hiển thị Mini App).',
    });
  }

  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  if (!SEMVER_RE.test(version)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_VERSION',
      field: 'version',
      message: `version "${version}" phải tuân theo semver (vd: 0.1.0).`,
    });
  }

  const entry = typeof obj.entry === 'string' ? obj.entry.trim() : '';
  if (!entry) {
    issues.push({
      severity: 'error',
      code: 'MISSING_ENTRY',
      field: 'entry',
      message: 'Thiếu trường "entry" (thường là "index.html").',
    });
  }

  const sdk = obj.sdk && typeof obj.sdk === 'object' ? (obj.sdk as Record<string, unknown>) : null;
  if (!sdk || sdk.package !== '@vbotma/sdk') {
    issues.push({
      severity: 'error',
      code: 'INVALID_SDK_PACKAGE',
      field: 'sdk.package',
      message: 'sdk.package phải là "@vbotma/sdk".',
    });
  }
  const sdkMinVer = typeof sdk?.minVersion === 'string' ? sdk.minVersion.trim() : '';
  if (!sdkMinVer || !SEMVER_RE.test(sdkMinVer)) {
    issues.push({
      severity: 'warning',
      code: 'MISSING_SDK_MIN_VERSION',
      field: 'sdk.minVersion',
      message: 'Nên khai báo sdk.minVersion theo chuẩn semver (vd: "1.3.0").',
    });
  } else {
    compatibility.minWebSdk = pickHigherVersion(compatibility.minWebSdk, sdkMinVer);
    issues.push({
      severity: 'pass',
      code: 'SDK_MIN_VERSION_OK',
      field: 'sdk.minVersion',
      message: `sdk.minVersion = ${sdkMinVer}.`,
    });
  }

  // Validate capabilities.permissions against 9 standard modules
  const modMap = new Map(PERMISSION_MODULES.map((m) => [m.code, m]));
  const caps = obj.capabilities && typeof obj.capabilities === 'object'
    ? (obj.capabilities as Record<string, unknown>)
    : null;
  if (!caps) {
    issues.push({
      severity: 'error',
      code: 'MISSING_CAPABILITIES',
      field: 'capabilities',
      message: 'Thiếu object "capabilities" (moduleTokens, hostFetch, permissions).',
    });
  } else {
    const perms = caps.permissions;
    if (perms && typeof perms === 'object' && !Array.isArray(perms)) {
      for (const [rawMod, rawActs] of Object.entries(perms as Record<string, unknown>)) {
        const aliasTarget = MODULE_ALIASES[rawMod];
        const canonicalMod = aliasTarget ?? rawMod;
        if (aliasTarget) {
          issues.push({
            severity: 'warning',
            code: 'MODULE_ALIAS_USED',
            field: `capabilities.permissions.${rawMod}`,
            message: `Module "${rawMod}" là alias cũ — nên chuẩn hóa sang "${aliasTarget}".`,
            recommendation: `Đổi key "${rawMod}" thành "${aliasTarget}" để đồng bộ RBAC.`,
          });
        }
        const modDef = modMap.get(canonicalMod as typeof PERMISSION_MODULES[number]['code']);
        if (!modDef) {
          issues.push({
            severity: 'error',
            code: 'UNKNOWN_PERMISSION_MODULE',
            field: `capabilities.permissions.${rawMod}`,
            message: `Module quyền "${rawMod}" không nằm trong 9 module RBAC chuẩn của VBot.`,
          });
          continue;
        }
        const validActions = new Set(modDef.actions.map((a) => a.code));
        if (Array.isArray(rawActs)) {
          for (const rawAct of rawActs.map(String)) {
            const actAlias = ACTION_ALIASES[rawAct];
            if (actAlias) {
              issues.push({
                severity: 'warning',
                code: 'ACTION_ALIAS_USED',
                field: `capabilities.permissions.${rawMod}`,
                message: `Action "${rawAct}" là alias — nên dùng "${actAlias}" theo chuẩn VBot.`,
              });
            }
            const resolvedAct = actAlias ?? rawAct;
            if (!validActions.has(resolvedAct) && !validActions.has(rawAct)) {
              issues.push({
                severity: 'warning',
                code: 'UNKNOWN_PERMISSION_ACTION',
                field: `capabilities.permissions.${rawMod}`,
                message: `Action "${rawAct}" chưa được khai báo chuẩn trong module "${modDef.code}".`,
              });
            }
          }
        }
      }
    }
  }

  // Cross-check against catalog and permission matrix
  const catalogEntry = appId ? catalog.find((c) => c.id === appId) : undefined;
  const profile = appId ? profiles[appId] : undefined;
  if (appId && !catalogEntry) {
    issues.push({
      severity: 'warning',
      code: 'UNREGISTERED_APP_ID',
      field: 'appId',
      message: `appId "${appId}" chưa có trong MINI_APP_CATALOG / data/miniapps.json.`,
      recommendation: 'Thêm Mini App vào tab Danh mục hoặc data/miniapps.json trước khi phát hành.',
    });
  } else if (catalogEntry && profile) {
    if (catalogEntry.placement === 'hidden_setting' && obj.hidden !== true) {
      issues.push({
        severity: 'warning',
        code: 'HIDDEN_FLAG_MISMATCH',
        field: 'hidden',
        message: `"${appId}" thuộc nhóm hidden_setting nhưng manifest.json chưa đặt "hidden": true.`,
      });
    } else {
      issues.push({
        severity: 'pass',
        code: 'CATALOG_MATCH_OK',
        field: 'appId',
        message: `Khớp danh mục VBot (${catalogEntry.nameVi} · ${catalogEntry.category}).`,
      });
    }
  }

  // Compute minimum host compatibility based on used actions
  for (const actId of usedActions) {
    const req = ACTION_HOST_REQUIREMENTS.find((r) => r.id === actId);
    if (!req) continue;
    compatibility = {
      minWebSdk: pickHigherVersion(compatibility.minWebSdk, req.minWebSdk),
      minIosSdk: pickHigherVersion(compatibility.minIosSdk, req.minIosSdk),
      minAndroidSdk: pickHigherVersion(compatibility.minAndroidSdk, req.minAndroidSdk),
      requiresSupportedActionsCheck:
        compatibility.requiresSupportedActionsCheck || Boolean(req.requiresSupportedActionsCheck),
      reasons: [...compatibility.reasons, `${req.label}: ${req.note}`],
    };
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const rawScore = 100 - errorCount * 25 - warningCount * 7;
  const readinessScore = Math.max(0, Math.min(100, rawScore));
  const status: ManifestValidationReport['status'] =
    errorCount > 0 ? 'blocked' : warningCount > 0 ? 'needs_attention' : 'ready';

  return {
    validJson: true,
    status,
    readinessScore,
    appId: appId || undefined,
    version: version || undefined,
    manifest: obj,
    issues,
    compatibility,
  };
}

export function exportManifestReadinessMarkdown(report: ManifestValidationReport): string {
  const lines = [
    `# Pre-Release Readiness Report · \`${report.appId ?? 'unknown'}\``,
    `- **Trạng thái:** **${report.status.toUpperCase()}** (${report.readinessScore}/100)`,
    `- **Version:** \`${report.version ?? 'n/a'}\``,
    '',
    '## 1. Tương thích Host tối thiểu',
    `- **@vbotma/sdk (Web):** \`>= ${report.compatibility.minWebSdk}\``,
    `- **VbMaSDK iOS:** \`>= ${report.compatibility.minIosSdk}\``,
    `- **VbMaSDK Android:** \`>= ${report.compatibility.minAndroidSdk}\``,
    `- **Cần gọi \`get_supported_actions\` trước khi dùng:** ${report.compatibility.requiresSupportedActionsCheck ? 'Có (Khuyến nghị bắt buộc)' : 'Không bắt buộc'}`,
    '',
    '## 2. Chi tiết kiểm tra',
    ...report.issues.map(
      (iss) =>
        `- **[${iss.severity.toUpperCase()}]** \`${iss.field}\`: ${iss.message}${iss.recommendation ? ` _(Gợi ý: ${iss.recommendation})_` : ''}`,
    ),
  ];
  return lines.join('\n');
}
