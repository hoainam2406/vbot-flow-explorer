# VBot App Flow Explorer

Ứng dụng web tĩnh **Vue 3 + TypeScript + Vite** giúp trực quan hóa toàn bộ chức năng, luồng nghiệp vụ và xử lý kỹ thuật của ứng dụng **VBot (iOS & Android — đồng bộ nhánh `Nam-dev`)** trên **một biểu đồ cây–luồng thống nhất (Expand / Collapse)**.

- **Không cần Backend / Database:** Toàn bộ dữ liệu luồng nằm trong `data/*.json` và được kiểm tra tính toàn vẹn bằng `zod` ngay lúc dev/build.
- **2 bản build độc lập trên 1 mã nguồn (OWASP A01):**
  - `BUILD_TARGET=public` → Xuất bản `dist-public/` cho khách hàng / đối tác / người dùng mới: loại bỏ hoàn toàn node/edge/media/scenario `tech`, tự động nối tắt cạnh ẩn để luồng không bị đứt, xóa bỏ `techLabel`, `techBranch`, `codeRefs`, `summary.tech`, `apisOrEvents`, `byPlatform`, `miniAppBridge` và tắt toàn bộ giao diện kỹ thuật ngay lúc biên dịch.
  - `BUILD_TARGET=internal` → Xuất bản `dist-internal/` cho đội ngũ nội bộ (Dev, QA, BA, PM): mặc định mở chế độ **Kỹ thuật** (`iOS | Android | So sánh`), hỗ trợ chuyển nhánh (`Nam-dev` / `Nam-dev-SBSI`), lưu tùy chọn vào `localStorage`, đồng thời vẫn chuyển qua lại `Tổng quan | Kỹ thuật` nhanh trên `TopBar`.

> **Lưu ý Threat Model — Admin Access Gate:** Bản `internal` có cổng khóa mặc định chế độ chỉ xem Mini App Studio (mở khóa bằng 5 lần click vào logo + passcode). Đây là **UX gate phía client** (`SHA-256` + `localStorage`) để tránh mở nhầm, **không** thay thế xác thực phía server — tuyệt đối không đưa bí mật hoặc PII thật vào `dist-internal/`. Trên CI có thể bật cờ `STRICT_ADMIN_PASSCODE=1` để fail build nếu thiếu secret `VITE_ADMIN_PASSCODE` / `VITE_ADMIN_PASSCODE_HASH`.

---

## Tính năng chính

- **Biểu đồ Expand / Collapse thống nhất (`@vue-flow/core` + `@dagrejs/dagre`):**
  - Bấm nút `+N` / `−` ở mép phải node (hoặc double-click vào node có nhánh con) để bung/thu gọn trực tiếp trên canvas; Dagre tự dàn lại vị trí và tự động `fitView`.
  - **Chỉ mở 1 nhánh (Accordion Mode)** (mặc định bật): tự thu gọn nhánh anh em cùng cấp và các tầng con của nó khi mở nhánh mới (có nút tắt trên `TopBar` để mở nhiều nhánh đối chiếu).
  - **Focus nhánh, Breadcrumb & Full URL Deep-link (`#/?mode=&platform=&branch=&focus=&node=&view=&bridge=&app=&component=&gtab=&tab=&detail=&sdk=&cbView=&cbTab=&cbFile=&cbPlaybook=`):** Hỗ trợ chia sẻ đúng ngữ cảnh cho cả Flow Canvas, Mini App Studio / UI Kit Playground (`bridge=ui-kit&component=...`), SDK Manager, Codebase Navigator (`cbView=registry&cbTab=playbooks&cbPlaybook=...`), Parity Matrix và Governance Hub, kèm nút **Copy link** trên header các workspace.
- **Đa nhánh dữ liệu (`Nam-dev` & `Nam-dev-SBSI`):**
  - `Nam-dev`: 6 nhánh chính, 43 subtree, 8 SDK / 31 releases, 100 file / 172 symbol / 13 playbook.
  - `Nam-dev-SBSI`: 6 nhánh chính, 44 subtree, 8 SDK / 31 releases, 112 file / 196 symbol / 14 playbook.
- **Nhãn kép `label` / `techLabel` & Onboarding trực quan:**
  - Chế độ **Tổng quan / Public** hiển thị tên nghiệp vụ thuần Việt dễ hiểu (`label`), tự động ẩn các nút ảnh thu gọn khi chưa có file ảnh thật trong `public/media/`.
  - Chế độ **Kỹ thuật** hiển thị tên chuyên sâu (`techLabel`) kèm badge nhánh đồng bộ (`Nam-dev`) trên `TopBar`.
  - Thanh gợi ý thao tác ở góc trên-trái canvas (nhấn **Mở thử Gọi thoại**, hoặc đóng lại để lưu vào `localStorage`), nút **Chú giải** màu sắc thẻ & badge ở góc dưới-phải, và modal **Hướng dẫn & Từ điển kỹ thuật VBot** (lộ trình 10 phút cho Dev mới + tra cứu 13 thuật ngữ VBot).
- **Đối chiếu đa nền tảng iOS ↔ Android (`iOS | Android | So sánh`) & Bảng Chênh lệch (`ParityMatrixModal`):**
  - Chuyển đổi giữa **iOS**, **Android**, hoặc **So sánh** song song ngay trên biểu đồ và trong `TechDetailPanel`.
  - Mở bảng **Chênh lệch** để lọc mọi điểm khác biệt giữa iOS (`Swift / TelephoneSDK (PJSIP) / CallKit / WKWebView`) và Android (`Kotlin / PJSIP / CallStyle FSI / WebView`) và nhảy thẳng tới node tương ứng.
- **Cầu nối Host App ↔ Mini App (`data/miniapps.json` SSOT, `MiniAppBridgeModal` & UI Kit Playground):**
  - Biểu diễn lá `Mini App` chuyên biệt cùng danh sách hàm gọi 2 chiều Host ↔ JS SDK (`hostFnByPlatform`, `miniAppFn`), schema/ví dụ Payload & Response JSON thật kèm nút **Copy** nhanh.
  - Bổ sung modal **Cầu nối Mini App** (bản Internal/Kỹ thuật): gồm **Dev Studio Sandbox** (hỗ trợ `devUrl` lưu chung trong `data/miniapps.json`, iframe cứng hóa chống self-framing & kiểm tra chặt `event.origin`), **Trình chạy thử 8 luồng 4 làn SVG động**, **Tra cứu Core Protocol `@vbotma/sdk`**, **UI Kit Playground (`@vbotma/ui@1.8.3`, 61 component)**, **Danh mục đầy đủ 43 Mini App** (`data/miniapps.json` là nguồn sự thật duy nhất — target SDK `1.3.3` / UI `1.8.3`, hỗ trợ thêm/sửa/xóa ghi đĩa atomic & quét drift `vb-ma-*`), **Tab Quản lý Quyền (RBAC)**, **Validator / Starter Generator** và xuất Spec Markdown (`.md`).
- **SDK Manager, Codebase & Task Navigator & Governance Hub (bản Internal):**
  - **SDK Manager:** Theo dõi 8 SDK Call & Mini App, 31 releases, changelog, compatibility matrix, so sánh phiên bản và sơ đồ kiến trúc.
  - **Codebase & Task Navigator:** Bản đồ nguồn 100–112 file, 172–196 symbol, 13–14 playbook tác vụ kèm Source Peek cục bộ.
  - **Governance Hub (8 tab):** Tổng quan Dev, Bảng node hàng loạt, Dev Workboard VbM, API Atlas, Log Tracer, Flow Snapshot Diff, Data Health & QA Release Hub.
- **Unified Omni-Search (`Cmd / Ctrl + K`):**
  - Tìm xuyên suốt 5 miền dữ liệu: **Flow Nodes**, **Mini Apps** (`@ma`), **UI Kit Components** (`@ui`), **SDK Packages & Releases** (`@sdk`), **Codebase Files/Symbols/Playbooks** (`@code`), cùng command palette (`>`). Module tìm kiếm mở rộng được nạp lazy sau `__ENABLE_TECH_MODE__` để không rò rỉ sang bản `public`.
- **Side Drawer chi tiết, Lịch sử `← Quay lại` & Copy 1-click:**
  - Click vào thân node để mở `DetailDrawer`; khi bấm các chip **Liên kết chéo (`relatedNodeIds`)** có nút **`← Quay lại`** ở đầu drawer để quay lại node vừa xem trước đó.
  - Trong chế độ kỹ thuật, từng dòng `codeRefs` và các khối ví dụ JSON đều có nút **Copy 1-click**.
  - `MediaGallery` hỗ trợ ảnh (`.webp`, `.png`) và video lặp (`.mp4`, `.webm`), khung giả lập điện thoại (`frame: "phone"`) và `MediaLightbox` phóng to toàn màn hình.
- **Xuất sơ đồ & tài liệu (`ExportMenu` + Drawer Actions):**
  - Xuất toàn bộ khung nhìn hiện tại ra ảnh **PNG (2×)**, vector **SVG**, hoặc tải/copy **Markdown (`.md`)** (tự động tách sạch nội dung Tổng quan hoặc đầy đủ Kỹ thuật theo chế độ đang xem).
- **Chạy thử kịch bản (`ScenarioBar` + `ScenarioFlowDialog`) & Tìm kiếm nhanh (`Cmd / Ctrl + K`):**
  - Chạy từng bước trực tiếp trên sơ đồ chính (`◀ / ▶ / Tự chạy`), tự trượt camera & đánh số thứ tự từng bước; kèm nút **Xem biểu đồ luồng** mở Dialog xem **Biểu đồ hoạt động (Activity Diagram)** (có điểm Bắt đầu/Kết thúc, hình thoi Điều kiện, nhãn vai trò & nhánh rẽ phụ) hoặc **Biểu đồ tuần tự (Sequence Diagram)** nhiều làn ở chế độ Kỹ thuật (hỗ trợ xuất SVG/PNG).
  - Tìm nhanh xuyên toàn bộ cây theo tên node (kể cả `techLabel`), mô tả, API, tên hàm Bridge hoặc đường dẫn file (`.swift` / `.kt`).

---

## Cài đặt & Chạy dự án

### Yêu cầu

- Node.js (khuyến nghị Node 22+ / 24+) và pnpm (`pnpm@10.23.0`)

### Cài đặt dependencies

```bash
pnpm install
```

### Lệnh phát triển & kiểm thử

```bash
# Chạy chế độ phát triển đầy đủ (bản Nội bộ: có Tổng quan | Kỹ thuật, iOS/Android/So sánh)
pnpm dev

# Chạy xem thử đúng hành vi bản Public (ẩn dữ liệu & giao diện kỹ thuật)
pnpm dev:public

# Kiểm tra tính toàn vẹn toàn bộ JSON trong data/
pnpm validate:data

# Đối chiếu đồng bộ Mini App, Media & codeRefs
pnpm audit:sync --ci

# Đối chiếu độ phủ Codebase Registry
pnpm audit:codebase

# Quét drift repo vb-ma-* cục bộ (xem trước / cập nhật atomic vào data/miniapps.json)
pnpm sync:miniapps --scan-local --dry-run
pnpm sync:miniapps --scan-local --write

# Đồng bộ Mini App từ snapshot API /api/apps (giới hạn 2MB, validate Zod)
pnpm sync:miniapps --file <snapshot.json> --dry-run

# Đồng bộ metadata @vbotma/ui & tối ưu ảnh/video
pnpm sync:ma-ui
pnpm media:optimize

# Chạy unit test (Vitest)
pnpm test

# Kiểm tra lint & format (Biome v2 — scope các file .ts)
pnpm lint
pnpm lint:fix
pnpm format:check   # advisory: in diff định dạng

# Kiểm tra kiểu TypeScript + Vue SFC
pnpm typecheck

# Chạy E2E smoke test (Playwright Chromium — cần build dist-internal & dist-public trước)
VITE_BASE_PATH=/ VITE_ADMIN_PASSCODE=test-passcode-e2e pnpm build:internal
VITE_BASE_PATH=/ pnpm build:public
E2E_ADMIN_PASSCODE=test-passcode-e2e pnpm test:e2e
```

### Build 2 bản độc lập & Kiểm tra bảo mật bản Public

```bash
# Build bản Public (cho khách hàng / đối tác) -> dist-public/
pnpm build:public

# Xác minh không rò rỉ dữ liệu & thuật ngữ kỹ thuật vào bundle Public (OWASP A01)
pnpm check:public-leak

# Build bản Internal (cho nội bộ) -> dist-internal/
pnpm build:internal
```

### CI Workflows
- `.github/workflows/ci.yml` (`pull_request` / `workflow_dispatch`, quyền tối thiểu `contents: read`):
  - Job `check`: chạy `validate:data`, `typecheck`, `lint` (Biome v2), `test`, `audit:sync --ci`, `build:public && check:public-leak`.
  - Job `e2e`: build `dist-internal` & `dist-public` với `VITE_BASE_PATH=/` và `VITE_ADMIN_PASSCODE=test-passcode-e2e`, cache `~/.cache/ms-playwright`, chạy `pnpm test:e2e` (4 smoke specs trên Chromium) và upload `playwright-report/` nếu fail.
- `.github/workflows/deploy-pages.yml` (`push: main`): kiểm chứng toàn bộ gate và xuất bản `dist-internal/` lên GitHub Pages (mặc định warn-only nếu thiếu `ADMIN_PASSCODE`; có thể bỏ comment `STRICT_ADMIN_PASSCODE: '1'` sau khi xác nhận secret trên GitHub Settings).

---

## Cấu trúc thư mục

```text
vbot-flow-explorer/
├── data/
├── app.json                     # Gốc VBot App, 6 nhánh chính & inlineSubtrees
├── miniapps.json                # Nguồn sự thật duy nhất (SSOT) cho 43 Mini App + devUrl
├── miniapp-ui-catalog.json      # Danh mục @vbotma/ui@1.8.3 (61 component)
├── sdks.json                    # SDK Registry (8 SDK, 31 releases, 5 dòng tương thích)
├── codebase.json                # Codebase Registry Nam-dev (100 file, 172 symbol, 13 playbook)
├── branches/Nam-dev-SBSI/       # Dữ liệu override nhánh Nam-dev-SBSI (44 subtree, 112 file)
├── modules/
│   ├── account.json
│   ├── auth.json
│   ├── calling.json
│   ├── contacts.json
│   └── miniapp-hub.json
└── README.md
├── docs/plans/                      # Tài liệu thiết kế & kế hoạch triển khai
├── plugins/
│   └── flowDataPlugin.ts            # Vite plugin nạp JSON, kiểm tra media thật, validate & sanitize bản Public
├── public/media/                    # Ảnh chụp màn hình & video minh họa (app/, auth/, calling/, contacts/)
├── scripts/
│   └── validate-data.ts             # CLI kiểm tra toàn vẹn dữ liệu JSON
├── src/
│   ├── App.vue                      # Root shell, URL deep-link + localStorage sync & phím tắt Cmd/Ctrl + K
│   ├── main.ts
│   ├── style.css
│   ├── env.d.ts
│   ├── data/
│   │   ├── schema.ts                # Zod schemas & TypeScript types (.strict())
│   │   ├── validateDataset.ts       # Kiểm tra trùng ID, broken edges/scenarios/relatedNodeIds
│   │   ├── publicGuideData.ts       # Nội dung hướng dẫn thao tác & khái niệm cho người dùng mới
│   │   └── techGlossaryData.ts      # Lộ trình 10 phút & từ điển kỹ thuật VBot (chỉ nạp ở bản Internal)
│   ├── core/
│   │   ├── graphEngine.ts           # mergeDataset, sanitizeForPublic, filterAndBridgeSubtree, resolve nhãn
│   │   ├── explorerPreferences.ts   # Lưu/khôi phục tùy chọn localStorage & phân giải URL state
│   │   ├── parityAnalyzer.ts        # Phân tích chênh lệch iOS ↔ Android & xuất Markdown báo cáo
│   │   ├── diagramExport.ts         # Render sơ đồ vector SVG & xuất ảnh PNG 2×
│   │   ├── publicMarkdownExport.ts  # Xuất Markdown chế độ Tổng quan (sạch dữ liệu kỹ thuật)
│   │   ├── techMarkdownExport.ts    # Xuất Markdown chế độ Kỹ thuật (iOS / Android / So sánh)
│   │   └── downloadHelper.ts        # Helper copy clipboard, tải file & tạo slug tên file
│   ├── composables/
│   │   ├── useFlowExplorer.ts       # State điều hướng, Accordion, Focus, Breadcrumb & Lịch sử Quay lại
│   │   ├── useGraphLayout.ts        # Auto-layout Dagre (LR/TB) & cấu hình cạnh Vue Flow
│   │   └── useSearch.ts             # Tìm kiếm node xuyên tầng theo chế độ & nền tảng
│   └── components/
│       ├── TopBar.vue
│       ├── TechPlatformSwitcher.vue
│       ├── ExportMenu.vue
│       ├── FlowCanvas.vue
│       ├── CanvasGuideOverlay.vue
│       ├── ScenarioBar.vue
│       ├── SearchModal.vue
│       ├── ParityMatrixModal.vue
│       ├── GuideGlossaryModal.vue
│       ├── TechGuidePanel.vue       # Lazy chunk cho tab Dev mới & Từ điển kỹ thuật
│       ├── edges/
│       │   └── RoutedFlowEdge.vue
│       ├── nodes/
│       │   └── AppFlowNode.vue
│       └── drawer/
│           ├── DetailDrawer.vue
│           ├── TechDetailPanel.vue
│           ├── MediaGallery.vue
│           └── MediaLightbox.vue
├── tests/                           # Unit tests cho validator, graphEngine, prefs, plugin, layout, export & state
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Cập nhật dữ liệu & Ảnh minh họa

1. **Chỉnh sửa hoặc tách module mới:**
   - Cập nhật `data/app.json` hoặc các file trong `data/modules/<module>.json` theo schema tại [src/data/schema.ts](src/data/schema.ts).
   - Với node/edge hiển thị ở bản Public (`audience: "all"`) nhưng cần tên kỹ thuật khác ở chế độ Dev, giữ `label` thân thiện với người dùng và đặt tên kỹ thuật vào `techLabel`.
   - Sau khi sửa JSON, luôn chạy `pnpm validate:data` để kiểm tra không bị trùng ID hay gãy liên kết.
2. **Bổ sung ảnh / video minh họa:**
   - Đặt file vào đúng đường dẫn trong `public/media/` theo danh sách gợi ý tại [data/README.md](data/README.md) (khuyên dùng `.webp` cho ảnh và `.mp4`/`.webm` cho video ngắn).
   - Khi có ít nhất 1 file ảnh/video thật tồn tại trong `public/media/`, plugin sẽ tự bật `hasRealMedia` để hiển thị nút **Hiện ảnh trên sơ đồ** trên `TopBar` và icon media trên thẻ node.
   - Các media gắn `"audience": "tech"` sẽ tự động bị loại khỏi `dist-public/` khi chạy `pnpm build:public`.

---

## Tài liệu tham khảo

- Thiết kế hệ thống: [docs/plans/2026-11-19-app-flow-explorer-design.md](docs/plans/2026-11-19-app-flow-explorer-design.md)
- Kế hoạch triển khai MVP: [docs/plans/2026-11-19-app-flow-explorer-web-plan.md](docs/plans/2026-11-19-app-flow-explorer-web-plan.md)
- Thiết kế biểu đồ Mini App: [docs/plans/2026-11-19-miniapp-flow-graph-design.md](docs/plans/2026-11-19-miniapp-flow-graph-design.md)
- Thiết kế chế độ iOS & Android Compare: [docs/plans/2026-11-19-android-compare-mode-design.md](docs/plans/2026-11-19-android-compare-mode-design.md)
- Tài liệu bộ dữ liệu mẫu: [data/README.md](data/README.md)
