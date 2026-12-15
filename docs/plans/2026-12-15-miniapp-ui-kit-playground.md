# Mini App UI Kit (`@vbotma/ui`) Live Playground Implementation Plan (v2)

> **Status:** Approved for execution (Plan v2, Confidence Check: 28.5/30).

**Goal:** Quản lý đầy đủ SDK UI `@vbotma/ui` (`v1.8.3`, 61 nhóm component từ `../vb-ma-ui`) ngay trong `vbot-flow-explorer` — gồm đăng ký gói trong `SDK Manager`, tra cứu import/props/presets, render giao diện thật 100% từ source Svelte 5 trong iframe cô lập, chỉnh props trực tiếp cập nhật cả giao diện lẫn code Svelte 5 động, và tương thích hoàn toàn với CI `build:public` / `build:internal` / GitHub Pages.

**Architecture:**
- **Sandbox Svelte 5 độc lập (`tooling/ma-ui-sandbox/`)**: Biên dịch trực tiếp source Svelte 5 từ `../vb-ma-ui/src/lib` với `dynamicCompileOptions` (`runes: true` ngoài `node_modules`), mock `$app/navigation` + `@vbotma/sdk/svelte`, `<ModeWatcher />` đồng bộ Dark mode cho `Sonner`, `<Tooltip.Provider>`, chia 6 lazy demo chunks với tên file cố định trong `public/internal-ma-ui-sandbox/`.
- **Bridge `postMessage` 2 chiều (`src/core/miniAppUiBridgeProtocol.ts`)**: Kiểm tra chặt `event.origin === window.location.origin`, cơ chế handshake `MA_UI_READY` + pending queue, truyền JSON primitive/ISO string và đồng bộ ngược state/event từ iframe về Host.
- **Tự động đồng bộ (`pnpm sync:ma-ui`)**: Trích xuất version, exports, import paths, dependencies từ `../vb-ma-ui`, kiểm tra drift 1-1 bắt buộc giữa `vb-ma-ui/src/lib` với metadata & demo registry, sinh `data/miniapp-ui-catalog.json` (Zod-validated) và build sandbox bundle.
- **Bảo vệ bản Public**: `virtual:miniapp-ui-catalog` trả `null` khi `BUILD_TARGET=public`, `closeBundle()` xoá `dist-public/internal-ma-ui-sandbox`, và `PUBLIC_LEAK_FORBIDDEN_TOKENS` kiểm soát chặt rò rỉ.

## Phases
1. **Step 1**: Schema (`miniAppUiSchema.ts`), Bridge Protocol (`miniAppUiBridgeProtocol.ts`), Vite virtual module & Public-Leak Guard (`flowDataPlugin.ts`, `env.d.ts`, `auditSyncEngine.ts`, `validate-data.ts`) + Unit tests.
2. **Step 2**: Build Spike `tooling/ma-ui-sandbox/` với 4 component phức tạp nhất (`Header`, `DatePicker`, `Sonner`, `DrawerSelect`) để xác minh thông luồng compile Svelte 5 + Tailwind v4 + `bits-ui` + `vaul-svelte`.
3. **Step 3**: Hoàn thiện đủ 61/61 component demos trong 6 lazy modules + `scripts/sync-ma-ui.ts` + `scripts/maUiMetadata.ts` + drift check.
4. **Step 4**: Core Engine (`miniAppUiEngine.ts`) & Dynamic Svelte 5 Codegen (`miniAppUiCodegen.ts`) + Unit tests.
5. **Step 5**: Giao diện Vue (`MiniAppUiKitPanel.vue`, `MiniAppUiPreviewStage.vue`, `MiniAppUiPropsInspector.vue`), tích hợp `MiniAppBridgeModal.vue`, `SdkManagerModal.vue`, `App.vue`, `data/sdks.json` + Component tests.
6. **Step 6**: Chạy đầy đủ CI gates (`sync:ma-ui`, `validate:data`, `typecheck`, `test`, `audit:sync --ci`, `build:public && check:public-leak`, `build:internal`) và kiểm thử trực tiếp trên trình duyệt.
