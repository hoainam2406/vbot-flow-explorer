// src/core/vbotWorkCatalog.ts
// Pure TS module with ZERO runtime relative imports (safe for Vite 8 native config loader).

export interface VbotWorkProjectCatalogItem {
  id: string;
  name: string;
  slug: string;
}

export interface VbotWorkMemberCatalogItem {
  id: string;
  name: string;
}

export type VbotWorkBoardColumn = 'todo' | 'doing' | 'review' | 'done';

export const VPMEDIA_DEFAULT_WORKSPACE_ID = 'hWPuKo7SL4lPvs176L5epSN3OStLwhtl';
export const VPMEDIA_DEFAULT_PROJECT_ID = 'us0ldnoyj97idvvhjm7wjnfs';
export const VPMEDIA_DEFAULT_PROJECT_NAME = 'vbot-mobile';
export const VPMEDIA_DEFAULT_PROJECT_SLUG = 'VbM';
export const VPMEDIA_DEFAULT_ASSIGNEE_ID = 'tam2836x9f3Icten824YV2UDcuQX4WDx';
export const VPMEDIA_DEFAULT_ASSIGNEE_NAME = 'Hoài Nam';

export const VPMEDIA_PROJECTS: readonly VbotWorkProjectCatalogItem[] = [
  { id: 'us0ldnoyj97idvvhjm7wjnfs', name: 'vbot-mobile', slug: 'VbM' },
  { id: 'qlxew83kuxowkqydnksuiphl', name: 'vbot-backend', slug: 'API' },
  { id: 'rv6fbbwdnl470qurullzjwbq', name: 'vbot-chat', slug: 'VbCh' },
  { id: 'omkrx76r7yi2r8pskthr5xay', name: 'vbot-console', slug: 'VbC' },
  { id: 'f77lnp0jxyswfuzz2piz141b', name: 'cpaas', slug: 'CPA' },
  { id: 'yuqj531656m8vzgpi2lcbttb', name: 'vbot-sdk', slug: 'VBO' },
  { id: 't9jjsvoao2jf8dk9hv9t6ndl', name: 'vbot-meet', slug: 'VM' },
  { id: 'b8o48uvpw2zu2yqfnzp01kqa', name: 'vbot-cms', slug: 'cms' },
  { id: 'd1pjycbq581ft5fd5j27c612', name: 'call-stagging', slug: 'CAL' },
  { id: 'i1f75432euvbsqyldv87x56n', name: 'qc-support', slug: 'QCS' },
  { id: 'liwzjd8cxm2momeuxd16o9go', name: 'trustconnect-vtt', slug: 'TRU' },
  { id: 'pfn35990j9voj5jc7klbgov8', name: 'trustconnect -mobile', slug: 'TCN' },
  { id: 'w54lpe0kp889lx6eqo082ql5', name: 'VBot-TĐ Bạo lực gia đình', slug: 'VBL' },
  { id: 'gwv7ntzvkgh0igwocpa7fcmg', name: 'Tammi-Hành chính công', slug: 'TCC' },
  { id: 'tq99zhmou6vucwgj5kcdia9s', name: 'Update cho vbot-work', slug: 'Vbw' },
  { id: 'hf17kgl5dstguezn1wh2geo1', name: 'Publish VBot', slug: 'PV' },
];

// Strictly { id, name } only — no emails or PII stored in repo.
export const VPMEDIA_MEMBERS: readonly VbotWorkMemberCatalogItem[] = [
  { id: 'tam2836x9f3Icten824YV2UDcuQX4WDx', name: 'Hoài Nam' },
  { id: 'ZRoLlpc0W4wk8ld1bNAf1wV2pzhsyDnH', name: 'Văn Tài' },
  { id: 'GIxtU75jiR6GQmkbNY6K0zjwGo4fVqh8', name: 'QuocDat' },
  { id: 'wPiQddslz2IgyHLDOxTbg87jqfDRCeb3', name: 'Duc Toan' },
  { id: 'VQ5IKAtezk0bEjzbfjxWAg13OsvmF44I', name: 'Độ LH' },
  { id: '3UUcJOchM0gPIVtCm9SVbNFvht7UHZtd', name: 'Lê Huấn' },
  { id: 'rgA7EjEzku62g1FIzlvOzhrrURGCjAcA', name: 'KienDT' },
  { id: 'lboM23QDF4q0fntyEYp5k1nXXuenEj26', name: 'Anh Quan' },
  { id: 'n5SrKzJkwKrmWoUztZrqbqTeeOKHJ5Le', name: 'Cảnh Lê' },
  { id: 'S0YKOwb4s3menSCgwx6ZeSatjok6ptvG', name: 'Bá Huy' },
  { id: 'hO280vhA2LOCxRLaXneR2KMvoSBbZAkH', name: 'Danh Khang' },
  { id: 'Z6TQVbJzEZqeNZCHEdADmlrYvlFd16xo', name: 'tiendung257' },
  { id: 'Vgxw6Ad1HfQyRVrfFpY9oMiLZQ3yQVbB', name: 'Tuan' },
  { id: 'B2Vaw5p5wBcJvrUwthQs4rhynzePqMji', name: 'Anh Nguyễn' },
  { id: 'M1XtVqOM9EIYUhcSn9v2krPwhBrm3bTm', name: 'Nguyễn Lan Anh' },
  { id: 'P56R8bxn3HWmxHq3R6WxvBMwWxgfGzR7', name: 'Ha Minh' },
  { id: 'Xf49GHwIFzdfFhmo0SQdn3M53jKc4chn', name: 'Linh Phương' },
  { id: 'F9Anw986beqexqo5L0QJkK1mCsdYgJMw', name: 'Nguyễn Tiến Thành' },
  { id: 'OpNddGYAfmIbYQj4XWMC6ln2GkkHPenD', name: 'vbot cskh' },
  { id: 'uTpttihy4rEaE3UgIu1G37EwTVJT7CZs', name: 'Perf Tester' },
];

export function mapVbotWorkStatusToWorkboard(
  status: string | undefined | null,
): VbotWorkBoardColumn {
  switch (status) {
    case 'in-progress':
      return 'doing';
    case 'in-review':
      return 'review';
    case 'done':
    case 'archived':
      return 'done';
    case 'to-do':
    case 'pedding':
    default:
      return 'todo';
  }
}
