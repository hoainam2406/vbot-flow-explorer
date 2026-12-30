// src/core/mcpQueryEngine.ts
import { z } from 'zod';
import {
  listAvailableBranches,
  loadHostApiRegistryForBranch,
  loadMergedDatasetForBranch,
  loadMiniAppRegistry,
  loadRealtimeEventsRegistryForBranch,
} from '../../plugins/flowDataPlugin.ts';
import {
  BRIDGE_PARITY_ALERTS,
  CORE_BRIDGE_SPECS,
  MINI_APP_CATALOG,
} from '../data/miniAppBridgeCatalog.ts';
import { MINI_APP_PERMISSION_PROFILES } from '../data/miniAppPermissionMatrix.ts';
import type { FlowNodeData, MergedFlowDataset } from '../data/schema.ts';
import { getNodeDisplayLabel } from './graphEngine.ts';
import {
  hasUnreachableActiveChain,
  resolveHostApiLifecycleStatus,
} from './hostApiEngine.ts';
import { buildImpactIndex } from './impactAnalyzer.ts';
import { extractParityReport } from './parityAnalyzer.ts';
import {
  analyzePrImpact,
  exportScopedQaChecklistMarkdown,
  parseChangedFileList,
} from './prImpactEngine.ts';
import { computeRealtimeEventStats } from './realtimeEventScanner.ts';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = [
  {
    name: 'list_branches',
    description:
      'Liệt kê các nhánh dữ liệu có sẵn trong vbot-flow-explorer kèm thống kê Flow node, Host API, màn hình chết và sự kiện Realtime/Push.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'search_flow',
    description:
      'Tìm kiếm node và kịch bản trong sơ đồ luồng VBot (khớp label, summary, codeRefs, apisOrEvents, parity).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Từ khóa tìm kiếm' },
        branchId: { type: 'string', description: 'ID nhánh (mặc định Nam-dev)' },
        limit: { type: 'number', description: 'Số kết quả tối đa (mặc định 20, tối đa 100)' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_parity_gaps',
    description:
      'Lấy danh sách chênh lệch tính năng giữa VBot-iOS và VBot-Android theo verdict và nền tảng cần sửa.',
    inputSchema: {
      type: 'object',
      properties: {
        branchId: { type: 'string', description: 'ID nhánh (mặc định Nam-dev)' },
        verdict: {
          type: 'string',
          enum: ['all', 'action_needed', 'logic_diff', 'os_impl_only'],
        },
        fixTarget: {
          type: 'string',
          enum: ['all', 'ios', 'android', 'both'],
        },
        limit: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lookup_host_api',
    description:
      'Tra cứu vòng đời Host API (active, unused, commented_out, unreachable_chain) và danh sách màn hình chết (deadScreens) trên iOS/Android.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        branchId: { type: 'string' },
        status: {
          type: 'string',
          enum: ['all', 'active', 'unused', 'commented_out', 'unreachable_chain'],
        },
        platform: {
          type: 'string',
          enum: ['all', 'ios', 'android'],
        },
        includeDeadScreens: { type: 'boolean' },
        limit: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'lookup_realtime_events',
    description:
      'Tra cứu Parity của Socket events, Push/VoIP payload keys và Mini App emitEvent giữa VBot-iOS và VBot-Android.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        branchId: { type: 'string' },
        kind: {
          type: 'string',
          enum: ['all', 'socket_event', 'push_key', 'miniapp_event'],
        },
        parity: {
          type: 'string',
          enum: ['all', 'both', 'ios_only', 'android_only'],
        },
        limit: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'impact_by_files',
    description:
      'Phân tích tác động khi sửa danh sách file ở VBot-iOS/VBot-Android: trả về Flow Node, Host API, Kịch bản QA, Mini App, Parity alerts và tùy chọn checklist QA (.md).',
    inputSchema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Danh sách đường dẫn file hoặc tên file đã sửa',
        },
        branchId: { type: 'string' },
        includeQaChecklist: { type: 'boolean' },
      },
      required: ['files'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_miniapp_contract',
    description:
      'Tra cứu target SDK/UI version và cấu hình Mini App từ data/miniapps.json.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: { type: 'string' },
        query: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
];

const SearchFlowArgsSchema = z
  .object({
    query: z.string().trim().min(1),
    branchId: z.string().trim().optional(),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict();

const ParityGapsArgsSchema = z
  .object({
    branchId: z.string().trim().optional(),
    verdict: z.enum(['all', 'action_needed', 'logic_diff', 'os_impl_only']).default('all'),
    fixTarget: z.enum(['all', 'ios', 'android', 'both']).default('all'),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();

const LookupHostApiArgsSchema = z
  .object({
    query: z.string().trim().optional(),
    branchId: z.string().trim().optional(),
    status: z
      .enum(['all', 'active', 'unused', 'commented_out', 'unreachable_chain'])
      .default('all'),
    platform: z.enum(['all', 'ios', 'android']).default('all'),
    includeDeadScreens: z.boolean().default(false),
    limit: z.number().int().min(1).max(200).default(40),
  })
  .strict();

const LookupRealtimeArgsSchema = z
  .object({
    query: z.string().trim().optional(),
    branchId: z.string().trim().optional(),
    kind: z.enum(['all', 'socket_event', 'push_key', 'miniapp_event']).default('all'),
    parity: z.enum(['all', 'both', 'ios_only', 'android_only']).default('all'),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();

const ImpactByFilesArgsSchema = z
  .object({
    files: z.array(z.string().trim().min(1)).min(1).max(200),
    branchId: z.string().trim().optional(),
    includeQaChecklist: z.boolean().default(false),
  })
  .strict();

const MiniAppContractArgsSchema = z
  .object({
    appId: z.string().trim().optional(),
    query: z.string().trim().optional(),
  })
  .strict();

function collectAllNodes(dataset: MergedFlowDataset): FlowNodeData[] {
  const seen = new Set<string>();
  const out: FlowNodeData[] = [];
  const push = (n: FlowNodeData) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    out.push(n);
  };
  push(dataset.rootNode);
  for (const b of dataset.branches) push(b);
  for (const sub of Object.values(dataset.subtreesByParentId)) {
    for (const n of sub.nodes) push(n);
  }
  return out;
}

function resolveBranchId(rootDir: string, requested?: string): string {
  const branches = listAvailableBranches(rootDir);
  if (!requested) return branches[0]?.id ?? 'Nam-dev';
  if (!branches.some((b) => b.id === requested)) {
    throw new Error(
      `Không tìm thấy nhánh "${requested}". Nhánh hợp lệ: ${branches.map((b) => b.id).join(', ')}`,
    );
  }
  return requested;
}

export function executeMcpTool(
  rootDir: string,
  toolName: string,
  rawArgs: unknown,
): { ok: true; data: unknown } | { ok: false; error: string } {
  try {
    const argsObj = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

    switch (toolName) {
      case 'list_branches': {
        const branches = listAvailableBranches(rootDir);
        const rows = branches.map((b) => {
          const ds = loadMergedDatasetForBranch(rootDir, b.id);
          const hostApi = loadHostApiRegistryForBranch(rootDir, b.id);
          const rt = loadRealtimeEventsRegistryForBranch(rootDir, b.id);
          return {
            id: b.id,
            label: b.label,
            isDefault: b.isDefault,
            nodeCount: collectAllNodes(ds).length,
            hostApiCount: hostApi?.entries.length ?? 0,
            deadScreenCount: hostApi?.deadScreens?.length ?? 0,
            realtimeEventCount: rt?.entries.length ?? 0,
          };
        });
        return { ok: true, data: { branches: rows } };
      }

      case 'search_flow': {
        const parsed = SearchFlowArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const branchId = resolveBranchId(rootDir, parsed.data.branchId);
        const ds = loadMergedDatasetForBranch(rootDir, branchId);
        const q = parsed.data.query.toLowerCase();

        const nodes = collectAllNodes(ds)
          .filter((n) => {
            const hay = [
              n.id,
              n.label,
              n.techLabel ?? '',
              n.summary?.overview ?? '',
              ...(n.techDetail?.codeRefs ?? []),
              ...(n.techDetail?.byPlatform?.ios?.codeRefs ?? []),
              ...(n.techDetail?.byPlatform?.android?.codeRefs ?? []),
              ...(n.techDetail?.apisOrEvents ?? []),
            ]
              .join(' ')
              .toLowerCase();
            return hay.includes(q);
          })
          .slice(0, parsed.data.limit)
          .map((n) => ({
            id: n.id,
            label: getNodeDisplayLabel(n, 'tech'),
            kind: n.kind,
            summary: n.summary?.overview ?? '',
            codeRefs: n.techDetail?.codeRefs ?? [],
            apisOrEvents: n.techDetail?.apisOrEvents ?? [],
            parityVerdict: n.techDetail?.parityAssessment?.verdict ?? null,
          }));

        return { ok: true, data: { branchId, query: parsed.data.query, count: nodes.length, nodes } };
      }

      case 'get_parity_gaps': {
        const parsed = ParityGapsArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const branchId = resolveBranchId(rootDir, parsed.data.branchId);
        const ds = loadMergedDatasetForBranch(rootDir, branchId);
        const report = extractParityReport(ds);
        const items = report.items
          .filter((i) => {
            if (parsed.data.verdict !== 'all' && i.assessment.verdict !== parsed.data.verdict) {
              return false;
            }
            if (parsed.data.fixTarget !== 'all' && i.assessment.fixTarget !== parsed.data.fixTarget) {
              return false;
            }
            return true;
          })
          .slice(0, parsed.data.limit)
          .map((i) => ({
            code: i.code,
            nodeId: i.nodeId,
            label: i.nodeLabel,
            branch: i.branchLabel,
            verdict: i.assessment.verdict,
            needsFix: i.assessment.needsFix,
            fixTarget: i.assessment.fixTarget ?? null,
            explanation: i.assessment.explanation,
            recommendation: i.assessment.recommendation,
          }));

        return {
          ok: true,
          data: { branchId, summary: report.byVerdict, count: items.length, items },
        };
      }

      case 'lookup_host_api': {
        const parsed = LookupHostApiArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const branchId = resolveBranchId(rootDir, parsed.data.branchId);
        const reg = loadHostApiRegistryForBranch(rootDir, branchId);
        if (!reg) {
          return { ok: false, error: `Chưa có snapshot host-apis.json cho nhánh "${branchId}".` };
        }
        const q = parsed.data.query?.toLowerCase() ?? '';
        const matches = reg.entries
          .filter((e) => {
            if (parsed.data.platform === 'ios' && !e.ios) return false;
            if (parsed.data.platform === 'android' && !e.android) return false;
            if (parsed.data.status === 'unreachable_chain' && !hasUnreachableActiveChain(e)) {
              return false;
            }
            if (
              parsed.data.status !== 'all' &&
              parsed.data.status !== 'unreachable_chain' &&
              resolveHostApiLifecycleStatus(e) !== parsed.data.status
            ) {
              return false;
            }
            if (!q) return true;
            const hay = [
              e.id,
              e.domain,
              ...(e.ios?.declarations.map((d) => `${d.file} ${d.symbol}`) ?? []),
              ...(e.android?.declarations.map((d) => `${d.file} ${d.symbol}`) ?? []),
            ]
              .join(' ')
              .toLowerCase();
            return hay.includes(q);
          })
          .slice(0, parsed.data.limit)
          .map((e) => ({
            id: e.id,
            domain: e.domain,
            lifecycleStatus: resolveHostApiLifecycleStatus(e),
            ios: e.ios
              ? {
                  status: e.ios.detectedStatus,
                  callerCount: e.ios.callerCount,
                  reachability: e.ios.reachability ?? null,
                  declarations: e.ios.declarations.map((d) => `${d.file}:${d.line}#${d.symbol}`),
                }
              : null,
            android: e.android
              ? {
                  status: e.android.detectedStatus,
                  callerCount: e.android.callerCount,
                  reachability: e.android.reachability ?? null,
                  declarations: e.android.declarations.map((d) => `${d.file}:${d.line}#${d.symbol}`),
                }
              : null,
          }));

        return {
          ok: true,
          data: {
            branchId,
            totalInRegistry: reg.entries.length,
            count: matches.length,
            entries: matches,
            ...(parsed.data.includeDeadScreens
              ? { deadScreens: (reg.deadScreens ?? []).slice(0, parsed.data.limit) }
              : {}),
          },
        };
      }

      case 'lookup_realtime_events': {
        const parsed = LookupRealtimeArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const branchId = resolveBranchId(rootDir, parsed.data.branchId);
        const reg = loadRealtimeEventsRegistryForBranch(rootDir, branchId);
        if (!reg) {
          return {
            ok: false,
            error: `Chưa có snapshot realtime-events.json cho nhánh "${branchId}".`,
          };
        }
        const q = parsed.data.query?.toLowerCase() ?? '';
        const entries = reg.entries
          .filter((e) => {
            if (parsed.data.kind !== 'all' && e.kind !== parsed.data.kind) return false;
            if (parsed.data.parity !== 'all' && e.parityStatus !== parsed.data.parity) return false;
            if (!q) return true;
            return [e.name, e.kind, ...(e.ios?.rawNames ?? []), ...(e.android?.rawNames ?? [])]
              .join(' ')
              .toLowerCase()
              .includes(q);
          })
          .slice(0, parsed.data.limit);

        return {
          ok: true,
          data: {
            branchId,
            stats: computeRealtimeEventStats(reg.entries),
            count: entries.length,
            entries,
          },
        };
      }

      case 'impact_by_files': {
        const parsed = ImpactByFilesArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const branchId = resolveBranchId(rootDir, parsed.data.branchId);
        const ds = loadMergedDatasetForBranch(rootDir, branchId);
        const hostApiRegistry = loadHostApiRegistryForBranch(rootDir, branchId);
        const index = buildImpactIndex(
          ds,
          MINI_APP_CATALOG,
          CORE_BRIDGE_SPECS,
          MINI_APP_PERMISSION_PROFILES,
          BRIDGE_PARITY_ALERTS,
        );
        const changedFiles = parseChangedFileList(parsed.data.files.join('\n'));
        const report = analyzePrImpact(index, changedFiles, ds, { hostApiRegistry });

        return {
          ok: true,
          data: {
            branchId,
            matchedFiles: report.matchedFiles,
            unmatchedFiles: report.unmatchedFiles,
            affectedNodes: report.affectedNodes.map((n) => ({
              id: n.node.id,
              label: n.nodeLabel,
              branch: n.branchLabel,
              matchedFiles: n.matchedFiles,
              parityVerdict: n.parityVerdict ?? null,
            })),
            affectedHostApis: report.affectedHostApis.map((a) => ({
              id: a.entry.id,
              lifecycleStatus: a.lifecycleStatus,
              platforms: a.platforms,
              matchKinds: a.matchKinds,
              matchedFiles: a.matchedFiles,
            })),
            affectedScenarios: report.affectedScenarios.map((s) => ({
              id: s.scenario.id,
              name: s.scenario.name,
              estimatedQaCaseCount: s.estimatedQaCaseCount,
            })),
            affectedMiniApps: report.affectedMiniApps.map((m) => ({ id: m.id, nameVi: m.nameVi })),
            parityAlerts: report.parityAlerts.map((p) => ({ id: p.id, title: p.title })),
            ...(parsed.data.includeQaChecklist
              ? {
                  scopedQaChecklistMarkdown: exportScopedQaChecklistMarkdown(report, ds, {
                    branchLabel: branchId,
                  }),
                }
              : {}),
          },
        };
      }

      case 'get_miniapp_contract': {
        const parsed = MiniAppContractArgsSchema.safeParse(argsObj);
        if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid args' };
        const reg = loadMiniAppRegistry(rootDir);
        if (!reg) return { ok: false, error: 'Không tìm thấy data/miniapps.json.' };
        const q = parsed.data.query?.toLowerCase() ?? '';
        const apps = reg.apps.filter((a) => {
          if (parsed.data.appId && a.id !== parsed.data.appId) return false;
          if (!q) return true;
          return [a.id, a.nameVi, a.nameEn, a.category, a.repoName ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q);
        });
        return {
          ok: true,
          data: {
            updatedAt: reg.updatedAt,
            targetSdkVersions: reg.targetSdkVersions,
            count: apps.length,
            apps,
          },
        };
      }

      default:
        return { ok: false, error: `Không tìm thấy tool "${toolName}".` };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function handleMcpJsonRpcRequest(rootDir: string, message: unknown): unknown | null {
  if (!message || typeof message !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC request' },
    };
  }

  const req = message as {
    jsonrpc?: unknown;
    id?: string | number | null;
    method?: unknown;
    params?: Record<string, unknown>;
  };

  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 envelope' },
    };
  }

  // Notifications have no response
  if (req.method === 'notifications/initialized' || req.id === undefined) {
    return null;
  }

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: req.id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'vbot-flow-explorer',
          version: '1.0.0',
        },
      },
    };
  }

  if (req.method === 'ping') {
    return { jsonrpc: '2.0', id: req.id, result: {} };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: req.id,
      result: { tools: MCP_TOOL_DEFINITIONS },
    };
  }

  if (req.method === 'tools/call') {
    const toolName = typeof req.params?.name === 'string' ? req.params.name : '';
    const toolArgs = req.params?.arguments;
    const outcome = executeMcpTool(rootDir, toolName, toolArgs);
    if (!outcome.ok) {
      return {
        jsonrpc: '2.0',
        id: req.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: outcome.error }],
        },
      };
    }
    return {
      jsonrpc: '2.0',
      id: req.id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(outcome.data, null, 2) }],
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id: req.id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}
