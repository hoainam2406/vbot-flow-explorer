// src/data/hostApiSchema.ts
import { z } from 'zod';
import { DATE_YMD_RE, isSafeCodebaseRelativePath } from './codebaseSchema.ts';

export const SAFE_HOST_API_BRANCH_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
export const HOST_API_COMMIT_SHA_RE = /^[0-9a-f]{7,64}$/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects ASCII control chars in URLs
const ASCII_CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

export const SECRET_SNIPPET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}/i,
  /\bBasic\s+[A-Za-z0-9+/=]{8,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\b(?:password|passwd|secret|client_secret|access_token|refresh_token|api[_-]?key|x-api-key)\b\s*[:=]\s*["'][^"']{4,}["']/i,
];

export function isSafeHostApiBranchId(id: string): boolean {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.includes('..')) return false;
  return SAFE_HOST_API_BRANCH_ID_RE.test(trimmed);
}

export function isSafeHttpUrl(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || ASCII_CONTROL_CHAR_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function looksLikeSecretSnippet(snippet: string): boolean {
  if (!snippet) return false;
  return SECRET_SNIPPET_PATTERNS.some((re) => re.test(snippet));
}

function replaceSwiftInterpolations(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    if (input[i] === '\\' && input[i + 1] === '(') {
      let depth = 1;
      let j = i + 2;
      while (j < input.length && depth > 0) {
        const ch = input[j];
        if (ch === '(') depth += 1;
        else if (ch === ')') depth -= 1;
        j += 1;
      }
      if (depth === 0) {
        out += '{param}';
        i = j;
        continue;
      }
    }
    out += input[i];
    i += 1;
  }
  return out;
}

export function canonicalizeHostApiPath(raw: string): string {
  let p = raw.trim();
  if (!p) return '/';

  const queryIdx = p.indexOf('?');
  if (queryIdx >= 0) p = p.slice(0, queryIdx);
  const hashIdx = p.indexOf('#');
  if (hashIdx >= 0) p = p.slice(0, hashIdx);

  p = replaceSwiftInterpolations(p);
  p = p.replace(/\{[^{}]+\}/g, '{param}');

  const apiIdx = p.toLowerCase().indexOf('/api/');
  if (apiIdx > 0) {
    const prefix = p.slice(0, apiIdx).trim();
    if (
      prefix.startsWith('{param}') ||
      /^\/?\{param\}/.test(prefix) ||
      /^https?:\/\//i.test(prefix) ||
      prefix.includes('+')
    ) {
      p = p.slice(apiIdx);
    }
  }

  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (!p.startsWith('/')) {
    p = `/${p}`;
  }
  if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }
  return p || '/';
}

export const HostApiHttpMethodSchema = z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OTHER']);

export type HostApiHttpMethod = z.infer<typeof HostApiHttpMethodSchema>;

export function buildHostApiId(method: HostApiHttpMethod, path: string): string {
  return `${method} ${canonicalizeHostApiPath(path)}`;
}

export function buildHostApiCanonicalKey(method: HostApiHttpMethod, path: string): string {
  return `${method} ${canonicalizeHostApiPath(path).toLowerCase()}`;
}

export const HostApiDetectedStatusSchema = z.enum(['active', 'unused', 'commented_out', 'missing']);

export const HostApiActiveDetectedStatusSchema = z.enum(['active', 'unused', 'commented_out']);

export const HostApiReachabilitySchema = z.enum(['reachable', 'unreachable_chain', 'unknown']);

export const HostApiDeadScreenKindSchema = z.enum([
  'activity',
  'fragment',
  'view_controller',
  'viewmodel',
  'bottom_sheet',
  'dialog',
  'other',
]);

export const HostApiDeadScreenItemSchema = z
  .object({
    platform: z.enum(['ios', 'android']),
    file: z
      .string()
      .trim()
      .min(1)
      .max(400)
      .refine(isSafeCodebaseRelativePath, 'Đường dẫn file màn hình không an toàn'),
    primaryType: z.string().trim().min(1).max(160),
    kind: HostApiDeadScreenKindSchema,
    lineCount: z.number().int().min(1),
    apiIds: z.array(z.string().trim().min(1).max(300)).max(100),
  })
  .strict();

export const HostApiLifecycleStatusSchema = z.enum([
  'active',
  'unused',
  'commented_out',
  'keep_exception',
  'removed',
]);

export const HostApiCleanupStageSchema = z.enum(['none', 'candidate', 'scheduled', 'done']);

export const HostApiDomainSchema = z.enum([
  'auth',
  'project',
  'contact',
  'campaign',
  'customer',
  'hotline',
  'shop',
  'ticket',
  'chat',
  'config',
  'report',
  'analytics',
  'system',
  'other',
]);

export const HostApiDeclarationSchema = z
  .object({
    file: z
      .string()
      .trim()
      .min(1)
      .max(400)
      .refine(isSafeCodebaseRelativePath, 'Đường dẫn file khai báo không an toàn'),
    line: z.number().int().min(1),
    symbol: z.string().trim().min(1).max(160),
    serviceName: z.string().trim().min(1).max(160),
    isCommented: z.boolean(),
  })
  .strict();

export const HostApiCallSiteSchema = z
  .object({
    file: z
      .string()
      .trim()
      .min(1)
      .max(400)
      .refine(isSafeCodebaseRelativePath, 'Đường dẫn file caller không an toàn'),
    line: z.number().int().min(1),
    snippet: z.string().max(200),
  })
  .strict();

export const HostApiPlatformPresenceSchema = z
  .object({
    detectedStatus: HostApiActiveDetectedStatusSchema,
    declarations: z.array(HostApiDeclarationSchema).min(1).max(50),
    callerCount: z.number().int().min(0),
    callers: z.array(HostApiCallSiteSchema).max(20),
    commentedCallerCount: z.number().int().min(0),
    isDeadWrapper: z.boolean().optional(),
    ambiguousSymbol: z.boolean().optional(),
    reachability: HostApiReachabilitySchema.optional(),
    unreachableReason: z.string().max(300).optional(),
  })
  .strict();

export const HostApiTriageSchema = z
  .object({
    overrideStatus: z.enum(['keep_exception', 'removed']).nullable().optional(),
    cleanupStage: HostApiCleanupStageSchema.default('none'),
    reason: z.string().max(500).optional(),
    notes: z.string().max(2000).optional(),
    owner: z.string().max(120).optional(),
    targetRelease: z.string().max(80).optional(),
    vbotWorkTaskUrl: z
      .string()
      .max(500)
      .refine(isSafeHttpUrl, 'vbotWorkTaskUrl chỉ chấp nhận URL http:// hoặc https:// hợp lệ')
      .optional(),
    verifiedAt: z.string().regex(DATE_YMD_RE, 'verifiedAt phải có định dạng YYYY-MM-DD').optional(),
    removedAt: z.string().regex(DATE_YMD_RE, 'removedAt phải có định dạng YYYY-MM-DD').optional(),
  })
  .strict();

export const HostApiEntrySchema = z
  .object({
    id: z.string().trim().min(1).max(300),
    method: HostApiHttpMethodSchema,
    path: z.string().trim().min(1).max(280),
    domain: HostApiDomainSchema,
    flowNodeIds: z.array(z.string().trim().min(1).max(160)).max(50),
    ios: HostApiPlatformPresenceSchema.optional(),
    android: HostApiPlatformPresenceSchema.optional(),
    triage: HostApiTriageSchema.optional(),
    lastSeenAt: z.string().regex(DATE_YMD_RE, 'lastSeenAt phải có định dạng YYYY-MM-DD').optional(),
  })
  .strict();

export const HostApiScanMetaSchema = z
  .object({
    mode: z.enum(['git_ref', 'working_tree']),
    scannedAt: z.iso.datetime(),
    iosRef: z.string().max(120).optional(),
    iosCommit: z.string().regex(HOST_API_COMMIT_SHA_RE, 'iosCommit không hợp lệ').optional(),
    androidRef: z.string().max(120).optional(),
    androidCommit: z
      .string()
      .regex(HOST_API_COMMIT_SHA_RE, 'androidCommit không hợp lệ')
      .optional(),
    iosFileCount: z.number().int().min(0).optional(),
    androidFileCount: z.number().int().min(0).optional(),
  })
  .strict();

export const HostApiRegistryFileSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    branchId: z.string().trim().refine(isSafeHostApiBranchId, 'branchId không hợp lệ'),
    scanMeta: HostApiScanMetaSchema,
    entries: z.array(HostApiEntrySchema).max(2500),
    deadScreens: z.array(HostApiDeadScreenItemSchema).max(500).optional(),
  })
  .strict();

export type HostApiDetectedStatus = z.infer<typeof HostApiDetectedStatusSchema>;
export type HostApiActiveDetectedStatus = z.infer<typeof HostApiActiveDetectedStatusSchema>;
export type HostApiReachability = z.infer<typeof HostApiReachabilitySchema>;
export type HostApiDeadScreenKind = z.infer<typeof HostApiDeadScreenKindSchema>;
export type HostApiDeadScreenItem = z.infer<typeof HostApiDeadScreenItemSchema>;
export type HostApiLifecycleStatus = z.infer<typeof HostApiLifecycleStatusSchema>;
export type HostApiCleanupStage = z.infer<typeof HostApiCleanupStageSchema>;
export type HostApiDomain = z.infer<typeof HostApiDomainSchema>;
export type HostApiDeclaration = z.infer<typeof HostApiDeclarationSchema>;
export type HostApiCallSite = z.infer<typeof HostApiCallSiteSchema>;
export type HostApiPlatformPresence = z.infer<typeof HostApiPlatformPresenceSchema>;
export type HostApiTriage = z.infer<typeof HostApiTriageSchema>;
export type HostApiEntry = z.infer<typeof HostApiEntrySchema>;
export type HostApiScanMeta = z.infer<typeof HostApiScanMetaSchema>;
export type HostApiRegistryFile = z.infer<typeof HostApiRegistryFileSchema>;

export function validateHostApiRegistry(
  raw: unknown,
  knownNodeIds?: ReadonlySet<string>,
): { ok: true; data: HostApiRegistryFile; warnings: string[] } | { ok: false; errors: string[] } {
  const parsed = HostApiRegistryFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Map<string, string>();

  for (const entry of parsed.data.entries) {
    const key = entry.id.toLowerCase();
    const existing = seenKeys.get(key);
    if (existing) {
      errors.push(`Trùng mã API "${entry.id}" với "${existing}" (không phân biệt hoa/thường).`);
    } else {
      seenKeys.set(key, entry.id);
    }

    for (const platform of ['ios', 'android'] as const) {
      const presence = entry[platform];
      if (!presence) continue;
      if (presence.callerCount < presence.callers.length) {
        errors.push(
          `${entry.id} (${platform}): callerCount (${presence.callerCount}) nhỏ hơn callers.length (${presence.callers.length}).`,
        );
      }
      for (const caller of presence.callers) {
        if (looksLikeSecretSnippet(caller.snippet)) {
          warnings.push(
            `${entry.id} (${platform}) ${caller.file}:${caller.line}: snippet có dấu hiệu chứa token/secret chưa che.`,
          );
        }
      }
    }

    if (entry.triage?.overrideStatus === 'keep_exception' && !entry.triage.reason?.trim()) {
      warnings.push(`${entry.id}: đang đánh dấu keep_exception nhưng chưa ghi lý do (reason).`);
    }

    if (knownNodeIds) {
      for (const nodeId of entry.flowNodeIds) {
        if (!knownNodeIds.has(nodeId)) {
          warnings.push(`${entry.id}: flowNodeId "${nodeId}" không còn tồn tại trong sơ đồ luồng.`);
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, data: parsed.data, warnings };
}
