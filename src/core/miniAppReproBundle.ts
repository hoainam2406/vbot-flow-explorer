// src/core/miniAppReproBundle.ts
import { z } from 'zod';
import type { LiveComplianceCheck } from './miniAppContractTestRunner';
import { HostFetchMockMethodSchema, type HostFetchMockRule } from './miniAppHostFetchMock';
import type { SandboxHostConfig, SandboxWireLogEntry } from './miniAppSandboxEngine';
import {
  MAX_WIRE_SESSION_BYTES,
  redactSensitivePayload,
  replayWireSessionOnEngine,
  restoreHostConfigFromSession,
  WireSessionFileSchema,
  type WireReplaySummary,
  type WireSessionFile,
} from './miniAppWireSession';

export const REPRO_BUNDLE_SCHEMA_VERSION = 'vbot-miniapp-repro/v1' as const;
export const MAX_REPRO_BUNDLE_BYTES = MAX_WIRE_SESSION_BYTES;
export const MAX_REPRO_WIRE_LOGS = 1000;

const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects ASCII control chars in repro bundle strings
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export function isValidReproApiBaseUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeReproUrlPattern(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (CONTROL_CHAR_RE.test(trimmed)) return false;
  const wildcardCount = (trimmed.match(/\*/g) ?? []).length;
  return wildcardCount <= 16;
}

export const ReproMockRuleSchema = z.object({
  id: z.string().min(1).max(128),
  enabled: z.boolean().default(true),
  name: z.string().min(1).max(200),
  method: HostFetchMockMethodSchema.default('ANY'),
  urlPattern: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .refine(isSafeReproUrlPattern, 'urlPattern không hợp lệ hoặc vượt quá giới hạn an toàn'),
  status: z.number().int().min(100).max(599).default(200),
  delayMs: z.number().int().min(0).max(10000).default(0),
  responseJson: z.string().default('{}'),
  headers: z.record(z.string(), z.string()).optional(),
});

export const ReproComplianceCheckSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['pass', 'warning', 'fail']),
  detail: z.string(),
});

export const MiniAppReproBundleSchema = z.object({
  schemaVersion: z.literal(REPRO_BUNDLE_SCHEMA_VERSION),
  appId: z.string().min(1),
  capturedAt: z.string().min(1),
  redacted: z.boolean(),
  hostConfig: WireSessionFileSchema.shape.hostConfig.extend({
    apiBaseUrl: z
      .string()
      .refine(
        isValidReproApiBaseUrl,
        'hostConfig.apiBaseUrl phải là URL http/https hợp lệ không chứa thông tin đăng nhập',
      ),
  }),
  launchParams: z.record(z.string(), z.unknown()).default({}),
  wireLogs: WireSessionFileSchema.shape.wireLogs.max(
    MAX_REPRO_WIRE_LOGS,
    `wireLogs vượt quá giới hạn ${MAX_REPRO_WIRE_LOGS} entries`,
  ),
  mockRules: z.array(ReproMockRuleSchema).max(100).optional(),
  complianceChecks: z.array(ReproComplianceCheckSchema).max(200).optional(),
});

export type MiniAppReproBundle = z.infer<typeof MiniAppReproBundleSchema>;

export interface CreateMiniAppReproBundleInput {
  appId: string;
  hostConfig: SandboxHostConfig;
  launchParams: Record<string, unknown>;
  wireLogs: readonly SandboxWireLogEntry[];
  mockRules?: readonly HostFetchMockRule[];
  complianceChecks?: readonly LiveComplianceCheck[];
  capturedAt?: string;
  redact?: boolean;
}

function maybeRedact<T>(value: T, shouldRedact: boolean): T {
  return shouldRedact ? (redactSensitivePayload(value) as T) : value;
}

export function createMiniAppReproBundle(
  input: CreateMiniAppReproBundleInput,
): MiniAppReproBundle {
  const shouldRedact = input.redact !== false;
  const cleanMockRules = input.mockRules
    ? input.mockRules.map((rule) => ({
        ...rule,
        name: maybeRedact(rule.name, shouldRedact),
        urlPattern: maybeRedact(rule.urlPattern, shouldRedact),
        responseJson: maybeRedact(rule.responseJson, shouldRedact),
        ...(rule.headers
          ? {
              headers: maybeRedact(rule.headers, shouldRedact),
            }
          : {}),
      }))
    : undefined;

  return {
    schemaVersion: REPRO_BUNDLE_SCHEMA_VERSION,
    appId: input.appId,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
    redacted: shouldRedact,
    hostConfig: {
      appId: input.hostConfig.appId,
      platform: input.hostConfig.platform,
      rolePreset: input.hostConfig.rolePreset,
      theme: input.hostConfig.theme,
      fault: input.hostConfig.fault,
      apiBaseUrl: maybeRedact(input.hostConfig.apiBaseUrl, shouldRedact),
      projectCode: input.hostConfig.projectCode,
      userId: input.hostConfig.userId,
      defaultHotline: input.hostConfig.defaultHotline,
      extraData: maybeRedact(input.hostConfig.extraData, shouldRedact) as Record<string, unknown>,
    },
    launchParams: maybeRedact(input.launchParams, shouldRedact) as Record<string, unknown>,
    wireLogs: input.wireLogs.map((entry) => ({
      ...entry,
      channel: maybeRedact(entry.channel, shouldRedact),
      payload: maybeRedact(entry.payload, shouldRedact) as Record<string, unknown>,
      ...(entry.note !== undefined
        ? { note: maybeRedact(entry.note, shouldRedact) }
        : {}),
    })),
    ...(cleanMockRules !== undefined ? { mockRules: cleanMockRules } : {}),
    ...(input.complianceChecks !== undefined
      ? {
          complianceChecks: input.complianceChecks.map((c) => ({
            ...c,
            title: maybeRedact(c.title, shouldRedact),
            detail: maybeRedact(c.detail, shouldRedact),
          })),
        }
      : {}),
  };
}

export function serializeMiniAppReproBundle(
  input: CreateMiniAppReproBundleInput,
): string {
  return JSON.stringify(createMiniAppReproBundle(input), null, 2) + '\n';
}

function getUtf8ByteLength(raw: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(raw).byteLength;
  }
  return raw.length;
}

export function parseMiniAppReproBundle(
  rawJson: string,
): { ok: true; bundle: MiniAppReproBundle } | { ok: false; error: string } {
  if (getUtf8ByteLength(rawJson) > MAX_REPRO_BUNDLE_BYTES) {
    return {
      ok: false,
      error: `Repro Bundle vượt quá giới hạn ${Math.round(MAX_REPRO_BUNDLE_BYTES / (1024 * 1024))}MB.`,
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson, (key, value) => {
      if (DANGEROUS_JSON_KEYS.has(key)) return undefined;
      return value;
    });
  } catch (err) {
    return {
      ok: false,
      error: `Lỗi cú pháp JSON: ${err instanceof Error ? err.message : 'không đọc được'}`,
    };
  }

  const res = MiniAppReproBundleSchema.safeParse(parsedJson);
  if (!res.success) {
    const firstIssue = res.error.issues[0];
    const detail = firstIssue
      ? `${firstIssue.path.join('.') || 'root'}: ${firstIssue.message}`
      : 'định dạng không hợp lệ';
    return {
      ok: false,
      error: `Repro Bundle không đúng schema ${REPRO_BUNDLE_SCHEMA_VERSION} (${detail}).`,
    };
  }

  return { ok: true, bundle: res.data };
}

export function reproBundleToWireSession(bundle: MiniAppReproBundle): WireSessionFile {
  return {
    schemaVersion: 'vbot-bridge-session/v1',
    exportedAt: bundle.capturedAt,
    appId: bundle.appId,
    hostConfig: bundle.hostConfig,
    wireLogs: bundle.wireLogs,
  };
}

export function restoreHostConfigFromReproBundle(
  bundle: MiniAppReproBundle,
): SandboxHostConfig {
  return restoreHostConfigFromSession(reproBundleToWireSession(bundle));
}

export function replayMiniAppReproBundle(
  bundle: MiniAppReproBundle,
): WireReplaySummary {
  return replayWireSessionOnEngine(reproBundleToWireSession(bundle));
}
