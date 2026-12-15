# Mini App Only Access Gate — Design Document

**Ngày:** 2026-12-15
**Mục tiêu:** Mặc định khi mở bản build production (`dist-internal` trên GitHub Pages), ứng dụng chỉ hiển thị toàn màn hình **Mini App Studio** (đủ 7 tab + đổi giao diện Sáng/Tối), ẩn toàn bộ sơ đồ luồng và các công cụ quản lý khác. Khi chạy local (`pnpm dev`), ứng dụng mặc định mở khóa sẵn toàn bộ giao diện quản lý (vẫn giữ nút Khóa trên `TopBar` để xem thử chế độ chỉ Mini App khi cần). Quản trị viên mở khóa giao diện đầy đủ bằng cách bấm nhanh 5 lần vào logo `Mini App Studio` ở sidebar và nhập mật khẩu.

---

## 1. Bối cảnh & Ràng buộc
- Ứng dụng được deploy dưới dạng static bundle (`dist-internal`) lên GitHub Pages (không có backend).
- Chỉ gửi 1 link duy nhất cho các dev xem; dev thông thường chỉ thấy và sử dụng phần Mini App Studio.
- Không hiển thị gợi ý, tooltip hay đổi con trỏ chuột trên logo kích hoạt mở khóa.
- Không dùng phím tắt mở khóa/khóa; chỉ mở khóa qua thao tác bấm nhanh 5 lần vào logo (trong vòng 2 giây) + modal nhập mật khẩu, và khóa lại bằng nút **Ổ khóa (Lock)** trên `TopBar`.
- Chạy local (`pnpm dev`, `import.meta.env.DEV`) mặc định mở khóa sẵn toàn bộ giao diện quản lý (có thể bấm nút **Ổ khóa** trên `TopBar` để khóa tạm nếu muốn xem thử); bản build production (`dist-internal`) mặc định ở trạng thái khóa và lưu phiên mở khóa vào `localStorage`.
- Bản `BUILD_TARGET=public` (`dist-public`) không bị ảnh hưởng và phải vượt qua `pnpm check:public-leak`.

---

## 2. Cơ chế Mật khẩu & Phiên mở khóa
- **Hash lúc build (`vite.config.ts`):**
  - Đọc `VITE_ADMIN_PASSCODE` (hoặc `VITE_ADMIN_PASSCODE_HASH` 64 hex) khi `BUILD_TARGET=internal`.
  - Băm SHA-256 với salt cố định `vbot-flow-admin-v1:` tạo thành hằng số `__ADMIN_PASSCODE_HASH__` (không lưu mật khẩu chữ thuần vào bundle JS).
  - Nếu chưa đặt biến môi trường, fallback mặc định `vbot-admin` để chạy local thuận tiện.
  - Trên GitHub Actions (`.github/workflows/deploy-pages.yml`), truyền `VITE_ADMIN_PASSCODE: ${{ secrets.ADMIN_PASSCODE }}` vào bước `Build internal bundle`.
- **Xác thực & Chống dò (`src/core/adminAccess.ts`):**
  - Băm SHA-256 trên trình duyệt (Web Crypto API `crypto.subtle` kèm fallback pure-JS FIPS 180-4 cho HTTP thường/jsdom), so sánh theo thời gian hằng (`constantTimeEqual`).
  - Nhập sai 5 lần liên tiếp → tạm khóa nhập 15 giây (`createAttemptGuard`).
- **Lưu phiên (`localStorage` key `vbot-flow-admin-session-v1`):**
  - Lưu kèm fingerprint 16 ký tự đầu của `__ADMIN_PASSCODE_HASH__`. Khi đổi mật khẩu và deploy lại, các phiên cũ tự động bị vô hiệu và quay về chế độ chỉ Mini App.

---

## 3. Hành vi Chế độ Khóa vs Mở khóa
- **Chế độ Khóa (mặc định cho dev):**
  - `App.vue` chỉ mount `MiniAppBridgeModal` với `:standalone-mode="true"` (toàn màn hình, không đóng được bằng `Esc`).
  - `TopBar`, `FlowCanvas`, `DetailDrawer`, `DraftBanner`, `SearchModal`, `GuideGlossaryModal`, `AppWalkthroughOverlay`, `ScenarioFlowDialog`, và các modal quản lý (`Parity`, `Governance`, `SDK Manager`, `Source Map`, `DevSettings`, `Impact`, `SourcePeek`, editors) không được render và không tải async chunk.
  - Trong `MiniAppBridgeModal`, `BridgeFlowSimulator`, `MiniAppPermissionsPanel`: ẩn toàn bộ nút `"Quay lại Sơ đồ"`, `"Xem trên sơ đồ"`, `"Xem node"`, `"Sơ đồ"`; thêm nút đổi Sáng/Tối ở footer sidebar (desktop) và thanh thao tác nhanh (mobile).
  - Chặn đường vòng: URL chỉ nhận & đồng bộ các tham số thuộc Mini App (`bridge`, `app`, `component`), bỏ qua `view`, `mode`, `branch`, `focus`, `node`; phím tắt `⌘K`, `?`, `Z`, mũi tên bị vô hiệu.
- **Chế độ Mở khóa (cho quản lý):**
  - Kích hoạt bằng 5 lần click liên tiếp trong 2000ms vào khối logo `Mini App Studio` (`select-none`, không `cursor-pointer`, không tooltip).
  - Nhập đúng mật khẩu trong `AdminUnlockModal.vue` → lưu `localStorage`, gọi `hydrateAdminWorkspace()` nạp dữ liệu nhánh/SDK/Source Map và hiển thị toàn bộ giao diện quản lý như hiện tại.
  - Bấm nút **Lock** trên `TopBar` → xóa phiên `localStorage`, đóng mọi modal quản lý và chuyển về ngay màn hình Mini App Studio độc lập.

---

## 4. Kiểm thử & Xác minh
- Unit tests (`tests/adminAccess.test.ts`): SHA-256 sync/async, `resolveAdminPasscodeHash`, xác thực mật khẩu, `localStorage` fingerprint invalidation, 5-click tracker, attempt cooldown guard.
- Component tests (`tests/adminUnlockModal.test.ts`): kiểm tra luồng nhập sai, mở khóa thành công và khóa tạm sau 5 lần sai.
- Xác minh toàn bộ: `pnpm typecheck`, `pnpm test`, `pnpm validate:data`, `pnpm build:public && pnpm check:public-leak`, `pnpm build:internal`.
