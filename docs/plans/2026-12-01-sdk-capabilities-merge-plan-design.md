# Thiết kế: Hiểu Chức năng SDK & Kế hoạch Gộp TelephoneSDK 0.0.1 ↔ 1.1.11

## 1. Mục tiêu
1. **Hiểu rõ SDK làm được gì & hoạt động ra sao** (`Chức năng & Cách hoạt động`): cung cấp góc nhìn dễ hiểu cho người sử dụng/tích hợp SDK trên toàn bộ 7 SDK (`call-*`, `miniapp-*`), giải thích từng năng lực bằng ngôn ngữ nghiệp vụ, cách Host App gọi (`apiCalls`), sự kiện SDK trả về (`events`), điểm đang gọi trên source code, lưu ý/rủi ro, và nhảy thẳng sang luồng kỹ thuật chi tiết.
2. **So sánh thực tế & Chốt kế hoạch gộp TelephoneSDK 0.0.1 ↔ 1.1.11 (`So sánh & Gộp bản`)**:
   - Đưa đầy đủ lịch sử và API thật từ git `VBot-iOS` (`1d0512ae` cho bản `TelephoneSDK 0.0.1` với `VBotPJSIP.xcframework`, so với `VBotPhoneSDK 1.1.11` Public gốc và `TelephoneSDK 1.1.11 + 887 dòng wrapper / 13 ObjC swizzles` đang chạy trên Host App).
   - Bổ sung **Quyết định gộp (`mergeDecisions`)** theo từng luồng để chốt phương án (`Giữ bản cũ` / `Lấy bản mới` / `Gộp cả hai` / `Loại bỏ` / `Chưa chốt`), đánh giá rủi ro, ghi chú kỹ thuật, checklist hành động và xuất **Bản đặc tả gộp SDK (.md)** cho team làm SDK.

## 2. Kiến trúc được chọn (Phương án A)
- Lưu toàn bộ `capabilities: SdkCapability[]` và `mergeDecisions: SdkMergeDecision[]` ngay trong `data/sdks.json` cùng Zod validation chặt chẽ tại `src/data/sdkSchema.ts`.
- Tận dụng 100% pipeline Draft / Undo / Import-Export JSON / Save to local file của workspace Quản lý SDK hiện tại.
- Nâng cấp khung chi tiết trong `SdkManagerModal.vue` lên **4 sub-tab**:
  1. `Tổng quan & Release`
  2. `Chức năng & Cách hoạt động` (`SdkCapabilitiesPanel.vue`)
  3. `Luồng & Logic` (`SdkFlowsPanel.vue`, hỗ trợ focus trực tiếp `flowId` khi nhảy từ tab Chức năng)
  4. `So sánh bản SDK` (`SdkVersionComparePanel.vue` + bảng/thanh chốt Quyết định gộp + Export Đặc tả gộp `.md`)

## 3. Phân tích nền tảng TelephoneSDK 0.0.1 ↔ 1.1.11 (Ground Truth từ `VBot-iOS`)
- **`0.0.1` (`1d0512ae`, `VBotPJSIP.xcframework`):**
  - Luồng CallKit + PushKit + PJSIP thuần, không cần ObjC runtime swizzle.
  - Có sẵn `callQualityReport(report: CallQuality)`, `sendSIPLog(data:)`, `changeUserStateComplete(state:)`, `isIncomingCall()`, `TeleConfig(useDefaultUI:)`.
  - Hỗ trợ 23 mã `TeleEndCallReason`.
- **`1.1.11` Public (`VBotPhoneSDK.xcframework + VoiceLib.xcframework`):**
  - Mở rộng lên **44 mã `VBotEndCallReason`** (bao gồm `417 userNotInGroup`, `419 doNotCall`, `487 callerCanceled`, `404/416/500/502`...), thêm `endedBy: VBotCallEndParty`, `didReceiveExternalCallId`, `setDirectSipUser`, `sendUserStateSocket`, `connect(token:pushkitToken:)`, `VBotCrypto` / `VBotCallIntent`, `sipRegisterOnAdd`.
  - Bỏ mất `callQualityReport`, `sendSIPLog`, `isIncomingCall`, `useDefaultUI`, không có chế độ nghe giám sát không mở mic (`1#`).
- **`1.1.11` Host (`HEAD`, `3rdLib/TelephoneSDK/Sources/TelephoneSDK.swift`):**
  - Gắn `VBotSIPRuntimePatcher` (13 ObjC swizzles) để giữ tương thích API `Telephone`/`TeleConfig`, hỗ trợ đầu số giám sát `1#` không bật mic/alert (`VBotMonitoringPermissionUtils`), PiP, `CALL_BUSY`, chống `endCall` trễ bằng `callAttemptGeneration`, fix thread PJSIP khi `hangup`/DTMF.
  - `callQualityReport` & `sendSIPLog` đang bị stub (không phát từ `VBotPhoneSDK`).
  - Định hướng gộp lý tưởng: lấy nền SIP error codes 44 mã + `endedBy` + `externalCallId` + `connect(token:)` của `1.1.11`, đồng thời hợp nhất lõi CallKit/PushKit/Audio Route ổn định của `0.0.1` + tích hợp native logic đầu số `1#` / `callAttemptGeneration` / `callQualityReport` / `sendSIPLog` để **xóa bỏ hoàn toàn 13 ObjC swizzles**.

## 4. Cô lập Public Bundle
- Toàn bộ component mới (`SdkCapabilitiesPanel`) và thuật ngữ nội bộ (`VBotPJSIP`, `TeleCallManager`) chỉ load động dưới `__ENABLE_TECH_MODE__` và được đưa vào `PUBLIC_LEAK_FORBIDDEN_TOKENS` trong `src/core/auditSyncEngine.ts`.
