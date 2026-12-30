// src/data/miniAppUiGuidelines.ts
// Single-source-of-truth Design System & UI Guidelines cho VBot Mini App (@vbotma/ui@1.8.3)

export const UI_GUIDELINES_META = {
  uiKitVersion: '1.8.3',
  updatedAt: '2026-12-25',
  baseRadiusPx: 10,
  gridUnitPx: 4,
  minTouchTargetPx: 44,
  drawerBackdropDim: 0.32,
  pushPopDurationMs: 250,
} as const;

export interface TokenSpecRow {
  id: string;
  label: string;
  twClass: string;
  value: string;
  usage: string;
  pxHint?: number;
}

export interface ElevationToken {
  level: number;
  name: string;
  twClass: string;
  usage: string;
  darkNote: string;
}

export interface TypographyToken {
  id: string;
  name: string;
  twClass: string;
  sizeLineHeight: string;
  usage: string;
  sample: string;
}

export interface SemanticColorToken {
  cssVar: string;
  twClass: string;
  lightValue: string;
  darkValue: string;
  usage: string;
}

export interface ZIndexLayer {
  zClass: string;
  level: number;
  role: string;
  examples: string;
}

export interface StateRuleSpec {
  id: string;
  state: string;
  twHint: string;
  rule: string;
  pitfall: string;
}

export interface ScreenLayoutPattern {
  id: string;
  title: string;
  summary: string;
  usedBy: string;
  keyRules: string[];
  code: string;
}

export interface DoDontRule {
  id: string;
  scope: 'iOS WKWebView' | 'Android WebView' | 'i18n (vi/en/my)' | 'Interaction & Motion';
  doText: string;
  dontText: string;
}

export const PADDING_TOKENS: readonly TokenSpecRow[] = [
  { id: 'pad-page', label: 'Lề ngang màn hình (Page gutter)', twClass: 'px-4', value: '16px', usage: 'Mọi trang danh sách, chi tiết, form đều căn thẳng mép 16px.', pxHint: 16 },
  { id: 'pad-card', label: 'Card chuẩn (Card)', twClass: 'p-4', value: '16px', usage: 'Đệm đều 4 cạnh (khớp vb-ma-ui card.svelte).', pxHint: 16 },
  { id: 'pad-row', label: 'Hàng danh sách / Card gọn', twClass: 'px-3 py-2.5', value: '12px × 10px', usage: 'List item có avatar, icon hoặc nút bấm nhanh.', pxHint: 12 },
  { id: 'pad-input', label: 'Input / Control', twClass: 'h-11 px-3', value: 'Cao 44px · ngang 12px', usage: 'Đạt chuẩn vùng chạm tối thiểu iOS 44px (input.svelte).', pxHint: 12 },
  { id: 'pad-drawer', label: 'Bottom Sheet / Drawer', twClass: 'px-4 pb-[calc(16px+env(safe-area-inset-bottom))]', value: '16px + safe-area', usage: 'Luôn cộng safe-area đáy cho iPhone có home indicator.', pxHint: 16 },
  { id: 'pad-dialog', label: 'Dialog / Popup', twClass: 'p-6', value: '24px', usage: 'Khớp dialog-content.svelte.', pxHint: 24 },
  { id: 'pad-badge', label: 'Badge / Chip nhỏ', twClass: 'px-2 py-0.5', value: '8px × 2px', usage: 'Khớp badge.svelte.', pxHint: 8 },
];

export const SPACING_TOKENS: readonly TokenSpecRow[] = [
  { id: 'sp-section', label: 'Giữa 2 Section lớn', twClass: 'space-y-4', value: '16px (lớn: 20px / space-y-5)', usage: 'Giữa khối tìm kiếm, lịch làm việc, danh sách chính.', pxHint: 16 },
  { id: 'sp-title', label: 'Tiêu đề Section → Card/List', twClass: 'mb-2 px-1', value: '8px (thụt ngang 4px)', usage: 'Nhãn section thẳng mắt với bo góc card bên dưới.', pxHint: 8 },
  { id: 'sp-card-gap', label: 'Các item trong cùng Card', twClass: 'gap-2.5', value: '10px / space-y-2 (8px)', usage: 'Khớp vb-ma-ui card.svelte (gap-2.5).', pxHint: 10 },
  { id: 'sp-label', label: 'Icon ↔ Chữ / Label ↔ Input', twClass: 'gap-2', value: '8px / space-y-1.5 (6px)', usage: 'Gắn kết trực quan giữa nhãn và ô nhập.', pxHint: 8 },
  { id: 'sp-actions', label: 'Nhóm nút hành động', twClass: 'gap-2', value: '8px (rộng: 12px / gap-3)', usage: 'Thanh nút Hủy / Lưu chân Drawer hoặc Dialog.', pxHint: 8 },
];

export const RADIUS_TOKENS: readonly TokenSpecRow[] = [
  { id: 'rad-sm', label: 'Nhỏ (--radius-sm)', twClass: 'rounded-sm', value: '6px', usage: 'Tag nhỏ, nút đóng icon nhỏ.', pxHint: 6 },
  { id: 'rad-md', label: 'Trung bình (--radius-md)', twClass: 'rounded-md', value: '8px', usage: 'Button, Input, Select, tab item.', pxHint: 8 },
  { id: 'rad-lg', label: 'Lớn (--radius-lg)', twClass: 'rounded-lg', value: '10px', usage: 'Dialog, Drawer bo 2 góc trên (rounded-t-[10px]).', pxHint: 10 },
  { id: 'rad-xl', label: 'Rất lớn (--radius-xl)', twClass: 'rounded-xl', value: '14px', usage: 'Card, khối nhóm thông tin (card.svelte).', pxHint: 14 },
  { id: 'rad-full', label: 'Pill / Tròn', twClass: 'rounded-full', value: '9999px', usage: 'Badge, Avatar, Chip, thanh kéo Drawer (w-[60px] h-1.5), Capsule.', pxHint: 9999 },
];

export const ELEVATION_TOKENS: readonly ElevationToken[] = [
  { level: 0, name: 'Phẳng (Flat)', twClass: 'shadow-none border border-border', usage: 'Card, danh sách, khối nội dung tĩnh.', darkNote: 'Dùng viền border (white/10%) thay đổ bóng.' },
  { level: 1, name: 'Nhẹ (Subtle)', twClass: 'shadow-xs', usage: 'Button, Input (khớp button.svelte, input.svelte).', darkNote: 'Tạo độ nổi vừa đủ khi chạm.' },
  { level: 2, name: 'Nổi (Raised)', twClass: 'shadow-sm border border-border', usage: 'Sticky Header khi cuộn, Popover, Dropdown, Toast.', darkNote: 'Luôn kèm border để tách nền rõ ở Dark Mode.' },
  { level: 3, name: 'Lớp phủ (Overlay)', twClass: 'shadow-lg bg-black/32', usage: 'Dialog, Drawer / Bottom Sheet, FAB.', darkNote: 'Backdrop dim 0.32 đồng bộ Android Native (2ce3858d).' },
];

export const TYPOGRAPHY_TOKENS: readonly TypographyToken[] = [
  { id: 'ty-xs', name: 'Footnote (iOS)', twClass: 'text-xs', sizeLineHeight: '13px / 18px', usage: 'Chú thích phụ, timestamp, badge, mô tả ngắn.', sample: 'Cập nhật lúc 09:45 · Đồng bộ thành công' },
  { id: 'ty-sm', name: 'Subheadline (iOS)', twClass: 'text-sm', sizeLineHeight: '15px / 20px', usage: 'Nhãn form, tên dòng danh sách phụ, nội dung card gọn.', sample: 'Trần Văn B · 0909 111 222' },
  { id: 'ty-base', name: 'Body (iOS)', twClass: 'text-base', sizeLineHeight: '17px / 22px', usage: 'Nội dung chính, tiêu đề hàng danh sách quan trọng.', sample: 'Danh sách cuộc gọi & Khách hàng CRM' },
  { id: 'ty-num', name: 'Số thẳng cột', twClass: 'tabular-nums', sizeLineHeight: 'font-variant-numeric', usage: 'SĐT, bộ đếm giây cuộc gọi, giờ hẹn tự động.', sample: '0909 111 222 · 00:42 · (15:30)' },
];

export const SEMANTIC_COLOR_TOKENS: readonly SemanticColorToken[] = [
  { cssVar: '--background', twClass: 'bg-background', lightValue: 'oklch(1 0 0)', darkValue: 'oklch(0.145 0 0)', usage: 'Nền trang chính & html/body.' },
  { cssVar: '--card', twClass: 'bg-card', lightValue: 'oklch(1 0 0)', darkValue: 'oklch(0.205 0 0)', usage: 'Bề mặt thẻ thông tin, danh sách nổi.' },
  { cssVar: '--foreground', twClass: 'text-foreground', lightValue: 'oklch(0.145 0 0)', darkValue: 'oklch(0.985 0 0)', usage: 'Chữ chính có độ tương phản cao.' },
  { cssVar: '--muted', twClass: 'bg-muted', lightValue: 'oklch(0.97 0 0)', darkValue: 'oklch(0.269 0 0)', usage: 'Nền phụ, grabber Drawer, skeleton.' },
  { cssVar: '--muted-foreground', twClass: 'text-muted-foreground', lightValue: 'oklch(0.556 0 0)', darkValue: 'oklch(0.708 0 0)', usage: 'Chữ phụ, mô tả, placeholder.' },
  { cssVar: '--primary', twClass: 'bg-primary', lightValue: 'oklch(0.205 0 0)', darkValue: 'oklch(0.922 0 0)', usage: 'Nút CTA chính.' },
  { cssVar: '--secondary', twClass: 'bg-secondary', lightValue: 'oklch(0.97 0 0)', darkValue: 'oklch(0.269 0 0)', usage: 'Nút phụ, vùng nhấn thứ cấp.' },
  { cssVar: '--destructive', twClass: 'bg-destructive', lightValue: 'oklch(0.577 0.245 27.325)', darkValue: 'oklch(0.704 0.191 22.216)', usage: 'Hành động xóa, cảnh báo lỗi nghiêm trọng.' },
  { cssVar: '--border', twClass: 'border-border', lightValue: 'oklch(0.922 0 0)', darkValue: 'oklch(1 0 0 / 10%)', usage: 'Viền card, đường phân cách, ô nhập.' },
  { cssVar: '--input', twClass: 'border-input', lightValue: 'oklch(0.922 0 0)', darkValue: 'oklch(1 0 0 / 15%)', usage: 'Viền mặc định của input/select.' },
  { cssVar: '--ring', twClass: 'ring-ring', lightValue: 'oklch(0.708 0 0)', darkValue: 'oklch(0.556 0 0)', usage: 'Vòng focus khi người dùng chọn ô nhập.' },
];

export const ICON_SIZE_TOKENS: readonly TokenSpecRow[] = [
  { id: 'ic-16', label: 'Nhỏ', twClass: 'size-4', value: '16px', usage: 'Trong Button, Input, Badge, Chip.', pxHint: 16 },
  { id: 'ic-20', label: 'Chuẩn', twClass: 'size-5', value: '20px', usage: 'Trong Header, hàng danh sách, Tab.', pxHint: 20 },
  { id: 'ic-24', label: 'Lớn', twClass: 'size-6', value: '24px', usage: 'FAB, icon hành động chính.', pxHint: 24 },
  { id: 'ic-empty', label: 'Minh họa', twClass: 'size-12', value: '40–48px', usage: 'Empty State / Error State giữa màn hình.', pxHint: 48 },
];

export const Z_INDEX_LAYERS: readonly ZIndexLayer[] = [
  { zClass: 'z-10', level: 10, role: 'Sticky nội dung', examples: 'Thanh tìm kiếm, tiêu đề nhóm khi cuộn.' },
  { zClass: 'z-20', level: 20, role: 'Chrome cố định', examples: 'Header trên cùng, thanh action cố định đáy.' },
  { zClass: 'z-30', level: 30, role: 'Hành động nổi', examples: 'FAB thêm mới, Capsule trạng thái.' },
  { zClass: 'z-40', level: 40, role: 'Menu tạm thời', examples: 'Dropdown, Popover, Select menu.' },
  { zClass: 'z-50', level: 50, role: 'Lớp phủ modal', examples: 'Drawer / Bottom Sheet, Dialog + backdrop bg-black/32.' },
  { zClass: 'z-[60]', level: 60, role: 'Toast hệ thống', examples: 'Sonner Toast — luôn nổi trên cả Drawer và Dialog.' },
];

export const STATE_MATRIX_RULES: readonly StateRuleSpec[] = [
  { id: 'st-loading', state: 'Loading', twHint: 'animate-pulse bg-muted / disabled', rule: 'Lần tải đầu dùng Skeleton; khi bấm nút hành động dùng spinner inline + disabled.', pitfall: 'Tránh nháy text "Không có dữ liệu" trước khi API trả về.' },
  { id: 'st-empty', state: 'Empty', twHint: 'py-12 px-4 text-center', rule: 'Tách rõ "Chưa có dữ liệu" (có CTA tạo mới) và "Không khớp bộ lọc" (có nút Xóa lọc).', pitfall: 'Không dùng chung 1 câu báo lỗi cho cả 2 trường hợp.' },
  { id: 'st-error', state: 'Error / 5xx / Offline', twHint: 'text-destructive + nút Thử lại', rule: 'Hiển thị thông báo thân thiện tiếng Việt/Anh/Myanmar kèm nút Thử lại (đặc biệt lỗi Transient 5xx/429).', pitfall: 'Không đổ raw JSON hoặc stack trace trực tiếp ra UI.' },
  { id: 'st-active', state: 'Active / Pressed', twHint: 'active:opacity-70 / active:bg-accent', rule: 'Mọi nút và hàng bấm được phải có phản hồi chạm tức thì.', pitfall: 'WebView mobile không có hover thật nên chỉ viết hover: là thiếu phản hồi.' },
  { id: 'st-disabled', state: 'Disabled', twHint: 'opacity-50 pointer-events-none', rule: 'Thống nhất độ mờ 50% và khóa tương tác khi đang gửi lệnh.', pitfall: 'Đừng quên khóa cả sự kiện click trên wrapper cha.' },
];

export const SCREEN_LAYOUT_PATTERNS: readonly ScreenLayoutPattern[] = [
  {
    id: 'list-ptr',
    title: '1. Danh sách + Tìm kiếm + Pull-to-Refresh',
    summary: 'Mẫu chuẩn cho danh bạ, CRM, lịch sử cuộc gọi và danh sách Ticket.',
    usedBy: 'vb-ma-user-contact, vb-ma-crm, vb-ma-user-history-call',
    keyRules: [
      'Inner wrapper trong PullToRefresh bắt buộc flex flex-col h-full.',
      'Mọi phần tử text truncate nằm trong flex phải có min-w-0 ở container cha.',
      'Số điện thoại và thời gian dùng tabular-nums.',
    ],
    code: `<main class="flex h-[100dvh] flex-col bg-background text-foreground">
  <div class="sticky top-0 z-10 border-b border-border bg-background px-4 py-2.5">
    <Input class="h-11 rounded-md px-3" placeholder="Tìm kiếm..." />
  </div>
  <PullToRefresh onRefresh={reload}>
    <div class="flex h-full flex-col space-y-4 px-4 py-4">
      {#each items as item (item.id)}
        <button class="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-left active:bg-accent">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{item.name}</p>
            <p class="truncate text-xs tabular-nums text-muted-foreground">{item.phone}</p>
          </div>
        </button>
      {/each}
    </div>
  </PullToRefresh>
</main>`,
  },
  {
    id: 'detail-sticky',
    title: '2. Chi tiết + Thanh hành động cố định đáy',
    summary: 'Nội dung cuộn độc lập, nút CTA chính luôn nổi ở đáy có safe-area iOS.',
    usedBy: 'vb-ma-ticket, chi tiết khách hàng, cấu hình',
    keyRules: [
      'Dùng h-[100dvh] thay 100vh để không bị thanh điều hướng che nút đáy.',
      'Footer cộng env(safe-area-inset-bottom) và giữ z-20.',
    ],
    code: `<main class="flex h-[100dvh] flex-col bg-background text-foreground">
  <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
    <section class="rounded-xl border border-border bg-card p-4 space-y-2.5">
      <h2 class="text-sm font-semibold">Thông tin chung</h2>
      <p class="text-sm text-muted-foreground break-words">{detail.note}</p>
    </section>
  </div>
  <footer class="z-20 border-t border-border bg-background px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
    <div class="flex gap-2">
      <Button variant="outline" class="min-h-11 flex-1">Hủy</Button>
      <Button class="min-h-11 flex-1">Lưu thay đổi</Button>
    </div>
  </footer>
</main>`,
  },
  {
    id: 'drawer-sheet',
    title: '3. Bottom Sheet / Drawer tạo & chọn',
    summary: 'Bo 2 góc trên 10px, grabber 60×6px, backdrop dim 0.32 khớp Android Native.',
    usedBy: 'vb-ma-user-status, vb-ma-user-contact',
    keyRules: [
      'Dùng rounded-t-[10px], thanh kéo w-[60px] h-1.5 rounded-full bg-muted.',
      'Backdrop dim bg-black/32 (đồng bộ commit 2ce3858d).',
      'Form bên trong cuộn riêng để bàn phím ảo không che ô đang nhập.',
    ],
    code: `<Drawer.Content class="rounded-t-[10px] border bg-background shadow-lg">
  <div class="mx-auto mt-4 h-1.5 w-[60px] shrink-0 rounded-full bg-muted"></div>
  <div class="max-h-[75dvh] space-y-4 overflow-y-auto px-4 py-4">
    <div class="space-y-1.5">
      <label class="text-sm font-medium">Lý do tạm nghỉ</label>
      <Input class="h-11 rounded-md px-3" placeholder="Nhập ghi chú..." />
    </div>
  </div>
  <div class="flex gap-2 border-t border-border px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
    <Button variant="outline" class="min-h-11 flex-1">Đóng</Button>
    <Button class="min-h-11 flex-1">Xác nhận</Button>
  </div>
</Drawer.Content>`,
  },
  {
    id: 'embedded-vs-modal',
    title: '4. Chế độ nhúng Tab (embedded) vs Modal độc lập',
    summary: 'Tránh 2 thanh Header chồng nhau và đảm bảo Back Native đóng đúng lớp.',
    usedBy: 'vb-ma-user-contact (embedded), vb-ma-user-status (modal)',
    keyRules: [
      'Khi startParam === "embedded", ẩn Header của Mini App.',
      'Xử lý back_button_pressed theo thứ tự: đóng Drawer/Dialog -> pop route -> close().',
    ],
    code: `const isEmbedded = launchParams.startParam === 'embedded';

function handleNativeBack() {
  if (drawerOpen) { drawerOpen = false; return; }
  if (canGoBack) { history.back(); return; }
  close();
}

{#if !isEmbedded}
  <Header title="Danh bạ cá nhân" onBack={handleNativeBack} />
{/if}`,
  },
];

export const WEBVIEW_DO_DONT_RULES: readonly DoDontRule[] = [
  {
    id: 'ios-color-mix',
    scope: 'iOS WKWebView',
    doText: 'Dùng rgba() hoặc class opacity của Tailwind (vd bg-black/32).',
    dontText: 'Không dùng color-mix() vì lỗi hiển thị trên iOS WKWebView đời cũ.',
  },
  {
    id: 'ios-dvh',
    scope: 'iOS WKWebView',
    doText: 'Dùng h-[100dvh], min-h-11 min-w-11 (44×44px) và env(safe-area-inset-bottom).',
    dontText: 'Không dùng h-screen / 100vh hoặc nút icon nhỏ hơn 44px.',
  },
  {
    id: 'ios-select',
    scope: 'iOS WKWebView',
    doText: 'Tắt user-select toàn trang nhưng bật lại cho input, textarea, SĐT, mã Ticket.',
    dontText: 'Không chặn copy trên mã lỗi, SĐT hoặc ô nhập liệu.',
  },
  {
    id: 'and-theme',
    scope: 'Android WebView',
    doText: 'Dùng semantic tokens (bg-background, bg-card, border-border) và lắng nghe theme_changed.',
    dontText: 'Không hardcode bg-white, text-black, #ffffff làm vỡ Dark Mode.',
  },
  {
    id: 'and-back',
    scope: 'Android WebView',
    doText: 'Ưu tiên đóng Drawer/Dialog trước khi gọi close() khi nhận back_button_pressed.',
    dontText: 'Không thoát thẳng Mini App làm mất dữ liệu form đang nhập.',
  },
  {
    id: 'i18n-my',
    scope: 'i18n (vi/en/my)',
    doText: 'Dùng min-h-* + leading-normal và min-w-0 cho container flex chứa text truncate.',
    dontText: 'Không khóa cứng h-8 / leading-none vì chữ Myanmar cao và dài hơn tiếng Việt.',
  },
  {
    id: 'motion',
    scope: 'Interaction & Motion',
    doText: 'Dùng transition push/pop 250ms ease-out và phản hồi chạm active:opacity-70.',
    dontText: 'Không dùng opacity fade cho navigation iOS hoặc chỉ đặt hiệu ứng hover:.',
  },
];

export const UI_REVIEW_CHECKLIST: readonly string[] = [
  'Đã dùng semantic tokens (bg-background, bg-card, text-foreground, border-border) — không hardcode bg-white / #xxx.',
  'Đạt chuẩn lưới 4px: lề ngang px-4 (16px), Card p-4 (16px), giữa các section space-y-4 (16px).',
  'Đúng thang bo góc: Button/Input 8px (rounded-md), Drawer 10px trên, Card 14px (rounded-xl), Badge pill.',
  'Đúng elevation: Card phẳng có viền; Drawer/Dialog shadow-lg + backdrop dim 0.32.',
  'Vùng chạm tối thiểu 44×44px (min-h-11) và có trạng thái active: khi bấm.',
  'Không dùng color-mix() và đã kiểm tra với h-[100dvh] + env(safe-area-inset-bottom).',
  'Đã kiểm tra 5 trạng thái: Loading (Skeleton), Empty (không dữ liệu / không khớp lọc), Error (có Thử lại), Active, Disabled.',
  'Đã kiểm tra đa ngôn ngữ vi / en / my (chữ Myanmar không bị cắt dấu) và số thẳng cột tabular-nums.',
  'Đã xử lý chế độ embedded (ẩn header) và back_button_pressed đóng modal trước khi close().',
];

export function exportMiniAppUiGuidelinesMarkdown(): string {
  const lines = [
    `# VBot Mini App UI Guidelines (\`@vbotma/ui\` v${UI_GUIDELINES_META.uiKitVersion})`,
    `> Cập nhật: ${UI_GUIDELINES_META.updatedAt} · Base radius: ${UI_GUIDELINES_META.baseRadiusPx}px · Lưới: ${UI_GUIDELINES_META.gridUnitPx}px · Min touch target: ${UI_GUIDELINES_META.minTouchTargetPx}px · Backdrop dim: ${UI_GUIDELINES_META.drawerBackdropDim}`,
    '',
    '## 1. Padding (Đệm trong)',
    '| Vị trí | Class | Giá trị | Ghi chú |',
    '| --- | --- | --- | --- |',
    ...PADDING_TOKENS.map((t) => `| ${t.label} | \`${t.twClass}\` | ${t.value} | ${t.usage} |`),
    '',
    '## 2. Khoảng cách giữa các phần (Spacing)',
    '| Mức độ | Class | Giá trị | Ghi chú |',
    '| --- | --- | --- | --- |',
    ...SPACING_TOKENS.map((t) => `| ${t.label} | \`${t.twClass}\` | ${t.value} | ${t.usage} |`),
    '',
    '## 3. Bo góc (Border Radius)',
    '| Token | Class | Giá trị | Áp dụng |',
    '| --- | --- | --- | --- |',
    ...RADIUS_TOKENS.map((t) => `| ${t.label} | \`${t.twClass}\` | ${t.value} | ${t.usage} |`),
    '',
    '## 4. Đổ bóng & Độ nổi (Elevation / Shadow)',
    '| Tầng | Class | Dùng khi | Dark Mode |',
    '| --- | --- | --- | --- |',
    ...ELEVATION_TOKENS.map((e) => `| Level ${e.level} — ${e.name} | \`${e.twClass}\` | ${e.usage} | ${e.darkNote} |`),
    '',
    '## 5. Typography & Màu Semantic',
    ...TYPOGRAPHY_TOKENS.map((t) => `- **${t.name}** (\`${t.twClass}\`, ${t.sizeLineHeight}): ${t.usage}`),
    '',
    ...SEMANTIC_COLOR_TOKENS.map((c) => `- \`${c.cssVar}\` (\`${c.twClass}\`): Light \`${c.lightValue}\` · Dark \`${c.darkValue}\` — ${c.usage}`),
    '',
    '## 6. Icon Size & Thang z-index',
    ...ICON_SIZE_TOKENS.map((i) => `- **${i.label}** (\`${i.twClass}\` / ${i.value}): ${i.usage}`),
    '',
    ...Z_INDEX_LAYERS.map((z) => `- \`${z.zClass}\` (${z.role}): ${z.examples}`),
    '',
    '## 7. Quy chuẩn 5 trạng thái màn hình',
    ...STATE_MATRIX_RULES.map((s) => `- **${s.state}** (\`${s.twHint}\`): ${s.rule} _(Tránh: ${s.pitfall})_`),
    '',
    '## 8. Quy tắc WebView iOS / Android & i18n (vi/en/my)',
    ...WEBVIEW_DO_DONT_RULES.map((r) => `- **[${r.scope}]** ✅ ${r.doText} | ❌ ${r.dontText}`),
    '',
    '## 9. Checklist Review UI trước phát hành',
    ...UI_REVIEW_CHECKLIST.map((item) => `- [ ] ${item}`),
  ];
  return lines.join('\n');
}

export function exportMiniAppAiUiRules(): string {
  return [
    `# VBot Mini App UI Rules (Svelte 5 + @vbotma/ui@${UI_GUIDELINES_META.uiKitVersion})`,
    '- Grid: 4px. Page gutter: `px-4` (16px). Card padding: `p-4` (16px). Section spacing: `space-y-4` (16px). Card internal gap: `gap-2.5` (10px). Input height: `h-11 px-3` (44px touch target).',
    '- Radius (base `--radius: 10px`): Button/Input `rounded-md` (8px), Dialog/Drawer top `rounded-lg` / `rounded-t-[10px]` (10px), Card `rounded-xl` (14px), Badge/Avatar/Pill `rounded-full`.',
    '- Elevation: Card flat `shadow-none border border-border`; Button/Input `shadow-xs`; Sticky Header/Popover `shadow-sm border border-border`; Drawer/Dialog `shadow-lg` with backdrop `bg-black/32`.',
    '- Colors: ALWAYS use semantic tokens (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `bg-destructive`). NEVER hardcode `bg-white`, `text-black`, or raw hex colors.',
    '- Typography: iOS scale (`text-xs` 13/18, `text-sm` 15/20, `text-base` 17/22). ALWAYS apply `tabular-nums` to phone numbers, timers, and countdowns.',
    '- Z-index: sticky `z-10`, header/footer `z-20`, FAB/capsule `z-30`, dropdown/popover `z-40`, drawer/dialog `z-50`, Sonner toast `z-[60]`.',
    '- WebView compatibility: NEVER use `color-mix()` (use `rgba()` or Tailwind opacity). Use `h-[100dvh]` (not `100vh`), `env(safe-area-inset-bottom)` for bottom bars/drawers, and `flex flex-col h-full` inside `PullToRefresh`.',
    '- Touch & i18n (`vi`/`en`/`my`): Minimum 44x44px hit targets, add `active:opacity-70` or `active:bg-accent`. NEVER lock rigid `height` / `leading-none` on buttons/chips (Myanmar glyphs are tall); always use `min-w-0` on flex parents of `truncate` text.',
    '- States: Loading = Skeleton + disabled inline spinner; Empty = differentiate no-data vs no-filter-match; Error = friendly message + Retry button (no raw JSON).',
    '- Navigation: Hide Mini App Header when `startParam === "embedded"`; on `back_button_pressed`, close Drawer/Dialog first -> pop route -> `close()`.',
  ].join('\n');
}
