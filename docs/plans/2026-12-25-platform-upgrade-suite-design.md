# VBot Flow Explorer — Platform Upgrade Suite Design (Wave 1–3)

- **Ngày tạo:** 2026-12-25
- **Trạng thái:** Hoàn tất cả 3 Wave (Tasks 1–19, 2-stage review PASS toàn bộ)
- **Baseline:** Working tree hiện tại (giữ toàn bộ thay đổi chưa commit làm nền; đã pass `pnpm validate:data`, `pnpm typecheck`, `63/63` file test / `262/262` tests)

### Quyết định đã chốt với User
1. **Working tree:** Làm nối tiếp trực tiếp trên working tree hiện tại (giữ nguyên các thay đổi chưa commit làm nền).
2. **Cấu trúc triển khai:** Thiết kế tổng thể 1 bản Design Doc, chia thành **3 Wave** triển khai tuần tự (Wave 1 → Wave 2 → Wave 3).
3. **CI Admin Passcode:** Mặc định chỉ cảnh báo (`console.warn`) khi thiếu `ADMIN_PASSCODE` / `VITE_ADMIN_PASSCODE_HASH` trên CI để tránh làm gãy deploy GitHub Pages; hỗ trợ cờ strict opt-in (`STRICT_ADMIN_PASSCODE=1`) để fail-fast khi cần.
4. **Linter & E2E Tooling:** Cài thêm **Biome** (`@biomejs/biome`) cho lint/format và **Playwright** (`@playwright/test`) cho E2E smoke test ở Wave 3 (có đánh giá dependency theo quy chuẩn).

---

## 1. Constraints & Architecture Checklist

- **Scale:** Ứng dụng web tĩnh không backend; bộ dữ liệu JSON khoảng 1–2 MB gồm 6 nhánh chính, 43–44 subtree, 43 Mini Apps, 61 component `@vbotma/ui`, 8 SDK / 31 releases, 100–112 file codebase và 2 nhánh dữ liệu (`Nam-dev`, `Nam-dev-SBSI`).
- **Consistency:**
  - **Strong consistency** khi ghi file JSON local qua dev middleware (validate bằng Zod trước khi ghi + `writeFileAtomic`).
  - **Eventual / client-side** đối với bản nháp trong `localStorage` (khi mở bản build tĩnh trên GitHub Pages hoặc khi không chạy dev server local).
- **Latency / Performance:** Toàn bộ tìm kiếm Omni-Search, truy vấn Cross-Entity Impact Graph và lọc bảng chạy in-memory phía client (mục tiêu < 50 ms); giữ cơ chế `defineAsyncComponent` cho các modal/studio nặng để bundle chính và bản `public` luôn nhẹ.
- **Security (OWASP A01 — Ràng buộc cứng):**
  - Bản `BUILD_TARGET=public` **PHẢI** tiếp tục loại bỏ 100% dữ liệu/module nội bộ (`dist-public` phải pass `pnpm check:public-leak`).
  - Mọi tính năng mới (Omni-Search, URL Deep-link, Cross-Entity Impact, VBot Work, Mini App Registry) không được làm rò rỉ token/symbol/metadata nội bộ vào `dist-public`.
  - Mọi tuyến điều hướng và tính năng đều tôn trọng **Admin Access Gate** (`isMiniAppOnlyMode`) khi chưa mở khóa.
- **Team & Stack:** Vue 3.5 + TypeScript 6 (`moduleResolution: "bundler"`, `allowImportingTsExtensions: true`) + Vite 8 + Vitest 5 + pnpm 10 + GitHub Pages.

---

## 2. Architectural Options, Trade-offs & Decision Record

### Trade-off 1 — Mini App Single Source of Truth (`data/miniapps.json` vs `MINI_APP_CATALOG`)
- **Option A (Chọn):** Đặt `data/miniapps.json` làm nguồn duy nhất (`virtual:miniapp-registry` phía client, `loadMiniAppRegistry()` phía CLI). Tạo adapter `toMiniAppCatalogEntry(record)` và `buildMiniAppCatalogFromRegistry(registry)`; giữ `MINI_APP_CATALOG` làm export tương thích cho các module chưa truyền dynamic registry, đồng thời chuyển toàn bộ UI/CLI chính (`MiniAppBridgeModal`, `MiniAppDevStudio`, `SearchModal`, `ImpactAnalysisModal`, `auditSyncEngine`, `sync-miniapps.ts`) sang đọc trực tiếp từ active registry.
  - *Ưu:* Triệt tiêu drift ngay ở luồng chính, an toàn cho 40+ điểm gọi hiện có, dễ di chuyển từng phần.
  - *Nhược:* Còn tồn tại tạm thời fallback export `MINI_APP_CATALOG` cho tới khi migrate nốt.
- **Option B (Từ chối):** Tiếp tục giữ cả 2 nguồn và viết script sync 2 chiều → dễ drift, tăng chi phí bảo trì.
- **Option C (Từ chối):** Xóa ngay toàn bộ export `MINI_APP_CATALOG` trong 1 lần sửa lớn → rủi ro vỡ nhiều test/consumer cùng lúc.

### Trade-off 2 — Refactor God Files (Wave 3)
- **Option A (Chọn):** Strangler-fig decomposition + barrel re-exports (tách composables từ `src/App.vue`, tách tab/pane sub-components từ modal lớn, tách `miniAppSandboxEngine` / `miniAppContractBuilder` vào `src/core/miniapp/` và giữ file gốc re-export toàn bộ public API).
  - *Ưu:* 0 breaking imports, toàn bộ test hiện hữu tiếp tục làm lưới an toàn.
  - *Nhược:* Thêm một lớp file re-export mỏng.
- **Option B (Từ chối):** Đổi tên & rewrite toàn bộ đường dẫn import 1 lần → rủi ro hồi quy rất cao.

### Trade-off 3 — VBot Work 2-Way Sync
- **Option A (Chọn):** Proxy qua Vite dev middleware (`/__vbot-dev/vbot-work/*`) sử dụng các endpoint REST đã xác minh (`POST /api/task/:projectId`, `GET /api/task/:taskId`, `GET /api/workspace/:workspaceId/members`, `GET /api/workspace/:workspaceId/labels` kèm fallback danh sách VPMEDIA pre-indexed). Token chỉ đọc ở server-side (`.env.local` hoặc `mcp_config.json`), không bao giờ gửi xuống trình duyệt.
  - *Ưu:* Không bị chặn CORS, bảo mật token tuyệt đối, tái sử dụng hạ tầng `/__vbot-dev/` sẵn có.
  - *Nhược:* Chỉ khả dụng khi chạy local (`pnpm dev`); bản tĩnh GitHub Pages tự hạ cấp sang copy Markdown / mở URL fallback.
- **Option B (Từ chối):** Gọi trực tiếp VBot Work API từ trình duyệt → lỗi CORS và lộ Bearer token.

### Trade-off 4 — Linter & E2E Tooling (Wave 3 — đánh giá Dependency)
- **`@biomejs/biome`:** 1 binary Rust độc lập, không kéo cây transitive deps nặng, license MIT/Apache-2.0, gộp cả lint + format, tốc độ rất nhanh. Lưu ý: Biome mạnh nhất trên `.ts`, `.js`, `.json`, `.css`; với `.vue` SFC sẽ đo thực tế để tránh cảnh báo false-positive biến `<script setup>` dùng trong `<template>`.
- **`@playwright/test`:** License Apache-2.0, chuẩn ngành E2E cho Vite / iframe sandbox / kiểm tra preview `dist-public`. Chỉ cài browser `chromium` trên CI để tối ưu thời gian và dung lượng cache.

---

## 3. Chi tiết Thiết kế theo 3 Wave

### WAVE 1 — Foundation, Quick Wins, Mini App SSOT, Omni-Search & Full Deep-links

#### 1.1. Vite 8 & Workspace Hygiene
- Thêm đuôi `.ts` tường minh cho 18 relative import trong:
  - `vite.config.ts`
  - `plugins/flowDataPlugin.ts`
  - `plugins/devWorkspaceMiddleware.ts`
  - `src/data/validateDataset.ts`
  - `src/core/datasetDraftStore.ts`
  - `src/core/graphEngine.ts` (type-only)
  → Khớp cấu hình `allowImportingTsExtensions: true` trong `tsconfig.json` và triệt tiêu hoàn toàn cảnh báo `configLoader: 'native'` khi chạy `pnpm test`.
- Chuyển `saveMiniAppRegistryToDisk` trong `plugins/flowDataPlugin.ts` sang dùng `writeFileAtomic`.
- Bổ sung capability `miniAppRegistrySave: true` và `miniAppLocalScan: true` vào response của `/__vbot-dev/status`.
- Xóa file rác 0 byte untracked `tooling/ma-ui-sandbox/_tmp_50184_3e34264cf096a7b88531cacc24ef5b4d` và thêm pattern `_tmp_*` vào `.gitignore`.
- Gia cố kiểm tra Admin Passcode trong `vite.config.ts`:
  - Xuất helper dùng lại để kiểm tra môi trường CI.
  - Khi `CI === 'true'` và `BUILD_TARGET === 'internal'` mà thiếu cả `VITE_ADMIN_PASSCODE` lẫn `VITE_ADMIN_PASSCODE_HASH`: in `console.warn` rõ ràng về việc fallback passcode mặc định.
  - Khi `STRICT_ADMIN_PASSCODE === '1'`: throw error để fail build ngay.
- Tạo workflow `.github/workflows/ci.yml` chạy trên `pull_request` và `workflow_dispatch`:
  - `pnpm validate:data`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm audit:sync --ci`
  - `pnpm build:public && pnpm check:public-leak`
- Cập nhật `README.md` đồng bộ với hiện trạng thực tế (43 Mini Apps, UI Kit Playground `@vbotma/ui`, SDK Manager, Codebase Navigator, Governance Hub, Multi-branch `Nam-dev` / `Nam-dev-SBSI`, Admin Access Gate, và đầy đủ CLI scripts).

#### 1.2. Mini App Single Source of Truth (`data/miniapps.json`)
- Mở rộng `MiniAppRegistryRecordSchema` trong `src/data/miniAppRegistrySchema.ts`:
  - Thêm field `devUrl` kiểm tra qua `isSafeDevUrl` (`http:` chỉ cho localhost/loopback/local, `https:` cho remote kèm cảnh báo UI, cấm credential và cấm self-framing) để lưu URL dev dùng chung cả team.
- Tạo adapter trong `src/core/miniAppRegistryStore.ts`:
  - `toMiniAppCatalogEntry(record: MiniAppRegistryRecord): MiniAppCatalogEntry`
  - `buildMiniAppCatalogFromRegistry(registry: MiniAppRegistryFile): MiniAppCatalogEntry[]`
- Cập nhật `src/components/MiniAppBridgeModal.vue`:
  - Tính `activeCatalog` trực tiếp từ `registryState` và truyền xuống `MiniAppDevStudio.vue`, `miniAppContractBuilder`, và `MiniAppPermissionsPanel.vue`.
  - Cập nhật `handleDeleteRegistryRecord` hỗ trợ ghi việc xóa thẳng xuống `data/miniapps.json` (có bước xác nhận, fallback lưu draft `localStorage` nếu server dev không writable).
- Cập nhật `scripts/sync-miniapps.ts`:
  - Đọc `data/miniapps.json` làm nguồn đối chiếu chính.
  - Bổ sung cờ `--write` để tự động cập nhật version/app mới phát hiện từ `--scan-local` hoặc `--file` vào `data/miniapps.json` qua `saveMiniAppRegistryToDisk` (Zod validated + atomic write).
- Cập nhật `scripts/audit-sync.ts`:
  - Đối chiếu chéo `data/miniapps.json` ↔ `MINI_APP_PERMISSION_PROFILES` ↔ các node ref `kind: "miniapp"` trong dataset.

#### 1.3. Unified Omni-Search (`Cmd/Ctrl + K`)
- Tạo engine thuần `src/core/omniSearchEngine.ts` chuẩn hóa tìm kiếm xuyên suốt 5 miền dữ liệu:
  1. **Flow Nodes** (mọi chế độ; `public` chỉ thấy node công khai)
  2. **Mini Apps** (prefix `@ma` — chỉ internal; đọc từ `registryState`)
  3. **UI Kit Components** (prefix `@ui` — chỉ internal; đọc từ `miniAppUiCatalog`)
  4. **SDK Packages & Releases** (prefix `@sdk` — chỉ internal & đã mở Admin Gate)
  5. **Codebase Files, Symbols & Playbooks** (prefix `@code` — chỉ internal & đã mở Admin Gate)
- Cơ chế truy vấn:
  - Gõ tự do: tìm đồng thời mọi miền được phép, chấm điểm ưu tiên exact match > prefix match > substring match, giới hạn top kết quả mỗi nhóm để UI gọn.
  - Gõ prefix `>`: chỉ lọc command palette.
  - Gõ prefix `@ma`, `@ui`, `@sdk`, `@code`: lọc tập trung vào miền tương ứng.
- Tích hợp vào `src/components/SearchModal.vue` và nối các event điều hướng mở đúng modal/tab/item trong `src/App.vue`.
- Bổ sung các token nội bộ mới (nếu xuất hiện trong bundle) vào `PUBLIC_LEAK_FORBIDDEN_TOKENS` của `src/core/auditSyncEngine.ts`.

#### 1.4. Full Workspace URL Deep-links
- Mở rộng `src/core/explorerPreferences.ts` với `WorkspaceDeepLinkState`, `parseWorkspaceDeepLink()` và `serializeWorkspaceDeepLink()` khớp chính xác với contract hiện có tại `src/App.vue:1213-1330`:
  - Giữ nguyên: `mode`, `platform`, `branch`, `focus`, `node`, `bridge`, `app`, `component`, `view`, `gtab`, `tab`, `detail`, `sdk`.
  - Bổ sung `'tools'` vào `VALID_MINI_APP_TABS` (đang bị thiếu ở `App.vue:1063-1071`).
  - Vá gap hiện có: gắn `@context-change` cho `MiniAppBridgeModal` ở cả chế độ unlocked, theo dõi `miniAppLaunchContext` trong watcher `syncToUrl`, và luôn serialize `component` khi `miniAppModalOpen` bật.
  - Bổ sung cho Codebase Navigator (khớp 2 tầng `CodebaseNavigatorModal` ↔ `CodebaseRegistryPanel`): `cbView` (`navigator | registry`), `cbTab` (`files | unclassified | playbooks`), `cbFile` (file id), `cbPlaybook` (playbook id).
- Đồng bộ 2 chiều URL hash ↔ trạng thái workspace trong `src/App.vue` (mọi logic parse/serialize param nội bộ đặt sau `__ENABLE_TECH_MODE__` để tree-shake khỏi `dist-public`).
- Thêm nút **Copy deep-link** chuẩn hóa trên header của các modal/workspace lớn: Mini App Studio, UI Kit Playground, SDK Manager, Codebase Navigator, Governance Hub.
- **Bảo mật / Edge case:** Ở bản `public` hoặc khi `isMiniAppOnlyMode === true`, mọi param bị cấm (`view=sdk|codebase|governance|parity`, `sdk`, `detail`, `tab`, `gtab`, `cbView`, `cbTab`, `cbFile`, `cbPlaybook`) đều bị bỏ qua an toàn khi parse URL và không được serialize ra ngoài.

---

### WAVE 2 — VBot Work 2-Way, Cross-Entity Impact, Coverage/Auto-Draft & Repro Bundle

#### 2.1. VBot Work Multi-Project & 2-Way Status Sync
- Tạo `src/core/vbotWorkCatalog.ts` (chỉ nạp ở internal/dev) chứa danh mục pre-indexed VPMEDIA projects (`vbot-mobile`, `vbot-backend`, `vbot-chat`, `vbot-console`, `cpaas`, `vbot-sdk`, `qc-support`, ...) và members (mặc định `vbot-mobile` + `Hoài Nam`).
- Mở rộng dev middleware trong `plugins/flowDataPlugin.ts`:
  - `GET /__vbot-dev/vbot-work/meta`: trả `configured`, danh sách `projects`, danh sách `members` (fetch live `/api/workspace/:id/members` khi có token, fallback pre-indexed).
  - `POST /__vbot-dev/vbot-work/create-task`: hỗ trợ thêm `projectId`, `assigneeId` (`userId`), `labelIds` (optional).
  - `POST /__vbot-dev/vbot-work/sync-tasks`: nhận mảng `taskIds` (giới hạn tối đa 30 task/lần, concurrency tối đa 4, timeout 10s), gọi `GET /api/task/:taskId` và trả `status`, `title`, `priority`, `assignee` mới nhất.
- Cập nhật `src/components/CreateVbotWorkTaskModal.vue`: cho phép chọn **Project**, **Assignee**, **Priority** trước khi tạo task.
- Cập nhật `src/components/DevWorkboardPanel.vue`: thêm nút **Đồng bộ trạng thái VBot Work**, mapping `to-do → todo`, `in-progress → doing`, `in-review → review`, `done → done`.

#### 2.2. Cross-Entity Impact Graph
- Tạo `src/core/crossEntityImpactEngine.ts` kết nối 4 tầng thực thể:
  - `SdkPackage` (`id`, `name`, `group`, `platform`, `relatedNodeIds`, `capabilities`)
  - ↔ `MiniAppRegistryRecord` (so khớp `minWebSdk`/`minIosSdk`/`minAndroidSdk`, `bridgeTier`, `customActions`, `relatedNodeId`)
  - ↔ `CodebaseRegistryFile` (khớp `path`, `domain`, `layerId`, `symbols`, `relatedNodeIds`, `relatedSdkIds`, `playbooks`)
  - ↔ `MergedFlowDataset` (nodes, scenarios, parity items)
- Mở rộng `ImpactAxis` thêm `'sdk'` trong `src/core/impactAnalyzer.ts` và hiển thị bảng/chuỗi liên kết 4 tầng trong `src/components/ImpactAnalysisModal.vue`.
- Bổ sung 2 hành động nhanh từ kết quả impact:
  - **Tạo bộ QA Checklist (Markdown)**
  - **Tạo nháp Task VBot Work** (chuyển sang `CreateVbotWorkTaskModal`)

#### 2.3. Data Coverage Dashboard & Auto-Draft Missing `codeRefs`
- Mở rộng `src/core/devDashboardEngine.ts` (và `exportDevDashboardMarkdown`) cùng `src/components/DevDashboardPanel.vue`:
  - Thẻ **Media Coverage** (`present / total`, danh sách file ảnh/video còn thiếu, click để nhảy tới node hoặc mở tab Media upload).
  - Thẻ **Codebase Coverage** (`covered / total`, % phủ theo từng nền tảng iOS / Android, tái sử dụng `computeCodebaseCoverage(registry, dataset)` có sẵn trong `src/core/codebaseNavigatorEngine.ts`).
- Tạo `src/core/codebaseAutoDraft.ts` (tái sử dụng `createQuickFileEntryFromCodeRef` trong `src/core/codebaseDraftStore.ts`, tuân thủ schema `.strict()` gồm `id`, `platform`, `path`, `layerId`, `domain`, `criticality`, `responsibility`, `whenToEdit`, chặn path traversal `..`/leading `/`) và thêm nút **"Auto-draft codeRefs chưa chuẩn hóa"** trong `src/components/CodebaseRegistryPanel.vue`:
  - Lọc danh sách `codeRefs` đang có trong Flow nhưng chưa xuất hiện trong `data/codebase.json`.
  - Nếu có repo local cấu hình sẵn, gọi `/__vbot-dev/codebase/scan` để lấy metadata thực; nếu không có repo local, sinh entry nháp hợp lệ theo quy ước đường dẫn để dev duyệt & lưu 1-click vào `data/codebase.json`.

#### 2.4. Mini App Dev Loop (`devUrl` & 1-Click Repro Bundle)
- Trong `src/components/MiniAppPhonePreview.vue`: tách `loadSavedMiniAppUrlPresets(appId)` (chỉ đọc `localStorage`, không trộn `DEFAULT_LOCALHOST_PRESETS`), khởi tạo ngay lúc mount theo thứ tự `saved[0] → registryRecord.devUrl → http://localhost:5173`. Cứng hóa bảo mật iframe: chặn self-framing (trùng `window.location.origin`), kiểm tra chặt `event.origin` trong `handleWindowMessage`, reset `activeIframeSrc` khi đổi app, đồng bộ `devUrl` rule chỉ cho `http:` trên localhost/loopback hoặc `https:` không chứa credential.
- Tạo `src/core/miniAppReproBundle.ts` **kế thừa trực tiếp** `src/core/miniAppWireSession.ts` (không nhân đôi logic):
  - Nâng cấp `redactSensitivePayload` trong `miniAppWireSession.ts` sang che toàn phần `'[REDACTED]'`, `WeakSet` chống circular, trả `'[TRUNCATED]'` khi vượt depth, quét JSON-in-string / query string / `Bearer` / `Basic` / JWT `eyJ...` / `vbt_ma_...` / `apiKey` / `x-api-key` / `cookie` / `otp`.
  - Schema `vbot-miniapp-repro/v1` (validate chặt bằng Zod, max 2MB, max 1000 wire logs, strip `__proto__`/`constructor`/`prototype`), replay in-memory qua `executeHostCommand` và hỏi xác nhận trước khi ghi `mockRules` vào `localStorage`.
  - Mặc định `redact: true`; hiển thị cảnh báo xác nhận cao nếu người dùng chủ động tắt `redact`.
- Thêm nút **Xuất Repro Bundle (.json)** và **Nhập & Replay Repro Bundle** trong `src/components/MiniAppDevStudio.vue`.

---

### WAVE 3 — Modular Refactor of God Files, Biome & Playwright E2E

#### 3.1. Modular Refactor (Zero Behavior Regression)
- **`src/App.vue`** (~1,755 → mục tiêu < 650 dòng), tách 6 composables:
  - `src/composables/useAdminGate.ts`
  - `src/composables/useMiniAppWorkspace.ts`
  - `src/composables/useSdkWorkspace.ts`
  - `src/composables/useCodebaseWorkspace.ts`
  - `src/composables/useFlowDrafts.ts`
  - `src/composables/useWorkspaceUrlSync.ts`
- **`src/components/MiniAppBridgeModal.vue`** (~1,655 → < 500 dòng), tách sub-components:
  - `src/components/miniapp/MiniAppCatalogTab.vue`
  - `src/components/miniapp/MiniAppProtocolTab.vue`
  - `src/components/miniapp/MiniAppParityTab.vue`
  - `src/components/miniapp/MiniAppToolsTab.vue`
- **`src/components/MiniAppDevStudio.vue`** (~2,112 → < 600 dòng), tách sub-components:
  - `src/components/miniapp/StudioToolbar.vue`
  - `src/components/miniapp/StudioCommandBuilderPane.vue`
  - `src/components/miniapp/StudioWireInspectorPane.vue`
  - `src/components/miniapp/StudioTestSuitePane.vue`
- **`src/core/miniAppSandboxEngine.ts` (2,137 dòng) & `src/core/miniAppContractBuilder.ts` (1,911 dòng):**
  - Tách logic vào `src/core/miniapp/` (`sandboxTypes.ts`, `sandboxHandlers.ts`, `sandboxLaunch.ts`, `contractLaunchParams.ts`, `contractCommands.ts`, `contractCodegen.ts`).
  - Giữ file gốc re-export toàn bộ public symbols để bảo toàn 100% tương thích ngược với caller & unit tests.
- **`SdkManagerModal.vue`, `SdkEditorDrawer.vue`, `ParityMatrixModal.vue`:** tách các bảng & panel form vào `src/components/sdk/` và `src/components/parity/`.
- **`plugins/flowDataPlugin.ts` & `plugins/devWorkspaceMiddleware.ts`:** tách routes/helpers vào `plugins/dev/` (`vbotWorkRoutes.ts`, `gitRoutes.ts`, `miniAppRoutes.ts`, `registryRoutes.ts`, `httpUtils.ts`), giữ nguyên các hàm export để `tests/flowDataPlugin.test.ts` và `tests/devWorkspaceMiddleware.test.ts` pass không cần phá contract.

#### 3.2. Biome (Lint + Format) & Playwright E2E Smoke Suite
- Cài `devDependencies`: `@biomejs/biome` và `@playwright/test`.
- Tạo `biome.json` (scope rõ `.ts`, `.js`, `.json`, `.css` và script blocks; cấu hình tránh false-positive với Vue SFC template bindings), thêm scripts vào `package.json`: `lint`, `lint:fix`, `format:check`, `test:e2e`.
- Tạo `playwright.config.ts` và 4 bài E2E smoke test trong `e2e/`:
  1. `e2e/internal-admin-gate.spec.ts` — mặc định mở chế độ Mini App-only khi build có hash passcode → 5-click unlock → nhập passcode → mở full explorer.
  2. `e2e/flow-and-omni-search.spec.ts` — Expand/Collapse node, mở `Cmd/Ctrl + K` Omni-Search tìm Flow/MiniApp/UIKit/SDK/Codebase, xác nhận deep-link hash.
  3. `e2e/miniapp-ui-kit.spec.ts` — mở tab UI Kit Playground, kiểm tra iframe sandbox nạp & render component.
  4. `e2e/public-bundle.spec.ts` — preview `dist-public`, xác minh không hiện nút/tab kỹ thuật, không có lỗi console, không rò rỉ dữ liệu.
- Cập nhật `.github/workflows/ci.yml` thêm job `lint` và job `e2e` (cài `chromium`).

---

## 4. Edge Cases, Error Handling & Security Matrix

| Rủi ro / Tình huống | Cơ chế bảo vệ |
| --- | --- |
| Rò rỉ dữ liệu nội bộ sang bản `public` (OWASP A01) | Toàn bộ virtual module mới và engine (`omniSearchEngine`, `crossEntityImpactEngine`, `vbotWorkClient`, `vbotWorkCatalog`) đều nằm sau `__ENABLE_TECH_MODE__` để Vite tree-shake + được quét bởi `pnpm check:public-leak`. |
| Vượt quyền Admin Gate qua URL deep-link / UI | **Threat model:** Admin Access Gate client-side (`SHA-256` + `localStorage`) chỉ là UX gate ngăn mở nhầm, không thay thế xác thực server — tuyệt đối không lưu bí mật/PII trong `dist-internal`. Khi `isMiniAppOnlyMode === true`, parser deep-link, Omni-Search (`allCommands` + domain filters), `MiniAppBridgeModal` (`standaloneMode` chặn create/edit/save/delete/scan) và `handleLockAdmin` đều khóa chặt mọi hành động/route nội bộ. |
| CSRF & giả mạo request tới `/__vbot-dev/*` | Áp dụng middleware chung kiểm tra `Origin` (localhost/loopback cùng port), `Sec-Fetch-Site`, `Content-Type: application/json` cho mọi `POST`, `Buffer.byteLength` UTF-8 + `req.destroy()` khi quá ngưỡng 413. |
| SSRF, Redirect leak & Path Traversal | Đặt `redirect: 'error'` cho `host-fetch-proxy` và mọi request VBot Work; validate `VBOT_WORK_API_BASE` `https:`; giới hạn `/__vbot-dev/miniapps/scan` `parentDir` trong allowlist (`path.resolve(rootDir, '..')` mặc định); git subprocess thêm `-c core.fsmonitor=false -c core.hooksPath=/dev/null`; giữ `realpathSync` containment, `SAFE_VBOT_ID_RE`, `SAFE_BRANCH_ID_RE`, và `writeFileAtomic` (suffix ngẫu nhiên). |
| Iframe Sandbox Bypass (`MiniAppPhonePreview.vue`) | Chặn `devUrl` trùng `window.location.origin` (self-framing), kiểm tra chặt `event.origin` trong `handleWindowMessage`, reset `activeIframeSrc` khi đổi app, và chỉ cho phép `http:` trên localhost/loopback. |
| Lộ token VBot Work hoặc token trong Wire Trace | Token VBot Work chỉ đọc trong Node dev middleware; `ci.yml` PR và `deploy-pages.yml` mặc định warn-only khi thiếu `ADMIN_PASSCODE` (đúng Quyết định #3), hỗ trợ `STRICT_ADMIN_PASSCODE: '1'` opt-in (comment sẵn trong `deploy-pages.yml` để bật sau khi xác nhận secret); Repro Bundle dùng `redactSensitivePayload` nâng cấp (`'[REDACTED]'`, `WeakSet`, nested JSON/query/Bearer/JWT/vbt_ma_...) mặc định `redact: true`. |
| Mở bản deploy tĩnh (GitHub Pages, không có `/__vbot-dev/*`) | Các tính năng dev-only (ghi đĩa JSON, sync VBot Work, auto-draft scan repo local) tự động hạ cấp êm ái về chế độ đọc / draft `localStorage` kèm hướng dẫn rõ ràng. |

---

## 5. Verification Strategy

- **Sau mỗi Wave (Wave 1, Wave 2, Wave 3), bắt buộc pass toàn bộ:**
  - `pnpm validate:data`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm audit:sync --ci`
  - `pnpm build:public && pnpm check:public-leak`
  - `pnpm build:internal`
- **Bổ sung sau Wave 3:**
  - `pnpm lint`
  - `pnpm test:e2e`

---

## 6. Kết quả thực thi & Implementation Discoveries

Các điều chỉnh thực tế so với ước tính ban đầu (không đổi kiến trúc/hợp đồng):
1. **Biome v2 (`@biomejs/biome` 2.6.12):** Scope `files.includes` cho các file `.ts` (`src/**/*.ts`, `plugins/**/*.ts`, `scripts/**/*.ts`, `tests/**/*.ts`, `e2e/**/*.ts`, `vite.config.ts`, `playwright.config.ts`) với `preset: "recommended"` để tránh false-positive với `<template>` trong `.vue`. `pnpm format:check` (`biome format`) giữ ở mức advisory.
2. **Playwright (`@playwright/test` 1.66.1):** Dùng `vite preview --host 127.0.0.1` cho cả `dist-internal` (`4173`) và `dist-public` (`4174`) nhằm tránh lệch IPv6/IPv4 giữa macOS Node 24 và CI Linux.
3. **VBot Work `labelIds`:** Đã tích hợp `POST /api/label/:labelId/task/:taskId` ở chế độ optional best-effort (dedup ID, đi qua shared semaphore & `redirect: 'error'`, không làm fail task đã tạo).
4. **Cấu trúc `src/core/miniapp/` & kích thước file thực tế sau Wave 3:**
   - `src/App.vue`: 1,906 → **977 dòng** (6 composables tách riêng).
   - `src/core/miniapp/`: 7 file DAG (`contractTypes.ts` giữ type `LaunchParamFieldSpec`; `sandboxHandlers.ts` không import ngược `sandboxLaunch.ts`).
   - 5 modal cha: `SdkEditorDrawer.vue` **299**, `MiniAppBridgeModal.vue` **1,012**, `SdkManagerModal.vue` **1,116**, `ParityMatrixModal.vue` **1,170**, `MiniAppDevStudio.vue` **1,383** (tổng 9,359 → 4,980 dòng, giảm 46.8%).
   - Vite plugins: `plugins/flowDataPlugin.ts` **389 dòng** (từ 1,816), `plugins/devWorkspaceMiddleware.ts` **54 dòng** (từ 1,755).
5. **Follow-up backlog (không blocking):**
   - Bỏ comment `STRICT_ADMIN_PASSCODE: '1'` trong `.github/workflows/deploy-pages.yml` sau khi xác nhận secret trên GitHub Settings.
   - `src/core/miniapp/sandboxHandlers.ts:785-795`: quirk có sẵn `hotline_outside_schedule` nằm trong `check_permissions`.
   - `src/App.vue` `onUnlocked`: đảm bảo trạng thái `hydrated` khi bị lock giữa chừng hydration.
   - `plugins/dev/miniAppRoutes.ts`: chuẩn hóa hex `::ffff:7f00:1` trong `isPrivateOrLocalHostname`, dùng `fs.mkdtempSync` cho file tạm `cwebp`, và kiểm tra `realpathSync` trên write ancestor dirs.
   - `e2e/` & `ci.yml`: cache key Playwright theo version `@playwright/test`, `retention-days` cho artifact, và kiểm soát request Google Fonts ngoài trên CI.
   - Dọn helper trùng lặp `hasVersionDrift` và giảm tiếp 4 modal cha > 1,000 dòng nếu cần.
