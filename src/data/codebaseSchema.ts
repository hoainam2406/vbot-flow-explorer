// src/data/codebaseSchema.ts
import { z } from 'zod';

export const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
export const SAFE_CODEBASE_ID_RE = /^[a-z0-9][a-z0-9._-]*$/;

export const CodebasePlatformSchema = z.enum([
  'ios',
  'android',
  'sdk_ios',
  'sdk_android',
  'sdk_web',
]);

export const CodebaseDomainSchema = z.enum([
  'app_core',
  'auth',
  'calling',
  'contacts',
  'miniapp',
  'account',
  'sdk',
]);

export const CodebaseCriticalitySchema = z.enum(['core', 'high', 'normal']);

export const CodebaseSymbolKindSchema = z.enum([
  'class',
  'struct',
  'protocol',
  'interface',
  'func',
  'enum',
  'extension',
  'object',
]);

export const PlaybookCategorySchema = z.enum([
  'api_data',
  'miniapp_bridge',
  'ui_screen',
  'calling_voip',
  'os_permission',
  'bugfix_parity',
  'sdk_upgrade',
  'feature',
]);

export const PlaybookStepPlatformSchema = z.enum(['ios', 'android', 'both']);

export const CodebaseLayerColorSchema = z.enum([
  'indigo',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'violet',
  'slate',
  'sky',
]);

export const CodebaseLayerSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_CODEBASE_ID_RE, 'Layer id chỉ gồm chữ thường, số và ký tự ., _, -'),
    name: z.string().trim().min(1, 'Tên layer không được để trống'),
    description: z.string().trim().min(1, 'Mô tả layer không được để trống'),
    order: z.number().int().min(1),
    color: CodebaseLayerColorSchema,
  })
  .strict();

export const CodebaseSymbolSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên symbol không được để trống'),
    kind: CodebaseSymbolKindSchema,
    role: z.string().trim().min(1, 'Vai trò symbol không được để trống'),
    signature: z.string().trim().min(1).optional(),
    lineHint: z.number().int().min(1).optional(),
  })
  .strict();

// biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects ASCII control chars in codebase relative paths
const ASCII_CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const PERCENT_ENCODED_RE = /%[0-9a-f]{2}/i;
const SENSITIVE_EXT_RE = /\.(pem|p12|keystore|jks)$/i;

export function isSafeCodebaseRelativePath(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  if (ASCII_CONTROL_CHAR_RE.test(raw)) return false;
  if (raw.includes('\\') || raw.includes(':')) return false;
  if (PERCENT_ENCODED_RE.test(raw)) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return false;
  if (SENSITIVE_EXT_RE.test(trimmed)) return false;
  const parts = trimmed.split('/');
  for (const part of parts) {
    const partTrimmed = part.trim();
    const partLower = partTrimmed.toLowerCase();
    if (
      part === '' ||
      partTrimmed === '.' ||
      partTrimmed === '..' ||
      partLower === '.git' ||
      partLower === '.env' ||
      partLower.startsWith('.env.')
    ) {
      return false;
    }
  }
  return true;
}

export const CodebaseFileEntrySchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_CODEBASE_ID_RE, 'File id chỉ gồm chữ thường, số và ký tự ., _, -'),
    platform: CodebasePlatformSchema,
    path: z
      .string()
      .refine(
        isSafeCodebaseRelativePath,
        'Đường dẫn file codebase không hợp lệ hoặc chứa ký tự không an toàn',
      )
      .transform((val) => val.trim()),
    layerId: z.string().trim().min(1, 'layerId không được để trống'),
    domain: CodebaseDomainSchema,
    criticality: CodebaseCriticalitySchema,
    responsibility: z.string().trim().min(1, 'Mô tả trách nhiệm file không được để trống'),
    whenToEdit: z.string().trim().min(1, 'Hướng dẫn khi nào cần sửa không được để trống'),
    symbols: z.array(CodebaseSymbolSchema).default([]),
    counterpartFileIds: z.array(z.string().trim().min(1)).default([]),
    dependsOnFileIds: z.array(z.string().trim().min(1)).default([]),
    pitfalls: z.array(z.string().trim().min(1)).default([]),
    relatedNodeIds: z.array(z.string().trim().min(1)).default([]),
    relatedSdkIds: z.array(z.string().trim().min(1)).default([]),
    lastVerifiedAt: z
      .string()
      .regex(DATE_YMD_RE, 'lastVerifiedAt phải theo định dạng YYYY-MM-DD')
      .optional(),
  })
  .strict();

export const PlaybookStepSchema = z
  .object({
    order: z.number().int().min(1),
    title: z.string().trim().min(1, 'Tiêu đề bước không được để trống'),
    action: z.string().trim().min(1, 'Mô tả hành động không được để trống'),
    platform: PlaybookStepPlatformSchema,
    targetFileIds: z.array(z.string().trim().min(1)).default([]),
    targetSymbols: z.array(z.string().trim().min(1)).default([]),
    patternExample: z.string().trim().min(1).optional(),
    verifyHint: z.string().trim().min(1).optional(),
  })
  .strict();

export const TaskPlaybookSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_CODEBASE_ID_RE, 'Playbook id chỉ gồm chữ thường, số và ký tự ., _, -'),
    title: z.string().trim().min(1, 'Tiêu đề playbook không được để trống'),
    category: PlaybookCategorySchema,
    summary: z.string().trim().min(1, 'Tóm tắt playbook không được để trống'),
    platforms: z.array(z.enum(['ios', 'android'])).min(1),
    keywords: z.array(z.string().trim().min(1)).min(1),
    steps: z.array(PlaybookStepSchema).min(1),
    guardrails: z.array(z.string().trim().min(1)).default([]),
    checklist: z.array(z.string().trim().min(1)).default([]),
    relatedNodeIds: z.array(z.string().trim().min(1)).default([]),
    relatedSdkIds: z.array(z.string().trim().min(1)).default([]),
  })
  .strict();

export const CodebaseRegistryFileSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    updatedAt: z.string().regex(DATE_YMD_RE, 'updatedAt phải theo định dạng YYYY-MM-DD'),
    layers: z.array(CodebaseLayerSchema).min(1, 'Danh sách layer không được rỗng'),
    files: z.array(CodebaseFileEntrySchema),
    playbooks: z.array(TaskPlaybookSchema),
  })
  .strict();

export type CodebasePlatform = z.infer<typeof CodebasePlatformSchema>;
export type CodebaseDomain = z.infer<typeof CodebaseDomainSchema>;
export type CodebaseCriticality = z.infer<typeof CodebaseCriticalitySchema>;
export type CodebaseSymbolKind = z.infer<typeof CodebaseSymbolKindSchema>;
export type PlaybookCategory = z.infer<typeof PlaybookCategorySchema>;
export type PlaybookStepPlatform = z.infer<typeof PlaybookStepPlatformSchema>;
export type CodebaseLayerColor = z.infer<typeof CodebaseLayerColorSchema>;
export type CodebaseLayer = z.infer<typeof CodebaseLayerSchema>;
export type CodebaseSymbol = z.infer<typeof CodebaseSymbolSchema>;
export type CodebaseFileEntry = z.infer<typeof CodebaseFileEntrySchema>;
export type PlaybookStep = z.infer<typeof PlaybookStepSchema>;
export type TaskPlaybook = z.infer<typeof TaskPlaybookSchema>;
export type CodebaseRegistryFile = z.infer<typeof CodebaseRegistryFileSchema>;

export type CodebaseValidationResult =
  | {
      ok: true;
      data: CodebaseRegistryFile;
      warnings: string[];
    }
  | {
      ok: false;
      errors: string[];
      warnings: string[];
    };

export function normalizeCodebasePath(rawPath: string): string {
  return rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();
}

export function validateCodebaseRegistry(
  raw: unknown,
  knownNodeIds?: ReadonlySet<string>,
  knownSdkIds?: ReadonlySet<string>,
): CodebaseValidationResult {
  const parsed = CodebaseRegistryFileSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => {
      const pathStr = issue.path.length > 0 ? issue.path.join('.') : 'root';
      return `${pathStr}: ${issue.message}`;
    });
    return { ok: false, errors, warnings: [] };
  }

  const data = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  const layerIds = new Set<string>();
  for (const layer of data.layers) {
    if (layerIds.has(layer.id)) {
      errors.push(`Trùng layer.id "${layer.id}".`);
    } else {
      layerIds.add(layer.id);
    }
  }

  const fileIds = new Set<string>();
  const pathKeys = new Set<string>();
  for (const file of data.files) {
    if (fileIds.has(file.id)) {
      errors.push(`Trùng file.id "${file.id}".`);
    } else {
      fileIds.add(file.id);
    }

    const normKey = `${file.platform}::${normalizeCodebasePath(file.path)}`;
    if (pathKeys.has(normKey)) {
      errors.push(`Trùng đường dẫn file (${file.platform}): "${file.path}".`);
    } else {
      pathKeys.add(normKey);
    }

    if (!layerIds.has(file.layerId)) {
      errors.push(`File "${file.id}" tham chiếu layerId "${file.layerId}" không tồn tại.`);
    }
  }

  for (const file of data.files) {
    for (const targetId of file.counterpartFileIds) {
      if (targetId === file.id) {
        warnings.push(`File "${file.id}" tự tham chiếu chính mình trong counterpartFileIds.`);
      } else if (!fileIds.has(targetId)) {
        errors.push(`File "${file.id}" có counterpartFileIds "${targetId}" không tồn tại.`);
      }
    }

    for (const depId of file.dependsOnFileIds) {
      if (depId === file.id) {
        warnings.push(`File "${file.id}" tự tham chiếu chính mình trong dependsOnFileIds.`);
      } else if (!fileIds.has(depId)) {
        errors.push(`File "${file.id}" có dependsOnFileIds "${depId}" không tồn tại.`);
      }
    }

    if (knownNodeIds) {
      for (const nodeId of file.relatedNodeIds) {
        if (!knownNodeIds.has(nodeId)) {
          warnings.push(`File "${file.id}" tham chiếu relatedNodeIds "${nodeId}" không có trong sơ đồ.`);
        }
      }
    }

    if (knownSdkIds) {
      for (const sdkId of file.relatedSdkIds) {
        if (!knownSdkIds.has(sdkId)) {
          warnings.push(`File "${file.id}" tham chiếu relatedSdkIds "${sdkId}" không có trong sdks.json.`);
        }
      }
    }
  }

  const playbookIds = new Set<string>();
  for (const playbook of data.playbooks) {
    if (playbookIds.has(playbook.id)) {
      errors.push(`Trùng playbook.id "${playbook.id}".`);
    } else {
      playbookIds.add(playbook.id);
    }

    for (const step of playbook.steps) {
      for (const targetFileId of step.targetFileIds) {
        if (!fileIds.has(targetFileId)) {
          errors.push(
            `Playbook "${playbook.id}" bước #${step.order} tham chiếu targetFileIds "${targetFileId}" không tồn tại.`,
          );
        }
      }
    }

    if (knownNodeIds) {
      for (const nodeId of playbook.relatedNodeIds) {
        if (!knownNodeIds.has(nodeId)) {
          warnings.push(
            `Playbook "${playbook.id}" tham chiếu relatedNodeIds "${nodeId}" không có trong sơ đồ.`,
          );
        }
      }
    }

    if (knownSdkIds) {
      for (const sdkId of playbook.relatedSdkIds) {
        if (!knownSdkIds.has(sdkId)) {
          warnings.push(
            `Playbook "${playbook.id}" tham chiếu relatedSdkIds "${sdkId}" không có trong sdks.json.`,
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return { ok: true, data, warnings };
}
