# VBot Flow Explorer — Platform Upgrade Suite Implementation Plan (Round 2)

> **For Antigravity:** REQUIRED SUB-SKILL: Load `subagent-driven-development` + `test-driven-development` (or `executing-plans`) to implement this plan task-by-task.

**Goal:** Triển khai đồng bộ 3 Wave nâng cấp nền tảng cho VBot Flow Explorer (Hygiene+Security/SSOT/Omni-Search/Deep-link → VBot Work 2-Way/Cross-Entity Impact/Coverage+Auto-Draft/Repro Bundle → Modular Refactor/Biome/Playwright E2E) mà không phá vỡ hợp đồng dữ liệu hay rò rỉ bản Public (OWASP A01).

**Architecture:** Thực thi tuần tự 3 Wave với strict TDD (write failing test → verify fail → minimal implementation → verify pass → wave gate). Giữ `data/miniapps.json` làm nguồn sự thật duy nhất (SSOT), nạp lazy các registry nội bộ lên `App.vue` (rồi tách vào `useMiniAppWorkspace.ts`), bảo vệ toàn bộ `/__vbot-dev/*` bằng CSRF/Origin/UTF-8 middleware, proxy toàn bộ VBot Work REST qua Vite dev server, và áp dụng strangler-fig + barrel re-exports ở Wave 3 để đảm bảo 0 breaking imports.

**Tech Stack:** Vue 3.5, TypeScript 6 (`allowImportingTsExtensions: true`), Vite 8, Vitest 5, `@vue/test-utils`, Zod 4, Tailwind CSS 4, pnpm 10, Biome v2 (`@biomejs/biome@^2`), Playwright (`@playwright/test`).

**Design Spec:** `docs/plans/2026-12-25-platform-upgrade-suite-design.md`

---

## Confidence Check Summary (28/30 — Sẵn sàng thực thi)

- **Understanding: 9/10** — Đã chốt đủ 4 quyết định với user (làm nối tiếp working tree, chia 3 Wave tuần tự, `ci.yml` PR & `deploy-pages.yml` mặc định warn-only khi thiếu `ADMIN_PASSCODE` kèm cờ `STRICT_ADMIN_PASSCODE=1` opt-in, cài Biome v2 + Playwright Chromium ở Wave 3).
- **Context: 10/10** — Đã kiểm chứng trực tiếp qua 3 reviewer độc lập trên toàn bộ mã nguồn:
  - 18 relative import thiếu đuôi `.ts` (`vite.config.ts:6`, `plugins/flowDataPlugin.ts:7-37`, `plugins/devWorkspaceMiddleware.ts:9-20`, `src/data/validateDataset.ts:8`, `src/core/datasetDraftStore.ts:3-16`, `src/core/graphEngine.ts:11` type-only).
  - Xung đột SSOT ở `scripts/validate-data.ts:135-140` & `src/core/auditSyncEngine.ts:211-214`.
  - Contract URL hash thực tế tại `src/App.vue:1061-1071`, `1213-1330`, `1400-1416`, `1561-1567` (`VALID_MINI_APP_TABS` thiếu `'tools'`, nhánh unlocked thiếu `@context-change`, `CodebaseNavigatorModal` dùng `'navigator' | 'registry'` còn `'files' | 'unclassified' | 'playbooks'` nằm ở `CodebaseRegistryPanel.vue:68`).
  - `loadMiniAppUrlPresets()` luôn chèn `DEFAULT_LOCALHOST_PRESETS`; `src/core/miniAppWireSession.ts` đã có sẵn schema/redact/replay; `src/core/codebaseNavigatorEngine.ts` xuất `computeCodebaseCoverage`; `src/core/codebaseDraftStore.ts` có `createQuickFileEntryFromCodeRef`.
  - Các vấn đề bảo mật dev middleware: CSRF/Origin/`Content-Type`, UTF-8 byte limit + `req.destroy()`, `redirect: 'error'`, `parentDir` containment, iframe `allow-same-origin` + `event.origin` check.
- **Approach: 9/10** — Mọi phát hiện Critical/Major/Minor của Round 1 (Arch 3C/7M, Code 2C/9M, Security 2C/9M) đã được xử lý triệt để ngay trong kế hoạch.

---

## Quy ước chung khi thực thi

- **Working tree policy:** Do repo có sẵn thay đổi chưa commit của user làm nền, **KHÔNG** chạy `git add .` hay tạo commit gộp theo từng task. Chỉ verify diff cẩn thận ở cuối mỗi Wave và báo user trước khi commit.
- **Wave Gate:** Cuối mỗi Wave (Task 7, Task 12, Task 19) bắt buộc pass toàn bộ:
  ```bash
  pnpm validate:data && pnpm typecheck && pnpm test && pnpm audit:sync --ci && pnpm build:public && pnpm check:public-leak && pnpm build:internal
  ```
- **OWASP A01:** Mọi code/module nội bộ mới phải nằm sau `__ENABLE_TECH_MODE__` hoặc dynamic `import()` trong lazy chunk nội bộ; `pnpm check:public-leak` phải in `CLEAN_PUBLIC_BUNDLE`.
- **Vite 8 Native Imports:** Mọi file config/plugin/module được Vite config nạp (trực tiếp hoặc bắc cầu) bắt buộc dùng đuôi `.ts` tường minh; các CLI `scripts/*.ts` chạy qua `tsx` cũng đồng nhất đuôi `.ts` cho dễ bảo trì.
- **Threat Model Admin Gate:** Client-side Admin Access Gate (`SHA-256` + `localStorage`) chỉ là UX gate ngăn mở nhầm, **không** thay thế xác thực server — tuyệt đối không lưu bí mật/PII trong `dist-internal`.

---

## WAVE 1 — Foundation, Security Hygiene, Mini App SSOT, Omni-Search & Full Deep-links

### Task 1: Vite 8 Explicit `.ts` Extensions, Dev Middleware CSRF/UTF-8 Hardening, Atomic Save & Hygiene

**Files:**
- Create: `plugins/dev/httpUtils.ts` *(tạo sớm ở Task 1 để dùng chung cho mọi route cũ & mới, không phải viết lại ở Task 16)*
- Modify: `vite.config.ts`
- Modify: `plugins/flowDataPlugin.ts`
- Modify: `plugins/devWorkspaceMiddleware.ts`
- Modify: `src/data/validateDataset.ts`
- Modify: `src/core/datasetDraftStore.ts`
- Modify: `src/core/graphEngine.ts`
- Modify: `.gitignore`
- Delete: `tooling/ma-ui-sandbox/_tmp_50184_3e34264cf096a7b88531cacc24ef5b4d`
- Test: `tests/flowDataPlugin.test.ts`

**Step 1: Write the failing test**

Bổ sung test cases trong `tests/flowDataPlugin.test.ts`:
- `validateDevRequest(req, res, { requireJsonPost, allowedPort })`:
  - Cho phép `Origin: http://localhost:<port>` / `http://127.0.0.1:<port>` (lấy port thực tế từ `server.httpServer?.address()`) và `Sec-Fetch-Site: same-origin` / `same-site` / `none`.
  - Kiểm tra `Host` header là loopback (`localhost`, `127.0.0.1`, `[::1]`) để chống DNS rebinding trên các route `GET` (`/status`, `/vbot-work/meta`).
  - Từ chối (403) `Origin: https://evil.example`, `Origin: null` trên `POST`, hoặc khác port dev server.
  - Bắt buộc `Content-Type: application/json` (415) cho mọi `POST` JSON route.
- `readJsonBodyWithLimit(req, maxBytes)`:
  - Đếm theo `Buffer.byteLength` UTF-8 (multi-byte tiếng Việt vượt ngưỡng phải trả 413 và gọi `req.destroy()`, bỏ qua chunk sau khi overflow).
- `writeFileAtomic(targetPath, content)`:
  - Tạo temp file kèm `randomBytes(6).toString('hex')` cùng thư mục rồi `renameSync`; không để lại file `.tmp-*`.
- `saveMiniAppRegistryToDisk`:
  - Ghi atomically; payload sai schema throw `DevPatchError(400)` và giữ nguyên file `data/miniapps.json` cũ.
- `GET /__vbot-dev/status` trả `capabilities.miniAppRegistrySave === true` và `capabilities.miniAppLocalScan === true`.
- `POST /__vbot-dev/miniapps/scan`:
  - Mặc định dùng `path.resolve(rootDir, '..')` (không dùng `process.cwd()`).
  - Từ chối (403) `parentDir` nằm ngoài allowlist (`path.resolve(rootDir, '..')` hoặc env `VBOT_MINIAPPS_PARENT_DIR`).
- `flowDataPlugin('public')` không đăng ký bất kỳ route `/__vbot-dev/*` nào.
- `isAllowedProxyUrl` & `host-fetch-proxy` dùng `redirect: 'error'` để chặn 302 bypass SSRF.
- `runGit` thêm `-c core.fsmonitor=false -c core.hooksPath=/dev/null`.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/flowDataPlugin.test.ts`
Expected: FAIL do chưa có `plugins/dev/httpUtils.ts`, thiếu CSRF/Origin guard, thiếu capabilities mới, và `saveMiniAppRegistryToDisk` chưa atomic.

**Step 3: Write minimal implementation**

1. Tạo `plugins/dev/httpUtils.ts` với:
   - `DevPatchError`, `DevMiddlewareError` (**re-export ngay** từ `plugins/flowDataPlugin.ts` và `plugins/devWorkspaceMiddleware.ts` để giữ nguyên `instanceof` checks trong `tests/flowDataPlugin.test.ts` & `tests/devWorkspaceMiddleware.test.ts`).
   - `writeFileAtomic(targetPath, content)` (suffix `${process.pid}-${randomBytes(6).toString('hex')}`)
   - `validateDevRequest(req, res, options?: { requireJsonPost?: boolean; allowedPort?: number })`: kiểm tra `Host` loopback, `Origin` (localhost/127.0.0.1/`[::1]` khớp port thực tế từ `server.httpServer?.address()` khi có header `Origin`), `Sec-Fetch-Site` (chặn `cross-site`), và `Content-Type: application/json` trên `POST`.
   - `readJsonBodyWithLimit(req, res, maxBytes)`: cộng `Buffer` chunks theo `byteLength`, set `overflowed = true`, trả 413 + `req.destroy()`, gắn `req.on('error')`.
   - `sendJson(res, statusCode, payload)`.
2. Áp dụng `validateDevRequest` + `readJsonBodyWithLimit` lên toàn bộ route `/__vbot-dev/*` trong `plugins/flowDataPlugin.ts` và `plugins/devWorkspaceMiddleware.ts` (giữ `MAX_SDK_SAVE_BODY_BYTES = 2 * 1024 * 1024` cho `save-miniapps`).
3. Trong `plugins/flowDataPlugin.ts`:
   - Chuyển `saveMiniAppRegistryToDisk` sang `writeFileAtomic`.
   - Thêm `miniAppRegistrySave: true`, `miniAppLocalScan: true` vào `capabilities` của `/__vbot-dev/status`.
   - Truyền `rootDir` (không dùng `process.cwd()`) và check allowlist `parentDir` bằng `fs.realpathSync()` trên cả 2 phía trước khi so exact match / `startsWith(realAllowed + path.sep)` (`VBOT_MINIAPPS_PARENT_DIR` hoặc `path.resolve(rootDir, '..')`) cho `/__vbot-dev/miniapps/scan`.
4. Trong `plugins/devWorkspaceMiddleware.ts`:
   - Thêm `redirect: 'error'` cho `fetch()` trong `host-fetch-proxy`.
   - Thêm `-c core.fsmonitor=false -c core.hooksPath=/dev/null` vào `runGit()`.
5. Thêm đuôi `.ts` tường minh cho **đủ 18 relative imports**:
   - `vite.config.ts` (1): `./plugins/flowDataPlugin.ts`
   - `plugins/flowDataPlugin.ts` (9): `../src/core/graphEngine.ts`, `../src/core/datasetDraftStore.ts`, `./devWorkspaceMiddleware.ts`, `../src/data/validateDataset.ts`, `../src/data/schema.ts`, `../src/data/codebaseSchema.ts`, `../src/data/sdkSchema.ts`, `../src/data/miniAppUiSchema.ts`, `../src/data/miniAppRegistrySchema.ts`
   - `plugins/devWorkspaceMiddleware.ts` (4, gồm 1 `import type`): `../src/core/graphEngine.ts`, `../src/data/codebaseSchema.ts`, `../src/data/miniAppRegistrySchema.ts`, `../src/data/schema.ts`
   - `src/data/validateDataset.ts` (1): `./schema.ts`
   - `src/core/datasetDraftStore.ts` (3): `./graphEngine.ts`, `../data/schema.ts`, `../data/validateDataset.ts`
   - Plus `src/core/graphEngine.ts:11` (type-only import) kiểm tra rõ ràng không còn cảnh báo.
6. Xóa file rác 0 byte `tooling/ma-ui-sandbox/_tmp_50184_3e34264cf096a7b88531cacc24ef5b4d` và thêm `_tmp_*` vào `.gitignore`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/flowDataPlugin.test.ts tests/devWorkspaceMiddleware.test.ts`
Expected: PASS và **không còn cảnh báo** `unsupported by configLoader: 'native'` từ Vite 8.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 2: Admin Passcode CI Guard (`vite.config.ts`), Production Deploy Strictness & PR CI Workflow

**Files:**
- Modify: `vite.config.ts`
- Modify: `.github/workflows/deploy-pages.yml`
- Create: `.github/workflows/ci.yml`
- Test: `tests/adminAccess.test.ts`

**Step 1: Write the failing test**

Cập nhật import trong `tests/adminAccess.test.ts` thành `'../vite.config.ts'` và thêm test cases cho `resolveAdminPasscodeHash`:
- `buildTarget === 'public'` trả `''`, không warn/throw ngay cả khi `CI: 'true'`, `STRICT_ADMIN_PASSCODE: '1'`.
- `buildTarget === 'internal'`, `CI: 'true'`, thiếu cả hai secret: gọi callback `warn` và trả hash fallback mặc định.
- `buildTarget === 'internal'`, `CI: 'true'`, `STRICT_ADMIN_PASSCODE: '1'`, thiếu cả hai secret: throw `Error` chứa `ADMIN_PASSCODE`.
- `VITE_ADMIN_PASSCODE_HASH` được truyền nhưng **sai định dạng** (vd 63 ký tự hoặc không phải hex): **throw `Error` fail-fast** (không âm thầm fallback về `'vbot-admin'`).
- `VITE_ADMIN_PASSCODE` được truyền trên CI nhưng `< 8` ký tự: gọi `warn` cảnh báo độ mạnh passcode, vẫn trả hash.
- `VITE_ADMIN_PASSCODE_HASH` 64 hex hợp lệ: không gọi `warn`, trả lowercase hash.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/adminAccess.test.ts`
Expected: FAIL do chưa có tham số `warn`, chưa throw với hash sai định dạng, chưa xử lý `CI`/`STRICT_ADMIN_PASSCODE`.

**Step 3: Write minimal implementation**

1. Cập nhật `resolveAdminPasscodeHash(buildTarget, env = process.env, warn = console.warn)` trong `vite.config.ts` theo đúng logic đã test ở Step 1.
2. Trong `.github/workflows/deploy-pages.yml`: **giữ mặc định warn-only** (đúng Quyết định #3 với User để không làm gãy deploy nếu `secrets.ADMIN_PASSCODE` chưa được thiết lập trên GitHub Settings) và thêm dòng opt-in comment sẵn `# STRICT_ADMIN_PASSCODE: '1' # Bật sau khi xác nhận secrets.ADMIN_PASSCODE đã cấu hình`.
3. Tạo `.github/workflows/ci.yml` kích hoạt trên `pull_request` và `workflow_dispatch`:
   - `permissions: { contents: read }` (least-privilege)
   - Checkout, `pnpm/action-setup@v4`, `actions/setup-node@v4` (Node 24 + cache pnpm), `pnpm install --frozen-lockfile`.
   - Chạy lần lượt: `pnpm validate:data`, `pnpm typecheck`, `pnpm test`, `pnpm audit:sync --ci`, `pnpm build:public && pnpm check:public-leak`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/adminAccess.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 3: Mini App SSOT Schema (`devUrl`), Iframe Security Hardening, Adapter, Lifted State & Disk Delete

**Files:**
- Modify: `src/data/miniAppRegistrySchema.ts`
- Modify: `src/core/miniAppSandboxEngine.ts`
- Modify: `src/core/miniAppRegistryStore.ts`
- Modify: `src/core/miniAppContractBuilder.ts`
- Modify: `src/components/MiniAppPhonePreview.vue`
- Modify: `src/components/MiniAppDevStudio.vue`
- Modify: `src/components/MiniAppPermissionsPanel.vue`
- Modify: `src/components/MiniAppRegistryEditorDrawer.vue`
- Modify: `src/components/MiniAppBridgeModal.vue`
- Modify: `src/App.vue`
- Test: `tests/miniAppRegistry.test.ts`

**Step 1: Write the failing test**

Bổ sung test cases trong `tests/miniAppRegistry.test.ts`:
- `isSafeDevUrl(raw)` & `MiniAppRegistryRecordSchema.devUrl`:
  - Chấp nhận `http://localhost:5174`, `http://127.0.0.1:3000`, `http://[::1]:5173`, `http://app.local:8080`, `https://dev.vbot.vn`.
  - Từ chối `http://attacker.example`, `http://10.0.0.1`, `javascript:alert(1)`, `data:text/html,...`, và URL có credential (`http://user:pass@localhost:5174`, `https://user:pass@dev.vbot.vn`).
  - `validateIframeDevUrl` đồng bộ cùng rule (thêm chặn credentials + chặn self-framing khi truyền `currentOrigin`).
- `toMiniAppCatalogEntry(record)` và `buildMiniAppCatalogFromRegistry(registry)` ánh xạ đầy đủ mọi field `MiniAppCatalogEntry`.
- `deleteMiniAppRegistryRecord` + mocked `saveMiniAppRegistryToWorkspace` ghi đĩa và giữ draft khi API lỗi.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/miniAppRegistry.test.ts`
Expected: FAIL do chưa có `devUrl`, `isSafeDevUrl`, `toMiniAppCatalogEntry`, `buildMiniAppCatalogFromRegistry`.

**Step 3: Write minimal implementation**

1. Trong `src/data/miniAppRegistrySchema.ts`:
   - Export `isSafeDevUrl(raw: string, currentOrigin?: string): { ok: true; url: URL; isRemoteHttps: boolean } | { ok: false; reason: string }`:
     - Parse URL, chỉ chấp nhận `http:` hoặc `https:`.
     - Chặn `parsed.username || parsed.password`.
     - Chặn `currentOrigin && parsed.origin === currentOrigin` (anti self-framing).
     - `http:` chỉ cho phép `localhost`, `127.0.0.1`, `[::1]`, `*.local`.
     - `https:` khác localhost đánh dấu `isRemoteHttps: true` để UI cảnh báo trước khi nạp launch params.
   - Thêm `devUrl: z.string().trim().refine((v) => isSafeDevUrl(v).ok, '...').optional()` và ràng buộc semver nhẹ cho `version`, `minWebSdk`, `minIosSdk`, `minAndroidSdk` khi nhập mới (giữ tương thích tag `0.1.0-31a4302` hiện có: `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/`).
2. Trong `src/core/miniAppSandboxEngine.ts`:
   - Cho `validateIframeDevUrl(raw, currentOrigin?)` dùng cùng logic chặn credentials & self-framing với `isSafeDevUrl`.
   - Gắn cảnh báo rõ trong `buildDevBridgeShimSnippet()` (`// CHỈ DÙNG CHO LOCALHOST DEV — thay targetOrigin trước khi build production`).
3. Trong `src/components/MiniAppPhonePreview.vue`:
   - Kiểm tra chặt `event.origin === new URL(activeIframeSrc.value).origin` trong `handleWindowMessage`.
   - Reset `activeIframeSrc.value = ''` trong `watch(() => props.contract.app.id)` để tránh iframe app cũ chạy dưới context app mới.
   - Hiển thị banner xác nhận nếu `devUrl` là `isRemoteHttps === true` trước khi nạp iframe kèm launch hash.
   - **Giữ `allow-same-origin`** (nếu bỏ sẽ tạo opaque origin `'null'`, làm hỏng `localStorage`/API của Mini App dev server và phá check `event.origin`), kết hợp **bắt buộc** anti-self-framing (`parsed.origin !== window.location.origin`) trước khi mount iframe và kiểm tra chặt `event.origin === new URL(activeIframeSrc.value).origin` trong `handleWindowMessage`.
4. Trong `src/core/miniAppRegistryStore.ts`:
   - Chỉ dùng `import type { MiniAppCatalogEntry } from '../data/miniAppBridgeCatalog'` (không kéo file 3,620 dòng vào CLI/chunk nhẹ).
   - Export `toMiniAppCatalogEntry(record)` và `buildMiniAppCatalogFromRegistry(registry)`.
   - Ghi comment JSDoc `@deprecated` trên `MINI_APP_CATALOG` trong `miniAppBridgeCatalog.ts` (không thêm symbol `isMiniAppCatalogFallback` thừa).
5. Trong `src/core/miniAppContractBuilder.ts`:
   - Cho phép optional parameter: `buildMiniAppContract(appId: string, catalog: readonly MiniAppCatalogEntry[] = MINI_APP_CATALOG)`.
6. Trong `src/components/MiniAppDevStudio.vue`:
   - Nhận optional prop `catalog?: readonly MiniAppCatalogEntry[]` (mặc định `MINI_APP_CATALOG`).
   - Thay toàn bộ tham chiếu `MINI_APP_CATALOG` trong `resolveValidAppId`, `featuredApps`, `remainingApps`, và `buildMiniAppContract` sang `activeCatalog`.
7. Trong `src/components/MiniAppPermissionsPanel.vue`:
   - Nhận optional prop `catalog?: readonly MiniAppCatalogEntry[]`.
8. Trong `src/components/MiniAppRegistryEditorDrawer.vue`:
   - Thêm ô nhập `devUrl` và ép `devUrl: draft.value.devUrl?.trim() || undefined` khi submit (tránh lỗi Zod reject `""`).
   - Cập nhật emit: `delete: [appId: string, persistToDisk: boolean]` kèm confirm inline.
9. Trong `src/components/MiniAppBridgeModal.vue`:
   - **Standalone guard:** chặn sớm `if (props.standaloneMode) return;` trong `openCreateAppDrawer`, `openEditAppDrawer`, `handleSaveRegistryRecord`, `handleDeleteRegistryRecord`, `runLocalMiniAppScan`.
   - Hỗ trợ optional prop `registry?: MiniAppRegistryFile | null` + emit `update:registry: [registry: MiniAppRegistryFile]` để đồng bộ state đã lift lên `App.vue` (hoặc tự giữ fallback nội bộ khi mount độc lập trong unit test).
   - Tính `activeCatalog = computed(() => buildMiniAppCatalogFromRegistry(registryState.value))`.
   - Chuyển 3 chỗ `MINI_APP_CATALOG.length` (`L447`, `L610`, `L659`) sang `computed` đọc `activeCatalog.value.length`.
   - Giữ `filteredCatalog` kiểu `MiniAppRegistryRecord[]` để template đọc `app.version`, `app.lifecycle`, `app.signatureStatus` không vỡ `vue-tsc`.
   - Cập nhật `handleDeleteRegistryRecord(appId, persistToDisk)` hỗ trợ ghi đĩa qua `saveMiniAppRegistryToWorkspace`.
10. Trong `src/App.vue`:
    - Thêm lazy loader `loadMiniAppWorkspaceRegistries()` guarded bởi `if (__ENABLE_TECH_MODE__)` dùng dynamic `import('virtual:miniapp-registry')` + `import('virtual:miniapp-ui-catalog')` (gọi trong `hydrateAdminWorkspace()` hoặc khi mở Omni-Search/MiniApp), giữ `miniAppActiveRegistry` và `miniAppUiCatalogRef` ở `App.vue` để Task 5 & Task 10 luôn dùng chung 1 state tươi nhất.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/miniAppRegistry.test.ts tests/miniAppDevStudio.test.ts tests/miniAppPermissionMatrix.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 4: CLI Sync & Audit Unified on `data/miniapps.json` (`--write` + `--dry-run`)

**Files:**
- Create: `src/core/miniAppRegistrySync.ts`
- Modify: `scripts/sync-miniapps.ts`
- Modify: `scripts/audit-sync.ts`
- Modify: `scripts/validate-data.ts`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/miniAppRegistrySync.test.ts`

**Step 1: Write the failing test**

Tạo `tests/miniAppRegistrySync.test.ts`:
- `applyLocalScanToRegistry(registry, report, todayYmd)`:
  ```ts
  export interface RegistrySyncResult {
    registry: MiniAppRegistryFile;
    updatedIds: string[];
    addedIds: string[];
    skippedIds: string[];
    warnings: string[];
  }
  ```
  - Cập nhật `version` khi `manifestVersion` hợp lệ semver và khác hiện tại; chỉ cập nhật `lastVerifiedAt` cho app thực sự thay đổi/thêm mới.
  - **Bảo toàn tuyệt đối** các trường curated (`owner`, `lifecycle`, `devUrl`, `branchNotes`, `parityNote`, `customActions`).
  - Thêm bản ghi placeholder `lifecycle: 'beta'` cho repo `vb-ma-*` mới hợp lệ (`MINI_APP_ID_RE`), bỏ qua ID sai regex.
- `applySnapshotDiffToRegistry(registry, diff, todayYmd)`: thêm app mới (`lifecycle: 'beta'`), cập nhật `category` nếu khác, không mutate input.
- Output luôn pass `validateMiniAppRegistry`.
- `auditMiniAppConsistency`: khi app có `lifecycle === 'beta'` chưa có entry trong `MINI_APP_PERMISSION_PROFILES`, phát `warning` thay vì `error` (để không làm gãy `pnpm audit:sync --ci` sau khi scaffold app mới).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/miniAppRegistrySync.test.ts`
Expected: FAIL do chưa tồn tại `src/core/miniAppRegistrySync.ts`.

**Step 3: Write minimal implementation**

1. Tạo `src/core/miniAppRegistrySync.ts` (pure TS, dùng `.ts` extension, không mutate input).
2. Cập nhật `scripts/validate-data.ts`:
   - Hạ check lệch `MINI_APP_CATALOG` ↔ `data/miniapps.json` (`L135-140`) từ `hasError = true` xuống `warning` (vì `data/miniapps.json` đã là SSOT).
3. Cập nhật `src/core/auditSyncEngine.ts`:
   - Sửa thông báo lỗi cũ nhắc `MINI_APP_CATALOG` sang `data/miniapps.json`.
   - Trong `auditMiniAppConsistency`, chấp nhận tham số optional `betaAppIds?: ReadonlySet<string>` để hạ lỗi thiếu `MINI_APP_PERMISSION_PROFILES` của app `lifecycle === 'beta'` xuống `warning`.
4. Cập nhật `scripts/sync-miniapps.ts` (chạy qua `tsx`, dùng `.ts` extensions):
   - Nạp `data/miniapps.json` qua `loadMiniAppRegistry(process.cwd())` → `buildMiniAppCatalogFromRegistry`.
   - Giới hạn kích thước file `--file` tối đa `2 * 1024 * 1024` bytes và validate JSON bằng Zod schema snapshot trước khi diff.
   - Hỗ trợ `--write` và `--dry-run`: nếu truyền `--write` mà thiếu `--scan-local`/`--file` thì exit 1; nếu có `--dry-run` chỉ in diff dự kiến; khi ghi thật dùng `saveMiniAppRegistryToDisk`.
5. Cập nhật `scripts/audit-sync.ts`:
   - Dùng `loadMiniAppRegistry(rootDir)` → `buildMiniAppCatalogFromRegistry` và truyền `betaAppIds` vào `auditMiniAppConsistency`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/miniAppRegistrySync.test.ts tests/auditSync.test.ts`
Expected: PASS.

**Step 5: Verify CLI runs cleanly**

Run: `pnpm validate:data && pnpm audit:sync --ci`
Expected: Exit code 0.

---

### Task 5: Unified Omni-Search Engine (`src/core/omniSearchEngine.ts`) & `SearchModal.vue` Integration

**Files:**
- Create: `src/core/omniSearchEngine.ts`
- Modify: `src/components/SearchModal.vue`
- Modify: `src/App.vue`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/omniSearchEngine.test.ts`

**Step 1: Write the failing test**

Tạo `tests/omniSearchEngine.test.ts`:
- Signatures:
  ```ts
  export type OmniSearchScope = 'all' | 'command' | 'flow' | 'miniapp' | 'uikit' | 'sdk' | 'codebase';
  export function parseOmniQuery(raw: string): { scope: OmniSearchScope; text: string };
  export function searchOmniWorkspace(input: OmniSearchInput): OmniSearchResults;
  ```
- Prefix parsing: `@ma`, `@ui`, `@sdk`, `@code`, `>`, và free-text `all`.
- Defense-in-depth filtering:
  - `allowTechMode: false`: **KHÔNG** trả kết quả `miniapp`/`uikit`/`sdk`/`codebase` kể cả khi gõ `@sdk`.
  - `allowTechMode: true, isMiniAppOnlyMode: true`: chỉ trả `miniapp` và `uikit` (ghi chú: trong `App.vue`, `SearchModal` chưa mount ở standalone mode nên đây là lớp defense-in-depth).
  - `allowTechMode: true, isMiniAppOnlyMode: false`: tìm đủ 5 miền, scoring `exact (100) > prefix (70) > substring (40)`, limit mặc định 6 item/nhóm.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/omniSearchEngine.test.ts`
Expected: FAIL do chưa tồn tại `src/core/omniSearchEngine.ts`.

**Step 3: Write minimal implementation**

1. Tạo `src/core/omniSearchEngine.ts` thuần TS (nhận callback `searchFlowNodes` và data arrays qua input — không static import dữ liệu nội bộ hay `useSearch.ts`).
2. Cập nhật `src/components/SearchModal.vue`:
   - **QUAN TRỌNG (OWASP A01 tree-shake):** Vì `SearchModal.vue` được static import ở bản `public`, dùng dynamic `import('../core/omniSearchEngine')` **bên trong** `if (__ENABLE_TECH_MODE__)` khi mở modal và lưu module vào `shallowRef` (để việc lọc theo phím gõ trong `computed` luôn đồng bộ, không race condition).
   - Đặt UI chips lọc nhanh (`@ma`, `@ui`, `@sdk`, `@code`, `>`) dưới `v-if="enableTechMode && !isMiniAppOnlyMode"` để không lộ literal nội bộ vào template bundle `public`.
   - Thêm optional props: `miniApps`, `uiComponents`, `sdkRegistry`, `codebaseRegistry`, `isMiniAppOnlyMode`.
   - Mở rộng union `FlatPaletteItem` cho `miniapp`, `uikit`, `sdk`, `codebase`.
   - Ẩn/chặn toàn bộ lệnh nội bộ trong `allCommands` và chặn emits nội bộ khi `props.isMiniAppOnlyMode === true`.
   - Sửa chuỗi cũ `'42 Mini App'` (`SearchModal.vue:263`) sang số động từ `props.miniApps?.length ?? 43`.
   - Thêm chips lọc nhanh (`@ma`, `@ui`, `@sdk`, `@code`, `>`) phù hợp quyền.
   - Emits mới: `openMiniAppItem`, `openUiComponent`, `openSdkItem`, `openCodebaseItem`.
3. Cập nhật `src/App.vue`: truyền `miniAppActiveRegistry?.apps`, `miniAppUiCatalogRef?.components`, `sdkActiveRegistry`, `codebaseActiveRegistry`, `isMiniAppOnlyMode` vào `SearchModal` và nối jump handlers.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/omniSearchEngine.test.ts`
Expected: PASS.

**Step 5: Verify no regressions & zero public leak**

Run: `pnpm typecheck && pnpm build:public && pnpm check:public-leak`
Expected: `CLEAN_PUBLIC_BUNDLE`.

---

### Task 6: Full Workspace URL Deep-links (`explorerPreferences.ts` + `App.vue` + 2-Tier Codebase Wiring)

**Files:**
- Modify: `src/core/explorerPreferences.ts`
- Modify: `src/App.vue`
- Modify: `src/components/CodebaseNavigatorModal.vue`
- Modify: `src/components/CodebaseRegistryPanel.vue`
- Modify: `src/components/MiniAppBridgeModal.vue`
- Modify: `src/components/SdkManagerModal.vue`
- Modify: `src/components/GovernanceHubModal.vue`
- Test: `tests/explorerPreferences.test.ts`

**Step 1: Write the failing test**

Bổ sung test cases trong `tests/explorerPreferences.test.ts`:
- Signatures:
  ```ts
  export interface WorkspaceDeepLinkState {
    mode: ViewMode;
    platform: PlatformViewMode;
    branchId?: string;
    focusNodeId?: string | null;
    selectedNodeId?: string | null;
    view?: 'canvas' | 'miniapp' | 'parity' | 'governance' | 'sdk' | 'codebase';
    bridgeTab?: 'sandbox' | 'simulator' | 'protocol' | 'ui-kit' | 'catalog' | 'permissions' | 'parity' | 'tools';
    miniAppId?: string;
    componentId?: string;
    govTab?: string;
    sdkTab?: string;
    sdkDetailTab?: string;
    sdkId?: string;
    cbView?: 'navigator' | 'registry';
    cbTab?: 'files' | 'unclassified' | 'playbooks';
    cbFile?: string;
    cbPlaybook?: string;
  }
  export function parseWorkspaceDeepLink(search: string, hash: string, options: { allowTechMode: boolean; isMiniAppOnlyMode?: boolean }): WorkspaceDeepLinkState;
  export function serializeWorkspaceDeepLink(state: WorkspaceDeepLinkState, options: { allowTechMode: boolean; isMiniAppOnlyMode?: boolean; includeBranch?: boolean }): URLSearchParams;
  ```
- Round-trip cho tất cả view gồm: **`bridge=tools`**, **`bridge=ui-kit&app=vb-ma-autodial&component=button` (cả khi `isMiniAppOnlyMode: false`)**, `view=parity`, `view=governance&gtab=atlas`, `view=sdk&tab=catalog&detail=flows&sdk=vbot-phone-sdk-ios`, `view=codebase&cbView=registry&cbTab=playbooks&cbPlaybook=pb-incoming-call`, `view=codebase&cbView=registry&cbTab=files&cbFile=ios-call-manager`.
- Security stripping khi `allowTechMode: false` (loại mọi param kỹ thuật) và khi `isMiniAppOnlyMode: true` (chỉ giữ `bridge`, `app`, `component`).
- Cắt độ dài tối đa 128 ký tự cho `sdk`, `component`, `cbFile`, `cbPlaybook`; enum lạ fallback an toàn.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/explorerPreferences.test.ts`
Expected: FAIL do chưa có `parseWorkspaceDeepLink` và `serializeWorkspaceDeepLink`.

**Step 3: Write minimal implementation**

1. Trong `src/core/explorerPreferences.ts`:
   - Đặt logic parse/serialize param nội bộ sau guard `if (options.allowTechMode)` (và `if (__ENABLE_TECH_MODE__)` nơi gọi trong `App.vue`) để tránh lọt literal vào `dist-public`.
   - Thêm `'tools'` vào enum `bridgeTab`.
2. Trong `src/App.vue`:
   - Thêm `'tools'` vào `VALID_MINI_APP_TABS`.
   - Tạo handler dùng chung `handleMiniAppContextChange` (có guard `if (!isMiniAppOnlyMode.value && !miniAppModalOpen.value) return;` để tránh stale emit khi `handleLockAdmin` vừa reset state) và gắn `@context-change` cho `MiniAppBridgeModal` ở **CẢ** nhánh unlocked (`L1561`) lẫn standalone (`L1734`).
   - Thêm `() => miniAppLaunchContext.value` vào watcher `syncToUrl` (`L1400-1416`).
   - Mở rộng `openCodebaseNavigator(context?: CodebaseLaunchContext)` nhận `cbView`, `cbTab`, `cbFile`, `cbPlaybook`.
   - Dùng `parseWorkspaceDeepLink` / `serializeWorkspaceDeepLink` trong `applyInitialState()` / `syncToUrl()`.
3. Trong `src/components/CodebaseRegistryPanel.vue`:
   - Thêm props `initialViewMode?: 'files' | 'unclassified' | 'playbooks'`, `initialFileId?: string`, `initialPlaybookId?: string` + emits `viewModeChange`, `selectFile`, `selectPlaybook`.
4. Trong `src/components/CodebaseNavigatorModal.vue`:
   - Thêm prop `initialContext?: { cbView?: 'navigator' | 'registry'; cbTab?: 'files' | 'unclassified' | 'playbooks'; cbFile?: string; cbPlaybook?: string } | null` + emit `contextChange`; tự bật `activeTab = 'registry'` khi URL có `cbTab`/`cbFile`/`cbPlaybook`.
   - Thêm nút **Copy link** trên header.
5. Trong `src/components/MiniAppBridgeModal.vue`, `src/components/SdkManagerModal.vue`, `src/components/GovernanceHubModal.vue`:
   - Đảm bảo `MiniAppBridgeModal` emit `contextChange` cả khi `componentId` thay đổi.
   - Thêm nút **Copy link** chuẩn hóa trên header dùng `copyTextToClipboard(window.location.href)`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/explorerPreferences.test.ts tests/codebaseNavigatorModal.test.ts tests/sdkManagerModal.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 7: Sync `README.md` + Wave 1 Verification Gate

**Files:**
- Modify: `README.md`

**Step 1: Check exact stats**

Run: `pnpm validate:data`
Ghi nhận đúng số nhánh, subtree, 43 Mini Apps, 61 UI Kit components, 8 SDK / 31 releases, Codebase files/symbols/playbooks.

**Step 2: Update `README.md`**

Cập nhật số liệu, tính năng mới (UI Kit Playground, SDK Manager, Codebase Navigator, Governance Hub, Unified Omni-Search, Full Deep-links, Multi-branch, CLI `--write`/`--dry-run`, PR CI), bảng scripts, và **ghi chú Threat Model** rõ ràng rằng Admin Access Gate chỉ là UX gate client-side (không thay thế xác thực server, không đặt secret/PII trong `dist-internal`).

**Step 3: Run full Wave 1 Verification Gate**

Run:
```bash
pnpm validate:data && pnpm typecheck && pnpm test && pnpm audit:sync --ci && pnpm build:public && pnpm check:public-leak && pnpm build:internal
```
Expected: Mọi lệnh exit 0, `CLEAN_PUBLIC_BUNDLE`, 0 cảnh báo `configLoader: 'native'`.

---

## WAVE 2 — VBot Work 2-Way, Cross-Entity Impact, Coverage/Auto-Draft & Repro Bundle

### Task 8: VBot Work Catalog & Hardened Dev Middleware (`meta`, multi-project `create-task`, `sync-tasks`)

**Files:**
- Create: `src/core/vbotWorkCatalog.ts`
- Modify: `plugins/flowDataPlugin.ts`
- Modify: `src/core/vbotWorkClient.ts`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/vbotWorkSync.test.ts`

**Step 1: Write the failing test**

Tạo `tests/vbotWorkSync.test.ts`:
- `mapVbotWorkStatusToWorkboard` map chuẩn `'to-do' | 'in-progress' | 'in-review' | 'done' | 'pedding' | 'archived'`.
- `isSafeVbotApiBaseUrl`: chấp nhận `https://work.vpmedia.vn`; từ chối `http://evil.example`, `file://`, URL có credentials.
- `createVbotWorkTaskOnServer`: validate `projectId`, `assigneeId`, `labelIds` (max 10) bằng `SAFE_VBOT_ID_RE`; validate `taskId` từ response bằng `SAFE_VBOT_ID_RE` trước khi ghép `task.url`; dùng `redirect: 'error'`.
- `fetchVbotWorkMetaOnServer`: fallback pre-indexed khi không có token/lỗi; chỉ trả `{ id, name }` (không lộ email/PII thừa); cache TTL 60s; không bao giờ trả Bearer token.
- `syncVbotWorkTasksOnServer`: deduplicate `taskIds`, từ chối `> 30` unique IDs (400), từ chối ID sai regex, `redirect: 'error'`, semaphore concurrency `<= 4`, chịu lỗi từng phần (1 task 404 không fail cả batch).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/vbotWorkSync.test.ts`
Expected: FAIL do chưa tồn tại `src/core/vbotWorkCatalog.ts` và các server helpers mới.

**Step 3: Write minimal implementation**

1. Tạo `src/core/vbotWorkCatalog.ts`: **thuần TS, zero runtime relative imports** (không import `devWorkboardStore.ts` để tránh tái phát cảnh báo Vite 8 `configLoader: 'native'` khi `plugins/flowDataPlugin.ts` import!). Export `VPMEDIA_PROJECTS`, `VPMEDIA_MEMBERS`, defaults, và `mapVbotWorkStatusToWorkboard`.
2. Trong `plugins/flowDataPlugin.ts`:
   - Đặt riêng `MAX_VBOT_WORK_SYNC_BODY_BYTES = 64 * 1024` (giữ nguyên `MAX_VBOT_WORK_BODY_BYTES = 256 * 1024` cho `create-task`).
   - Validate `VBOT_WORK_API_BASE` (`https:`, trừ `localhost`/`127.0.0.1` khi test), và tạo **1 helper dùng chung `vbotWorkFetch()`** tích hợp sẵn `redirect: 'error'`, `AbortSignal.timeout`, và global semaphore (max 4 upstream request đồng thời) cho **cả 4 luồng**: `meta`, `create-task`, `labelIds` (optional best-effort), và `sync-tasks`. Validate `workspaceId`/`projectId`/`assigneeId`/`labelIds`/`taskId` bằng `SAFE_VBOT_ID_RE`.
   - Áp dụng cache TTL 60s cho `/meta`, allowlist `{ id, name }` cho members.
   - Đăng ký `GET /__vbot-dev/vbot-work/meta` và `POST /__vbot-dev/vbot-work/sync-tasks` qua `validateDevRequest` + `readJsonBodyWithLimit` (từ `plugins/dev/httpUtils.ts`).
   - Thêm `vbotWorkSync: true` vào `/__vbot-dev/status`.
3. Trong `src/core/vbotWorkClient.ts`: thêm `fetchVbotWorkMeta`, `syncVbotWorkTasksApi`, optional `projectId`/`assigneeId` cho `createVbotWorkTaskApi` (guarded bởi `__ENABLE_TECH_MODE__ && import.meta.env.DEV`).
4. Trong `src/core/auditSyncEngine.ts`: bổ sung các token unminifiable vào `PUBLIC_LEAK_FORBIDDEN_TOKENS`: `'hWPuKo7SL4lPvs176L5epSN3OStLwhtl'`, `'us0ldnoyj97idvvhjm7wjnfs'`, `'tam2836x9f3Icten824YV2UDcuQX4WDx'`, `'__vbot-dev/vbot-work/meta'`, `'__vbot-dev/vbot-work/sync-tasks'`, `'__vbot-dev/vbot-work/create-task'`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/vbotWorkSync.test.ts tests/vbotWorkTemplates.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 9: Multi-Project Task Modal & Workboard 2-Way Sync UI

**Files:**
- Modify: `src/core/devWorkboardStore.ts`
- Modify: `src/components/CreateVbotWorkTaskModal.vue`
- Modify: `src/components/DevWorkboardPanel.vue`
- Modify: `src/components/GovernanceHubModal.vue`
- Modify: `src/App.vue`
- Test: `tests/devManagementSuite.test.ts`

**Step 1: Write the failing test**

Thêm test cases trong `tests/devManagementSuite.test.ts`:
- `DevWorkboardTaskSchema` giữ lại `remoteTaskId`, `projectId`, `lastSyncedAt` qua chu kỳ save/load `localStorage`.
- `applySyncedVbotStatuses(tasks, syncedItems)` cập nhật status, `lastSyncedAt`, bảo toàn `note`/`nodeId`/`platform`, idempotent (`updatedCount === 0` khi chạy lại).
- `extractSafeVbotTaskIdFromUrl(url)` chỉ trả ID khớp `SAFE_VBOT_ID_RE` (bỏ qua URL rác để 1 URL hỏng không làm 400 cả batch).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/devManagementSuite.test.ts`
Expected: FAIL do schema Zod chưa có 3 field optional và chưa có `applySyncedVbotStatuses`.

**Step 3: Write minimal implementation**

1. Trong `src/core/devWorkboardStore.ts`:
   - Cập nhật **`DevWorkboardTaskSchema`** (Zod) thêm optional `remoteTaskId`, `projectId`, `lastSyncedAt`.
   - Thêm `extractSafeVbotTaskIdFromUrl` và `applySyncedVbotStatuses`.
2. Trong `src/components/CreateVbotWorkTaskModal.vue`:
   - Nạp dropdown Project & Assignee từ `fetchVbotWorkMeta()` (mặc định `vbot-mobile` / `Hoài Nam`).
   - Ghi chú đồng bộ tạo task sang `DEV_WORKBOARD_STORAGE_KEY` nếu user chọn thêm vào Workboard (song song `CREATED_TASKS_STORAGE_KEY`).
3. Trong `src/components/GovernanceHubModal.vue`:
   - Nhận prop `localDevWritable?: boolean` từ `App.vue` và truyền xuống `DevWorkboardPanel.vue`.
4. Trong `src/components/DevWorkboardPanel.vue`:
   - Thêm nút **"Đồng bộ VBot Work"** (disable kèm tooltip khi `!props.localDevWritable`), lọc ID hợp lệ bằng `extractSafeVbotTaskIdFromUrl`, gọi `syncVbotWorkTasksApi`, áp dụng `applySyncedVbotStatuses` và toast kết quả.
5. Trong `src/App.vue`:
   - Reset mọi modal mới (gồm `createTaskOpen`) trong `handleLockAdmin()`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/devManagementSuite.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 10: Cross-Entity Impact Graph (`crossEntityImpactEngine.ts` & `ImpactAnalysisModal.vue`)

**Files:**
- Create: `src/core/crossEntityImpactEngine.ts`
- Modify: `src/core/impactAnalyzer.ts`
- Modify: `src/components/ImpactAnalysisModal.vue`
- Modify: `src/App.vue`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/crossEntityImpactEngine.test.ts`

**Step 1: Write the failing test**

Tạo `tests/crossEntityImpactEngine.test.ts`:
- Signature:
  ```ts
  export function buildCrossEntityImpact(input: CrossEntityImpactInput): CrossEntityImpactResult;
  export function exportCrossEntityQaChecklistMarkdown(result: CrossEntityImpactResult): string;
  export function buildCrossEntityVbotWorkDraft(result: CrossEntityImpactResult): VbotWorkTaskDraft;
  ```
- Truy vấn SDK (`@vbotma/sdk`, `vbot-phone-sdk-ios`) hoặc bridge action (`make_call`) → nối đủ 4 tầng SDK ↔ Mini App ↔ Codebase/Playbook ↔ Flow/Scenario.
- An toàn khi 1 hoặc nhiều registry là `null`/`undefined`.
- `exportCrossEntityQaChecklistMarkdown` sinh Markdown checklist `- [ ]` cho đủ 4 tầng.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/crossEntityImpactEngine.test.ts`
Expected: FAIL do chưa tồn tại `src/core/crossEntityImpactEngine.ts`.

**Step 3: Write minimal implementation**

1. Tạo `src/core/crossEntityImpactEngine.ts` (semver compare an toàn + fallback substring cho tag commit).
2. Thêm `'sdk'` vào `ImpactAxis` trong `src/core/impactAnalyzer.ts`.
3. Cập nhật `src/components/ImpactAnalysisModal.vue`: nhận optional `sdkRegistry`, `codebaseRegistry`, `miniAppRegistry`, thêm filter chip `'SDK Package'`, panel 4 tầng, nút Copy QA Checklist & emit `createTaskDraft`.
4. Trong `src/App.vue`:
   - Truyền registries active (gồm `miniAppActiveRegistry`) vào `ImpactAnalysisModal`.
   - **Lazy-import & mount `CreateVbotWorkTaskModal.vue`** (sau `__ENABLE_TECH_MODE__`), nối `@create-task-draft`, tính `fallbackUrl` qua `resolveVbotWorkUrl(loadDevWorkspaceSettings(), explorer.dataset.app.repoConfig)`, và reset state modal này trong `handleLockAdmin()`.
5. Thêm `'crossEntityImpactEngine'` vào `PUBLIC_LEAK_FORBIDDEN_TOKENS`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/crossEntityImpactEngine.test.ts tests/impactAnalyzer.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 11: Media & Codebase Coverage Dashboard + Auto-Draft Missing `codeRefs`

**Files:**
- Create: `src/core/codebaseAutoDraft.ts`
- Modify: `src/core/devDashboardEngine.ts`
- Modify: `src/components/DevDashboardPanel.vue`
- Modify: `src/components/GovernanceHubModal.vue`
- Modify: `src/components/CodebaseRegistryPanel.vue`
- Modify: `src/components/CodebaseNavigatorModal.vue`
- Modify: `src/App.vue`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/codebaseAutoDraft.test.ts`
- Test: `tests/devManagementSuite.test.ts`

**Step 1: Write the failing test**

Tạo `tests/codebaseAutoDraft.test.ts`:
- `draftMissingCodebaseEntries({ uncoveredRefs, registry, scanReport })`:
  - Tái sử dụng `createQuickFileEntryFromCodeRef` từ `src/core/codebaseDraftStore.ts` để đảm bảo sinh đủ trường bắt buộc của `.strict()` `CodebaseFileEntrySchema` (`id`, `platform`, `path`, `layerId`, `domain`, `criticality`, `responsibility`, `whenToEdit`).
  - Chặn path traversal (`..`, leading `/`, Windows drive letter `C:`, `\`).
  - Gắn `symbols` thực từ `scanReport` nếu có; không trùng file đã có trong `registry.files`; kết quả merge pass `validateCodebaseRegistry`.
- Bổ sung test `buildDevDashboardSummary` & `exportDevDashboardMarkdown` trong `tests/devManagementSuite.test.ts` kiểm tra `mediaCoverage` và `codebaseCoverage` (dùng đúng hàm **`computeCodebaseCoverage`**).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/codebaseAutoDraft.test.ts tests/devManagementSuite.test.ts`
Expected: FAIL do chưa có `src/core/codebaseAutoDraft.ts` và field coverage trong `DevDashboardSummary`.

**Step 3: Write minimal implementation**

1. Tạo `src/core/codebaseAutoDraft.ts` tái sử dụng `createQuickFileEntryFromCodeRef` (từ `src/core/codebaseDraftStore.ts`) + validate path traversal.
2. Cập nhật `src/core/devDashboardEngine.ts`:
   - Dùng `auditMediaCoverage` & **`computeCodebaseCoverage(registry, dataset)`** (tên thật trong `src/core/codebaseNavigatorEngine.ts`).
   - Cập nhật cả `exportDevDashboardMarkdown` để xuất tỷ lệ phủ Media & Codebase.
3. Cập nhật `src/components/DevDashboardPanel.vue` & `src/components/GovernanceHubModal.vue`:
   - Truyền `codebaseRegistry` từ `App.vue` → `GovernanceHubModal` → `DevDashboardPanel`.
   - Hiển thị 2 thẻ KPI **Độ phủ Media** và **Độ phủ Codebase (iOS / Android)** kèm emits `openMediaSettings` / `openCodebaseNavigator`.
4. Cập nhật `src/components/CodebaseRegistryPanel.vue` & `src/components/CodebaseNavigatorModal.vue`:
   - Thêm nút **"Auto-draft codeRefs chưa chuẩn hóa"** trong tab `unclassified` (preview checklist chọn/bỏ → batch apply vào bản nháp).
5. Thêm `'codebaseAutoDraft'` vào `PUBLIC_LEAK_FORBIDDEN_TOKENS`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/codebaseAutoDraft.test.ts tests/devManagementSuite.test.ts`
Expected: PASS.

**Step 5: Verify no regressions**

Run: `pnpm typecheck`
Expected: Exit code 0.

---

### Task 12: Mini App Dev Loop (`devUrl` team default + 1-Click Repro Bundle reusing `miniAppWireSession.ts`)

**Files:**
- Modify: `src/core/miniAppDevPresets.ts`
- Modify: `src/core/miniAppWireSession.ts`
- Create: `src/core/miniAppReproBundle.ts`
- Modify: `src/components/MiniAppPhonePreview.vue`
- Modify: `src/components/MiniAppDevStudio.vue`
- Modify: `src/components/MiniAppBridgeModal.vue`
- Modify: `src/core/auditSyncEngine.ts`
- Test: `tests/miniAppReproBundle.test.ts`
- Modify: `tests/miniAppWireSession.test.ts` *(cập nhật 2 assertions ở dòng 23–24 từ partial `'vbt_***demo'` / `'Bear***9999'` sang full `'[REDACTED]'`)*

**Step 1: Write the failing test**

Tạo `tests/miniAppReproBundle.test.ts`:
- `loadSavedMiniAppUrlPresets(appId)`: trả `[]` khi `localStorage` trống (KHÔNG trộn `DEFAULT_LOCALHOST_PRESETS`).
- Upgraded `redactSensitivePayload` trong `src/core/miniAppWireSession.ts`:
  - Che toàn phần thành `'[REDACTED]'` (không lộ 4 ký tự đầu/cuối).
  - Xử lý circular ref qua `WeakSet` (không stack overflow).
  - Trả `'[TRUNCATED]'` khi vượt max depth (TUYỆT ĐỐI không trả dữ liệu thô!).
  - Che key nhạy cảm (case-insensitive): `authorization`, `proxy-authorization`, `accessToken`, `refreshToken`, `id_token`, `token`, `apiKey`, `x-api-key`, `cookie`, `secret`, `password`, `session`, `otp`, `passcode`, `private_key`.
  - Scrub chuỗi lồng nhau (kể cả JSON-in-string và URL query `?access_token=...`) cho `Bearer ...`, `Basic ...`, JWT `eyJ...`, và `vbt_ma_...`.
- `createMiniAppReproBundle` & `parseMiniAppReproBundle` (tái sử dụng `WireSessionFileSchema` / `redactSensitivePayload`):
  - Giới hạn max 2MB, max 1000 wire logs, validate `mockRules` (string/glob không ReDoS, `delayMs` `0..10000`, `status` `100..599`), validate `hostConfig.apiBaseUrl` (`http/https` hợp lệ), strip `__proto__`/`constructor`/`prototype`.
  - Mặc định `redact: true`; round-trip JSON bảo toàn cấu trúc.

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/miniAppReproBundle.test.ts`
Expected: FAIL do chưa có `loadSavedMiniAppUrlPresets`, nâng cấp redact, và `miniAppReproBundle.ts`.

**Step 3: Write minimal implementation**

1. Trong `src/core/miniAppDevPresets.ts`: thêm `loadSavedMiniAppUrlPresets(appId)` (chỉ đọc store).
2. Trong `src/core/miniAppWireSession.ts`: nâng cấp `redactSensitivePayload` đạt toàn bộ test case bảo mật Step 1.
3. Tạo `src/core/miniAppReproBundle.ts` **bọc và tái sử dụng** `WireSessionFileSchema`, `redactSensitivePayload`, `restoreHostConfigFromSession`, `replayWireSessionOnEngine` từ `miniAppWireSession.ts` (`schemaVersion: 'vbot-miniapp-repro/v1'`). Dùng `JSON.parse(raw, reviver)` (hoặc sanitizer đệ quy) loại bỏ `__proto__`, `constructor`, `prototype` ở mọi cấp.
4. Trong `src/components/MiniAppPhonePreview.vue`:
   - Thêm optional prop `defaultDevUrl?: string`.
   - Khởi tạo ngay lúc mount (`immediate: true` trong watcher `props.contract.app.id`): `loadSavedMiniAppUrlPresets(appId)[0] ?? props.defaultDevUrl ?? 'http://localhost:5173'`.
5. Trong `src/components/MiniAppDevStudio.vue`:
   - Truyền `defaultDevUrl` của app đang chọn xuống `MiniAppPhonePreview`.
   - Thêm nút **"Xuất Repro Bundle (.json)"** (luôn reset checkbox `redact` về `true` mỗi lần mở/xuất — không lưu trạng thái tắt vào `localStorage`; nếu user tắt `redact` phải hiện hộp cảnh báo xác nhận rõ ràng) và **"Nhập & Replay Repro Bundle"** (replay in-memory qua `executeHostCommand`, **hỏi xác nhận** trước khi ghi đè `mockRules` vào `localStorage`).
6. Trong `src/components/MiniAppBridgeModal.vue`: truyền `devUrl` từ `registryById` xuống `MiniAppDevStudio`.
7. Thêm `'vbot-miniapp-repro/v1'` vào `PUBLIC_LEAK_FORBIDDEN_TOKENS`.

**Step 4: Run test to verify it passes**

Run: `pnpm test tests/miniAppReproBundle.test.ts tests/miniAppWireSession.test.ts tests/miniAppDevStudio.test.ts`
Expected: PASS.

**Step 5: Run full Wave 2 Verification Gate**

Run:
```bash
pnpm validate:data && pnpm typecheck && pnpm test && pnpm audit:sync --ci && pnpm build:public && pnpm check:public-leak && pnpm build:internal
```
Expected: Mọi lệnh exit 0, `CLEAN_PUBLIC_BUNDLE`.

---

## WAVE 3 — Modular Refactor of God Files, Biome v2 & Playwright E2E

### Task 13: Extract Domain Composables from `src/App.vue` (incl. `useMiniAppWorkspace`)

**Files:**
- Create: `src/composables/useAdminGate.ts`
- Create: `src/composables/useMiniAppWorkspace.ts`
- Create: `src/composables/useSdkWorkspace.ts`
- Create: `src/composables/useCodebaseWorkspace.ts`
- Create: `src/composables/useFlowDrafts.ts`
- Create: `src/composables/useWorkspaceUrlSync.ts`
- Modify: `src/App.vue`
- Test: `tests/useAdminGate.test.ts`
- Test: `tests/useWorkspaceUrlSync.test.ts`

**Step 1: Write the failing test**

- `tests/useAdminGate.test.ts`: `isMiniAppOnlyMode`, `handleUnlockSuccess`, `lockAdmin` (đảm bảo reset toàn bộ modal state callback).
- `tests/useWorkspaceUrlSync.test.ts`: `applyInitialDeepLink` & `syncStateToUrl` với 3 mode (`public`, `internal + locked`, `internal + unlocked`).

**Step 2: Run test to verify it fails**

Run: `pnpm test tests/useAdminGate.test.ts tests/useWorkspaceUrlSync.test.ts`
Expected: FAIL do chưa tạo 2 composables.

**Step 3: Write minimal implementation**

Tách đúng 6 composables khỏi `src/App.vue` (`useMiniAppWorkspace.ts` quản lý lazy registry load từ Task 3 C3). Mục tiêu `src/App.vue` còn **< 650 dòng**, 0 thay đổi hành vi.

**Step 4: Run test to verify it passes**

Run: `pnpm typecheck && pnpm test`
Expected: Exit code 0, toàn bộ unit tests pass.

---

### Task 14: Split `miniAppSandboxEngine.ts` & `miniAppContractBuilder.ts` into Acyclic DAG under `src/core/miniapp/`

**Files:**
- Create: `src/core/miniapp/sandboxTypes.ts`
- Create: `src/core/miniapp/sandboxLaunch.ts`
- Create: `src/core/miniapp/sandboxHandlers.ts`
- Create: `src/core/miniapp/contractTypes.ts`
- Create: `src/core/miniapp/contractLaunchParams.ts`
- Create: `src/core/miniapp/contractCommands.ts`
- Create: `src/core/miniapp/contractCodegen.ts`
- Modify: `src/core/miniAppSandboxEngine.ts` (thin barrel re-exporting 100% public API)
- Modify: `src/core/miniAppContractBuilder.ts` (thin barrel re-exporting 100% public API)

**Step 1: Baseline check**

Run: `pnpm test tests/miniAppSandboxV2.test.ts tests/miniAppDevStudio.test.ts tests/miniAppContractTestRunner.test.ts tests/miniAppTypeCodegen.test.ts tests/miniAppWireSession.test.ts tests/miniAppReproBundle.test.ts`
Expected: PASS.

**Step 2: Split along strict acyclic DAG**

- **Sandbox DAG:**
  - `sandboxTypes.ts` (0 sibling imports)
  - `sandboxLaunch.ts` (imports `sandboxTypes.ts`; chứa `buildLaunchParamsObject`, `buildLaunchHashString`, `validateIframeDevUrl`, `buildDevBridgeShimSnippet`, `parseIncomingIframeMessage`)
  - `sandboxHandlers.ts` (imports `sandboxTypes.ts` & `sandboxLaunch.ts`; chứa `createDefaultHostConfig`, `createInitialHostState`, `executeHostCommand`, `resolveHotlinePicker`, `popChildAppFromStack`, `triggerNativeBackButton`, `buildHostPushEvent`, `SANDBOX_FAULT_OPTIONS`)
- **Contract DAG:**
  - `contractTypes.ts` (0 sibling imports; chứa `ContractCommandSpec`, `ContractEventSpec`, `ContractLaunchParamSpec`, `MiniAppContract`)
  - `contractLaunchParams.ts` (imports `contractTypes.ts`; chứa `buildLaunchParamsForApp`)
  - `contractCommands.ts` (imports `contractTypes.ts`; chứa `ALL_SANDBOX_COMMANDS`, `COMMAND_BY_METHOD`, `PUSH_EVENTS_CATALOG`)
  - `contractCodegen.ts` (imports `contractTypes.ts`, `contractLaunchParams.ts`, `contractCommands.ts`; chứa `FEATURED_STUDIO_APP_IDS`, `buildMiniAppContract`, `buildCommandSdkSnippet`, `buildStarterSdkCode`, `exportAppIntegrationMarkdown`)
- Giữ nguyên 100% exports tại 2 barrel files gốc (`miniAppSandboxEngine.ts`, `miniAppContractBuilder.ts`).

**Step 3: Verify tests & zero broken consumer imports**

Run: `pnpm typecheck && pnpm test tests/miniAppSandboxV2.test.ts tests/miniAppDevStudio.test.ts tests/miniAppContractTestRunner.test.ts tests/miniAppTypeCodegen.test.ts tests/miniAppWireSession.test.ts tests/miniAppReproBundle.test.ts`
Expected: PASS 100%.

---

### Task 15: Split Monolithic Vue Modals (One Modal at a Time + `defineExpose` Guard)

**Files:**
- Create under `src/components/miniapp/`: `MiniAppCatalogTab.vue`, `MiniAppProtocolTab.vue`, `MiniAppParityTab.vue`, `MiniAppToolsTab.vue`, `StudioToolbar.vue`, `StudioCommandBuilderPane.vue`, `StudioWireInspectorPane.vue`, `StudioTestSuitePane.vue`
- Create under `src/components/sdk/`: `SdkCatalogSidebar.vue`, `SdkOverviewTab.vue`, `SdkReleasesTab.vue`, `SdkMatrixTab.vue`, `SdkEditorReleaseForm.vue`
- Create under `src/components/parity/`: `ParityFilterBar.vue`, `ParityTableRow.vue`
- Modify: `src/components/MiniAppBridgeModal.vue`, `src/components/MiniAppDevStudio.vue`, `src/components/SdkManagerModal.vue`, `src/components/SdkEditorDrawer.vue`, `src/components/ParityMatrixModal.vue`

**Step 1: Baseline check**

Run: `pnpm test tests/miniAppDevStudio.test.ts tests/sdkManagerModal.test.ts tests/miniAppUiKitPanel.test.ts tests/parityAnalyzer.test.ts tests/topBarLayout.test.ts`
Expected: PASS.

**Step 2: Incremental extraction with regression guards**

- Tách tuần tự từng modal cha (verify `pnpm typecheck` + tests liên quan ngay sau mỗi modal!).
- **Regression Guard bắt buộc trên `MiniAppDevStudio.vue`:** giữ nguyên `defineExpose({ prepareForTourStep, runQuickRecipe, setBannerDismissed })` và toàn bộ thuộc tính `data-tour="..."` của `STUDIO_TOUR_STEPS` để `MiniAppBridgeModal.vue` (`devStudioRef`) và onboarding tour hoạt động nguyên vẹn.
- Mục tiêu mỗi modal cha còn **< 600 dòng**.

**Step 3: Verify after all 5 modals**

Run: `pnpm typecheck && pnpm test tests/miniAppDevStudio.test.ts tests/sdkManagerModal.test.ts tests/miniAppUiKitPanel.test.ts tests/parityAnalyzer.test.ts tests/topBarLayout.test.ts`
Expected: PASS 100%.

---

### Task 16: Modularize Vite Plugins (`plugins/dev/*`, preserving Wave 1–2 routes & capabilities)

**Files:**
- Modify: `plugins/dev/httpUtils.ts` *(tái sử dụng file đã tạo ở Task 1)*
- Create: `plugins/dev/vbotWorkRoutes.ts`
- Create: `plugins/dev/gitRoutes.ts`
- Create: `plugins/dev/miniAppRoutes.ts`
- Create: `plugins/dev/registryRoutes.ts`
- Modify: `plugins/flowDataPlugin.ts`
- Modify: `plugins/devWorkspaceMiddleware.ts`

**Step 1: Baseline check**

Run: `pnpm test tests/flowDataPlugin.test.ts tests/devWorkspaceMiddleware.test.ts tests/vbotWorkSync.test.ts`
Expected: PASS.

**Step 2: Extract plugin modules (explicit `.ts` extensions, callback pattern — zero cycle)**

- Giữ nguyên guard `if (buildTarget !== 'internal') return;` trong `configureServer`.
- Giữ đủ toàn bộ capabilities trên `/__vbot-dev/status`: `miniAppRegistrySave: true`, `miniAppLocalScan: true`, `vbotWorkSync: true` cùng toàn bộ route Wave 1–2 (`/meta`, `/sync-tasks`, `/create-task`, `/save-miniapps`, `/miniapps/scan`).
- Giữ 100% exported functions trên `plugins/flowDataPlugin.ts` và `plugins/devWorkspaceMiddleware.ts`.
- Mọi route đều đi qua `validateDevRequest` + `readJsonBodyWithLimit` từ `plugins/dev/httpUtils.ts`.

**Step 3: Verify**

Run: `pnpm typecheck && pnpm test tests/flowDataPlugin.test.ts tests/devWorkspaceMiddleware.test.ts tests/vbotWorkSync.test.ts`
Expected: PASS 100%, 0 cảnh báo `configLoader: 'native'`.

---

### Task 17: Install & Configure Biome v2 (`@biomejs/biome@^2`)

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Create: `biome.json`
- Modify: `.github/workflows/ci.yml`

**Step 1: Install Biome v2**

Run: `pnpm add -D "@biomejs/biome@^2"`

**Step 2: Create `biome.json` (with `.vue` compatibility check)**

- Đặt `$schema` khớp đúng phiên bản Biome v2 đã cài.
- Scope `files.includes`: `["src/**/*.ts", "plugins/**/*.ts", "scripts/**/*.ts", "tests/**/*.ts", "e2e/**/*.ts", "vite.config.ts", "playwright.config.ts"]` (loại trừ `dist-*`, `public/`, `tooling/`, `node_modules/`).
- Kiểm tra thử `.vue`: nếu Biome v2 phát false-positive `noUnusedVariables`/`noUnusedImports` cho bindings dùng trong `<template>`, giữ phạm vi `files.includes` cho `.ts` (hoặc override tắt 2 rule đó cho `*.vue`).
- Vì codebase đang trộn single quotes và double quotes, đặt `"format:check"` ở mức advisory (hoặc cấu hình `formatter.enabled` theo style thống nhất mà không làm nhiễu PR hiện tại); gate bắt buộc là `pnpm lint` (`biome lint`) exit 0.

**Step 3: Add scripts & CI step**

- `package.json`: `"lint": "biome lint"`, `"lint:fix": "biome lint --write"`, `"format:check": "biome format"`.
- `.github/workflows/ci.yml`: thêm step `pnpm lint`.

**Step 4: Verify**

Run: `pnpm lint`
Expected: Exit code 0, 0 errors.

---

### Task 18: Install & Configure Playwright (`@playwright/test`) + 4 E2E Smoke Tests

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Create: `playwright.config.ts`
- Create: `e2e/internal-admin-gate.spec.ts`
- Create: `e2e/flow-and-omni-search.spec.ts`
- Create: `e2e/miniapp-ui-kit.spec.ts`
- Create: `e2e/public-bundle.spec.ts`
- Modify: `.github/workflows/ci.yml`

**Step 1: Install Playwright & Chromium**

Run: `pnpm add -D @playwright/test && pnpm exec playwright install chromium`

**Step 2: Create `playwright.config.ts`**

- Dùng `pnpm exec vite preview` (không dùng `npx`) cho 2 server:
  - `http://127.0.0.1:4173`: `pnpm exec vite preview --outDir dist-internal --port 4173 --strictPort`
  - `http://127.0.0.1:4174`: `pnpm exec vite preview --outDir dist-public --port 4174 --strictPort`
- Thêm `reuseExistingServer: !process.env.CI` và `url` readiness check cho mỗi `webServer`.
- Đọc passcode test từ `process.env.E2E_ADMIN_PASSCODE ?? 'test-passcode-e2e'`.

**Step 3: Write 4 E2E smoke specs**

1. `e2e/internal-admin-gate.spec.ts`: mặc định mở Mini App Studio → 5-click logo → nhập passcode → mở full Flow Explorer.
2. `e2e/flow-and-omni-search.spec.ts`: expand/collapse nhánh, `ControlOrMeta+K` thử `@ma autodial`, `@ui button`, `@sdk`, `@code`, chọn 1 item & xác minh hash deep-link cập nhật.
3. `e2e/miniapp-ui-kit.spec.ts`: mở tab UI Kit Playground → xác minh iframe `page.locator('iframe[src*="internal-ma-ui-sandbox"]')` (hoặc `page.getByTitle('Live Preview @vbotma/ui')`) nạp & render component không lỗi console.
4. `e2e/public-bundle.spec.ts`: mở `http://127.0.0.1:4174/`, xác minh 0 console error, không có nút/tab kỹ thuật, không rò rỉ token nội bộ trên DOM text.

**Step 4: Add script & CI `e2e` job**

- `package.json`: `"test:e2e": "playwright test"`.
- `.github/workflows/ci.yml`: thêm job `e2e` (`permissions: { contents: read }`), build với `VITE_BASE_PATH: /` và `VITE_ADMIN_PASSCODE: test-passcode-e2e`, cache `~/.cache/ms-playwright`, cài `chromium` (`--with-deps`), chạy `pnpm test:e2e` với `E2E_ADMIN_PASSCODE: test-passcode-e2e`, và upload `playwright-report/` khi job fail (`if: failure()`).

**Step 5: Verify**

Run: `VITE_BASE_PATH=/ VITE_ADMIN_PASSCODE=test-passcode-e2e pnpm build:internal && VITE_BASE_PATH=/ pnpm build:public && E2E_ADMIN_PASSCODE=test-passcode-e2e pnpm test:e2e`
Expected: 4/4 E2E specs PASS.

---

### Task 19: Final Wave 3 Verification & Public Leak Guard Re-audit

**Step 1: Run full verification suite**

Run:
```bash
pnpm validate:data && pnpm typecheck && pnpm lint && pnpm test && pnpm audit:sync --ci && VITE_BASE_PATH=/ pnpm build:public && pnpm check:public-leak && VITE_BASE_PATH=/ VITE_ADMIN_PASSCODE=test-passcode-e2e pnpm build:internal && E2E_ADMIN_PASSCODE=test-passcode-e2e pnpm test:e2e
```
Expected: Mọi bước exit 0, `CLEAN_PUBLIC_BUNDLE`, 0 lỗi TypeScript, 0 lỗi Biome, 100% unit tests pass, 4/4 E2E smoke tests pass.
