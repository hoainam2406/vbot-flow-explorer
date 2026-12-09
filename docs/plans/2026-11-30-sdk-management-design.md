# Thiết kế Chức năng Quản lý SDK (Call & Mini App)

**Ngày:** 2026-11-30  
**Trạng thái:** Đã duyệt (Approved)

## 1. Mục tiêu & Phạm vi
Bổ sung chức năng **Quản lý SDK** (chỉ hiển thị trong chế độ Kỹ thuật / `internal` build) để theo dõi **phiên bản, release, changelog, breaking changes và ma trận tương thích** (kèm phân biệt phiên bản source vs bản đã publish và phạm vi `private` / `public`) cho 2 nhóm SDK lõi đối soát trực tiếp từ các repo trong hệ sinh thái VBot:
- **SDK Call theo hệ điều hành:**
  - iOS Host (Nội bộ): `TelephoneSDK` `1.1.11` (`VBot-iOS/3rdLib/TelephoneSDK`, local CocoaPod bọc `VBotPhoneSDK.xcframework` + `VoiceLib.xcframework`)
  - iOS Public (Khách hàng): `VBotPhoneSDKiOS-Public` (`1.1.10` published / `1.1.11` source tại `VBotPhone-iOS-Public`)
  - Android Private & Host: `VBotPhoneSDKPrivate` `2.0.28` (`github_raw_maven`) và module nguồn `:vbotphonesdk` trong `VBot-Android`
  - Android Public (Khách hàng): `VBotPhoneSDKAndroid-Public` (`1.1.3` published / `1.1.5` source tại `VBotPhone-Android-Public`)
- **SDK giao tiếp Mini App:**
  - Web client: `@vbotma/sdk` `1.3.3` (`private: true`, phân phối qua `.tgz` trên Cloudflare Worker)
  - iOS Host: `VbMaSDKPod` / `VbMaSDK.xcframework` (`vb-ma-ios-sdk`, `iOS 15.0+`, commit `a865c87`)
  - Android Host: `com.vbot.miniapp.sdk` / `vbotma-sdk-release.aar` (`vb-ma-android-sdk`, `API 24+`, commit `6eeebb5`)

Schema hỗ trợ mở rộng thêm nền tảng (`web`, `flutter`, `react_native`, `desktop`) và các kênh phân phối (`cocoapods_local`, `cocoapods_git`, `github_raw_maven`, `local_aar`, `local_module`, `cloudflare_tgz`, ...).

## 2. Kiến trúc Dữ liệu & Nạp theo nhánh
- **Lưu trữ chuẩn hóa:** `data/sdks.json` cho nhánh mặc định và hỗ trợ override theo từng nhánh tại `data/branches/<branchId>/sdks.json` (tự kế thừa `data/sdks.json` nếu nhánh chưa có file riêng).
- **Schema Zod (`src/data/sdkSchema.ts`):**
  - `SdkRegistryFile`: `schemaVersion: "1.0"`, `updatedAt`, `sdks: SdkPackage[]`, `compatibilityMatrix: SdkCompatibilityRow[]`.
  - `SdkPackage`: định danh, nhóm (`call | miniapp`), phạm vi (`visibility: private | public`), nền tảng, vai trò, phương thức phân phối, trạng thái vòng đời, `currentVersion`, `publishedVersion?`, `minSupportedVersion`, `minOsVersion`, `protocolVersion?`, `owner`, `repoUrl?`, `sourceRepo?`, `publishRepo?`, `trackingBranch?`, `summary`, `coreDependencies[]`, `relatedNodeIds[]`, `releases[]`.
  - `SdkReleaseEntry`: `version`, `releaseDate`, `channel` (`stable | rc | beta | hotfix`), `status` (`recommended | supported | deprecated | yanked`), `minOsVersion?`, `protocolVersion?`, `summary`, `highlights[]`, `fixes[]`, `breakingChanges[]`, `migrationNotes?`, `workTaskUrl?`.
  - `SdkCompatibilityRow`: đối chiếu `hostRelease` / `branch` với phiên bản Call iOS, Call Android, VbMaSDK iOS, `vb-ma-android-sdk`, dải `@vbotma/sdk`, min iOS/Android API, trạng thái kiểm duyệt (`verified | testing | warning | incompatible`) và ghi chú.
- **Virtual Module (`virtual:sdk-registry`):** Nạp qua `plugins/flowDataPlugin.ts`; khi `BUILD_TARGET=public` trả stub `null` để loại bỏ hoàn toàn dữ liệu SDK khỏi `dist-public`.

## 3. Giao diện Workspace & Chỉnh sửa/Lưu
- **Workspace độc lập trên TopBar (`src/components/SdkManagerModal.vue`):**
  - 3 tab: **Danh mục SDK** (`catalog` — Master–Detail tách rõ 2 nhóm SDK Call & Mini App, liên kết nhảy về node trên Sơ đồ luồng và mở Mini App Studio), **Release & Breaking** (`releases` — timeline lọc theo nhóm/SDK/channel/Breaking Changes), **Ma trận tương thích** (`matrix`).
- **Chỉnh sửa trực tiếp (`src/components/SdkEditorDrawer.vue` + `src/core/sdkDraftStore.ts`):**
  - Thêm/sửa/xóa gói SDK, bản Release và dòng Ma trận tương thích.
  - Lưu nháp theo nhánh trong `localStorage`, hỗ trợ Hoàn tác (Undo), Hủy nháp, Nhập/Tải JSON, Xuất báo cáo Markdown và lưu nguyên tử xuống đĩa qua `POST /__vbot-dev/save-sdks` khi chạy `pnpm dev`.

## 4. Tích hợp, Chống rò rỉ Public & Kiểm thử
- Tích hợp vào `TopBar.vue` (workspace thứ 5), `SearchModal.vue` (`⌘K`), `App.vue` (deep-link `?view=sdk&tab=...&sdk=...`, đồng bộ đổi nhánh) và `scripts/validate-data.ts`.
- Bảo vệ bản Public bằng `__ENABLE_TECH_MODE__` + `virtual:sdk-registry` stub + bổ sung từ khóa cấm vào `PUBLIC_LEAK_FORBIDDEN_TOKENS` trong `src/core/auditSyncEngine.ts`.
- Kiểm thử qua Vitest (`sdkSchema.test.ts`, `sdkEngine.test.ts`, `sdkPlugin.test.ts`, `sdkManagerModal.test.ts`, `topBarLayout.test.ts`), `pnpm typecheck`, `pnpm validate:data`, `pnpm build:internal`, `pnpm build:public` và `pnpm check:public-leak`.
