import type { ParityCategory } from '../../core/parityAnalyzer';
import type {
  NodeKind,
  ParityFixTarget,
  ParityNeedsFix,
  ParityVerdict,
} from '../../data/schema';

export type VerdictFilter = 'all' | 'needs_attention' | ParityVerdict;
export type BranchDeltaFilter = 'all' | 'branch_only' | 'added' | 'updated';

export const CATEGORY_META: Record<ParityCategory, { label: string; cls: string }> = {
  ios_only: {
    label: 'Chỉ iOS',
    cls: 'border-slate-700 bg-slate-800 text-white dark:border-slate-600',
  },
  android_only: {
    label: 'Chỉ Android',
    cls: 'border-emerald-700 bg-emerald-600 text-white',
  },
  behavior_diff: {
    label: 'Khác hành vi',
    cls: 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300',
  },
  bridge_parity: {
    label: 'Khác Bridge',
    cls: 'border-indigo-300 bg-indigo-100 text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
};

export const VERDICT_STYLES: Record<
  ParityVerdict,
  {
    shortLabel: string;
    cardDesc: string;
    badgeCls: string;
    cardCls: string;
    activeCardCls: string;
    bannerCls: string;
    dotCls: string;
  }
> = {
  action_needed: {
    shortLabel: 'Lỗi / Gap',
    cardDesc: 'Lỗi hoặc thiếu contract — ưu tiên xử lý',
    badgeCls:
      'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/20 dark:text-rose-200',
    cardCls:
      'border-rose-200/90 bg-white hover:border-rose-300 dark:border-rose-500/25 dark:bg-slate-900/80 dark:hover:border-rose-500/50',
    activeCardCls:
      'border-rose-500 bg-rose-50/90 ring-2 ring-rose-500/25 dark:border-rose-400 dark:bg-rose-500/15 dark:ring-rose-400/25',
    bannerCls:
      'border-rose-200 bg-rose-50/75 text-rose-950 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-100',
    dotCls: 'bg-rose-500',
  },
  logic_diff: {
    shortLabel: 'Khác kết quả / UX',
    cardDesc: 'Khác luồng, API hoặc UX — cân nhắc đồng bộ',
    badgeCls:
      'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200',
    cardCls:
      'border-amber-200/90 bg-white hover:border-amber-300 dark:border-amber-500/25 dark:bg-slate-900/80 dark:hover:border-amber-500/50',
    activeCardCls:
      'border-amber-500 bg-amber-50/90 ring-2 ring-amber-500/25 dark:border-amber-400 dark:bg-amber-500/15 dark:ring-amber-400/25',
    bannerCls:
      'border-amber-200 bg-amber-50/75 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100',
    dotCls: 'bg-amber-500',
  },
  os_impl_only: {
    shortLabel: 'Khác OS · Cùng KQ',
    cardDesc: 'Swift vs Kotlin — logic & kết quả giống nhau',
    badgeCls:
      'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200',
    cardCls:
      'border-sky-200/90 bg-white hover:border-sky-300 dark:border-sky-500/25 dark:bg-slate-900/80 dark:hover:border-sky-500/50',
    activeCardCls:
      'border-sky-500 bg-sky-50/90 ring-2 ring-sky-500/25 dark:border-sky-400 dark:bg-sky-500/15 dark:ring-sky-400/25',
    bannerCls:
      'border-sky-200 bg-sky-50/75 text-sky-950 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-100',
    dotCls: 'bg-sky-500',
  },
  synced: {
    shortLabel: 'Đã đồng bộ',
    cardDesc: '2 bên đã khớp — chỉ ghi chú đối soát',
    badgeCls:
      'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-200',
    cardCls:
      'border-emerald-200/90 bg-white hover:border-emerald-300 dark:border-emerald-500/25 dark:bg-slate-900/80 dark:hover:border-emerald-500/50',
    activeCardCls:
      'border-emerald-500 bg-emerald-50/90 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/15 dark:ring-emerald-400/25',
    bannerCls:
      'border-emerald-200 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100',
    dotCls: 'bg-emerald-500',
  },
};

export const NEEDS_FIX_CLS: Record<ParityNeedsFix, string> = {
  yes: 'border-rose-300 bg-rose-600 text-white dark:border-rose-500',
  consider: 'border-amber-300 bg-amber-500 text-white dark:border-amber-500/80',
  no: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export const FIX_TARGET_STYLES: Record<ParityFixTarget, { shortLabel: string; cls: string }> = {
  ios: {
    shortLabel: 'Sửa iOS',
    cls: 'border-slate-700 bg-slate-800 text-white dark:border-indigo-400/50 dark:bg-indigo-500/25 dark:text-indigo-200',
  },
  android: {
    shortLabel: 'Sửa Android',
    cls: 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500/50 dark:bg-emerald-500/25 dark:text-emerald-200',
  },
  both: {
    shortLabel: 'Sửa cả 2 bên',
    cls: 'border-rose-500 bg-rose-600 text-white dark:border-rose-500/50 dark:bg-rose-500/25 dark:text-rose-200',
  },
  tbd: {
    shortLabel: 'Chờ chốt chuẩn',
    cls: 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200',
  },
  none: {
    shortLabel: 'Không cần sửa',
    cls: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
  },
};

export const KIND_LABELS: Record<NodeKind, string> = {
  module: 'Module',
  miniapp: 'Mini App',
  action: 'Thao tác',
  process: 'Xử lý',
  decision: 'Điều kiện',
  external: 'Hệ thống',
  error: 'Lỗi / Retry',
};
