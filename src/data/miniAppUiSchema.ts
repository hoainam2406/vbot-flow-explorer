// src/data/miniAppUiSchema.ts
import { z } from 'zod';

export const SAFE_MA_UI_ID_RE = /^[a-z0-9][a-z0-9-]*$/;

export const MiniAppUiCategoryIdSchema = z.enum([
  'core_layout',
  'actions_feedback',
  'inputs_forms',
  'selection_datetime',
  'overlays_sheets',
  'data_display',
  'navigation',
]);

export const MiniAppUiOriginSchema = z.enum([
  'vbot_core',
  'vbot_custom',
  'shadcn_primitive',
]);

export const MiniAppUiStageLayoutSchema = z.enum([
  'centered',
  'mobile_page',
  'padded_list',
]);

export const MiniAppUiControlTypeSchema = z.enum([
  'text',
  'textarea',
  'boolean',
  'select',
  'number',
  'color',
]);

export const MiniAppUiControlOptionSchema = z
  .object({
    label: z.string().trim().min(1),
    value: z.union([z.string(), z.number()]),
  })
  .strict();

export const MiniAppUiControlDefSchema = z
  .object({
    key: z.string().trim().min(1),
    label: z.string().trim().min(1),
    type: MiniAppUiControlTypeSchema,
    defaultValue: z.union([z.string(), z.number(), z.boolean()]),
    options: z.array(MiniAppUiControlOptionSchema).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().positive().optional(),
    description: z.string().trim().optional(),
    placeholder: z.string().optional(),
  })
  .strict()
  .superRefine((ctrl, ctx) => {
    if (ctrl.type === 'select' && (!ctrl.options || ctrl.options.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Control "${ctrl.key}" kiểu select phải có ít nhất 1 option`,
      });
    }
  });

export const MiniAppUiPropDocSchema = z
  .object({
    name: z.string().trim().min(1),
    type: z.string().trim().min(1),
    defaultValue: z.string().optional(),
    bindable: z.boolean().optional(),
    required: z.boolean().optional(),
    description: z.string().trim().min(1),
  })
  .strict();

export const MiniAppUiPresetSchema = z
  .object({
    id: z.string().regex(SAFE_MA_UI_ID_RE, 'Preset ID không hợp lệ'),
    label: z.string().trim().min(1),
    description: z.string().trim().optional(),
    props: z.record(z.string(), z.unknown()),
  })
  .strict();

export const MiniAppUiComponentEntrySchema = z
  .object({
    id: z.string().regex(SAFE_MA_UI_ID_RE, 'Component ID chỉ gồm chữ thường, số và dấu -'),
    name: z.string().trim().min(1),
    category: MiniAppUiCategoryIdSchema,
    origin: MiniAppUiOriginSchema,
    stageLayout: MiniAppUiStageLayoutSchema,
    description: z.string().trim().min(1),
    importPath: z.string().trim().min(1),
    importStyle: z.enum(['named', 'namespace']),
    exports: z.array(z.string().trim().min(1)).min(1),
    sourceFiles: z.array(z.string().trim().min(1)).min(1),
    dependencies: z.array(z.string().trim().min(1)).default([]),
    controls: z.array(MiniAppUiControlDefSchema).default([]),
    presets: z.array(MiniAppUiPresetSchema).default([]),
    propsTable: z.array(MiniAppUiPropDocSchema).default([]),
    notes: z.array(z.string().trim().min(1)).optional(),
  })
  .strict();

export const MiniAppUiCategoryMetaSchema = z
  .object({
    id: MiniAppUiCategoryIdSchema,
    label: z.string().trim().min(1),
    description: z.string().trim().min(1),
  })
  .strict();

export const MiniAppUiCatalogFileSchema = z
  .object({
    schemaVersion: z.number().int().positive(),
    packageName: z.string().trim().min(1),
    version: z.string().trim().min(1),
    syncedAt: z.string().trim().min(1),
    repoName: z.string().trim().min(1),
    installSnippet: z.string().trim().min(1),
    cssSetupSnippet: z.string().trim().min(1),
    categories: z.array(MiniAppUiCategoryMetaSchema).min(1),
    components: z.array(MiniAppUiComponentEntrySchema).min(1),
  })
  .strict()
  .superRefine((catalog, ctx) => {
    const seenIds = new Set<string>();
    for (const comp of catalog.components) {
      if (seenIds.has(comp.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Trùng component id "${comp.id}" trong miniapp-ui-catalog.json`,
        });
      }
      seenIds.add(comp.id);
    }

    const categoryIds = new Set(catalog.categories.map((c) => c.id));
    for (const comp of catalog.components) {
      if (!categoryIds.has(comp.category)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Component "${comp.id}" tham chiếu category "${comp.category}" chưa được khai báo`,
        });
      }
    }
  });

export type MiniAppUiCategoryId = z.infer<typeof MiniAppUiCategoryIdSchema>;
export type MiniAppUiOrigin = z.infer<typeof MiniAppUiOriginSchema>;
export type MiniAppUiStageLayout = z.infer<typeof MiniAppUiStageLayoutSchema>;
export type MiniAppUiControlType = z.infer<typeof MiniAppUiControlTypeSchema>;
export type MiniAppUiControlOption = z.infer<typeof MiniAppUiControlOptionSchema>;
export type MiniAppUiControlDef = z.infer<typeof MiniAppUiControlDefSchema>;
export type MiniAppUiPropDoc = z.infer<typeof MiniAppUiPropDocSchema>;
export type MiniAppUiPreset = z.infer<typeof MiniAppUiPresetSchema>;
export type MiniAppUiComponentEntry = z.infer<typeof MiniAppUiComponentEntrySchema>;
export type MiniAppUiCategoryMeta = z.infer<typeof MiniAppUiCategoryMetaSchema>;
export type MiniAppUiCatalogFile = z.infer<typeof MiniAppUiCatalogFileSchema>;

export function validateMiniAppUiCatalog(
  raw: unknown,
): { ok: true; data: MiniAppUiCatalogFile } | { ok: false; errors: string[] } {
  const parsed = MiniAppUiCatalogFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => {
        const pathLabel = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
        return `${pathLabel}${issue.message}`;
      }),
    };
  }
  return { ok: true, data: parsed.data };
}
