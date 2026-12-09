# VBot Flow Explorer — Source Blueprint & Task Navigator Studio Design

> **Ngày:** 2026-12-09  
> **Trạng thái:** Đã duyệt bởi User  
> **Nguyên tắc thiết kế:** Hybrid Static-First — toàn bộ bản đồ mã nguồn (`data/codebase.json`) và Bộ dẫn đường Tác vụ ("Tôi muốn làm gì?") chạy thuần client trên bản deploy tĩnh `dist-internal/`, đồng thời tích hợp bộ quét đồng bộ repo local khi chạy `pnpm dev` / CLI và cách ly tuyệt đối khỏi `dist-public/` (OWASP A01).

---

## 1. Kiến trúc Dữ liệu (`data/codebase.json` + `src/data/codebaseSchema.ts`)

Phân tách mô hình *Codebase-centric* độc lập khỏi *Flow-centric* (`data/modules/*.json`) để mỗi file mã nguồn chỉ khai báo một lần duy nhất, hỗ trợ override theo nhánh (`data/branches/<branch>/codebase.json`):

1. **`layers` (8 tầng kiến trúc chuẩn):**
   `app_shell` → `ui_screen` → `service_api` → `voip_sdk` → `miniapp_bridge` → `push_socket` → `storage_auth` → `permission_util`.
2. **`files` (`Layer → File → Class/Hàm chính`):**
   Mỗi entry gồm `id`, `platform` (`ios` | `android` | `sdk_ios` | `sdk_android` | `sdk_web`), `path`, `layerId`, `domain`, `criticality` (`core` | `high` | `normal`), `responsibility`, `whenToEdit`, `symbols[]` (`name`, `kind`, `role`, `signature?`, `lineHint?`), `counterpartFileIds[]` (cặp đối ứng `iOS ↔ Android`), `dependsOnFileIds[]`, `pitfalls[]`, `relatedNodeIds[]`, `relatedSdkIds[]`, `lastVerifiedAt`.
3. **`playbooks` (Bộ công thức "Tôi muốn làm gì?"):**
   8 Playbook thực chiến (Thêm API Endpoint, Thêm Bridge Action, Thêm màn hình/Tab, Sửa Cuộc gọi đến, Sửa Cuộc gọi đi & Chuyển tiếp, Thêm quyền OS, Sửa Parity iOS ↔ Android, Nâng cấp SDK) với `steps[]` có thứ tự, `guardrails[]` và `checklist[]`.
4. **Zero-Gap với 224 `codeRefs` trong Flow:**
   Các file đã xuất hiện trong `codeRefs` của sơ đồ luồng nhưng chưa chuẩn hóa vào `data/codebase.json` vẫn được index để tra cứu trong Task Navigator và hỗ trợ chuẩn hóa nhanh 1-click.

---

## 2. Động cơ Dẫn đường & Quét Đồng bộ Repo Local

1. **Task Navigator Engine (`src/core/codebaseNavigatorEngine.ts`):**
   - Hỗ trợ tìm kiếm tiếng Việt không dấu và tách token `camelCase`/`snake_case`.
   - Tổng hợp 3 tầng: `playbooks` + `files/symbols` (tự mở rộng `counterpartFileIds` và `dependsOnFileIds`) + Flow Nodes & `codeRefs`.
   - Trả về **Ở đâu** (nhóm theo `iOS ↔ Android` + `SDK lõi`), **Làm gì** (các bước theo Playbook hoặc tự tổng hợp theo thứ tự Layer), **Guardrails & Parity Alerts**, và xuất Markdown Action Plan (`exportTaskPlanMarkdown`).
2. **Local Repo Scanner & Persistence (`plugins/devWorkspaceMiddleware.ts`, `plugins/flowDataPlugin.ts`, `scripts/audit-codebase.ts`):**
   - `POST /__vbot-dev/codebase/scan`: kiểm tra file tồn tại, gợi ý đường dẫn mới nếu bị dời thư mục, kiểm tra symbol Swift/Kotlin thực tế và liệt kê file chưa chuẩn hóa.
   - `POST /__vbot-dev/save-codebase`: lưu `data/codebase.json` (có validate Zod trước khi ghi), kết hợp Draft Store (`localStorage`) + Undo trên bản tĩnh.
   - `pnpm audit:codebase` & `pnpm validate:data`: kiểm tra tính toàn vẹn schema, liên kết node/SDK và độ phủ mã nguồn.

---

## 3. Giao diện Studio, Bảo mật OWASP A01 & Kiểm thử

1. **Giao diện (`CodebaseNavigatorModal.vue`, `CodebaseRegistryPanel.vue`, `CodebaseEditorDrawer.vue`):**
   - Mở toàn màn hình từ nút **Source Map** trên `TopBar.vue` (chỉ có ở bản Internal).
   - **Tab 1 ("Tôi muốn làm gì?"):** Ô mô tả tác vụ, lọc nền tảng, 8 chip Playbook nhanh, layout 2 cột *Làm gì (Checklist + Guardrails)* ↔ *Ở đâu (iOS / Android / SDK + Source Peek + Nhảy tới Flow)*.
   - **Tab 2 ("Danh mục Mã nguồn & Đồng bộ"):** KPI độ phủ, lọc Layer/Platform/Domain, thêm/sửa File & Playbook, Quét Repo Local + 1-click Chuẩn hóa.
2. **Cách ly bản Public (OWASP A01):**
   - `virtual:codebase-registry` trả stub `null` khi `BUILD_TARGET=public`.
   - Nạp lazy UI dưới `__ENABLE_TECH_MODE__` và bổ sung token mới vào `PUBLIC_LEAK_FORBIDDEN_TOKENS`.
3. **Verification Gates:**
   `pnpm validate:data`, `pnpm audit:codebase`, `pnpm typecheck`, `pnpm test`, `pnpm build:public && pnpm check:public-leak`, `pnpm build:internal`.
