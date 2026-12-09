// src/core/sdkEngine.ts
import type {
  SdkCapability,
  SdkCapabilityDomain,
  SdkCapabilityStatus,
  SdkCompatibilityStatus,
  SdkDistribution,
  SdkFlowCategory,
  SdkGroup,
  SdkLifecycleStatus,
  SdkLogicFlow,
  SdkMergeRisk,
  SdkMergeStatus,
  SdkMergeStrategy,
  SdkPackage,
  SdkPlatform,
  SdkRegistryFile,
  SdkReleaseChannel,
  SdkReleaseEntry,
  SdkReleaseStatus,
  SdkRole,
  SdkSnapshotEra,
  SdkSnapshotFlowStatus,
  SdkVisibility,
} from '../data/sdkSchema';

export const SDK_GROUP_LABELS: Record<SdkGroup, string> = {
  call: 'SDK Call theo hệ điều hành',
  miniapp: 'SDK giao tiếp Mini App',
};

export const SDK_VISIBILITY_LABELS: Record<SdkVisibility, string> = {
  private: 'Nội bộ / Host',
  public: 'Public (Khách hàng)',
};

export const SDK_PLATFORM_LABELS: Record<SdkPlatform, string> = {
  ios: 'iOS',
  android: 'Android',
  web: 'Web / JS',
  flutter: 'Flutter',
  react_native: 'React Native',
  desktop: 'Desktop',
};

export const SDK_ROLE_LABELS: Record<SdkRole, string> = {
  voip_core: 'Lõi VoIP Call',
  miniapp_client: 'Mini App Client SDK',
  miniapp_host: 'Host Bridge SDK',
};

export const SDK_DISTRIBUTION_LABELS: Record<SdkDistribution, string> = {
  xcframework: 'XCFramework',
  spm: 'Swift Package Manager',
  cocoapods: 'CocoaPods',
  cocoapods_local: 'CocoaPods (Local Path)',
  cocoapods_git: 'CocoaPods (Git Tag)',
  maven_aar: 'Maven / AAR',
  github_raw_maven: 'GitHub Raw Maven (AAR)',
  local_aar: 'Local AAR (app/libs)',
  local_module: 'Gradle Local Module',
  cloudflare_tgz: 'Cloudflare .tgz (Private)',
  npm: 'npm Package',
  git_submodule: 'Git Submodule',
};

export const SDK_LIFECYCLE_LABELS: Record<SdkLifecycleStatus, string> = {
  active: 'Đang phát triển',
  maintenance: 'Bảo trì',
  beta: 'Thử nghiệm (Beta)',
  deprecated: 'Ngừng hỗ trợ',
};

export const SDK_RELEASE_CHANNEL_LABELS: Record<SdkReleaseChannel, string> = {
  stable: 'Stable',
  rc: 'Release Candidate',
  beta: 'Beta',
  hotfix: 'Hotfix',
};

export const SDK_RELEASE_STATUS_LABELS: Record<SdkReleaseStatus, string> = {
  recommended: 'Khuyên dùng',
  supported: 'Đang hỗ trợ',
  deprecated: 'Cũ / Khuyến cáo nâng cấp',
  yanked: 'Đã thu hồi (Yanked)',
};

export const SDK_COMPAT_STATUS_LABELS: Record<SdkCompatibilityStatus, string> = {
  verified: 'Đã kiểm duyệt',
  testing: 'Đang kiểm thử',
  warning: 'Có cảnh báo',
  incompatible: 'Không tương thích',
};

export const SDK_FLOW_CATEGORY_LABELS: Record<SdkFlowCategory, string> = {
  lifecycle: 'Khởi tạo & Vòng đời',
  incoming: 'Cuộc gọi đến',
  outgoing: 'Cuộc gọi đi',
  audio_media: 'Audio / Media',
  dtmf_transfer: 'DTMF & Chuyển tiếp',
  monitoring: 'Giám sát & 1# Listen',
  hangup_cleanup: 'Ngắt máy & Dọn phiên',
  socket_auth: 'Socket & Trạng thái',
  bridge: 'Bridge JS ↔ Native',
  token_rbac: 'Token & Phân quyền',
  sandbox_bundle: 'Sandbox & Bundle',
  telemetry: 'Thông báo & Telemetry',
};

export const SDK_SNAPSHOT_ERA_LABELS: Record<SdkSnapshotEra, string> = {
  legacy: 'Legacy (Cũ)',
  previous: 'Bản trước / Baseline',
  current: 'Host Hiện tại',
  reference: 'Tham chiếu',
};

export const SDK_SNAPSHOT_FLOW_STATUS_LABELS: Record<SdkSnapshotFlowStatus, string> = {
  supported: 'Hỗ trợ đầy đủ',
  partial: 'Hỗ trợ một phần',
  missing: 'Chưa có',
  removed: 'Đã gỡ bỏ',
};

export const SDK_CAPABILITY_DOMAIN_LABELS: Record<SdkCapabilityDomain, string> = {
  call_core: 'Cuộc gọi lõi',
  audio_device: 'Âm thanh & Thiết bị',
  signaling_network: 'SIP & Kết nối mạng',
  monitoring_transfer: 'Giám sát & Chuyển máy',
  auth_session: 'Xác thực & Phiên',
  miniapp_bridge: 'Cầu nối Mini App',
  security_rbac: 'Bảo mật & Phân quyền',
  diagnostics: 'Log & Đo chất lượng',
};

export const SDK_CAPABILITY_STATUS_LABELS: Record<SdkCapabilityStatus, string> = {
  stable: 'Ổn định',
  patched: 'Đang vá tạm (Patch)',
  beta: 'Thử nghiệm',
  deprecated: 'Sắp bỏ',
  missing_in_current: 'Mất ở bản mới',
};

export const SDK_MERGE_STRATEGY_LABELS: Record<SdkMergeStrategy, string> = {
  keep_base: 'Giữ bản cũ',
  take_target: 'Lấy bản mới',
  hybrid: 'Gộp cả hai',
  drop: 'Loại bỏ',
  undecided: 'Chưa chốt',
};

export const SDK_MERGE_RISK_LABELS: Record<SdkMergeRisk, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
};

export const SDK_MERGE_STATUS_LABELS: Record<SdkMergeStatus, string> = {
  planned: 'Dự kiến',
  in_progress: 'Đang làm',
  done: 'Hoàn tất',
};

export function filterSdkCapabilities(
  capabilities: readonly SdkCapability[],
  filters: {
    domain?: 'all' | SdkCapabilityDomain;
    status?: 'all' | SdkCapabilityStatus;
    query?: string;
  },
): SdkCapability[] {
  const q = filters.query?.trim().toLowerCase() ?? '';
  return capabilities.filter((cap) => {
    if (filters.domain && filters.domain !== 'all' && cap.domain !== filters.domain) {
      return false;
    }
    if (filters.status && filters.status !== 'all' && cap.status !== filters.status) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      cap.id,
      cap.title,
      cap.plainSummary,
      cap.howToUse,
      ...cap.apiCalls,
      ...cap.events,
      ...cap.hostUsageRefs,
      ...cap.knownLimits,
      ...cap.linkedFlowIds,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterSdkFlows(
  flows: readonly SdkLogicFlow[],
  filters: { category?: 'all' | SdkFlowCategory; query?: string },
): SdkLogicFlow[] {
  const q = filters.query?.trim().toLowerCase() ?? '';
  return flows.filter((flow) => {
    if (filters.category && filters.category !== 'all' && flow.category !== filters.category) {
      return false;
    }
    if (!q) return true;
    const stepText = flow.steps
      .map((s) =>
        [s.title, s.layer, s.method ?? '', s.detail, s.guardCondition ?? '', s.codeRef ?? ''].join(
          ' ',
        ),
      )
      .join(' ');
    const haystack = [
      flow.id,
      flow.title,
      flow.trigger,
      flow.summary,
      stepText,
      ...flow.apiMethods,
      ...flow.callbacks,
      ...flow.guards,
      ...flow.edgeCases,
      ...flow.codeRefs,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface SdkDashboardStats {
  totalSdks: number;
  callSdkCount: number;
  miniAppSdkCount: number;
  totalReleases: number;
  breakingReleaseCount: number;
  deprecatedSdkCount: number;
  compatibilityWarningCount: number;
  unpublishedDriftCount: number;
  totalAlertCount: number;
}

export function computeSdkDashboardStats(registry: SdkRegistryFile): SdkDashboardStats {
  let callSdkCount = 0;
  let miniAppSdkCount = 0;
  let totalReleases = 0;
  let breakingReleaseCount = 0;
  let deprecatedSdkCount = 0;
  let unpublishedDriftCount = 0;

  for (const sdk of registry.sdks) {
    if (sdk.group === 'call') {
      callSdkCount += 1;
    } else {
      miniAppSdkCount += 1;
    }
    if (sdk.lifecycleStatus === 'deprecated') {
      deprecatedSdkCount += 1;
    }
    if (sdk.publishedVersion && sdk.publishedVersion !== sdk.currentVersion) {
      unpublishedDriftCount += 1;
    }
    totalReleases += sdk.releases.length;
    for (const rel of sdk.releases) {
      if (rel.breakingChanges.length > 0) {
        breakingReleaseCount += 1;
      }
    }
  }

  let compatibilityWarningCount = 0;
  for (const row of registry.compatibilityMatrix) {
    if (row.status === 'warning' || row.status === 'incompatible') {
      compatibilityWarningCount += 1;
    }
  }

  return {
    totalSdks: registry.sdks.length,
    callSdkCount,
    miniAppSdkCount,
    totalReleases,
    breakingReleaseCount,
    deprecatedSdkCount,
    compatibilityWarningCount,
    unpublishedDriftCount,
    totalAlertCount: compatibilityWarningCount + deprecatedSdkCount + unpublishedDriftCount,
  };
}

export interface SdkFilterOptions {
  group?: 'all' | SdkGroup;
  visibility?: 'all' | SdkVisibility;
  platform?: 'all' | SdkPlatform;
  status?: 'all' | SdkLifecycleStatus;
  query?: string;
}

export function filterSdks(
  sdks: readonly SdkPackage[],
  filters: SdkFilterOptions,
): SdkPackage[] {
  const q = filters.query?.trim().toLowerCase() ?? '';
  return sdks.filter((sdk) => {
    if (filters.group && filters.group !== 'all' && sdk.group !== filters.group) {
      return false;
    }
    if (filters.visibility && filters.visibility !== 'all' && sdk.visibility !== filters.visibility) {
      return false;
    }
    if (filters.platform && filters.platform !== 'all' && sdk.platform !== filters.platform) {
      return false;
    }
    if (filters.status && filters.status !== 'all' && sdk.lifecycleStatus !== filters.status) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      sdk.id,
      sdk.name,
      sdk.packageName,
      sdk.owner,
      sdk.summary,
      sdk.currentVersion,
      sdk.publishedVersion ?? '',
      sdk.sourceRepo ?? '',
      sdk.publishRepo ?? '',
      sdk.trackingBranch ?? '',
      sdk.minOsVersion,
      ...sdk.coreDependencies,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function sortSdkReleasesDesc(releases: readonly SdkReleaseEntry[]): SdkReleaseEntry[] {
  return releases
    .map((release, idx) => ({ release, idx }))
    .sort((a, b) => {
      const dateCmp = b.release.releaseDate.localeCompare(a.release.releaseDate);
      if (dateCmp !== 0) return dateCmp;
      return a.idx - b.idx;
    })
    .map((item) => item.release);
}

export interface FlatSdkReleaseItem {
  sdk: SdkPackage;
  release: SdkReleaseEntry;
  orderIndex: number;
}

export interface SdkReleaseFilterOptions {
  group?: 'all' | SdkGroup;
  sdkId?: string;
  channel?: 'all' | SdkReleaseChannel;
  breakingOnly?: boolean;
  query?: string;
}

export function flattenSdkReleases(
  sdks: readonly SdkPackage[],
  filters: SdkReleaseFilterOptions,
): FlatSdkReleaseItem[] {
  const q = filters.query?.trim().toLowerCase() ?? '';
  const items: FlatSdkReleaseItem[] = [];
  let idx = 0;

  for (const sdk of sdks) {
    if (filters.group && filters.group !== 'all' && sdk.group !== filters.group) {
      continue;
    }
    if (filters.sdkId && filters.sdkId !== 'all' && sdk.id !== filters.sdkId) {
      continue;
    }
    for (const release of sdk.releases) {
      const currentIdx = idx++;
      if (filters.channel && filters.channel !== 'all' && release.channel !== filters.channel) {
        continue;
      }
      if (filters.breakingOnly && release.breakingChanges.length === 0) {
        continue;
      }
      if (q) {
        const haystack = [
          sdk.id,
          sdk.name,
          sdk.packageName,
          release.version,
          release.summary,
          release.migrationNotes ?? '',
          ...release.highlights,
          ...release.fixes,
          ...release.breakingChanges,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      items.push({ sdk, release, orderIndex: currentIdx });
    }
  }

  items.sort((a, b) => {
    const dateCmp = b.release.releaseDate.localeCompare(a.release.releaseDate);
    if (dateCmp !== 0) return dateCmp;
    return a.orderIndex - b.orderIndex;
  });

  return items;
}

export function exportSdkRegistryMarkdown(
  registry: SdkRegistryFile,
  options?: { branchId?: string; group?: 'all' | SdkGroup },
): string {
  const groupFilter = options?.group ?? 'all';
  const filteredSdks = filterSdks(registry.sdks, { group: groupFilter });
  const stats = computeSdkDashboardStats(registry);
  const lines: string[] = [];

  lines.push('# Báo cáo Quản lý SDK VBot');
  lines.push('');
  if (options?.branchId) {
    lines.push(`- **Nhánh đối soát:** \`${options.branchId}\``);
  }
  lines.push(`- **Cập nhật lần cuối:** ${registry.updatedAt}`);
  lines.push(
    `- **Tổng quan:** ${stats.totalSdks} SDK (${stats.callSdkCount} Call · ${stats.miniAppSdkCount} Mini App) · ${stats.totalReleases} bản Release · ${stats.breakingReleaseCount} bản có Breaking Changes`,
  );
  lines.push('');

  lines.push('## 1. Danh mục SDK');
  lines.push('');
  lines.push('| SDK | Nhóm | Phạm vi | Nền tảng | Package | Source / Hiện tại | Published | Min hỗ trợ | Min OS | Source / Publish Repo |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const sdk of filteredSdks) {
    const pubText = sdk.publishedVersion
      ? sdk.publishedVersion !== sdk.currentVersion
        ? `\`${sdk.publishedVersion}\` (⚠️ lệch source)`
        : `\`${sdk.publishedVersion}\``
      : '-';
    const repoText = [sdk.sourceRepo, sdk.publishRepo].filter(Boolean).join(' → ') || '-';
    lines.push(
      `| ${sdk.name} (\`${sdk.id}\`) | ${SDK_GROUP_LABELS[sdk.group]} | ${SDK_VISIBILITY_LABELS[sdk.visibility]} | ${SDK_PLATFORM_LABELS[sdk.platform]} | \`${sdk.packageName}\` | \`${sdk.currentVersion}\` | ${pubText} | \`${sdk.minSupportedVersion}\` | ${sdk.minOsVersion} | ${repoText} |`,
    );
  }
  lines.push('');

  lines.push('## 2. Ma trận tương thích');
  lines.push('');
  if (registry.compatibilityMatrix.length === 0) {
    lines.push('_Chưa có dòng ma trận tương thích nào._');
  } else {
    lines.push(
      '| Host Release | Nhánh | Trạng thái | Call iOS | Call Android | VbMaSDK iOS | vb-ma-android-sdk | @vbotma/sdk | Min OS | Ghi chú |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const row of registry.compatibilityMatrix) {
      lines.push(
        `| ${row.hostRelease} | ${row.branch ?? '-'} | ${SDK_COMPAT_STATUS_LABELS[row.status]} | \`${row.callIosVersion}\` | \`${row.callAndroidVersion}\` | \`${row.miniAppHostIosVersion}\` | \`${row.miniAppHostAndroidVersion}\` | \`${row.miniAppWebSdkRange}\` | ${row.minIosOs} / ${row.minAndroidApi} | ${row.notes ?? '-'} |`,
      );
    }
  }
  lines.push('');

  lines.push('## 3. Lịch sử Release & Breaking Changes');
  lines.push('');
  const releases = flattenSdkReleases(filteredSdks, {});
  for (const { sdk, release } of releases) {
    lines.push(
      `### ${sdk.name} — v${release.version} (${release.releaseDate} · ${SDK_RELEASE_CHANNEL_LABELS[release.channel]} · ${SDK_RELEASE_STATUS_LABELS[release.status]})`,
    );
    lines.push('');
    lines.push(release.summary);
    lines.push('');
    if (release.highlights.length > 0) {
      lines.push('**Điểm mới:**');
      for (const h of release.highlights) lines.push(`- ${h}`);
      lines.push('');
    }
    if (release.fixes.length > 0) {
      lines.push('**Sửa lỗi:**');
      for (const f of release.fixes) lines.push(`- ${f}`);
      lines.push('');
    }
    if (release.breakingChanges.length > 0) {
      lines.push('**Breaking Changes:**');
      for (const b of release.breakingChanges) lines.push(`- ⚠️ ${b}`);
      if (release.migrationNotes) {
        lines.push('');
        lines.push(`> **Hướng dẫn nâng cấp:** ${release.migrationNotes}`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
