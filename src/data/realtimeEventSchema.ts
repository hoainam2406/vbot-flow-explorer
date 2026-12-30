// src/data/realtimeEventSchema.ts
import { z } from 'zod';
import { isSafeCodebaseRelativePath } from './codebaseSchema.ts';
import { HOST_API_COMMIT_SHA_RE, isSafeHostApiBranchId } from './hostApiSchema.ts';

export const RealtimeEventKindSchema = z.enum(['socket_event', 'push_key', 'miniapp_event']);
export const RealtimeEventParityStatusSchema = z.enum(['both', 'ios_only', 'android_only']);

export const RealtimeEventSiteSchema = z
  .object({
    file: z
      .string()
      .trim()
      .min(1)
      .max(400)
      .refine(isSafeCodebaseRelativePath, 'Đường dẫn file không an toàn'),
    line: z.number().int().min(1),
    snippet: z.string().max(200),
  })
  .strict();

export const RealtimeEventPlatformPresenceSchema = z
  .object({
    rawNames: z.array(z.string().min(1).max(120)).min(1).max(10),
    count: z.number().int().min(1),
    sites: z.array(RealtimeEventSiteSchema).min(1).max(20),
  })
  .strict();

export const RealtimeEventEntrySchema = z
  .object({
    id: z.string().trim().min(1).max(200),
    kind: RealtimeEventKindSchema,
    name: z.string().trim().min(1).max(120),
    parityStatus: RealtimeEventParityStatusSchema,
    caseMismatch: z.boolean().optional(),
    ios: RealtimeEventPlatformPresenceSchema.optional(),
    android: RealtimeEventPlatformPresenceSchema.optional(),
  })
  .strict();

export const RealtimeEventsScanMetaSchema = z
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

export const RealtimeEventsRegistryFileSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    branchId: z.string().trim().refine(isSafeHostApiBranchId, 'branchId không hợp lệ'),
    scanMeta: RealtimeEventsScanMetaSchema,
    entries: z.array(RealtimeEventEntrySchema).max(2000),
  })
  .strict();

export type RealtimeEventKind = z.infer<typeof RealtimeEventKindSchema>;
export type RealtimeEventParityStatus = z.infer<typeof RealtimeEventParityStatusSchema>;
export type RealtimeEventSite = z.infer<typeof RealtimeEventSiteSchema>;
export type RealtimeEventPlatformPresence = z.infer<typeof RealtimeEventPlatformPresenceSchema>;
export type RealtimeEventEntry = z.infer<typeof RealtimeEventEntrySchema>;
export type RealtimeEventsScanMeta = z.infer<typeof RealtimeEventsScanMetaSchema>;
export type RealtimeEventsRegistryFile = z.infer<typeof RealtimeEventsRegistryFileSchema>;

export function validateRealtimeEventsRegistry(
  raw: unknown,
): { ok: true; data: RealtimeEventsRegistryFile } | { ok: false; errors: string[] } {
  const parsed = RealtimeEventsRegistryFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    };
  }
  const seen = new Set<string>();
  const errors: string[] = [];
  for (const e of parsed.data.entries) {
    const key = e.id.toLowerCase();
    if (seen.has(key)) {
      errors.push(`Trùng mã sự kiện "${e.id}".`);
    }
    seen.add(key);
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, data: parsed.data };
}
