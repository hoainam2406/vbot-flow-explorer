# Thiết kế Chi tiết Luồng & Logic SDK + So sánh Phiên bản SDK

**Ngày:** 2026-12-01  
**Trạng thái:** Đã duyệt (Approved)

## 1. Mục tiêu
Mở rộng chức năng **Quản lý SDK** (chế độ Kỹ thuật / `internal` build) để:
1. Quản lý chi tiết **Luồng & Logic (`flows`)** của từng SDK ở mức hàm/callback, bước thực thi tuần tự (`steps`), điều kiện bảo vệ (`guards` / `guardCondition`), trường hợp biên (`edgeCases`), và liên kết mở thẳng code nguồn (`SourcePeekModal`).
2. Hỗ trợ **So sánh bất kỳ 2 mốc phiên bản (`versionSnapshots`)** của cùng một SDK — trọng tâm là **2 SDK Call của 2 Host App** (`TelephoneSDK` trên `VBot-iOS` và `:vbotphonesdk` trên `VBot-Android`) giữa các mốc: **Legacy Linphone cũ ↔ PJSIP Baseline/Gốc ↔ Host SDK hiện tại**.

## 2. Kiến trúc Dữ liệu (`src/data/sdkSchema.ts` & `data/sdks.json`)
- **`SdkLogicFlow` (`flows[]`):** `id`, `title`, `category`, `trigger`, `summary`, `steps[]` (`order`, `title`, `layer`, `method?`, `detail`, `guardCondition?`, `codeRef?`, `symbolQuery?`), `apiMethods[]`, `callbacks[]`, `guards[]`, `edgeCases[]`, `codeRefs[]`.
- **`SdkVersionSnapshot` (`versionSnapshots[]`):** `id`, `version`, `label`, `era` (`legacy | previous | current | reference`), `releaseDate`, `engine`, `summary`, `architectureNotes[]`, `flowSpecs: Record<flowId, SdkFlowSnapshotEntry>` (`status`, `mechanism`, `steps[]`, `methods[]`, `guards[]`, `limitations[]`, `codeRefs[]`).
- **Dữ liệu đối soát từ mã nguồn thật:**
  - `call-ios-host` (`TelephoneSDK 1.1.11`): 8 luồng (bao gồm 13 ObjC runtime swizzles của `VBotSIPRuntimePatcher`) + 3 mốc so sánh (`Legacy Linphone`, `VBotPhoneSDK 1.1.10 gốc`, `TelephoneSDK 1.1.11 Host hiện tại`).
  - `call-android-private` (`:vbotphonesdk` / `VBotPhoneSDKPrivate 2.0.28`): 8 luồng (PJSIP 16KB SWIG, `trySendIncomingReady` Readiness Gate, `registerPendingDeclinedCall` 5s, `1#` listen miễn mic, BYE/teardown chống `SIGABRT`, media/DTMF/MOS, `Socket` backoff & `LOGIN_OTHER_DEVICE`, Notification CallStyle/FSI/Xiaomi/OTel SigNoz) + 3 mốc so sánh (`Legacy Linphone`, `Baseline PJSIP/AAR`, `Host :vbotphonesdk hiện tại`).
  - 5 SDK còn lại (`call-ios-public`, `call-android-public`, `miniapp-web`, `miniapp-ios`, `miniapp-android`): mỗi SDK đều có đầy đủ `flows[]` và tối thiểu 2 mốc `versionSnapshots[]`.

## 3. Engine So sánh, Giao diện & Chỉnh sửa
- **`src/core/sdkVersionDiff.ts`:** `compareSdkSnapshots()` phân loại từng luồng (`added | changed | removed | unchanged`), trích xuất `addedMethods`, `removedMethods`, `addedGuards`, `removedGuards`, `resolvedLimitations`, `newLimitations`, và `exportSdkDiffMarkdown()`.
- **`SdkManagerModal.vue`:** Panel chi tiết SDK chia 3 sub-tab (`Tổng quan & Release` · `Luồng & Logic` · `So sánh bản SDK`), nhúng `SdkFlowsPanel.vue` và `SdkVersionComparePanel.vue`, hỗ trợ mở `SourcePeekModal` trực tiếp từ từng bước hoặc codeRef.
- **`SdkEditorDrawer.vue` + `sdkDraftStore.ts`:** Thêm 2 mode `'flow'` và `'snapshot'` để thêm/sửa/xóa trực tiếp, lưu nháp theo nhánh và ghi xuống `data/sdks.json`.
