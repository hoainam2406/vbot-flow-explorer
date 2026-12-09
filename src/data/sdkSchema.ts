// src/data/sdkSchema.ts
import { z } from 'zod';

export const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
export const SAFE_SDK_ID_RE = /^[a-z0-9][a-z0-9._-]*$/;

export const SdkGroupSchema = z.enum(['call', 'miniapp']);
export const SdkVisibilitySchema = z.enum(['private', 'public']);
export const SdkPlatformSchema = z.enum([
  'ios',
  'android',
  'web',
  'flutter',
  'react_native',
  'desktop',
]);
export const SdkRoleSchema = z.enum(['voip_core', 'miniapp_client', 'miniapp_host']);
export const SdkDistributionSchema = z.enum([
  'xcframework',
  'spm',
  'cocoapods',
  'cocoapods_local',
  'cocoapods_git',
  'maven_aar',
  'github_raw_maven',
  'local_aar',
  'local_module',
  'cloudflare_tgz',
  'npm',
  'git_submodule',
]);
export const SdkLifecycleStatusSchema = z.enum([
  'active',
  'maintenance',
  'beta',
  'deprecated',
]);
export const SdkReleaseChannelSchema = z.enum(['stable', 'rc', 'beta', 'hotfix']);
export const SdkReleaseStatusSchema = z.enum([
  'recommended',
  'supported',
  'deprecated',
  'yanked',
]);
export const SdkCompatibilityStatusSchema = z.enum([
  'verified',
  'testing',
  'warning',
  'incompatible',
]);
export const SdkFlowCategorySchema = z.enum([
  'lifecycle',
  'incoming',
  'outgoing',
  'audio_media',
  'dtmf_transfer',
  'monitoring',
  'hangup_cleanup',
  'socket_auth',
  'bridge',
  'token_rbac',
  'sandbox_bundle',
  'telemetry',
]);
export const SdkSnapshotEraSchema = z.enum([
  'legacy',
  'previous',
  'current',
  'reference',
]);
export const SdkSnapshotFlowStatusSchema = z.enum([
  'supported',
  'partial',
  'missing',
  'removed',
]);
export const SdkCapabilityDomainSchema = z.enum([
  'call_core',
  'audio_device',
  'signaling_network',
  'monitoring_transfer',
  'auth_session',
  'miniapp_bridge',
  'security_rbac',
  'diagnostics',
]);
export const SdkCapabilityStatusSchema = z.enum([
  'stable',
  'patched',
  'beta',
  'deprecated',
  'missing_in_current',
]);
export const SdkMergeStrategySchema = z.enum([
  'keep_base',
  'take_target',
  'hybrid',
  'drop',
  'undecided',
]);
export const SdkMergeRiskSchema = z.enum(['low', 'medium', 'high']);
export const SdkMergeStatusSchema = z.enum(['planned', 'in_progress', 'done']);

const httpUrlSchema = z
  .string()
  .trim()
  .refine((v) => /^https?:\/\//i.test(v), 'Phải là URL http:// hoặc https://');

export const SdkReleaseEntrySchema = z
  .object({
    version: z.string().trim().min(1, 'Phiên bản release không được để trống'),
    releaseDate: z.string().regex(DATE_YMD_RE, 'Ngày phát hành phải theo định dạng YYYY-MM-DD'),
    channel: SdkReleaseChannelSchema,
    status: SdkReleaseStatusSchema,
    minOsVersion: z.string().trim().min(1).optional(),
    protocolVersion: z.string().trim().min(1).optional(),
    summary: z.string().trim().min(1, 'Tóm tắt bản phát hành không được để trống'),
    highlights: z.array(z.string().trim().min(1)).default([]),
    fixes: z.array(z.string().trim().min(1)).default([]),
    breakingChanges: z.array(z.string().trim().min(1)).default([]),
    migrationNotes: z.string().trim().min(1).optional(),
    workTaskUrl: httpUrlSchema.optional(),
  })
  .strict();

export const SdkFlowStepSchema = z
  .object({
    order: z.number().int().positive('Thứ tự bước phải > 0'),
    title: z.string().trim().min(1, 'Tên bước không được để trống'),
    layer: z.string().trim().min(1, 'Tầng xử lý (layer) không được để trống'),
    method: z.string().trim().min(1).optional(),
    detail: z.string().trim().min(1, 'Mô tả chi tiết bước không được để trống'),
    guardCondition: z.string().trim().min(1).optional(),
    codeRef: z.string().trim().min(1).optional(),
    symbolQuery: z.string().trim().min(1).optional(),
  })
  .strict();

export const SdkLogicFlowSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'ID luồng chỉ gồm chữ thường, số và ký tự ., _, -'),
    title: z.string().trim().min(1, 'Tên luồng không được để trống'),
    category: SdkFlowCategorySchema,
    trigger: z.string().trim().min(1, 'Điểm kích hoạt (trigger) không được để trống'),
    summary: z.string().trim().min(1, 'Tóm tắt luồng không được để trống'),
    steps: z.array(SdkFlowStepSchema).min(1, 'Mỗi luồng cần ít nhất 1 bước xử lý'),
    apiMethods: z.array(z.string().trim().min(1)).default([]),
    callbacks: z.array(z.string().trim().min(1)).default([]),
    guards: z.array(z.string().trim().min(1)).default([]),
    edgeCases: z.array(z.string().trim().min(1)).default([]),
    codeRefs: z.array(z.string().trim().min(1)).default([]),
  })
  .strict();

export const SdkFlowSnapshotEntrySchema = z
  .object({
    status: SdkSnapshotFlowStatusSchema,
    mechanism: z.string().trim().min(1, 'Cơ chế xử lý không được để trống'),
    steps: z.array(z.string().trim().min(1)).default([]),
    methods: z.array(z.string().trim().min(1)).default([]),
    guards: z.array(z.string().trim().min(1)).default([]),
    limitations: z.array(z.string().trim().min(1)).default([]),
    codeRefs: z.array(z.string().trim().min(1)).default([]),
  })
  .strict();

export const SdkVersionSnapshotSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'ID mốc phiên bản chỉ gồm chữ thường, số và ký tự ., _, -'),
    version: z.string().trim().min(1, 'Phiên bản mốc không được để trống'),
    label: z.string().trim().min(1, 'Nhãn hiển thị mốc không được để trống'),
    era: SdkSnapshotEraSchema,
    releaseDate: z.string().regex(DATE_YMD_RE, 'Ngày mốc phải theo định dạng YYYY-MM-DD'),
    engine: z.string().trim().min(1, 'Engine lõi không được để trống'),
    summary: z.string().trim().min(1, 'Tóm tắt mốc không được để trống'),
    architectureNotes: z.array(z.string().trim().min(1)).default([]),
    flowSpecs: z.record(z.string(), SdkFlowSnapshotEntrySchema).default({}),
  })
  .strict();

export const SdkCapabilitySchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'ID chức năng chỉ gồm chữ thường, số và ký tự ., _, -'),
    title: z.string().trim().min(1, 'Tên chức năng không được để trống'),
    domain: SdkCapabilityDomainSchema,
    status: SdkCapabilityStatusSchema,
    plainSummary: z.string().trim().min(1, 'Mô tả dễ hiểu không được để trống'),
    howToUse: z.string().trim().min(1, 'Hướng dẫn cách dùng không được để trống'),
    apiCalls: z.array(z.string().trim().min(1)).default([]),
    events: z.array(z.string().trim().min(1)).default([]),
    hostUsageRefs: z.array(z.string().trim().min(1)).default([]),
    knownLimits: z.array(z.string().trim().min(1)).default([]),
    linkedFlowIds: z.array(z.string().trim().min(1)).default([]),
  })
  .strict();

export const SdkMergeDecisionSchema = z
  .object({
    flowId: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'flowId trong kế hoạch gộp chỉ gồm chữ thường, số và ký tự ., _, -'),
    strategy: SdkMergeStrategySchema,
    risk: SdkMergeRiskSchema,
    status: SdkMergeStatusSchema.default('planned'),
    rationale: z.string().trim().min(1, 'Lý do quyết định gộp không được để trống'),
    actionItems: z.array(z.string().trim().min(1)).default([]),
    owner: z.string().trim().min(1).optional(),
  })
  .strict();

export const SdkPackageSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'ID SDK chỉ gồm chữ thường, số và ký tự ., _, -'),
    group: SdkGroupSchema,
    visibility: SdkVisibilitySchema.default('private'),
    platform: SdkPlatformSchema,
    role: SdkRoleSchema,
    name: z.string().trim().min(1, 'Tên hiển thị SDK không được để trống'),
    packageName: z.string().trim().min(1, 'Tên gói / artifact không được để trống'),
    distribution: SdkDistributionSchema,
    lifecycleStatus: SdkLifecycleStatusSchema,
    currentVersion: z.string().trim().min(1, 'Phiên bản hiện tại không được để trống'),
    publishedVersion: z.string().trim().min(1).optional(),
    minSupportedVersion: z.string().trim().min(1, 'Phiên bản hỗ trợ tối thiểu không được để trống'),
    minOsVersion: z.string().trim().min(1, 'Yêu cầu OS tối thiểu không được để trống'),
    protocolVersion: z.string().trim().min(1).optional(),
    owner: z.string().trim().min(1, 'Đội phụ trách không được để trống'),
    repoUrl: httpUrlSchema.optional(),
    sourceRepo: z.string().trim().min(1).optional(),
    publishRepo: z.string().trim().min(1).optional(),
    trackingBranch: z.string().trim().min(1).optional(),
    summary: z.string().trim().min(1, 'Mô tả SDK không được để trống'),
    coreDependencies: z.array(z.string().trim().min(1)).default([]),
    relatedNodeIds: z.array(z.string().trim().min(1)).default([]),
    releases: z.array(SdkReleaseEntrySchema).min(1, 'Mỗi SDK cần ít nhất 1 bản phát hành'),
    flows: z.array(SdkLogicFlowSchema).default([]),
    versionSnapshots: z.array(SdkVersionSnapshotSchema).default([]),
    capabilities: z.array(SdkCapabilitySchema).default([]),
    mergeDecisions: z.array(SdkMergeDecisionSchema).default([]),
  })
  .strict();

export const SdkCompatibilityRowSchema = z
  .object({
    id: z
      .string()
      .regex(SAFE_SDK_ID_RE, 'ID dòng ma trận chỉ gồm chữ thường, số và ký tự ., _, -'),
    hostRelease: z.string().trim().min(1, 'Tên bản phát hành Host không được để trống'),
    branch: z.string().trim().min(1).optional(),
    status: SdkCompatibilityStatusSchema,
    callIosVersion: z.string().trim().min(1),
    callAndroidVersion: z.string().trim().min(1),
    miniAppHostIosVersion: z.string().trim().min(1),
    miniAppHostAndroidVersion: z.string().trim().min(1),
    miniAppWebSdkRange: z.string().trim().min(1),
    minIosOs: z.string().trim().min(1),
    minAndroidApi: z.string().trim().min(1),
    notes: z.string().trim().min(1).optional(),
    verifiedAt: z.string().regex(DATE_YMD_RE, 'verifiedAt phải theo định dạng YYYY-MM-DD').optional(),
  })
  .strict();

export const SdkRegistryFileSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    updatedAt: z.string().regex(DATE_YMD_RE, 'updatedAt phải theo định dạng YYYY-MM-DD'),
    sdks: z.array(SdkPackageSchema).min(1, 'Danh sách SDK không được rỗng'),
    compatibilityMatrix: z.array(SdkCompatibilityRowSchema),
  })
  .strict();

export type SdkGroup = z.infer<typeof SdkGroupSchema>;
export type SdkVisibility = z.infer<typeof SdkVisibilitySchema>;
export type SdkPlatform = z.infer<typeof SdkPlatformSchema>;
export type SdkRole = z.infer<typeof SdkRoleSchema>;
export type SdkDistribution = z.infer<typeof SdkDistributionSchema>;
export type SdkLifecycleStatus = z.infer<typeof SdkLifecycleStatusSchema>;
export type SdkReleaseChannel = z.infer<typeof SdkReleaseChannelSchema>;
export type SdkReleaseStatus = z.infer<typeof SdkReleaseStatusSchema>;
export type SdkCompatibilityStatus = z.infer<typeof SdkCompatibilityStatusSchema>;
export type SdkFlowCategory = z.infer<typeof SdkFlowCategorySchema>;
export type SdkSnapshotEra = z.infer<typeof SdkSnapshotEraSchema>;
export type SdkSnapshotFlowStatus = z.infer<typeof SdkSnapshotFlowStatusSchema>;
export type SdkFlowStep = z.infer<typeof SdkFlowStepSchema>;
export type SdkLogicFlow = z.infer<typeof SdkLogicFlowSchema>;
export type SdkFlowSnapshotEntry = z.infer<typeof SdkFlowSnapshotEntrySchema>;
export type SdkVersionSnapshot = z.infer<typeof SdkVersionSnapshotSchema>;
export type SdkCapabilityDomain = z.infer<typeof SdkCapabilityDomainSchema>;
export type SdkCapabilityStatus = z.infer<typeof SdkCapabilityStatusSchema>;
export type SdkCapability = z.infer<typeof SdkCapabilitySchema>;
export type SdkMergeStrategy = z.infer<typeof SdkMergeStrategySchema>;
export type SdkMergeRisk = z.infer<typeof SdkMergeRiskSchema>;
export type SdkMergeStatus = z.infer<typeof SdkMergeStatusSchema>;
export type SdkMergeDecision = z.infer<typeof SdkMergeDecisionSchema>;
export type SdkReleaseEntry = z.infer<typeof SdkReleaseEntrySchema>;
export type SdkPackage = z.infer<typeof SdkPackageSchema>;
export type SdkCompatibilityRow = z.infer<typeof SdkCompatibilityRowSchema>;
export type SdkRegistryFile = z.infer<typeof SdkRegistryFileSchema>;

export type SdkValidationResult =
  | {
      ok: true;
      data: SdkRegistryFile;
      warnings: string[];
    }
  | {
      ok: false;
      errors: string[];
      warnings: string[];
    };

export function validateSdkRegistry(
  raw: unknown,
  knownNodeIds?: ReadonlySet<string>,
): SdkValidationResult {
  const parsed = SdkRegistryFileSchema.safeParse(raw);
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

  const sdkIds = new Set<string>();
  for (const sdk of data.sdks) {
    if (sdkIds.has(sdk.id)) {
      errors.push(`Trùng sdk.id "${sdk.id}".`);
    } else {
      sdkIds.add(sdk.id);
    }

    const releaseVersions = new Set<string>();
    for (const rel of sdk.releases) {
      if (releaseVersions.has(rel.version)) {
        errors.push(`SDK "${sdk.id}" bị trùng phiên bản release "${rel.version}".`);
      } else {
        releaseVersions.add(rel.version);
      }
    }

    if (!releaseVersions.has(sdk.currentVersion)) {
      warnings.push(
        `SDK "${sdk.id}" có currentVersion "${sdk.currentVersion}" chưa xuất hiện trong danh sách releases.`,
      );
    }

    if (knownNodeIds) {
      for (const nodeId of sdk.relatedNodeIds) {
        if (!knownNodeIds.has(nodeId)) {
          warnings.push(`SDK "${sdk.id}" tham chiếu relatedNodeIds "${nodeId}" không có trong sơ đồ.`);
        }
      }
    }

    const flowIds = new Set<string>();
    for (const flow of sdk.flows) {
      if (flowIds.has(flow.id)) {
        errors.push(`SDK "${sdk.id}" bị trùng flow.id "${flow.id}".`);
      } else {
        flowIds.add(flow.id);
      }
    }

    const snapshotIds = new Set<string>();
    for (const snap of sdk.versionSnapshots) {
      if (snapshotIds.has(snap.id)) {
        errors.push(`SDK "${sdk.id}" bị trùng snapshot.id "${snap.id}".`);
      } else {
        snapshotIds.add(snap.id);
      }
      if (flowIds.size > 0) {
        for (const flowKey of Object.keys(snap.flowSpecs)) {
          if (!flowIds.has(flowKey)) {
            warnings.push(
              `SDK "${sdk.id}" snapshot "${snap.id}" tham chiếu flowSpecs "${flowKey}" chưa khai báo trong flows.`,
            );
          }
        }
      }
    }

    const capIds = new Set<string>();
    for (const cap of sdk.capabilities) {
      if (capIds.has(cap.id)) {
        errors.push(`SDK "${sdk.id}" bị trùng capability.id "${cap.id}".`);
      } else {
        capIds.add(cap.id);
      }
      if (flowIds.size > 0) {
        for (const fid of cap.linkedFlowIds) {
          if (!flowIds.has(fid)) {
            warnings.push(
              `SDK "${sdk.id}" capability "${cap.id}" tham chiếu linkedFlowIds "${fid}" chưa khai báo trong flows.`,
            );
          }
        }
      }
    }

    const decisionFlowIds = new Set<string>();
    for (const dec of sdk.mergeDecisions) {
      if (decisionFlowIds.has(dec.flowId)) {
        errors.push(`SDK "${sdk.id}" bị trùng mergeDecisions.flowId "${dec.flowId}".`);
      } else {
        decisionFlowIds.add(dec.flowId);
      }
      if (flowIds.size > 0 && !flowIds.has(dec.flowId)) {
        warnings.push(
          `SDK "${sdk.id}" mergeDecisions tham chiếu flowId "${dec.flowId}" chưa khai báo trong flows.`,
        );
      }
    }
  }

  const rowIds = new Set<string>();
  for (const row of data.compatibilityMatrix) {
    if (rowIds.has(row.id)) {
      errors.push(`Trùng compatibilityMatrix.id "${row.id}".`);
    } else {
      rowIds.add(row.id);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return { ok: true, data, warnings };
}
