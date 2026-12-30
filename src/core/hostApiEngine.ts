// src/core/hostApiEngine.ts
import {
  buildHostApiCanonicalKey,
  type HostApiActiveDetectedStatus,
  type HostApiCleanupStage,
  type HostApiDeadScreenItem,
  type HostApiDeadScreenKind,
  type HostApiDomain,
  type HostApiEntry,
  type HostApiLifecycleStatus,
  type HostApiRegistryFile,
  type HostApiTriage,
} from '../data/hostApiSchema.ts';
import type { VbotWorkTaskDraft } from './vbotWorkTemplates.ts';

export type HostApiDeleteSafetyTier =
  | 'safe_now'
  | 'single_platform_gap'
  | 'needs_review'
  | 'not_applicable';

export interface HostApiFileGroup {
  key: string;
  platform: 'ios' | 'android';
  file: string;
  entries: HostApiEntry[];
  activeCount: number;
  unusedCount: number;
  commentedCount: number;
  safeNowCount: number;
}

export type HostApiParityFilter =
  'all' | 'both' | 'ios_only' | 'android_only' | 'mismatch' | 'unmapped_flow';

export type HostApiPlatformStatusFilter =
  | 'all'
  | 'ios_active'
  | 'android_active'
  | 'both_active'
  | 'ios_only_active'
  | 'android_only_active'
  | 'ios_unused'
  | 'android_unused'
  | 'ios_commented'
  | 'android_commented';

export interface HostApiFilterState {
  query: string;
  status: 'all' | HostApiLifecycleStatus;
  domain: 'all' | HostApiDomain;
  parity: HostApiParityFilter;
  platformStatus: HostApiPlatformStatusFilter;
  cleanupStage: 'all' | HostApiCleanupStage;
  safety?: 'all' | HostApiDeleteSafetyTier;
  reachability?: 'all' | 'unreachable_chain';
}

export interface HostApiPlatformBreakdown {
  total: number;
  active: number;
  unused: number;
  commented_out: number;
}

export interface HostApiStats {
  total: number;
  byStatus: Record<HostApiLifecycleStatus, number>;
  bySafety: Record<HostApiDeleteSafetyTier, number>;
  byPlatform: {
    ios: HostApiPlatformBreakdown;
    android: HostApiPlatformBreakdown;
    bothActive: number;
    iosOnlyActive: number;
    androidOnlyActive: number;
  };
  unreachableChainCount: number;
  mismatchCount: number;
  unmappedFlowCount: number;
}

export interface HostApiMergeResult {
  registry: HostApiRegistryFile;
  warnings: string[];
  addedIds: string[];
  vanishedIds: string[];
  reappearedIds: string[];
  existingActiveCount: number;
  massVanishRatio: number;
}

export const HOST_API_STATUS_LABELS: Record<HostApiLifecycleStatus, string> = {
  active: 'Đang dùng (Active)',
  unused: 'Không có caller (Unused)',
  commented_out: 'Đã comment chưa xóa',
  keep_exception: 'Ngoại lệ / Giữ lại',
  removed: 'Đã xóa',
};

export const HOST_API_DOMAIN_LABELS: Record<HostApiDomain, string> = {
  auth: 'Auth / User',
  project: 'Project / Member',
  contact: 'Contact',
  campaign: 'Campaign',
  customer: 'Customer / CRM',
  hotline: 'Hotline',
  shop: 'Shop',
  ticket: 'Ticket',
  chat: 'Chat / Message',
  config: 'Config / Package',
  report: 'Report',
  analytics: 'Analytics',
  system: 'System / Logs',
  other: 'Khác',
};

export const HOST_API_CLEANUP_LABELS: Record<HostApiCleanupStage, string> = {
  none: 'Chưa xếp lịch',
  candidate: 'Đề xuất xóa',
  scheduled: 'Đã lên kế hoạch',
  done: 'Hoàn tất',
};

export function resolveHostApiLifecycleStatus(entry: HostApiEntry): HostApiLifecycleStatus {
  if (entry.triage?.overrideStatus === 'removed') {
    return 'removed';
  }
  if (entry.triage?.overrideStatus === 'keep_exception') {
    return 'keep_exception';
  }
  const statuses = [entry.ios?.detectedStatus, entry.android?.detectedStatus].filter(
    (s): s is NonNullable<typeof s> => Boolean(s),
  );
  if (statuses.length === 0) {
    return 'removed';
  }
  if (statuses.includes('active')) {
    return 'active';
  }
  if (statuses.includes('unused')) {
    return 'unused';
  }
  return 'commented_out';
}

export function inferHostApiDomain(apiPath: string, serviceName = ''): HostApiDomain {
  const hay = `${apiPath} ${serviceName}`.toLowerCase();
  if (
    hay.includes('/module-analytics/') ||
    hay.includes('analytics') ||
    hay.includes('client-info')
  ) {
    return 'analytics';
  }
  if (hay.includes('/module-ticket/') || hay.includes('/ticket/') || hay.includes('ticketapi')) {
    return 'ticket';
  }
  if (
    hay.includes('/module-crm/') ||
    hay.includes('/customer/') ||
    hay.includes('minicrm') ||
    hay.includes('customerapi')
  ) {
    return 'customer';
  }
  if (hay.includes('/campaign') || hay.includes('campaignapi')) return 'campaign';
  if (hay.includes('/hotline') || hay.includes('hotlineapi')) return 'hotline';
  if (hay.includes('/shop') || hay.includes('shopapi')) return 'shop';
  if (hay.includes('/historymessage') || hay.includes('/message/') || hay.includes('chatapi')) {
    return 'chat';
  }
  if (hay.includes('/contact') || hay.includes('contactv2') || hay.includes('contactapi')) {
    return 'contact';
  }
  if (hay.includes('/report') || hay.includes('reportapi')) return 'report';
  if (hay.includes('/project') || hay.includes('projectapi')) return 'project';
  if (
    hay.includes('/two-factor') ||
    hay.includes('/user/') ||
    hay.includes('/auth') ||
    hay.includes('authapi')
  ) {
    return 'auth';
  }
  if (hay.includes('/config/') || hay.includes('/package') || hay.includes('configapi')) {
    return 'config';
  }
  if (
    hay.includes('/extend/') ||
    hay.includes('/system') ||
    hay.includes('/historycall') ||
    hay.includes('addlogs')
  ) {
    return 'system';
  }
  return 'other';
}

export function hasPlatformStatusMismatch(entry: HostApiEntry): boolean {
  const hasIos = Boolean(entry.ios);
  const hasAndroid = Boolean(entry.android);
  if (hasIos !== hasAndroid) return true;
  if (!entry.ios || !entry.android) return false;
  return entry.ios.detectedStatus !== entry.android.detectedStatus;
}

export const HOST_API_SAFETY_LABELS: Record<HostApiDeleteSafetyTier, string> = {
  safe_now: 'An toàn xóa',
  single_platform_gap: 'Lệch 1 HĐH',
  needs_review: 'Cần soi kỹ',
  not_applicable: 'Không áp dụng',
};

export function hasUnreachableActiveChain(entry: HostApiEntry): boolean {
  if (resolveHostApiLifecycleStatus(entry) !== 'active') return false;
  const activePlatforms = [entry.ios, entry.android].filter(
    (p): p is NonNullable<typeof p> => p !== undefined && p.detectedStatus === 'active',
  );
  if (activePlatforms.length === 0) return false;
  return activePlatforms.every((p) => p.reachability === 'unreachable_chain');
}

export function hasAnyUnreachableChain(entry: HostApiEntry): boolean {
  return (
    entry.ios?.reachability === 'unreachable_chain' ||
    entry.android?.reachability === 'unreachable_chain'
  );
}

export function resolveHostApiDeleteSafety(entry: HostApiEntry): HostApiDeleteSafetyTier {
  const lifecycle = resolveHostApiLifecycleStatus(entry);
  if (lifecycle === 'keep_exception' || lifecycle === 'removed') {
    return 'not_applicable';
  }
  const hasCaution = Boolean(
    entry.ios?.ambiguousSymbol ||
      entry.android?.ambiguousSymbol ||
      entry.ios?.isDeadWrapper ||
      entry.android?.isDeadWrapper ||
      hasUnreachableActiveChain(entry),
  );
  if (hasCaution) {
    return 'needs_review';
  }
  if (lifecycle === 'unused' || lifecycle === 'commented_out') {
    return entry.flowNodeIds.length > 0 ? 'needs_review' : 'safe_now';
  }
  const iosStatus = entry.ios?.detectedStatus;
  const androidStatus = entry.android?.detectedStatus;
  const oneActiveOtherDead =
    (iosStatus === 'active' && (androidStatus === 'unused' || androidStatus === 'commented_out')) ||
    (androidStatus === 'active' && (iosStatus === 'unused' || iosStatus === 'commented_out'));
  return oneActiveOtherDead ? 'single_platform_gap' : 'not_applicable';
}

export function computeHostApiStats(entries: readonly HostApiEntry[]): HostApiStats {
  const byStatus: Record<HostApiLifecycleStatus, number> = {
    active: 0,
    unused: 0,
    commented_out: 0,
    keep_exception: 0,
    removed: 0,
  };
  const bySafety: Record<HostApiDeleteSafetyTier, number> = {
    safe_now: 0,
    single_platform_gap: 0,
    needs_review: 0,
    not_applicable: 0,
  };
  const ios: HostApiPlatformBreakdown = { total: 0, active: 0, unused: 0, commented_out: 0 };
  const android: HostApiPlatformBreakdown = { total: 0, active: 0, unused: 0, commented_out: 0 };
  let bothActive = 0;
  let iosOnlyActive = 0;
  let androidOnlyActive = 0;
  let unreachableChainCount = 0;
  let mismatchCount = 0;
  let unmappedFlowCount = 0;

  for (const entry of entries) {
    byStatus[resolveHostApiLifecycleStatus(entry)] += 1;
    bySafety[resolveHostApiDeleteSafety(entry)] += 1;
    if (hasUnreachableActiveChain(entry)) unreachableChainCount += 1;
    if (entry.ios) {
      ios.total += 1;
      ios[entry.ios.detectedStatus] += 1;
    }
    if (entry.android) {
      android.total += 1;
      android[entry.android.detectedStatus] += 1;
    }
    const iosActive = entry.ios?.detectedStatus === 'active';
    const androidActive = entry.android?.detectedStatus === 'active';
    if (iosActive && androidActive) {
      bothActive += 1;
    } else if (iosActive) {
      iosOnlyActive += 1;
    } else if (androidActive) {
      androidOnlyActive += 1;
    }
    if (hasPlatformStatusMismatch(entry)) mismatchCount += 1;
    if (entry.flowNodeIds.length === 0) unmappedFlowCount += 1;
  }

  return {
    total: entries.length,
    byStatus,
    bySafety,
    byPlatform: {
      ios,
      android,
      bothActive,
      iosOnlyActive,
      androidOnlyActive,
    },
    unreachableChainCount,
    mismatchCount,
    unmappedFlowCount,
  };
}

export function filterHostApiEntries(
  entries: readonly HostApiEntry[],
  filter: HostApiFilterState,
): HostApiEntry[] {
  const q = filter.query.trim().toLowerCase();

  return entries.filter((entry) => {
    const lifecycle = resolveHostApiLifecycleStatus(entry);
    if (filter.status !== 'all' && lifecycle !== filter.status) {
      return false;
    }
    if (filter.domain !== 'all' && entry.domain !== filter.domain) {
      return false;
    }
    const stage = entry.triage?.cleanupStage ?? 'none';
    if (filter.cleanupStage !== 'all' && stage !== filter.cleanupStage) {
      return false;
    }
    if (filter.safety && filter.safety !== 'all') {
      if (resolveHostApiDeleteSafety(entry) !== filter.safety) {
        return false;
      }
    }
    if (filter.reachability === 'unreachable_chain' && !hasUnreachableActiveChain(entry)) {
      return false;
    }

    if (filter.parity === 'both' && !(entry.ios && entry.android)) return false;
    if (filter.parity === 'ios_only' && !(entry.ios && !entry.android)) return false;
    if (filter.parity === 'android_only' && !(!entry.ios && entry.android)) return false;
    if (filter.parity === 'mismatch' && !hasPlatformStatusMismatch(entry)) return false;
    if (filter.parity === 'unmapped_flow' && entry.flowNodeIds.length > 0) return false;

    if (filter.platformStatus === 'ios_active' && entry.ios?.detectedStatus !== 'active') {
      return false;
    }
    if (
      filter.platformStatus === 'android_active' &&
      entry.android?.detectedStatus !== 'active'
    ) {
      return false;
    }
    if (
      filter.platformStatus === 'both_active' &&
      !(entry.ios?.detectedStatus === 'active' && entry.android?.detectedStatus === 'active')
    ) {
      return false;
    }
    if (
      filter.platformStatus === 'ios_only_active' &&
      !(entry.ios?.detectedStatus === 'active' && entry.android?.detectedStatus !== 'active')
    ) {
      return false;
    }
    if (
      filter.platformStatus === 'android_only_active' &&
      !(entry.android?.detectedStatus === 'active' && entry.ios?.detectedStatus !== 'active')
    ) {
      return false;
    }
    if (filter.platformStatus === 'ios_unused' && entry.ios?.detectedStatus !== 'unused') {
      return false;
    }
    if (filter.platformStatus === 'android_unused' && entry.android?.detectedStatus !== 'unused') {
      return false;
    }
    if (
      filter.platformStatus === 'ios_commented' &&
      entry.ios?.detectedStatus !== 'commented_out'
    ) {
      return false;
    }
    if (
      filter.platformStatus === 'android_commented' &&
      entry.android?.detectedStatus !== 'commented_out'
    ) {
      return false;
    }

    if (!q) return true;
    const parts: string[] = [
      entry.id,
      entry.method,
      entry.path,
      entry.domain,
      entry.triage?.reason ?? '',
      entry.triage?.notes ?? '',
      entry.triage?.owner ?? '',
      entry.triage?.targetRelease ?? '',
      ...entry.flowNodeIds,
    ];
    for (const p of [entry.ios, entry.android]) {
      if (!p) continue;
      for (const d of p.declarations) {
        parts.push(d.file, d.symbol, d.serviceName);
      }
      for (const c of p.callers) {
        parts.push(c.file, c.snippet);
      }
    }
    return parts.join(' ').toLowerCase().includes(q);
  });
}

function sortHostApiEntries(entries: HostApiEntry[]): HostApiEntry[] {
  return [...entries].sort((a, b) => {
    const dom = a.domain.localeCompare(b.domain);
    if (dom !== 0) return dom;
    const p = a.path.toLowerCase().localeCompare(b.path.toLowerCase());
    if (p !== 0) return p;
    return a.method.localeCompare(b.method);
  });
}

export function mergeHostApiRegistries(
  existing: HostApiRegistryFile | null,
  scanned: HostApiRegistryFile,
  scannedPlatforms: { ios: boolean; android: boolean },
): HostApiMergeResult {
  const scanDate = scanned.scanMeta.scannedAt.slice(0, 10);
  const warnings: string[] = [];
  const addedIds: string[] = [];
  const vanishedIds: string[] = [];
  const reappearedIds: string[] = [];

  const existingMap = new Map<string, HostApiEntry>();
  let existingActiveCount = 0;
  for (const e of existing?.entries ?? []) {
    const key = buildHostApiCanonicalKey(e.method, e.path);
    existingMap.set(key, e);
    const hasScannedPlatform =
      (scannedPlatforms.ios && Boolean(e.ios)) || (scannedPlatforms.android && Boolean(e.android));
    if (hasScannedPlatform) {
      existingActiveCount += 1;
    }
  }

  const mergedMap = new Map<string, HostApiEntry>();

  for (const s of scanned.entries) {
    const key = buildHostApiCanonicalKey(s.method, s.path);
    const prev = existingMap.get(key);
    if (!prev) {
      addedIds.push(s.id);
      mergedMap.set(key, {
        ...s,
        lastSeenAt: s.lastSeenAt ?? scanDate,
      });
      continue;
    }

    const nextIos = scannedPlatforms.ios ? s.ios : prev.ios;
    const nextAndroid = scannedPlatforms.android ? s.android : prev.android;
    const nextTriage = prev.triage ? { ...prev.triage } : undefined;
    const hasNow = Boolean(nextIos || nextAndroid);
    const hadBefore = Boolean(prev.ios || prev.android);

    if (hasNow && !hadBefore) {
      reappearedIds.push(prev.id);
      if (nextTriage?.removedAt) {
        delete nextTriage.removedAt;
      }
      if (nextTriage?.overrideStatus === 'removed') {
        warnings.push(
          `${prev.id}: đã xuất hiện lại trong source nhưng vẫn đang bị override "removed" thủ công.`,
        );
      }
    } else if (hasNow && nextTriage?.overrideStatus === 'removed') {
      if (!reappearedIds.includes(prev.id)) {
        reappearedIds.push(prev.id);
      }
      warnings.push(
        `${prev.id}: đang tồn tại trong source nhưng vẫn giữ override "removed" thủ công.`,
      );
    }

    const nextFlowNodes = Array.from(
      new Set([...(s.flowNodeIds.length > 0 ? s.flowNodeIds : prev.flowNodeIds)]),
    );

    mergedMap.set(key, {
      id: `${prev.method} ${prev.path}`,
      method: prev.method,
      path: prev.path,
      domain: s.domain || prev.domain,
      flowNodeIds: nextFlowNodes,
      ...(nextIos ? { ios: nextIos } : {}),
      ...(nextAndroid ? { android: nextAndroid } : {}),
      ...(nextTriage ? { triage: nextTriage } : {}),
      lastSeenAt: hasNow ? scanDate : prev.lastSeenAt,
    });
  }

  for (const [key, prev] of existingMap.entries()) {
    if (mergedMap.has(key)) continue;
    const nextIos = scannedPlatforms.ios ? undefined : prev.ios;
    const nextAndroid = scannedPlatforms.android ? undefined : prev.android;
    const hadScannedPlatform =
      (scannedPlatforms.ios && Boolean(prev.ios)) ||
      (scannedPlatforms.android && Boolean(prev.android));
    const stillPresent = Boolean(nextIos || nextAndroid);
    const nextTriage = prev.triage ? { ...prev.triage } : undefined;

    if (!stillPresent && hadScannedPlatform) {
      vanishedIds.push(prev.id);
      const updatedTriage = nextTriage ?? { cleanupStage: 'none' as const };
      if (!updatedTriage.removedAt) {
        updatedTriage.removedAt = scanDate;
      }
      mergedMap.set(key, {
        ...prev,
        ios: undefined,
        android: undefined,
        triage: updatedTriage,
      });
    } else {
      mergedMap.set(key, {
        ...prev,
        ...(nextIos ? { ios: nextIos } : { ios: undefined }),
        ...(nextAndroid ? { android: nextAndroid } : { android: undefined }),
        ...(nextTriage ? { triage: nextTriage } : {}),
      });
    }
  }

  const nextScanMeta = {
    mode: scanned.scanMeta.mode,
    scannedAt: scanned.scanMeta.scannedAt,
    iosRef: scannedPlatforms.ios ? scanned.scanMeta.iosRef : existing?.scanMeta.iosRef,
    iosCommit: scannedPlatforms.ios ? scanned.scanMeta.iosCommit : existing?.scanMeta.iosCommit,
    androidRef: scannedPlatforms.android
      ? scanned.scanMeta.androidRef
      : existing?.scanMeta.androidRef,
    androidCommit: scannedPlatforms.android
      ? scanned.scanMeta.androidCommit
      : existing?.scanMeta.androidCommit,
    iosFileCount: scannedPlatforms.ios
      ? scanned.scanMeta.iosFileCount
      : existing?.scanMeta.iosFileCount,
    androidFileCount: scannedPlatforms.android
      ? scanned.scanMeta.androidFileCount
      : existing?.scanMeta.androidFileCount,
  };

  const massVanishRatio = existingActiveCount > 0 ? vanishedIds.length / existingActiveCount : 0;

  const iosDead = scannedPlatforms.ios
    ? (scanned.deadScreens ?? []).filter((s) => s.platform === 'ios')
    : (existing?.deadScreens ?? []).filter((s) => s.platform === 'ios');
  const androidDead = scannedPlatforms.android
    ? (scanned.deadScreens ?? []).filter((s) => s.platform === 'android')
    : (existing?.deadScreens ?? []).filter((s) => s.platform === 'android');
  const mergedDeadScreens = [...iosDead, ...androidDead]
    .sort((a, b) => {
      const apiDiff = b.apiIds.length - a.apiIds.length;
      if (apiDiff !== 0) return apiDiff;
      const lineDiff = b.lineCount - a.lineCount;
      if (lineDiff !== 0) return lineDiff;
      return a.file.localeCompare(b.file);
    })
    .slice(0, 500);

  return {
    registry: {
      schemaVersion: '1.0',
      branchId: existing?.branchId ?? scanned.branchId,
      scanMeta: nextScanMeta,
      entries: sortHostApiEntries([...mergedMap.values()]),
      ...(mergedDeadScreens.length > 0 ? { deadScreens: mergedDeadScreens } : {}),
    },
    warnings,
    addedIds,
    vanishedIds,
    reappearedIds,
    existingActiveCount,
    massVanishRatio,
  };
}

const FORMULA_PREFIX_RE = /^[\s\uFEFF\u00A0]*[=+\-@\t\r|]/;

export function escapeCsvCell(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const needsNeutralize = FORMULA_PREFIX_RE.test(normalized);
  const safe = needsNeutralize ? `'${normalized}` : normalized;
  if (needsNeutralize || /[,"\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportHostApiCsv(entries: readonly HostApiEntry[]): string {
  const header = [
    'id',
    'method',
    'path',
    'domain',
    'lifecycleStatus',
    'iosStatus',
    'iosCallers',
    'iosCommentedCallers',
    'iosReachability',
    'androidStatus',
    'androidCallers',
    'androidCommentedCallers',
    'androidReachability',
    'cleanupStage',
    'owner',
    'targetRelease',
    'reason',
    'notes',
    'vbotWorkTaskUrl',
    'flowNodeIds',
  ];
  const rows = [header.map(escapeCsvCell).join(',')];
  for (const e of entries) {
    rows.push(
      [
        e.id,
        e.method,
        e.path,
        e.domain,
        resolveHostApiLifecycleStatus(e),
        e.ios?.detectedStatus ?? 'missing',
        String(e.ios?.callerCount ?? 0),
        String(e.ios?.commentedCallerCount ?? 0),
        e.ios?.reachability ?? '',
        e.android?.detectedStatus ?? 'missing',
        String(e.android?.callerCount ?? 0),
        String(e.android?.commentedCallerCount ?? 0),
        e.android?.reachability ?? '',
        e.triage?.cleanupStage ?? 'none',
        e.triage?.owner ?? '',
        e.triage?.targetRelease ?? '',
        e.triage?.reason ?? '',
        e.triage?.notes ?? '',
        e.triage?.vbotWorkTaskUrl ?? '',
        e.flowNodeIds.join(' | '),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return `\uFEFF${rows.join('\n')}`;
}

function escapeMarkdownText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, '\\`')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

export function exportHostApiMarkdown(
  registry: HostApiRegistryFile,
  entries: readonly HostApiEntry[],
): string {
  const stats = computeHostApiStats(entries);
  const lines: string[] = [
    `# Báo cáo Vòng đời Host API — ${escapeMarkdownText(registry.branchId)}`,
    '',
    `- **Chế độ quét:** \`${registry.scanMeta.mode}\``,
    `- **Thời điểm quét:** ${escapeMarkdownText(registry.scanMeta.scannedAt)}`,
    `- **iOS:** ${escapeMarkdownText(registry.scanMeta.iosRef ?? '-')} (\`${registry.scanMeta.iosCommit ?? '-'}\`)`,
    `- **Android:** ${escapeMarkdownText(registry.scanMeta.androidRef ?? '-')} (\`${registry.scanMeta.androidCommit ?? '-'}\`)`,
    '',
    '| Trạng thái | Số lượng |',
    '| --- | ---: |',
    `| Đang dùng (Active) | ${stats.byStatus.active} |`,
    `| Không có caller (Unused) | ${stats.byStatus.unused} |`,
    `| Đã comment chưa xóa | ${stats.byStatus.commented_out} |`,
    `| Ngoại lệ / Giữ lại | ${stats.byStatus.keep_exception} |`,
    `| Đã xóa | ${stats.byStatus.removed} |`,
    `| **Tổng** | **${stats.total}** |`,
    '',
    '## Thống kê theo nền tảng (iOS vs Android)',
    '',
    '| Nền tảng | Đang dùng (Active) | Chưa dùng (Unused) | Đã comment | Tổng khai báo |',
    '| --- | ---: | ---: | ---: | ---: |',
    `| VBot-iOS | ${stats.byPlatform.ios.active} | ${stats.byPlatform.ios.unused} | ${stats.byPlatform.ios.commented_out} | ${stats.byPlatform.ios.total} |`,
    `| VBot-Android | ${stats.byPlatform.android.active} | ${stats.byPlatform.android.unused} | ${stats.byPlatform.android.commented_out} | ${stats.byPlatform.android.total} |`,
    '',
    `- **Giao nhau nhóm đang dùng:** Cả 2 cùng dùng: **${stats.byPlatform.bothActive}** · Chỉ iOS dùng: **${stats.byPlatform.iosOnlyActive}** · Chỉ Android dùng: **${stats.byPlatform.androidOnlyActive}**`,
    '',
    '| Method | Path | Domain | Trạng thái | iOS | Android | Triage / Ghi chú |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];

  for (const e of entries) {
    const status = HOST_API_STATUS_LABELS[resolveHostApiLifecycleStatus(e)];
    const iosLabel = e.ios ? `${e.ios.detectedStatus} (${e.ios.callerCount})` : '—';
    const androidLabel = e.android ? `${e.android.detectedStatus} (${e.android.callerCount})` : '—';
    const note = [e.triage?.reason, e.triage?.notes].filter(Boolean).join(' — ');
    lines.push(
      `| ${e.method} | ${escapeMarkdownText(e.path)} | ${e.domain} | ${status} | ${iosLabel} | ${androidLabel} | ${escapeMarkdownText(note) || '—'} |`,
    );
  }

  return lines.join('\n');
}

export function buildHostApiCleanupTaskDraft(
  entry: HostApiEntry,
  options?: { branchLabel?: string; pageUrl?: string; fallbackUrl?: string },
): VbotWorkTaskDraft {
  const status = resolveHostApiLifecycleStatus(entry);
  const lines: string[] = [
    `### [Host API Cleanup] ${entry.id}`,
    '',
    `- **Endpoint:** \`${entry.id}\``,
    `- **Domain:** \`${entry.domain}\``,
    `- **Trạng thái lifecycle:** \`${status}\` (${HOST_API_STATUS_LABELS[status]})`,
    ...(options?.branchLabel ? [`- **Nhánh:** \`${options.branchLabel}\``] : []),
    ...(options?.pageUrl ? [`- **Link tham chiếu:** ${options.pageUrl}`] : []),
    '',
  ];

  for (const [label, presence] of [
    ['iOS', entry.ios],
    ['Android', entry.android],
  ] as const) {
    if (!presence) continue;
    lines.push(`#### ${label}`);
    lines.push(
      `- Trạng thái quét: \`${presence.detectedStatus}\` · Active callers: **${presence.callerCount}** · Commented callers: **${presence.commentedCallerCount}**`,
    );
    if (presence.isDeadWrapper) {
      lines.push(
        '- ⚠️ Cảnh báo `isDeadWrapper`: caller chỉ nằm trong wrapper nghi không còn ai gọi.',
      );
    }
    if (presence.ambiguousSymbol) {
      lines.push(
        '- ⚠️ Cảnh báo `ambiguousSymbol`: tên hàm bị trùng ở nhiều khai báo, cần soi kỹ trước khi xóa.',
      );
    }
    if (presence.reachability === 'unreachable_chain') {
      lines.push(
        `- ⚠️ Cảnh báo \`unreachable_chain\`: ${presence.unreachableReason ?? 'Không tìm thấy đường dẫn tĩnh từ entry point.'}`,
      );
    }
    lines.push('- Vị trí khai báo:');
    for (const d of presence.declarations) {
      lines.push(
        `  - \`${d.file}:${d.line}\` — \`${d.symbol}\`${d.isCommented ? ' *(đã comment)*' : ''}`,
      );
    }
    lines.push('');
  }

  if (entry.triage?.reason || entry.triage?.notes) {
    lines.push('#### Ghi chú triage');
    if (entry.triage.reason) lines.push(`- Lý do: ${entry.triage.reason}`);
    if (entry.triage.notes) lines.push(`- Ghi chú: ${entry.triage.notes}`);
    lines.push('');
  }

  lines.push('#### Checklist hoàn tất');
  lines.push('- [ ] Xác nhận với Backend/PO không còn client/luồng nào dùng endpoint này');
  lines.push('- [ ] Xóa khai báo API và wrapper/model không còn dùng trên nền tảng tương ứng');
  lines.push('- [ ] Chạy lại `pnpm run sync:host-apis` để cập nhật snapshot sang `removed`');

  return {
    itemKey: `host-api:${entry.id}`,
    title: `[Host API Cleanup] Xóa endpoint thừa ${entry.method} ${entry.path}`,
    description: lines.join('\n'),
    priority: status === 'commented_out' ? 'low' : 'medium',
    ...(options?.fallbackUrl ? { fallbackUrl: options.fallbackUrl } : {}),
  };
}

export function groupHostApiEntriesByFile(
  entries: readonly HostApiEntry[],
): HostApiFileGroup[] {
  const map = new Map<
    string,
    {
      platform: 'ios' | 'android';
      file: string;
      entryIds: Set<string>;
      entries: HostApiEntry[];
      activeCount: number;
      unusedCount: number;
      commentedCount: number;
      safeNowCount: number;
    }
  >();

  for (const entry of entries) {
    const safety = resolveHostApiDeleteSafety(entry);
    for (const platform of ['ios', 'android'] as const) {
      const presence = entry[platform];
      if (!presence) continue;
      for (const decl of presence.declarations) {
        const key = `${platform}::${decl.file}`;
        let group = map.get(key);
        if (!group) {
          group = {
            platform,
            file: decl.file,
            entryIds: new Set<string>(),
            entries: [],
            activeCount: 0,
            unusedCount: 0,
            commentedCount: 0,
            safeNowCount: 0,
          };
          map.set(key, group);
        }
        if (group.entryIds.has(entry.id)) continue;
        group.entryIds.add(entry.id);
        group.entries.push(entry);
        if (presence.detectedStatus === 'active') group.activeCount += 1;
        else if (presence.detectedStatus === 'unused') group.unusedCount += 1;
        else if (presence.detectedStatus === 'commented_out') group.commentedCount += 1;
        if (safety === 'safe_now') group.safeNowCount += 1;
      }
    }
  }

  return [...map.entries()]
    .map(([key, g]) => ({
      key,
      platform: g.platform,
      file: g.file,
      entries: g.entries,
      activeCount: g.activeCount,
      unusedCount: g.unusedCount,
      commentedCount: g.commentedCount,
      safeNowCount: g.safeNowCount,
    }))
    .sort((a, b) => {
      const deadDiff = b.unusedCount + b.commentedCount - (a.unusedCount + a.commentedCount);
      if (deadDiff !== 0) return deadDiff;
      const totalDiff = b.entries.length - a.entries.length;
      if (totalDiff !== 0) return totalDiff;
      return a.file.localeCompare(b.file);
    });
}

export function applyBulkHostApiTriage(
  registry: HostApiRegistryFile,
  entryIds: readonly string[],
  patch: Partial<HostApiTriage>,
): HostApiRegistryFile {
  const idSet = new Set(entryIds);
  return {
    ...registry,
    entries: registry.entries.map((entry) => {
      if (!idSet.has(entry.id)) return entry;
      const nextTriage: HostApiTriage = {
        cleanupStage: patch.cleanupStage ?? entry.triage?.cleanupStage ?? 'none',
        ...(entry.triage ?? {}),
        ...patch,
      };
      return { ...entry, triage: nextTriage };
    }),
  };
}

export function buildBulkHostApiCleanupTaskDraft(
  entries: readonly HostApiEntry[],
  options?: { branchLabel?: string; pageUrl?: string; fallbackUrl?: string },
): VbotWorkTaskDraft {
  const groups = groupHostApiEntriesByFile(entries);
  const firstKey = entries[0]?.id ?? 'empty';
  const lines: string[] = [
    `### [Host API Bulk Cleanup] Dọn ${entries.length} endpoint thừa`,
    '',
    `- **Số endpoint:** ${entries.length}`,
    `- **Số file liên quan:** ${groups.length}`,
    ...(options?.branchLabel ? [`- **Nhánh:** \`${options.branchLabel}\``] : []),
    ...(options?.pageUrl ? [`- **Link tham chiếu:** ${options.pageUrl}`] : []),
    '',
    '#### Danh sách chi tiết theo file',
  ];

  for (const g of groups) {
    lines.push(
      `\n**${g.platform === 'ios' ? 'VBot-iOS' : 'VBot-Android'}** — \`${g.file}\` (${g.entries.length} API)`,
    );
    for (const entry of g.entries) {
      const presence = entry[g.platform];
      const decl = presence?.declarations.find((d) => d.file === g.file);
      const flags = [
        presence?.detectedStatus,
        presence?.ambiguousSymbol ? '⚠️ ambiguousSymbol' : null,
        presence?.isDeadWrapper ? '⚠️ isDeadWrapper' : null,
        entry.flowNodeIds.length > 0 ? `⚠️ flow(${entry.flowNodeIds.join(',')})` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      lines.push(
        `- [ ] \`${entry.id}\` — line \`${decl?.line ?? '?'}\` · \`${decl?.symbol ?? '?'}\`${flags ? ` (${flags})` : ''}`,
      );
    }
  }

  lines.push('\n#### Checklist kiểm tra');
  lines.push('- [ ] Xác nhận với Backend/PO trước khi xóa các mục có cảnh báo `⚠️`');
  lines.push('- [ ] Build & chạy test trên nền tảng đã xóa');
  lines.push('- [ ] Chạy `pnpm run sync:host-apis` để cập nhật lại snapshot');

  return {
    itemKey: `host-api-bulk:${firstKey}:${entries.length}`,
    title: `[Host API Cleanup] Dọn ${entries.length} endpoint thừa (${groups.length} file)`,
    description: lines.join('\n'),
    priority: entries.length >= 10 ? 'medium' : 'low',
    ...(options?.fallbackUrl ? { fallbackUrl: options.fallbackUrl } : {}),
  };
}

export function buildHostApiAiCleanupPrompt(
  entries: readonly HostApiEntry[],
  options?: { branchLabel?: string },
): string {
  const groups = groupHostApiEntriesByFile(entries);
  const iosGroups = groups.filter((g) => g.platform === 'ios');
  const androidGroups = groups.filter((g) => g.platform === 'android');
  const lines: string[] = [
    `Hãy giúp tôi rà soát và xóa an toàn **${entries.length} Host API thừa** trên nhánh \`${options?.branchLabel ?? 'Nam-dev'}\`.`,
    '',
    '### Nguyên tắc an toàn bắt buộc',
    '1. Kiểm tra lại bằng `rg` trước khi xóa từng symbol để chắc chắn không còn caller động/reflection/trailing closure.',
    '2. **Bỏ qua và báo lại** mọi endpoint có gắn cảnh báo `ambiguousSymbol`, `isDeadWrapper`, hoặc đang gắn `Flow node`.',
    '3. Xóa luôn model/wrapper nội bộ chỉ phục vụ riêng endpoint đó nếu không còn nơi nào khác dùng.',
    '4. Sau khi xóa xong, chạy lại build tương ứng và `pnpm run sync:host-apis --working-tree` trong `vbot-flow-explorer` để kiểm chứng.',
    '',
  ];

  const pushPlatformSection = (label: string, list: HostApiFileGroup[]) => {
    if (list.length === 0) return;
    lines.push(`### ${label}`);
    for (const g of list) {
      lines.push(`\n#### \`${g.file}\` (${g.entries.length} API)`);
      for (const entry of g.entries) {
        const presence = entry[g.platform];
        const decl = presence?.declarations.find((d) => d.file === g.file);
        const cautions = [
          presence?.ambiguousSymbol ? 'ambiguousSymbol' : null,
          presence?.isDeadWrapper ? 'isDeadWrapper' : null,
          presence?.reachability === 'unreachable_chain'
            ? `unreachable_chain${presence.unreachableReason ? ` (${presence.unreachableReason})` : ''}`
            : null,
          entry.flowNodeIds.length > 0 ? `flow:${entry.flowNodeIds.join(',')}` : null,
        ].filter(Boolean);
        lines.push(
          `- \`${entry.id}\` | symbol: \`${decl?.symbol ?? '?'}\` | line: ${decl?.line ?? '?'} | status: \`${presence?.detectedStatus ?? '?'}\`${cautions.length > 0 ? ` | ⚠️ ${cautions.join(', ')}` : ''}`,
        );
      }
    }
    lines.push('');
  };

  pushPlatformSection('VBot-iOS', iosGroups);
  pushPlatformSection('VBot-Android', androidGroups);

  return lines.join('\n').trim();
}

export type HostApiDiffPlatform = 'ios' | 'android';

export interface HostApiDiffCleanedItem {
  id: string;
  platform: HostApiDiffPlatform;
  domain: HostApiDomain;
  previousStatus: 'unused' | 'commented_out';
  previousFiles: string[];
}

export interface HostApiDiffRemovedActiveItem {
  id: string;
  platform: HostApiDiffPlatform;
  domain: HostApiDomain;
  reason: 'deleted' | 'became_unused' | 'became_commented_out';
  previousCallerCount: number;
  previousFiles: string[];
}

export interface HostApiDiffAddedItem {
  id: string;
  domain: HostApiDomain;
  platforms: HostApiDiffPlatform[];
  iosStatus?: HostApiActiveDetectedStatus;
  androidStatus?: HostApiActiveDetectedStatus;
}

export interface HostApiDiffStatusChangeItem {
  id: string;
  platform: HostApiDiffPlatform;
  domain: HostApiDomain;
  fromStatus: HostApiActiveDetectedStatus | 'missing';
  toStatus: HostApiActiveDetectedStatus;
}

export interface HostApiCleanupDiffReport {
  branchId: string;
  baseScannedAt: string;
  currentScannedAt: string;
  scannedPlatforms: { ios: boolean; android: boolean };
  baseDeadCount: number;
  currentDeadCount: number;
  cleanupProgressPercent: number;
  cleanedDead: HostApiDiffCleanedItem[];
  removedActive: HostApiDiffRemovedActiveItem[];
  added: HostApiDiffAddedItem[];
  statusChanged: HostApiDiffStatusChangeItem[];
}

function uniqueDeclFiles(entry: HostApiEntry, platform: HostApiDiffPlatform): string[] {
  const decls = entry[platform]?.declarations ?? [];
  return [...new Set(decls.map((d) => `${d.file}:${d.line}`))];
}

export function diffHostApiRegistries(
  base: HostApiRegistryFile,
  current: HostApiRegistryFile,
  scannedPlatforms: { ios: boolean; android: boolean },
): HostApiCleanupDiffReport {
  const baseMap = new Map<string, HostApiEntry>();
  for (const e of base.entries) {
    baseMap.set(buildHostApiCanonicalKey(e.method, e.path), e);
  }
  const currentMap = new Map<string, HostApiEntry>();
  for (const e of current.entries) {
    currentMap.set(buildHostApiCanonicalKey(e.method, e.path), e);
  }

  const activePlatforms: HostApiDiffPlatform[] = [];
  if (scannedPlatforms.ios) activePlatforms.push('ios');
  if (scannedPlatforms.android) activePlatforms.push('android');

  const cleanedDead: HostApiDiffCleanedItem[] = [];
  const removedActive: HostApiDiffRemovedActiveItem[] = [];
  const added: HostApiDiffAddedItem[] = [];
  const statusChanged: HostApiDiffStatusChangeItem[] = [];
  let baseDeadCount = 0;
  let currentDeadCount = 0;

  for (const [key, baseEntry] of baseMap.entries()) {
    const curEntry = currentMap.get(key);
    for (const platform of activePlatforms) {
      const b = baseEntry[platform];
      const c = curEntry?.[platform];

      if (b && (b.detectedStatus === 'unused' || b.detectedStatus === 'commented_out')) {
        baseDeadCount += 1;
      }
      if (c && (c.detectedStatus === 'unused' || c.detectedStatus === 'commented_out')) {
        currentDeadCount += 1;
      }

      if (!b && c) {
        statusChanged.push({
          id: baseEntry.id,
          platform,
          domain: baseEntry.domain,
          fromStatus: 'missing',
          toStatus: c.detectedStatus,
        });
        continue;
      }

      if (!b) continue;

      if (!c) {
        if (b.detectedStatus === 'active') {
          removedActive.push({
            id: baseEntry.id,
            platform,
            domain: baseEntry.domain,
            reason: 'deleted',
            previousCallerCount: b.callerCount,
            previousFiles: uniqueDeclFiles(baseEntry, platform),
          });
        } else {
          cleanedDead.push({
            id: baseEntry.id,
            platform,
            domain: baseEntry.domain,
            previousStatus: b.detectedStatus,
            previousFiles: uniqueDeclFiles(baseEntry, platform),
          });
        }
        continue;
      }

      if (b.detectedStatus === c.detectedStatus) continue;

      if (b.detectedStatus === 'active') {
        removedActive.push({
          id: baseEntry.id,
          platform,
          domain: baseEntry.domain,
          reason: c.detectedStatus === 'unused' ? 'became_unused' : 'became_commented_out',
          previousCallerCount: b.callerCount,
          previousFiles: uniqueDeclFiles(baseEntry, platform),
        });
      } else {
        statusChanged.push({
          id: baseEntry.id,
          platform,
          domain: baseEntry.domain,
          fromStatus: b.detectedStatus,
          toStatus: c.detectedStatus,
        });
      }
    }
  }

  for (const [key, curEntry] of currentMap.entries()) {
    if (baseMap.has(key)) continue;
    const platforms: HostApiDiffPlatform[] = [];
    for (const platform of activePlatforms) {
      const c = curEntry[platform];
      if (!c) continue;
      platforms.push(platform);
      if (c.detectedStatus === 'unused' || c.detectedStatus === 'commented_out') {
        currentDeadCount += 1;
      }
    }
    if (platforms.length > 0) {
      added.push({
        id: curEntry.id,
        domain: curEntry.domain,
        platforms,
        ...(platforms.includes('ios') && curEntry.ios
          ? { iosStatus: curEntry.ios.detectedStatus }
          : {}),
        ...(platforms.includes('android') && curEntry.android
          ? { androidStatus: curEntry.android.detectedStatus }
          : {}),
      });
    }
  }

  const cmpIdPlatform = <T extends { id: string; platform: HostApiDiffPlatform }>(a: T, b: T) =>
    a.id.localeCompare(b.id) || a.platform.localeCompare(b.platform);

  cleanedDead.sort(cmpIdPlatform);
  removedActive.sort(cmpIdPlatform);
  statusChanged.sort(cmpIdPlatform);
  added.sort((a, b) => a.id.localeCompare(b.id));

  const cleanupProgressPercent =
    baseDeadCount > 0 ? Math.min(100, Math.round((cleanedDead.length / baseDeadCount) * 100)) : 100;

  return {
    branchId: base.branchId,
    baseScannedAt: base.scanMeta.scannedAt,
    currentScannedAt: current.scanMeta.scannedAt,
    scannedPlatforms: {
      ios: scannedPlatforms.ios,
      android: scannedPlatforms.android,
    },
    baseDeadCount,
    currentDeadCount,
    cleanupProgressPercent,
    cleanedDead,
    removedActive,
    added,
    statusChanged,
  };
}

const REMOVED_ACTIVE_REASON_LABELS: Record<HostApiDiffRemovedActiveItem['reason'], string> = {
  deleted: 'Đã bị xóa hoàn toàn',
  became_unused: 'Mất hết caller (→ unused)',
  became_commented_out: 'Bị comment out',
};

export function exportHostApiDiffMarkdown(report: HostApiCleanupDiffReport): string {
  const platformsLabel = [
    report.scannedPlatforms.ios ? 'iOS' : null,
    report.scannedPlatforms.android ? 'Android' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const lines: string[] = [
    `## Tiến độ dọn dẹp Host API — ${escapeMarkdownText(report.branchId)}`,
    '',
    `- **Nền tảng quét:** ${platformsLabel || '—'}`,
    `- **Snapshot gốc:** ${escapeMarkdownText(report.baseScannedAt)}`,
    `- **Working tree:** ${escapeMarkdownText(report.currentScannedAt)}`,
    `- **Tiến độ dọn:** **${report.cleanupProgressPercent}%** (${report.cleanedDead.length}/${report.baseDeadCount} slot thừa đã xóa, còn ${report.currentDeadCount})`,
    '',
    '| Chỉ số | Số lượng |',
    '| --- | ---: |',
    `| Đã dọn sạch (dead → deleted) | ${report.cleanedDead.length} |`,
    `| Cảnh báo xóa/hỏng API đang dùng (Active) | ${report.removedActive.length} |`,
    `| Endpoint mới thêm | ${report.added.length} |`,
    `| Đổi trạng thái khác | ${report.statusChanged.length} |`,
  ];

  if (report.removedActive.length > 0) {
    lines.push('');
    lines.push('### ⚠️ CẢNH BÁO: API đang dùng (Active) bị xóa hoặc mất caller');
    lines.push('');
    lines.push('| Platform | Endpoint | Lý do | Caller cũ | File trước đó |');
    lines.push('| --- | --- | --- | ---: | --- |');
    for (const item of report.removedActive) {
      lines.push(
        `| ${item.platform} | \`${escapeMarkdownText(item.id)}\` | ${REMOVED_ACTIVE_REASON_LABELS[item.reason]} | ${item.previousCallerCount} | ${escapeMarkdownText(item.previousFiles.join(', '))} |`,
      );
    }
  }

  if (report.cleanedDead.length > 0) {
    lines.push('');
    lines.push('### Đã dọn sạch');
    lines.push('');
    lines.push('| Platform | Endpoint | Trạng thái cũ | File trước đó |');
    lines.push('| --- | --- | --- | --- |');
    for (const item of report.cleanedDead) {
      lines.push(
        `| ${item.platform} | \`${escapeMarkdownText(item.id)}\` | \`${item.previousStatus}\` | ${escapeMarkdownText(item.previousFiles.join(', '))} |`,
      );
    }
  }

  if (report.added.length > 0) {
    lines.push('');
    lines.push('### Endpoint mới thêm');
    lines.push('');
    for (const item of report.added) {
      lines.push(
        `- \`${escapeMarkdownText(item.id)}\` (${item.platforms.join(', ')})`,
      );
    }
  }

  if (report.statusChanged.length > 0) {
    lines.push('');
    lines.push('### Đổi trạng thái khác');
    lines.push('');
    for (const item of report.statusChanged) {
      lines.push(
        `- [${item.platform}] \`${escapeMarkdownText(item.id)}\`: \`${item.fromStatus}\` → \`${item.toStatus}\``,
      );
    }
  }

  return lines.join('\n');
}

export const HOST_API_DEAD_SCREEN_KIND_LABELS: Record<HostApiDeadScreenKind, string> = {
  activity: 'Activity',
  fragment: 'Fragment',
  view_controller: 'ViewController',
  viewmodel: 'ViewModel',
  bottom_sheet: 'BottomSheet',
  dialog: 'Dialog',
  other: 'Khác',
};

export function buildDeadScreensAiCleanupPrompt(
  screens: readonly HostApiDeadScreenItem[],
  options?: { branchLabel?: string },
): string {
  const ios = screens.filter((s) => s.platform === 'ios');
  const android = screens.filter((s) => s.platform === 'android');
  const totalLines = screens.reduce((sum, s) => sum + s.lineCount, 0);
  const totalApis = new Set(screens.flatMap((s) => s.apiIds)).size;

  const lines: string[] = [
    `Hãy giúp tôi rà soát và xóa an toàn **${screens.length} màn hình / ViewModel không reachable** (~${totalLines} dòng code, liên quan ${totalApis} API) trên nhánh \`${options?.branchLabel ?? 'Nam-dev'}\`.`,
    '',
    '### Nguyên tắc an toàn bắt buộc',
    '1. Kiểm tra lại bằng `rg` trước khi xóa (kể cả tên class trong XML layout, `AndroidManifest.xml`, storyboard/deep-link/notification/reflection).',
    '2. Xóa kèm file layout XML, khai báo `AndroidManifest.xml`, và các endpoint/model nội bộ chỉ màn đó dùng.',
    '3. Sau khi xóa xong, build lại app tương ứng và chạy `pnpm run sync:host-apis --diff-working-tree` trong `vbot-flow-explorer` để kiểm chứng.',
    '',
  ];

  const pushSection = (label: string, list: HostApiDeadScreenItem[]) => {
    if (list.length === 0) return;
    lines.push(`### ${label}`);
    for (const s of list) {
      const apiPart =
        s.apiIds.length > 0 ? ` | APIs (${s.apiIds.length}): ${s.apiIds.map((id) => `\`${id}\``).join(', ')}` : ' | Không gọi API trực tiếp';
      lines.push(
        `- \`${s.file}\` (**${s.primaryType}**, ${HOST_API_DEAD_SCREEN_KIND_LABELS[s.kind]}, ${s.lineCount} dòng)${apiPart}`,
      );
    }
    lines.push('');
  };

  pushSection('VBot-iOS', ios);
  pushSection('VBot-Android', android);

  return lines.join('\n').trim();
}

export interface HostApiBranchOnlyItem {
  id: string;
  domain: HostApiDomain;
  iosStatus?: HostApiActiveDetectedStatus;
  androidStatus?: HostApiActiveDetectedStatus;
  lifecycleStatus: HostApiLifecycleStatus;
}

export interface HostApiBranchStatusDriftItem {
  id: string;
  domain: HostApiDomain;
  platform: HostApiDiffPlatform;
  baseStatus: HostApiActiveDetectedStatus | 'missing';
  targetStatus: HostApiActiveDetectedStatus | 'missing';
  isHighRisk: boolean;
}

export interface HostApiBranchDiffReport {
  baseBranchId: string;
  targetBranchId: string;
  baseTotal: number;
  targetTotal: number;
  onlyInBase: HostApiBranchOnlyItem[];
  onlyInTarget: HostApiBranchOnlyItem[];
  statusDrift: HostApiBranchStatusDriftItem[];
  highRiskCount: number;
}

export function compareHostApiBranches(
  base: HostApiRegistryFile,
  target: HostApiRegistryFile,
): HostApiBranchDiffReport {
  const baseMap = new Map<string, HostApiEntry>();
  for (const e of base.entries) {
    baseMap.set(buildHostApiCanonicalKey(e.method, e.path), e);
  }
  const targetMap = new Map<string, HostApiEntry>();
  for (const e of target.entries) {
    targetMap.set(buildHostApiCanonicalKey(e.method, e.path), e);
  }

  const onlyInBase: HostApiBranchOnlyItem[] = [];
  const onlyInTarget: HostApiBranchOnlyItem[] = [];
  const statusDrift: HostApiBranchStatusDriftItem[] = [];

  for (const [key, bEntry] of baseMap.entries()) {
    const tEntry = targetMap.get(key);
    if (!tEntry) {
      onlyInBase.push({
        id: bEntry.id,
        domain: bEntry.domain,
        ...(bEntry.ios ? { iosStatus: bEntry.ios.detectedStatus } : {}),
        ...(bEntry.android ? { androidStatus: bEntry.android.detectedStatus } : {}),
        lifecycleStatus: resolveHostApiLifecycleStatus(bEntry),
      });
      continue;
    }

    for (const platform of ['ios', 'android'] as const) {
      const bStatus = bEntry[platform]?.detectedStatus ?? 'missing';
      const tStatus = tEntry[platform]?.detectedStatus ?? 'missing';
      if (bStatus === tStatus) continue;
      const isHighRisk =
        (bStatus === 'active' && tStatus !== 'active') ||
        (tStatus === 'active' && bStatus !== 'active');
      statusDrift.push({
        id: bEntry.id,
        domain: bEntry.domain,
        platform,
        baseStatus: bStatus,
        targetStatus: tStatus,
        isHighRisk,
      });
    }
  }

  for (const [key, tEntry] of targetMap.entries()) {
    if (baseMap.has(key)) continue;
    onlyInTarget.push({
      id: tEntry.id,
      domain: tEntry.domain,
      ...(tEntry.ios ? { iosStatus: tEntry.ios.detectedStatus } : {}),
      ...(tEntry.android ? { androidStatus: tEntry.android.detectedStatus } : {}),
      lifecycleStatus: resolveHostApiLifecycleStatus(tEntry),
    });
  }

  onlyInBase.sort((a, b) => a.id.localeCompare(b.id));
  onlyInTarget.sort((a, b) => a.id.localeCompare(b.id));
  statusDrift.sort(
    (a, b) =>
      Number(b.isHighRisk) - Number(a.isHighRisk) ||
      a.id.localeCompare(b.id) ||
      a.platform.localeCompare(b.platform),
  );

  return {
    baseBranchId: base.branchId,
    targetBranchId: target.branchId,
    baseTotal: base.entries.length,
    targetTotal: target.entries.length,
    onlyInBase,
    onlyInTarget,
    statusDrift,
    highRiskCount: statusDrift.filter((d) => d.isHighRisk).length,
  };
}

export function exportHostApiBranchDiffMarkdown(report: HostApiBranchDiffReport): string {
  const baseLabel = escapeMarkdownText(report.baseBranchId);
  const targetLabel = escapeMarkdownText(report.targetBranchId);
  const lines: string[] = [
    `## So sánh Host API giữa 2 nhánh: \`${baseLabel}\` ↔ \`${targetLabel}\``,
    '',
    '| Chỉ số | Số lượng |',
    '| --- | ---: |',
    `| Tổng API nhánh \`${baseLabel}\` | ${report.baseTotal} |`,
    `| Tổng API nhánh \`${targetLabel}\` | ${report.targetTotal} |`,
    `| Chỉ có ở \`${baseLabel}\` | ${report.onlyInBase.length} |`,
    `| Chỉ có ở \`${targetLabel}\` | ${report.onlyInTarget.length} |`,
    `| Lệch trạng thái | ${report.statusDrift.length} |`,
    `| ⚠️ Rủi ro cao (Active 1 bên) | ${report.highRiskCount} |`,
  ];

  if (report.statusDrift.length > 0) {
    lines.push('');
    lines.push('### Lệch trạng thái giữa 2 nhánh');
    lines.push('');
    lines.push(`| Platform | Endpoint | \`${baseLabel}\` | \`${targetLabel}\` | Rủi ro |`);
    lines.push('| --- | --- | --- | --- | --- |');
    for (const d of report.statusDrift) {
      lines.push(
        `| ${d.platform} | \`${escapeMarkdownText(d.id)}\` | \`${d.baseStatus}\` | \`${d.targetStatus}\` | ${d.isHighRisk ? '⚠️ Cao' : 'Thấp'} |`,
      );
    }
  }

  if (report.onlyInBase.length > 0) {
    lines.push('');
    lines.push(`### Chỉ có ở \`${baseLabel}\``);
    lines.push('');
    for (const item of report.onlyInBase) {
      lines.push(`- \`${escapeMarkdownText(item.id)}\` (${item.lifecycleStatus})`);
    }
  }

  if (report.onlyInTarget.length > 0) {
    lines.push('');
    lines.push(`### Chỉ có ở \`${targetLabel}\``);
    lines.push('');
    for (const item of report.onlyInTarget) {
      lines.push(`- \`${escapeMarkdownText(item.id)}\` (${item.lifecycleStatus})`);
    }
  }

  return lines.join('\n');
}

export interface HostApiLiveTaskStatus {
  taskId: string;
  key?: string;
  status?: string;
  boardStatus?: 'todo' | 'doing' | 'review' | 'done';
  title?: string;
  url?: string;
}

const HOST_API_TASK_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const HOST_API_TASK_KEY_RE = /\b([A-Z][A-Za-z0-9]{1,7}-\d{1,5})\b/;

function extractTaskIdFromUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const match = /\/task\/([^/?#]+)\/?$/.exec(parsed.pathname);
    const segment = match?.[1];
    if (!segment) return null;
    const decoded = decodeURIComponent(segment);
    return HOST_API_TASK_ID_RE.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export function resolveHostApiTaskRef(
  entry: HostApiEntry,
  createdTasks?: Readonly<Record<string, { id: string; key: string; url: string }>>,
): { taskId: string | null; key: string | null; url: string | null } {
  const triageUrl = entry.triage?.vbotWorkTaskUrl?.trim();
  if (triageUrl) {
    const taskId = extractTaskIdFromUrl(triageUrl);
    const keyMatch = HOST_API_TASK_KEY_RE.exec(triageUrl);
    return {
      taskId,
      key: keyMatch?.[1] ?? null,
      url: triageUrl,
    };
  }
  const created = createdTasks?.[`host-api:${entry.id}`];
  if (created) {
    return {
      taskId: created.id && HOST_API_TASK_ID_RE.test(created.id) ? created.id : extractTaskIdFromUrl(created.url),
      key: created.key || null,
      url: created.url || null,
    };
  }
  return { taskId: null, key: null, url: null };
}

export function isHostApiDoneTaskStale(
  entry: HostApiEntry,
  liveTask?: HostApiLiveTaskStatus | null,
): boolean {
  if (!liveTask) return false;
  const isDone = liveTask.boardStatus === 'done' || liveTask.status === 'done';
  if (!isDone) return false;
  if (!entry.ios && !entry.android) return false;
  const lifecycle = resolveHostApiLifecycleStatus(entry);
  return lifecycle !== 'removed' && lifecycle !== 'keep_exception';
}
