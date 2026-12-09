// src/core/sdkVersionDiff.ts
import type {
  SdkFlowCategory,
  SdkFlowSnapshotEntry,
  SdkMergeDecision,
  SdkPackage,
  SdkVersionSnapshot,
} from '../data/sdkSchema';
import {
  SDK_FLOW_CATEGORY_LABELS,
  SDK_MERGE_RISK_LABELS,
  SDK_MERGE_STATUS_LABELS,
  SDK_MERGE_STRATEGY_LABELS,
  SDK_SNAPSHOT_FLOW_STATUS_LABELS,
} from './sdkEngine';

export type SdkFlowDiffKind = 'added' | 'changed' | 'removed' | 'unchanged';

export interface SdkFlowDiffItem {
  flowId: string;
  flowTitle: string;
  category?: SdkFlowCategory;
  change: SdkFlowDiffKind;
  baseSpec: SdkFlowSnapshotEntry | null;
  targetSpec: SdkFlowSnapshotEntry | null;
  statusChanged: boolean;
  mechanismChanged: boolean;
  stepsChanged: boolean;
  addedMethods: string[];
  removedMethods: string[];
  addedGuards: string[];
  removedGuards: string[];
  resolvedLimitations: string[];
  newLimitations: string[];
}

export interface SdkSnapshotDiffReport {
  sdkId: string;
  sdkName: string;
  base: SdkVersionSnapshot;
  target: SdkVersionSnapshot;
  engineChanged: boolean;
  counts: {
    added: number;
    changed: number;
    removed: number;
    unchanged: number;
    total: number;
  };
  items: SdkFlowDiffItem[];
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function diffStringList(baseList: readonly string[], targetList: readonly string[]): {
  added: string[];
  removed: string[];
} {
  const baseSet = new Set(baseList);
  const targetSet = new Set(targetList);
  return {
    added: targetList.filter((item) => !baseSet.has(item)),
    removed: baseList.filter((item) => !targetSet.has(item)),
  };
}

function isSpecActive(spec: SdkFlowSnapshotEntry | null): boolean {
  return Boolean(spec && (spec.status === 'supported' || spec.status === 'partial'));
}

export function resolveDefaultSnapshotPair(
  sdk: SdkPackage,
): { baseId: string; targetId: string } | null {
  const snaps = sdk.versionSnapshots;
  if (snaps.length < 2) return null;

  const target =
    snaps.find((s) => s.era === 'current') ?? snaps[snaps.length - 1];
  const base =
    snaps.find((s) => s.id !== target.id && s.era === 'previous') ??
    snaps.find((s) => s.id !== target.id && s.era === 'legacy') ??
    snaps.find((s) => s.id !== target.id);

  if (!base) return null;
  return { baseId: base.id, targetId: target.id };
}

export function compareSdkSnapshots(
  sdk: SdkPackage,
  baseSnapshotId: string,
  targetSnapshotId: string,
): SdkSnapshotDiffReport | null {
  const base = sdk.versionSnapshots.find((s) => s.id === baseSnapshotId);
  const target = sdk.versionSnapshots.find((s) => s.id === targetSnapshotId);
  if (!base || !target) return null;

  const flowMap = new Map(sdk.flows.map((f) => [f.id, f]));
  const orderedIds: string[] = [];
  const seen = new Set<string>();

  for (const flow of sdk.flows) {
    if (!seen.has(flow.id)) {
      seen.add(flow.id);
      orderedIds.push(flow.id);
    }
  }
  for (const id of Object.keys(base.flowSpecs)) {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  }
  for (const id of Object.keys(target.flowSpecs)) {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  }

  const items: SdkFlowDiffItem[] = [];
  const counts = { added: 0, changed: 0, removed: 0, unchanged: 0, total: 0 };

  for (const flowId of orderedIds) {
    const flowMeta = flowMap.get(flowId);
    const baseSpec = base.flowSpecs[flowId] ?? null;
    const targetSpec = target.flowSpecs[flowId] ?? null;
    if (!baseSpec && !targetSpec) continue;

    const baseActive = isSpecActive(baseSpec);
    const targetActive = isSpecActive(targetSpec);

    const statusChanged = baseSpec?.status !== targetSpec?.status;
    const mechanismChanged = (baseSpec?.mechanism ?? '') !== (targetSpec?.mechanism ?? '');
    const stepsChanged = !arraysEqual(baseSpec?.steps ?? [], targetSpec?.steps ?? []);

    const methodDiff = diffStringList(baseSpec?.methods ?? [], targetSpec?.methods ?? []);
    const guardDiff = diffStringList(baseSpec?.guards ?? [], targetSpec?.guards ?? []);
    const limitDiff = diffStringList(baseSpec?.limitations ?? [], targetSpec?.limitations ?? []);

    let change: SdkFlowDiffKind;
    if (!baseActive && targetActive) {
      change = 'added';
      counts.added += 1;
    } else if (baseActive && !targetActive) {
      change = 'removed';
      counts.removed += 1;
    } else if (
      statusChanged ||
      mechanismChanged ||
      stepsChanged ||
      methodDiff.added.length > 0 ||
      methodDiff.removed.length > 0 ||
      guardDiff.added.length > 0 ||
      guardDiff.removed.length > 0 ||
      limitDiff.added.length > 0 ||
      limitDiff.removed.length > 0
    ) {
      change = 'changed';
      counts.changed += 1;
    } else {
      change = 'unchanged';
      counts.unchanged += 1;
    }

    counts.total += 1;

    items.push({
      flowId,
      flowTitle: flowMeta?.title ?? flowId,
      category: flowMeta?.category,
      change,
      baseSpec,
      targetSpec,
      statusChanged,
      mechanismChanged,
      stepsChanged,
      addedMethods: methodDiff.added,
      removedMethods: methodDiff.removed,
      addedGuards: guardDiff.added,
      removedGuards: guardDiff.removed,
      resolvedLimitations: limitDiff.removed,
      newLimitations: limitDiff.added,
    });
  }

  return {
    sdkId: sdk.id,
    sdkName: sdk.name,
    base,
    target,
    engineChanged: base.engine !== target.engine,
    counts,
    items,
  };
}

const DIFF_KIND_LABELS: Record<SdkFlowDiffKind, string> = {
  added: 'Thêm mới',
  changed: 'Thay đổi logic',
  removed: 'Gỡ bỏ',
  unchanged: 'Không đổi',
};

export function exportSdkDiffMarkdown(
  sdk: SdkPackage,
  report: SdkSnapshotDiffReport,
): string {
  const lines: string[] = [];
  lines.push(`# So sánh phiên bản SDK: ${sdk.name}`);
  lines.push('');
  lines.push(`- **Bản trước (Base):** ${report.base.label} (\`${report.base.version}\` · ${report.base.engine})`);
  lines.push(`- **Bản mới (Target):** ${report.target.label} (\`${report.target.version}\` · ${report.target.engine})`);
  lines.push(
    `- **Tổng hợp:** ${report.counts.added} thêm mới · ${report.counts.changed} thay đổi logic · ${report.counts.removed} gỡ bỏ · ${report.counts.unchanged} không đổi`,
  );
  lines.push('');

  lines.push('## 1. Bảng tổng hợp theo luồng');
  lines.push('');
  lines.push('| Luồng | Nhóm | Trạng thái diff | Bản trước | Bản mới | Guard mới | Đã khắc phục |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const item of report.items) {
    const cat = item.category ? SDK_FLOW_CATEGORY_LABELS[item.category] : '-';
    const baseSt = item.baseSpec ? SDK_SNAPSHOT_FLOW_STATUS_LABELS[item.baseSpec.status] : 'Chưa có';
    const targetSt = item.targetSpec ? SDK_SNAPSHOT_FLOW_STATUS_LABELS[item.targetSpec.status] : 'Chưa có';
    lines.push(
      `| ${item.flowTitle} | ${cat} | **${DIFF_KIND_LABELS[item.change]}** | ${baseSt} | ${targetSt} | ${item.addedGuards.join(', ') || '-'} | ${item.resolvedLimitations.join('; ') || '-'} |`,
    );
  }
  lines.push('');

  lines.push('## 2. Chi tiết thay đổi từng luồng');
  lines.push('');
  for (const item of report.items) {
    if (item.change === 'unchanged') continue;
    lines.push(`### ${item.flowTitle} (${DIFF_KIND_LABELS[item.change]})`);
    lines.push('');
    lines.push(`- **Bản trước (${report.base.version}):** ${item.baseSpec?.mechanism ?? '_Không có_'}`);
    if (item.baseSpec?.limitations.length) {
      lines.push(`  - Hạn chế trước đây: ${item.baseSpec.limitations.join('; ')}`);
    }
    lines.push(`- **Bản mới (${report.target.version}):** ${item.targetSpec?.mechanism ?? '_Đã gỡ_'}`);
    if (item.addedGuards.length) {
      lines.push(`  - Guard mới: ${item.addedGuards.map((g) => `\`${g}\``).join(', ')}`);
    }
    if (item.addedMethods.length) {
      lines.push(`  - Hàm/API mới: ${item.addedMethods.map((m) => `\`${m}\``).join(', ')}`);
    }
    if (item.resolvedLimitations.length) {
      lines.push(`  - Đã khắc phục: ${item.resolvedLimitations.join('; ')}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export interface SdkMergePlanSummary {
  total: number;
  keepBase: number;
  takeTarget: number;
  hybrid: number;
  drop: number;
  undecided: number;
  done: number;
  highRisk: number;
}

export function computeMergePlanSummary(
  items: readonly SdkFlowDiffItem[],
  decisions: readonly SdkMergeDecision[],
): SdkMergePlanSummary {
  const decisionMap = new Map(decisions.map((d) => [d.flowId, d]));
  const summary: SdkMergePlanSummary = {
    total: items.length,
    keepBase: 0,
    takeTarget: 0,
    hybrid: 0,
    drop: 0,
    undecided: 0,
    done: 0,
    highRisk: 0,
  };

  for (const item of items) {
    const dec = decisionMap.get(item.flowId);
    if (!dec || dec.strategy === 'undecided') {
      summary.undecided += 1;
    } else if (dec.strategy === 'keep_base') {
      summary.keepBase += 1;
    } else if (dec.strategy === 'take_target') {
      summary.takeTarget += 1;
    } else if (dec.strategy === 'hybrid') {
      summary.hybrid += 1;
    } else if (dec.strategy === 'drop') {
      summary.drop += 1;
    }

    if (dec?.status === 'done') {
      summary.done += 1;
    }
    if (dec?.risk === 'high') {
      summary.highRisk += 1;
    }
  }

  return summary;
}

export function exportSdkMergeBlueprintMarkdown(
  sdk: SdkPackage,
  report: SdkSnapshotDiffReport,
  decisions: readonly SdkMergeDecision[],
): string {
  const decisionMap = new Map(decisions.map((d) => [d.flowId, d]));
  const summary = computeMergePlanSummary(report.items, decisions);
  const lines: string[] = [];

  lines.push(`# Đặc tả Kế hoạch Gộp SDK: ${sdk.name}`);
  lines.push('');
  lines.push(`- **Package:** \`${sdk.packageName}\``);
  lines.push(`- **Bản cũ (Base):** ${report.base.label} (\`${report.base.version}\` · ${report.base.engine})`);
  lines.push(`- **Bản mới (Target):** ${report.target.label} (\`${report.target.version}\` · ${report.target.engine})`);
  lines.push(
    `- **Tiến độ chốt:** ${summary.total - summary.undecided}/${summary.total} luồng (${summary.keepBase} giữ bản cũ · ${summary.takeTarget} lấy bản mới · ${summary.hybrid} gộp cả hai · ${summary.drop} bỏ · ${summary.highRisk} rủi ro cao)`,
  );
  lines.push('');

  lines.push('## 1. Bảng Quyết định Gộp theo Luồng');
  lines.push('');
  lines.push('| Luồng | Nhóm | Phương án gộp | Rủi ro | Trạng thái | Tóm tắt lý do |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const item of report.items) {
    const dec = decisionMap.get(item.flowId);
    const cat = item.category ? SDK_FLOW_CATEGORY_LABELS[item.category] : '-';
    const strategy = dec ? SDK_MERGE_STRATEGY_LABELS[dec.strategy] : SDK_MERGE_STRATEGY_LABELS.undecided;
    const risk = dec ? SDK_MERGE_RISK_LABELS[dec.risk] : '-';
    const status = dec ? SDK_MERGE_STATUS_LABELS[dec.status] : '-';
    const rationale = dec?.rationale.replace(/\|/g, '\\|') ?? '_Chưa ghi chú_';
    lines.push(`| ${item.flowTitle} | ${cat} | **${strategy}** | ${risk} | ${status} | ${rationale} |`);
  }
  lines.push('');

  lines.push('## 2. Đặc tả Thực thi Chi tiết cho Team SDK');
  lines.push('');
  for (const item of report.items) {
    const dec = decisionMap.get(item.flowId);
    const strategy = dec ? SDK_MERGE_STRATEGY_LABELS[dec.strategy] : SDK_MERGE_STRATEGY_LABELS.undecided;
    lines.push(`### ${item.flowTitle} (\`${item.flowId}\`) — ${strategy}`);
    lines.push('');
    lines.push(`- **Từ ${report.base.version}:** ${item.baseSpec?.mechanism ?? '_Không có_'}`);
    lines.push(`- **Từ ${report.target.version}:** ${item.targetSpec?.mechanism ?? '_Không có_'}`);
    if (dec) {
      lines.push(
        `- **Quyết định:** ${strategy} · Rủi ro: **${SDK_MERGE_RISK_LABELS[dec.risk]}** · Trạng thái: ${SDK_MERGE_STATUS_LABELS[dec.status]}${dec.owner ? ` · Phụ trách: ${dec.owner}` : ''}`,
      );
      lines.push(`- **Lý do & Kiến trúc gộp:** ${dec.rationale}`);
      if (dec.actionItems.length > 0) {
        lines.push('- **Checklist kỹ thuật:**');
        for (const act of dec.actionItems) {
          lines.push(`  - [ ] ${act}`);
        }
      }
    } else {
      lines.push('- **Quyết định:** _Chưa chốt_');
    }
    const refs = new Set([
      ...(item.baseSpec?.codeRefs ?? []),
      ...(item.targetSpec?.codeRefs ?? []),
    ]);
    if (refs.size > 0) {
      lines.push(`- **Code Refs:** ${[...refs].map((r) => `\`${r}\``).join(', ')}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
