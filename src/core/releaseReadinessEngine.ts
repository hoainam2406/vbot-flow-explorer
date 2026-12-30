// src/core/releaseReadinessEngine.ts
import { auditMediaCoverage } from './auditSyncEngine.ts';
import { buildFlatManageableNodes } from './bulkNodeManager.ts';
import { computeCodebaseCoverage } from './codebaseNavigatorEngine.ts';
import { computeHostApiStats, type HostApiCleanupDiffReport } from './hostApiEngine.ts';
import { extractParityReport } from './parityAnalyzer.ts';
import type { CodebaseRegistryFile } from '../data/codebaseSchema.ts';
import type { HostApiRegistryFile } from '../data/hostApiSchema.ts';
import type { MiniAppRegistryFile } from '../data/miniAppRegistrySchema.ts';
import type { MergedFlowDataset } from '../data/schema.ts';

export type ReleaseCheckSeverity = 'pass' | 'warn' | 'fail';
export type ReleaseCheckCategory = 'parity' | 'host_api' | 'codebase' | 'miniapp' | 'media' | 'flow';
export type ReleaseOverallStatus = 'ready' | 'caution' | 'blocked';

export interface ReleaseCheckItem {
  id: string;
  category: ReleaseCheckCategory;
  title: string;
  severity: ReleaseCheckSeverity;
  metric: string;
  detail: string;
  actionHint?: string;
}

export interface ReleaseReadinessReport {
  branchId: string;
  generatedAt: string;
  overallStatus: ReleaseOverallStatus;
  score: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  checks: ReleaseCheckItem[];
}

export interface ReleaseReadinessInput {
  branchId: string;
  dataset: MergedFlowDataset;
  hostApiRegistry?: HostApiRegistryFile | null;
  hostApiWorkingTreeDiff?: HostApiCleanupDiffReport | null;
  codebaseRegistry?: CodebaseRegistryFile | null;
  miniAppRegistry?: MiniAppRegistryFile | null;
  existingMediaPaths?: readonly string[];
  missingCodeRefCount?: number;
  referenceDate?: string;
  generatedAt?: string;
}

function escapeMdCell(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

export function evaluateReleaseReadiness(input: ReleaseReadinessInput): ReleaseReadinessReport {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const checks: ReleaseCheckItem[] = [];

  // 1. Parity iOS <-> Android
  const parity = extractParityReport(input.dataset);
  const actionNeeded = parity.byVerdict.action_needed;
  const iosFix = parity.items.filter(
    (i) => i.assessment.verdict === 'action_needed' && i.assessment.fixTarget === 'ios',
  ).length;
  const androidFix = parity.items.filter(
    (i) => i.assessment.verdict === 'action_needed' && i.assessment.fixTarget === 'android',
  ).length;
  const bothFix = parity.items.filter(
    (i) => i.assessment.verdict === 'action_needed' && i.assessment.fixTarget === 'both',
  ).length;
  checks.push({
    id: 'parity',
    category: 'parity',
    title: 'Parity iOS ↔ Android',
    severity: actionNeeded === 0 ? 'pass' : 'warn',
    metric: actionNeeded === 0 ? '0 nên sửa' : `${actionNeeded} nên sửa`,
    detail:
      actionNeeded === 0
        ? `Không còn chênh lệch bắt buộc (logic_diff: ${parity.byVerdict.logic_diff}).`
        : `iOS: ${iosFix}, Android: ${androidFix}, Cả 2: ${bothFix} · logic_diff: ${parity.byVerdict.logic_diff}.`,
    ...(actionNeeded > 0 ? { actionHint: 'Mở Chênh lệch (Parity Matrix) để rà soát trước release.' } : {}),
  });

  // 2. Host API Lifecycle & Working-Tree Safety
  const wtDiff = input.hostApiWorkingTreeDiff;
  if (wtDiff && wtDiff.removedActive.length > 0) {
    checks.push({
      id: 'host_api',
      category: 'host_api',
      title: 'Host API Lifecycle',
      severity: 'fail',
      metric: `${wtDiff.removedActive.length} Active bị xóa`,
      detail: `${wtDiff.removedActive.length} API đang dùng (Active) bị xóa hoặc mất caller trong working tree.`,
      actionHint: 'Chạy pnpm run sync:host-apis --diff-working-tree và kiểm tra lại từng endpoint.',
    });
  } else if (!input.hostApiRegistry) {
    checks.push({
      id: 'host_api',
      category: 'host_api',
      title: 'Host API Lifecycle',
      severity: 'warn',
      metric: 'Thiếu snapshot',
      detail: `Chưa có snapshot Host API cho nhánh ${input.branchId}.`,
      actionHint: `Chạy pnpm run sync:host-apis --branch ${input.branchId} --write.`,
    });
  } else {
    const apiStats = computeHostApiStats(input.hostApiRegistry.entries);
    const deadCount = apiStats.byStatus.unused + apiStats.byStatus.commented_out;
    const deadScreensCount = input.hostApiRegistry.deadScreens?.length ?? 0;
    const isClean = deadCount === 0 && apiStats.unreachableChainCount === 0;
    checks.push({
      id: 'host_api',
      category: 'host_api',
      title: 'Host API Lifecycle',
      severity: isClean ? 'pass' : 'warn',
      metric: isClean ? `${apiStats.total} sạch` : `${deadCount} API thừa`,
      detail: `${apiStats.byStatus.active} active · ${deadCount} thừa · ${apiStats.unreachableChainCount} nghi màn hình ẩn · ${deadScreensCount} màn chết.`,
      ...(!isClean ? { actionHint: 'Mở Dev Tools → API Atlas → Host API Lifecycle để lên lịch dọn.' } : {}),
    });
  }

  // 3. Codebase Registry & Broken codeRefs
  const missingRefs = input.missingCodeRefCount ?? 0;
  if (missingRefs > 0) {
    checks.push({
      id: 'codebase',
      category: 'codebase',
      title: 'Codebase & codeRefs',
      severity: 'fail',
      metric: `${missingRefs} ref gãy`,
      detail: `Phát hiện ${missingRefs} đường dẫn codeRefs không còn tồn tại trên repo local.`,
      actionHint: 'Chạy pnpm run audit:sync để xem và cập nhật các đường dẫn bị đổi/xóa.',
    });
  } else if (input.codebaseRegistry) {
    const cov = computeCodebaseCoverage(input.codebaseRegistry, input.dataset);
    const pass = cov.flowCodeRefTotal === 0 || cov.coveragePercent >= 90;
    checks.push({
      id: 'codebase',
      category: 'codebase',
      title: 'Codebase & codeRefs',
      severity: pass ? 'pass' : 'warn',
      metric: `${cov.coveragePercent}% phủ`,
      detail: `Đã phân loại ${cov.flowClassifiedCount}/${cov.flowCodeRefTotal} codeRefs trong sơ đồ luồng.`,
      ...(!pass ? { actionHint: 'Mở Codebase Navigator để phân loại các file còn thiếu.' } : {}),
    });
  } else {
    checks.push({
      id: 'codebase',
      category: 'codebase',
      title: 'Codebase & codeRefs',
      severity: 'warn',
      metric: 'Thiếu registry',
      detail: 'Chưa có Codebase Registry cho nhánh hiện tại.',
      actionHint: 'Mở Codebase Navigator hoặc chạy audit:codebase.',
    });
  }

  // 4. Mini App Registry Alignment
  if (!input.miniAppRegistry) {
    checks.push({
      id: 'miniapp',
      category: 'miniapp',
      title: 'Mini App Registry',
      severity: 'warn',
      metric: 'Thiếu registry',
      detail: 'Chưa tải được data/miniapps.json để kiểm tra chữ ký & vòng đời Mini App.',
    });
  } else {
    const apps = input.miniAppRegistry.apps;
    const deprecatedMissingNote = apps.filter(
      (a) => a.lifecycle === 'deprecated' && !a.parityNote?.trim(),
    ).length;
    const unsignedActive = apps.filter(
      (a) => (a.lifecycle === 'active' || a.lifecycle === 'beta') && a.signatureStatus !== 'signed',
    ).length;

    if (deprecatedMissingNote > 0) {
      checks.push({
        id: 'miniapp',
        category: 'miniapp',
        title: 'Mini App Registry',
        severity: 'fail',
        metric: `${deprecatedMissingNote} deprecated thiếu note`,
        detail: `${deprecatedMissingNote} Mini App deprecated chưa ghi chú phương án thay thế (parityNote).`,
        actionHint: 'Cập nhật parityNote trong Mini App Studio trước khi phát hành.',
      });
    } else if (unsignedActive > 0) {
      checks.push({
        id: 'miniapp',
        category: 'miniapp',
        title: 'Mini App Registry',
        severity: 'warn',
        metric: `${unsignedActive} chưa ký`,
        detail: `${unsignedActive}/${apps.length} Mini App active/beta chưa đánh dấu signed (target SDK ${input.miniAppRegistry.targetSdkVersions.webSdk} / UI ${input.miniAppRegistry.targetSdkVersions.uiKit}).`,
        actionHint: 'Kiểm tra trạng thái chữ ký (signatureStatus) trong Mini App Studio.',
      });
    } else {
      checks.push({
        id: 'miniapp',
        category: 'miniapp',
        title: 'Mini App Registry',
        severity: 'pass',
        metric: `${apps.length} hợp lệ`,
        detail: `Target Web SDK ${input.miniAppRegistry.targetSdkVersions.webSdk} / UI ${input.miniAppRegistry.targetSdkVersions.uiKit} · tất cả đã signed.`,
      });
    }
  }

  // 5. Flow Hygiene (WIP / Stale / Needs Review)
  const flatNodes = buildFlatManageableNodes(input.dataset, {
    referenceDate: input.referenceDate,
  });
  let wipCount = 0;
  let staleCount = 0;
  let needsReviewCount = 0;
  for (const row of flatNodes) {
    if (row.status === 'wip') wipCount += 1;
    if (row.isStale) staleCount += 1;
    if (row.status === 'needs_review') needsReviewCount += 1;
  }
  const flowIssues = wipCount + staleCount + needsReviewCount;
  checks.push({
    id: 'flow',
    category: 'flow',
    title: 'Vệ sinh Sơ đồ luồng',
    severity: flowIssues === 0 ? 'pass' : 'warn',
    metric: flowIssues === 0 ? `${flatNodes.length} sạch` : `${flowIssues} cần rà`,
    detail:
      flowIssues === 0
        ? `Toàn bộ ${flatNodes.length} node ở trạng thái ổn định và còn mới.`
        : `WIP: ${wipCount} · Needs review: ${needsReviewCount} · Quá hạn kiểm (stale): ${staleCount}.`,
    ...(flowIssues > 0 ? { actionHint: 'Mở Dev Tools → Quản lý Node để cập nhật trạng thái/ngày kiểm.' } : {}),
  });

  // 6. Media Coverage
  const media = auditMediaCoverage(
    input.dataset,
    input.existingMediaPaths ?? input.dataset.existingMediaPaths ?? [],
  );
  checks.push({
    id: 'media',
    category: 'media',
    title: 'Media / Ảnh minh họa',
    severity: media.missing === 0 ? 'pass' : 'warn',
    metric: media.missing === 0 ? `${media.present}/${media.total} đủ` : `${media.missing} thiếu`,
    detail:
      media.total === 0
        ? 'Chưa khai báo media bắt buộc trong sơ đồ.'
        : `Có ${media.present}/${media.total} file media hợp lệ (${media.missing} thiếu).`,
    ...(media.missing > 0 ? { actionHint: 'Kiểm tra thư mục media hoặc cấu hình CDN media.' } : {}),
  });

  const passCount = checks.filter((c) => c.severity === 'pass').length;
  const warnCount = checks.filter((c) => c.severity === 'warn').length;
  const failCount = checks.filter((c) => c.severity === 'fail').length;
  const score = Math.max(0, Math.min(100, 100 - failCount * 20 - warnCount * 8));
  const overallStatus: ReleaseOverallStatus =
    failCount > 0 ? 'blocked' : warnCount > 0 ? 'caution' : 'ready';

  return {
    branchId: input.branchId,
    generatedAt,
    overallStatus,
    score,
    passCount,
    warnCount,
    failCount,
    checks,
  };
}

const SEVERITY_ICON: Record<ReleaseCheckSeverity, string> = {
  pass: '✅ PASS',
  warn: '⚠️ WARN',
  fail: '❌ FAIL',
};

export function exportReleaseReadinessMarkdown(report: ReleaseReadinessReport): string {
  const lines: string[] = [
    `# Release Readiness Scorecard — ${escapeMdCell(report.branchId)}`,
    '',
    `- **Trạng thái tổng:** \`${report.overallStatus}\``,
    `- **Điểm sẵn sàng:** **${report.score}/100** (${report.passCount} Pass · ${report.warnCount} Warn · ${report.failCount} Fail)`,
    `- **Thời điểm kiểm tra:** ${escapeMdCell(report.generatedAt)}`,
    '',
    '| Hạng mục | Trạng thái | Chỉ số | Chi tiết |',
    '| --- | --- | --- | --- |',
  ];

  for (const c of report.checks) {
    lines.push(
      `| ${escapeMdCell(c.title)} | ${SEVERITY_ICON[c.severity]} | ${escapeMdCell(c.metric)} | ${escapeMdCell(c.detail)} |`,
    );
  }

  const actions = report.checks.filter((c) => c.actionHint);
  if (actions.length > 0) {
    lines.push('');
    lines.push('## Hành động đề xuất trước release');
    for (const c of actions) {
      lines.push(`- [ ] **${escapeMdCell(c.title)}:** ${escapeMdCell(c.actionHint ?? '')}`);
    }
  }

  return lines.join('\n');
}
