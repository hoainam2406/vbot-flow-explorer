// src/core/miniapp/contractCommands.ts
import {
  CORE_BRIDGE_SPECS,
  type CoreBridgeSpecItem,
} from "../../data/miniAppBridgeCatalog";
import type { ContractCommandSpec, ContractEventSpec } from "./contractTypes";

const CORE_SPEC_BY_ID = new Map<string, CoreBridgeSpecItem>(
  CORE_BRIDGE_SPECS.map((spec) => [spec.id, spec]),
);

function findSpecHandler(
  idHint: string,
  fallbackIos: string,
  fallbackAndroid: string,
) {
  for (const [id, spec] of CORE_SPEC_BY_ID.entries()) {
    if (id === idHint || spec.name.includes(idHint)) {
      return {
        iosHandler: spec.iosHandler || fallbackIos,
        androidHandler: spec.androidHandler || fallbackAndroid,
      };
    }
  }
  return { iosHandler: fallbackIos, androidHandler: fallbackAndroid };
}

export const ALL_SANDBOX_COMMANDS: ContractCommandSpec[] = [
  {
    method: "ready",
    category: "lifecycle",
    title: "Báo WebView đã khởi tạo xong (ready)",
    summary:
      "Mini App bắt buộc gọi sớm ngay sau khi mount xong listener để Host xả hàng đợi sự kiện (iOS queuedHostEvents) và ẩn loading.",
    isHostAction: false,
    sdkCallSummary: "await sdk.ready()",
    requestSchema: [
      {
        name: "sdk_version",
        type: "string",
        required: false,
        description: "Phiên bản @vbotma/sdk đang chạy trong Mini App",
        example: "1.4.2",
      },
    ],
    validExample: { sdk_version: "1.4.2" },
    invalidExample: { invalid_flag: 123 },
    responseOk: { success: true, ready: true, flushed_queued_events: 1 },
    ...findSpecHandler(
      "ready",
      "VbMaViewController.handleReady() → xả queuedHostEvents",
      'VbMABridge.post("ready") → onWebViewReady()',
    ),
    parityNote:
      "iOS giữ hàng đợi queuedHostEvents nếu Host emit trước khi WebView gọi ready().",
  },
  {
    method: "request_mini_app_token",
    category: "auth",
    title: "Lấy MiniApp Access Token",
    summary:
      "Yêu cầu Host cấp access token scoped theo appId hiện tại để Mini App gọi API VBot hoặc backend riêng.",
    isHostAction: false,
    sdkCallSummary: "const { token } = await sdk.requestMiniAppToken()",
    requestSchema: [
      {
        name: "force",
        type: "boolean",
        required: false,
        description: "Bỏ qua cache token hiện tại trên Native và xin cấp mới",
        example: "false",
      },
    ],
    validExample: { force: false },
    invalidExample: { force: "yes" },
    responseOk: {
      success: true,
      token: "vbt_ma_eyJhbGciOiJIUzI1NiJ9.demo",
      expires_in: 3600,
    },
    responseError: {
      success: false,
      error_code: "TOKEN_EXPIRED_LOGOUT",
      message: "Refresh token thất bại — phiên đăng nhập hết hạn",
    },
    ...findSpecHandler(
      "request_mini_app_token",
      "MiniAppService.getMiniAppToken(appId:)",
      "MiniAppHelper.requestMiniAppToken(appId)",
    ),
  },
  {
    method: "request_module_token",
    category: "auth",
    title: "Lấy & làm mới Module Token (vbot / crm / ticket)",
    summary:
      "Xin token theo module. Khi API trả HTTP 401, gọi lại với force: true để Host chạy single-flight refresh token.",
    isHostAction: false,
    sdkCallSummary:
      "const res = await sdk.requestModuleToken({ module: 'crm', force: true })",
    requestSchema: [
      {
        name: "module",
        type: "string",
        required: true,
        description: "Tên module backend (vbot | crm | ticket | autodial)",
        example: "crm",
      },
      {
        name: "force",
        type: "boolean",
        required: false,
        description: "true khi retry sau lỗi 401 Unauthorized",
        example: "true",
      },
    ],
    validExample: { module: "crm", force: false },
    invalidExample: { module: "", force: "invalid" },
    responseOk: {
      success: true,
      module: "crm",
      token: "vbt_mod_crm_live_token",
      refreshed: false,
    },
    responseError: {
      success: false,
      error_code: "REFRESH_TOKEN_FAILED",
      session_logout_triggered: true,
      message: "Refresh token thất bại (Android tự kích hoạt logout 1 lần)",
    },
    ...findSpecHandler(
      "request_module_token",
      "MiniAppService.requestModuleToken(module:force:)",
      "MiniAppHelper.refreshModuleTokenSingleFlight(module, force)",
    ),
    parityNote:
      "Khi refresh token thất bại (401), Android kích hoạt logout session 1 lần toàn app.",
  },
  {
    method: "host_fetch",
    category: "auth",
    title: "Proxy HTTP qua Native Host (host_fetch)",
    summary:
      "Nhờ Host thực thi HTTP request với SSL pinning + token nội bộ. Host tự loại bỏ header Authorization nếu JS truyền lậu.",
    isHostAction: false,
    sdkCallSummary:
      "const res = await sdk.hostFetch('/crm/customers', { method: 'GET' })",
    requestSchema: [
      {
        name: "url",
        type: "string",
        required: true,
        description:
          "Endpoint URL đầy đủ hoặc đường dẫn tương đối tới api_base_url",
        example: "https://api-dev.vbot.vn/v1/customers",
      },
      {
        name: "method",
        type: "string",
        required: false,
        description: "HTTP method (GET | POST | PUT | DELETE)",
        example: "GET",
      },
      {
        name: "headers",
        type: "Record<string, string>",
        required: false,
        description: "Headers tuỳ chỉnh (Host sẽ chặn và ghi đè Authorization)",
        example: '{ "X-Client": "miniapp" }',
      },
    ],
    validExample: {
      url: "https://api-dev.vbot.vn/v1/customers?limit=20",
      method: "GET",
      headers: { "X-Source": "mini-app" },
    },
    invalidExample: {
      url: "https://api-dev.vbot.vn/v1/customers",
      method: "GET",
      headers: { Authorization: "Bearer spoofed_js_token" },
    },
    responseOk: {
      success: true,
      status: 200,
      data: { items: [{ id: "CUS-101", name: "Nguyễn Văn A" }] },
    },
    responseError: {
      success: false,
      error_code: "INVALID_FETCH_URL",
      message: "Thiếu hoặc sai định dạng URL",
    },
    ...findSpecHandler(
      "host_fetch",
      "VbMaNetworkProxy.execute(request:) — strip Authorization header",
      "MiniAppNetworkBridge.hostFetch(params) — ghi đè Bearer token Native",
    ),
    parityNote:
      "Bảo mật: Header Authorization từ JS bị Native loại bỏ trước khi gửi đi.",
  },
  {
    method: "check_permissions",
    category: "auth",
    title: "Kiểm tra quyền 2 tầng (manifest ∩ Role User)",
    summary:
      "Hỏi Host trạng thái quyền thực tế cho module & danh sách action dựa trên giao của manifest.json và phân quyền user hiện tại.",
    isHostAction: false,
    sdkCallSummary:
      "const grants = await sdk.checkPermissions('KHACH_HANG', ['XEM', 'TAO', 'HIEN_SO_DIEN_THOAI'])",
    requestSchema: [
      {
        name: "module",
        type: "PermissionModuleCode",
        required: true,
        description:
          "Mã module quyền VBot (KHACH_HANG, CUOC_GOI, CHIEN_DICH, THANH_VIEN...)",
        example: "KHACH_HANG",
      },
      {
        name: "actions",
        type: "string[]",
        required: true,
        description: "Danh sách action cần kiểm tra",
        example: "['XEM', 'TAO', 'CHINH_SUA', 'XOA']",
      },
    ],
    validExample: {
      module: "KHACH_HANG",
      actions: ["XEM", "TAO", "HIEN_SO_DIEN_THOAI"],
    },
    invalidExample: {
      module: "UNKNOWN_MOD",
      actions: [],
    },
    responseOk: {
      module: "KHACH_HANG",
      isAdmin: false,
      granted: { XEM: true, TAO: true, HIEN_SO_DIEN_THOAI: false },
    },
    ...findSpecHandler(
      "check_permissions",
      "VPMRoleManager.checkPermissions(appId:module:actions:)",
      "MiniAppPermissionEvaluator.evaluate(appId, module, actions)",
    ),
  },
  {
    method: "get_supported_actions",
    category: "calling",
    title: "Lấy danh sách Host Actions hỗ trợ",
    summary:
      "Kiểm tra app Host phiên bản hiện tại hỗ trợ những custom action nào trước khi gọi.",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('get_supported_actions', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: { unexpected: true },
    responseOk: {
      success: true,
      actions: [
        "make_call",
        "start_autodial",
        "pause_autodial",
        "resume_autodial",
        "stop_autodial",
        "get_autodial_state",
        "get_supported_actions",
        "get_session_info",
        "monitor_call",
      ],
    },
    iosHandler:
      'VbMaViewController.handleRequestHostAction("get_supported_actions")',
    androidHandler: 'MiniAppHelper.dispatchHostAction("get_supported_actions")',
  },
  {
    method: "get_session_info",
    category: "calling",
    title: "Lấy thông tin phiên Host hiện tại",
    summary:
      "Trả về userId, projectCode, quyền Admin, trạng thái cuộc gọi/Autodial đang chạy trên Host.",
    isHostAction: true,
    sdkCallSummary:
      "const session = await sendCustomAction('get_session_info', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: {
      success: true,
      user_id: "u_9812",
      project_code: "vbot-demo",
      is_admin: false,
      platform: "ios",
    },
    iosHandler: "MiniAppService.getSessionInfo()",
    androidHandler: "MiniAppHelper.buildSessionInfo()",
  },
  {
    method: "make_call",
    category: "calling",
    title: "Thực hiện cuộc gọi ra qua VBot SIP (make_call)",
    summary:
      "Kích hoạt Host quay số SIP tới khách hàng. Nếu Android thiếu hotline (hoặc bật fault), Native mở sheet chọn hotline.",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('make_call', { phone: '0901234567', hotline: '02499998888', name: 'Nguyễn Văn A' })",
    requestSchema: [
      {
        name: "phone",
        type: "string",
        required: true,
        description: "Số điện thoại đích cần gọi ra",
        example: "0901234567",
      },
      {
        name: "hotline",
        type: "string",
        required: false,
        description:
          "Hotline gọi ra; bỏ trống trên Android sẽ bật ChooseHotlineCallBottomSheet",
        example: "02499998888",
      },
      {
        name: "name",
        type: "string",
        required: false,
        description:
          "Tên khách hàng hiển thị trên màn hình CallKit / InCall UI",
        example: "Nguyễn Văn A",
      },
    ],
    validExample: {
      phone: "0901234567",
      hotline: "02499998888",
      name: "Nguyễn Văn A",
    },
    invalidExample: {
      phone: "",
      hotline: "02499998888",
    },
    responseOk: {
      success: true,
      call_id: "call_demo_01",
      phone: "0901234567",
      hotline: "02499998888",
      state: "ringing",
    },
    responseError: {
      success: false,
      error_code: "USER_CANCELLED",
      reason: "Người dùng huỷ chọn hotline trên BottomSheet Android",
    },
    iosHandler:
      "MiniAppService.handleMakeCall() → Telephone.sharedInstance.startOutgoingCall()",
    androidHandler:
      "MiniAppHelper.handleMakeCall() → ChooseHotlineCallBottomSheet / SIP Dial",
    parityNote:
      "Android thiếu hotline sẽ mở ChooseHotlineCallBottomSheet và trả USER_CANCELLED nếu huỷ.",
  },
  {
    method: "start_autodial",
    category: "calling",
    title: "Bắt đầu chiến dịch Autodial (start_autodial)",
    summary:
      "Khởi động AutodialManager trên Native với autoDialId và hotline. Native tự giữ kết nối WebSocket vbot.auto.dial và quay nối tiếp.",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('start_autodial', { autoDialId: 151, hotline: '02499998888', campaignName: 'CSKH Tháng 11' })",
    requestSchema: [
      {
        name: "autoDialId",
        type: "number",
        required: true,
        description: "ID chiến dịch Autodial (> 0)",
        example: "151",
      },
      {
        name: "hotline",
        type: "string",
        required: true,
        description: "Số hotline quay chiến dịch",
        example: "02499998888",
      },
      {
        name: "campaignName",
        type: "string",
        required: false,
        description: "Tên chiến dịch hiển thị trên thanh trạng thái Native",
        example: "CSKH Tháng 11",
      },
    ],
    validExample: {
      autoDialId: 151,
      hotline: "02499998888",
      campaignName: "CSKH Tháng 11",
    },
    invalidExample: {
      autoDialId: 0,
      hotline: "",
    },
    responseOk: {
      success: true,
      state: "running",
      autoDialId: 151,
      hotline: "02499998888",
    },
    responseError: {
      success: false,
      error_code: "CALL_BUSY",
      message: "Đang có cuộc gọi active — không thể khởi động Autodial",
    },
    iosHandler:
      "AutodialManager.shared.start(autoDialId:hotline:campaignName:)",
    androidHandler:
      "AutodialManager.start(context, autoDialId, hotline, campaignName)",
  },
  {
    method: "pause_autodial",
    category: "calling",
    title: "Tạm dừng Autodial (pause_autodial)",
    summary:
      "Tạm dừng quay số tiếp theo khi chiến dịch đang chạy (running → paused).",
    isHostAction: true,
    sdkCallSummary: "await sendCustomAction('pause_autodial', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: { force: "invalid" },
    responseOk: { success: true, state: "paused" },
    responseError: {
      success: false,
      error_code: "INVALID_STATE",
      message: "Autodial chưa ở trạng thái running",
    },
    iosHandler: "AutodialManager.shared.pause()",
    androidHandler: "AutodialManager.pause()",
  },
  {
    method: "resume_autodial",
    category: "calling",
    title: "Tiếp tục Autodial (resume_autodial)",
    summary:
      "Tiếp tục chiến dịch Autodial từ trạng thái paused (paused → running).",
    isHostAction: true,
    sdkCallSummary: "await sendCustomAction('resume_autodial', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, state: "running" },
    responseError: {
      success: false,
      error_code: "INVALID_STATE",
      message: "Autodial chưa ở trạng thái paused",
    },
    iosHandler: "AutodialManager.shared.resume()",
    androidHandler: "AutodialManager.resume()",
  },
  {
    method: "stop_autodial",
    category: "calling",
    title: "Dừng hẳn Autodial (stop_autodial)",
    summary:
      "Dừng chiến dịch Autodial, đóng WebSocket vbot.auto.dial và phát event autodial_finished về Mini App.",
    isHostAction: true,
    sdkCallSummary: "await sendCustomAction('stop_autodial', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, state: "stopped" },
    iosHandler: 'AutodialManager.shared.stop() + emit("autodial_finished")',
    androidHandler: 'AutodialManager.stop() + emitEvent("autodial_finished")',
  },
  {
    method: "get_autodial_state",
    category: "calling",
    title: "Truy vấn trạng thái Autodial hiện tại",
    summary:
      "Đồng bộ lại UI Mini App khi người dùng thoát ra rồi mở lại chiến dịch Autodial đang chạy nền.",
    isHostAction: true,
    sdkCallSummary:
      "const state = await sendCustomAction('get_autodial_state', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: {
      success: true,
      state: "running",
      autoDialId: 151,
      dialedCount: 3,
      totalCount: 12,
    },
    iosHandler: "AutodialManager.shared.currentStateSnapshot()",
    androidHandler: "AutodialManager.getStateSnapshot()",
  },
  {
    method: "monitor_call",
    category: "calling",
    title: "Giám sát cuộc gọi Live (monitor_call)",
    summary:
      "Gửi lệnh giám sát cuộc gọi đang diễn ra với các chế độ: 1 (Nghe lén), 2 (Cướp máy), 4 (Cướp bot), 5 (Nhắc thầm).",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('monitor_call', { call_id: 'call_live_77', mode: 1 })",
    requestSchema: [
      {
        name: "call_id",
        type: "string",
        required: true,
        description: "ID cuộc gọi đang diễn ra từ API danh sách cuộc gọi live",
        example: "call_live_77",
      },
      {
        name: "mode",
        type: "1 | 2 | 4 | 5",
        required: true,
        description: "1=Listen, 2=Capture, 4=CaptureBot, 5=Whisper",
        example: "1",
      },
    ],
    validExample: { call_id: "call_live_77", mode: 1 },
    invalidExample: { call_id: "", mode: 99 },
    responseOk: {
      success: true,
      call_id: "call_live_77",
      mode: 1,
      mode_name: "listen",
    },
    responseError: {
      success: false,
      error_code: "INVALID_MONITOR_PARAMS",
      message: "mode phải thuộc {1, 2, 4, 5} và call_id không được rỗng",
    },
    iosHandler: "MonitorCallBridgeHandler → emit monitor_call_state_changed",
    androidHandler:
      "MiniAppHelper.onMonitorCall() → Native PiP + sendMonitorCallStateChanged (emit monitor_call_state_changed)",
    parityNote:
      "Cả iOS và Android đều phát monitor_call_state_changed (ACTIVE / DISCONNECTED) về JS; Android hiển thị thêm Native PiP UI.",
  },
  {
    method: "user_contact_get_local",
    category: "contacts",
    title: "Đọc danh bạ lưu cục bộ (SQLite Host)",
    summary:
      "Lấy danh sách danh bạ đã đồng bộ sẵn trong SQLite/CoreData của Host App.",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('user_contact_get_local', { limit: 20 })",
    requestSchema: [
      {
        name: "limit",
        type: "number",
        required: false,
        description: "Số bản ghi tối đa cần trả về",
        example: "20",
      },
    ],
    validExample: { limit: 20 },
    invalidExample: { limit: -5 },
    responseOk: {
      success: true,
      total: 18,
      permission_status: "granted",
      contacts: [{ id: "c_01", name: "Trần Minh Tâm", phone: "0912345678" }],
    },
    iosHandler: "UserContactBridge.getLocalContacts()",
    androidHandler: "UserContactDatabase.getAll()",
  },
  {
    method: "user_contact_refresh_server",
    category: "contacts",
    title: "Đồng bộ lại danh bạ từ Server VBot",
    summary:
      "Kích hoạt Host kéo danh bạ mới nhất từ server về SQLite và phát sự kiện user_contacts_updated.",
    isHostAction: true,
    sdkCallSummary: "await sendCustomAction('user_contact_refresh_server', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, synced: 24 },
    iosHandler:
      "UserContactSyncService.syncFromServer() → emit user_contacts_updated",
    androidHandler:
      "ContactRepository.refreshFromServer() → emit user_contacts_updated",
  },
  {
    method: "user_contact_import_device",
    category: "contacts",
    title: "Nhập danh bạ từ Thiết bị OS (iOS/Android)",
    summary:
      "Đọc danh bạ điện thoại hệ thống. Trên iOS 18+ có thể trả trạng thái limited (người dùng chỉ cấp vài số).",
    isHostAction: true,
    sdkCallSummary:
      "const res = await sendCustomAction('user_contact_import_device', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, imported: 5, permission_status: "granted" },
    iosHandler: "CNContactStore → xử lý cả .authorized và .limited (iOS 18+)",
    androidHandler: "ContactsContract + check READ_CONTACTS permission",
    parityNote:
      "iOS 18+ có quyền limited (CNAuthorizationStatus.limited); Android dùng hasPromptedReadContacts.",
  },
  {
    method: "user_contact_delete_local",
    category: "contacts",
    title: "Xoá dữ liệu danh bạ cục bộ",
    summary: "Xoá một hoặc toàn bộ danh bạ cache cục bộ trên Host.",
    isHostAction: true,
    sdkCallSummary:
      "await sendCustomAction('user_contact_delete_local', { delete_all: false, contact_id: 'c_01' })",
    requestSchema: [
      {
        name: "contact_id",
        type: "string",
        required: false,
        description: "ID danh bạ cần xoá (bỏ trống nếu delete_all=true)",
        example: "c_01",
      },
      {
        name: "delete_all",
        type: "boolean",
        required: false,
        description: "Xoá toàn bộ cache local",
        example: "false",
      },
    ],
    validExample: { contact_id: "c_01", delete_all: false },
    invalidExample: {},
    responseOk: { success: true, remaining: 17 },
    iosHandler: "UserContactBridge.deleteLocalContact()",
    androidHandler: "UserContactDatabase.delete()",
  },
  {
    method: "user_contact_open_settings",
    category: "contacts",
    title: "Mở Cài đặt quyền Danh bạ của OS",
    summary:
      "Điều hướng người dùng ra Settings hệ thống để cấp quyền Contacts khi bị từ chối hoặc ở trạng thái limited.",
    isHostAction: true,
    sdkCallSummary: "await sendCustomAction('user_contact_open_settings', {})",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, opened_os_settings: true },
    iosHandler:
      "UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!)",
    androidHandler:
      "startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS))",
  },
  {
    method: "open_mini_app",
    category: "navigation",
    title: "Mở Mini App con & truyền vbma_extra_data",
    summary:
      "Mở một Mini App khác xếp chồng lên Stack của Host và truyền payload qua vbma_extra_data trong Launch Params của app con.",
    isHostAction: false,
    sdkCallSummary:
      "await sdk.openMiniApp('vb-ma-activity-history', { customerId: 'CUS-1042', phone: '0901234567' })",
    requestSchema: [
      {
        name: "app_id",
        type: "string",
        required: true,
        description: "Mini App ID đích cần mở (ví dụ: vb-ma-activity-history)",
        example: "vb-ma-activity-history",
      },
      {
        name: "extra_data",
        type: "Record<string, unknown>",
        required: false,
        description: "Dữ liệu ngữ cảnh truyền sang app con qua vbma_extra_data",
        example: '{ "customerId": "CUS-1042" }',
      },
    ],
    validExample: {
      app_id: "vb-ma-activity-history",
      extra_data: { customerId: "CUS-1042", phone: "0901234567" },
    },
    invalidExample: { app_id: "" },
    responseOk: {
      success: true,
      opened_app_id: "vb-ma-activity-history",
    },
    responseError: {
      success: false,
      error_code: "MISSING_APP_ID",
      message: "Thiếu app_id để mở Mini App con",
    },
    iosHandler: "VbMaCoordinator.presentMiniApp(appId:extraData:)",
    androidHandler: "MiniAppActivity.launchChild(appId, extraData)",
  },
  {
    method: "setup_closing_behavior",
    category: "ui",
    title: "Bật/Tắt xác nhận trước khi đóng Mini App",
    summary:
      "Yêu cầu Host hỏi xác nhận người dùng khi bấm nút Đóng Native nếu form đang nhập dở.",
    isHostAction: false,
    sdkCallSummary: "await sdk.setupClosingBehavior({ need_confirm: true })",
    requestSchema: [
      {
        name: "need_confirm",
        type: "boolean",
        required: true,
        description: "true để Host hiện modal xác nhận khi bấm X",
        example: "true",
      },
    ],
    validExample: { need_confirm: true },
    invalidExample: {},
    responseOk: { success: true, closingConfirmation: true },
    iosHandler: "VbMaViewController.isClosingConfirmationEnabled = needConfirm",
    androidHandler: "MiniAppActivity.setClosingConfirmation(needConfirm)",
  },
  {
    method: "expand",
    category: "ui",
    title: "Mở rộng WebView toàn màn hình (expand)",
    summary: "Mở rộng Mini App từ bottom-sheet lên toàn màn hình.",
    isHostAction: false,
    sdkCallSummary: "await sdk.expand()",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { success: true, is_expanded: true, viewport_height: 760 },
    iosHandler: "VbMaSheetController.expandToFull()",
    androidHandler: "BottomSheetBehavior.STATE_EXPANDED",
  },
  {
    method: "close",
    category: "lifecycle",
    title: "Đóng Mini App & trả dữ liệu về App cha (close)",
    summary:
      "Đóng Mini App hiện tại. Nếu là app con, payload data sẽ được Host đẩy lại cho app cha qua sự kiện mini_app_closed.",
    isHostAction: false,
    sdkCallSummary: "await sdk.close({ status: 'success', updated: true })",
    requestSchema: [
      {
        name: "data",
        type: "Record<string, unknown>",
        required: false,
        description: "Dữ liệu kết quả gửi trả app cha khi đóng",
        example: '{ "updated": true }',
      },
    ],
    validExample: { data: { status: "success", updated: true } },
    invalidExample: {},
    responseOk: { success: true, closed: true },
    iosHandler: 'VbMaViewController.dismiss() + sendEvent("mini_app_closed")',
    androidHandler: "MiniAppActivity.finishWithResult(data)",
  },
  {
    method: "open_link",
    category: "navigation",
    title: "Mở liên kết ngoài bằng trình duyệt OS (open_link)",
    summary: "Mở URL bằng Safari/Chrome mặc định ngoài app.",
    isHostAction: false,
    sdkCallSummary: "await sdk.openLink('https://vbot.vn/docs')",
    requestSchema: [
      {
        name: "url",
        type: "string",
        required: true,
        description: "URL http/https hợp lệ",
        example: "https://vbot.vn/docs",
      },
    ],
    validExample: { url: "https://vbot.vn/docs" },
    invalidExample: { url: "javascript:alert(1)" },
    responseOk: { success: true, url: "https://vbot.vn/docs" },
    responseError: { success: false, error_code: "INVALID_URL" },
    iosHandler: "UIApplication.shared.open(url)",
    androidHandler: "Intent(Intent.ACTION_VIEW, Uri.parse(url))",
  },
  {
    method: "open_vb_link",
    category: "navigation",
    title: "Mở liên kết trong In-App Browser VBot (open_vb_link)",
    summary:
      "Mở URL bằng WebView / SFSafariViewController / CustomTabs trong app VBot.",
    isHostAction: false,
    sdkCallSummary: "await sdk.openVbLink('https://vbot.vn/huong-dan')",
    requestSchema: [
      {
        name: "url",
        type: "string",
        required: true,
        description: "URL http/https cần mở trong app",
        example: "https://vbot.vn/huong-dan",
      },
    ],
    validExample: { url: "https://vbot.vn/huong-dan" },
    invalidExample: { url: "" },
    responseOk: {
      success: true,
      mode: "in_app_webview",
      url: "https://vbot.vn/huong-dan",
    },
    iosHandler: "SFSafariViewController(url:)",
    androidHandler: "CustomTabsIntent.launchUrl()",
  },
  {
    method: "trigger_haptic",
    category: "ui",
    title: "Rung phản hồi vật lý (trigger_haptic)",
    summary: "Kích hoạt rung nhẹ/thông báo qua Taptic Engine / Vibrator.",
    isHostAction: false,
    sdkCallSummary: "sdk.triggerHaptic('impact_medium')",
    requestSchema: [
      {
        name: "style",
        type: "string",
        required: false,
        description:
          "impact_light | impact_medium | impact_heavy | notification_success",
        example: "impact_medium",
      },
    ],
    validExample: { style: "impact_medium" },
    invalidExample: { style: 999 },
    responseOk: { success: true, style: "impact_medium" },
    iosHandler: "UIImpactFeedbackGenerator.impactOccurred()",
    androidHandler: "View.performHapticFeedback()",
  },
  {
    method: "show_toast",
    category: "ui",
    title: "Hiển thị Native Toast (chỉ Android)",
    summary:
      "Hiển thị Android Toast ngắn hạn. Cảnh báo: Host iOS hiện chưa implement lệnh này.",
    isHostAction: false,
    sdkCallSummary:
      "sdk.showToast({ message: 'Đã lưu dữ liệu', type: 'success' })",
    requestSchema: [
      {
        name: "message",
        type: "string",
        required: true,
        description: "Nội dung thông báo",
        example: "Đã lưu thành công",
      },
      {
        name: "type",
        type: "info | success | error",
        required: false,
        description: "Loại thông báo",
        example: "success",
      },
    ],
    validExample: { message: "Đã lưu thay đổi", type: "success" },
    invalidExample: { message: "" },
    responseOk: {
      success: true,
      platform: "android",
      message: "Đã lưu thay đổi",
    },
    responseError: {
      success: false,
      error_code: "UNSUPPORTED_ON_IOS",
      message:
        "Host iOS hiện chưa hỗ trợ show_toast — cần tự render toast UI trong Mini App Web.",
    },
    iosHandler: "Chưa hỗ trợ (log warning UNSUPPORTED_ON_IOS)",
    androidHandler:
      "MiniAppHelper.handleShowToast() → Toast.makeText(...).show()",
    parityNote:
      "Lệch Parity quan trọng: chỉ Android có show_toast; Mini App nên tự có web Toast fallback trên iOS.",
  },
  {
    method: "request_theme",
    category: "ui",
    title: "Hỏi cấu hình giao diện Sáng/Tối (request_theme)",
    summary: "Lấy bảng màu hiện tại từ Host App để đồng bộ Dark/Light mode.",
    isHostAction: false,
    sdkCallSummary: "const theme = await sdk.requestTheme()",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: {
      theme: "dark",
      theme_params: {
        bg_color: "#0f172a",
        text_color: "#f8fafc",
        button_color: "#06b6d4",
      },
    },
    iosHandler: "VbMaThemeProvider.currentThemeParams()",
    androidHandler: "MiniAppThemeHelper.getThemeParams()",
    parityNote:
      "Android vb-ma-android-sdk (MiniAppRenderer.getThemeParams + VbMABridge.handleRequestTheme) tự động trả về bảng màu theo uiMode; iOS khóa Light mode toàn cục.",
  },
  {
    method: "request_viewport",
    category: "ui",
    title: "Hỏi kích thước khung hiển thị (request_viewport)",
    summary:
      "Trả về chiều rộng, chiều cao và trạng thái mở rộng hiện tại của WebView.",
    isHostAction: false,
    sdkCallSummary: "const vp = await sdk.requestViewport()",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { height: 760, width: 390, is_expanded: true },
    iosHandler: "webView.bounds.size",
    androidHandler: "webView.width / height",
  },
  {
    method: "user_state_get_socket_status",
    category: "ui",
    title: "Kiểm tra kết nối WebSocket trạng thái (user_state_get_socket_status)",
    summary: "Trả về trạng thái kết nối WebSocket hiện tại và phiên bản cầu nối cho vb-ma-user-status.",
    isHostAction: true,
    sdkCallSummary: "await callHostAction('user_state_get_socket_status')",
    requestSchema: [],
    validExample: {},
    invalidExample: {},
    responseOk: { ok: true, connected: true, bridgeVersion: 1, projectCode: "PRJ01" },
    iosHandler: "UserStatusMiniAppBridge.actionGetSocketStatus",
    androidHandler: "UserStatusMiniAppBridge.ACTION_GET_SOCKET_STATUS",
  },
  {
    method: "user_state_socket_send",
    category: "ui",
    title: "Gửi khung WebSocket vbot.state nguyên bản (user_state_socket_send)",
    summary: "Chuyển nguyên văn raw_payload lên WebSocket (kiểm tra allowedSendMethods='vbot.state', pending cap 16).",
    isHostAction: true,
    sdkCallSummary: "await callHostAction('user_state_socket_send', { method: 'vbot.state', raw_payload })",
    requestSchema: [
      { name: "method", type: "string", required: true, description: "Chỉ chấp nhận 'vbot.state'", example: "vbot.state" },
      { name: "raw_payload", type: "string", required: true, description: "JSON thô <= 8KB", example: '{"state":1}' },
    ],
    validExample: { method: "vbot.state", raw_payload: '{"method":"vbot.state","data":{"state":1}}' },
    invalidExample: { method: "other.method", raw_payload: "" },
    responseOk: { ok: true, queued: false },
    iosHandler: "UserStatusMiniAppBridge.actionSocketSend",
    androidHandler: "UserStatusMiniAppBridge.ACTION_SOCKET_SEND",
  },
  {
    method: "user_state_sync_display",
    category: "ui",
    title: "Đồng bộ hiển thị trạng thái & thiết bị về Capsule (user_state_sync_display)",
    summary: "Cập nhật nhãn, màu, icon, giờ hẹn (resumeAt) và danh sách thiết bị nhận cuộc gọi trên Host Capsule.",
    isHostAction: true,
    sdkCallSummary: "await callHostAction('user_state_sync_display', { state, label, color, iconKey, resumeAt, devices })",
    requestSchema: [
      { name: "state", type: "number", required: true, description: "Mã trạng thái 1..6", example: "5" },
      { name: "label", type: "string", required: true, description: "Nhãn trạng thái hiển thị", example: "Họp nội bộ" },
      { name: "resumeAt", type: "number", required: false, description: "Timestamp tự động quay lại Online", example: "1766640000000" },
    ],
    validExample: { state: 5, label: "Họp nội bộ", color: "#F59E0B", iconKey: "clock", resumeAt: 1766640000000 },
    invalidExample: { state: 99, label: "" },
    responseOk: { ok: true },
    iosHandler: "UserStatusMiniAppBridge.actionSyncDisplay",
    androidHandler: "UserStatusMiniAppBridge.ACTION_SYNC_DISPLAY",
  },
  {
    method: "user_contact_get_config",
    category: "contacts",
    title: "Lấy cấu hình contact.config.v1 (user_contact_get_config)",
    summary: "Đọc cờ showMembersInContacts theo projectCode từ ContactConfigStore để bật/tắt tab Thành viên trong vb-ma-user-contact.",
    isHostAction: true,
    sdkCallSummary: "await callHostAction('user_contact_get_config', { forceRefresh: false })",
    requestSchema: [
      { name: "forceRefresh", type: "boolean", required: false, description: "Ép tải lại từ server", example: "false" },
    ],
    validExample: { forceRefresh: false },
    invalidExample: { forceRefresh: "yes" },
    responseOk: { showMembersInContacts: true, projectCode: "PRJ01", updatedAt: 1766640000000 },
    iosHandler: "ContactConfigStore.shared",
    androidHandler: "ContactConfigStore",
  },
  {
    method: "customer_created",
    category: "calling",
    title: "Báo tạo khách hàng mới trong cuộc gọi (customer_created)",
    summary: "Đồng bộ thông tin khách hàng vừa tạo từ vb-ma-crm về CallAutomationCoordinator để cập nhật nút, tiêu đề Ticket và Wrap-Up.",
    isHostAction: true,
    sdkCallSummary: "await callHostAction('customer_created', { customerId, fullName, phone })",
    requestSchema: [
      { name: "customerId", type: "number", required: true, description: "ID khách hàng CRM vừa tạo", example: "501" },
      { name: "fullName", type: "string", required: true, description: "Tên đầy đủ khách hàng", example: "Nguyễn Văn A" },
      { name: "phone", type: "string", required: true, description: "Số điện thoại khách hàng", example: "0909111222" },
    ],
    validExample: { customerId: 501, fullName: "Nguyễn Văn A", phone: "0909111222" },
    invalidExample: { customerId: 0 },
    responseOk: { ok: true },
    iosHandler: "CallActionBridgeHelper.swift -> CallAutomationCoordinator",
    androidHandler: "CallActionBridgeHelper.kt -> CallAutomationCoordinator",
  },
  {
    method: "choose_file",
    category: "ui",
    title: "Chọn tệp gốc từ OS (choose_file)",
    summary: "Built-in SDK command mở Camera / Thư viện / Tài liệu / Audio và kiểm tra loại/kích thước tệp (VbMaSDK v1.5.0+).",
    isHostAction: false,
    sdkCallSummary: "await sdk.chooseFile({ accept, sources, maxCount })",
    requestSchema: [
      { name: "accept", type: "string[]", required: false, description: "Danh sách MIME chấp nhận", example: '["image/*","application/pdf"]' },
    ],
    validExample: { accept: ["application/pdf"], sources: ["files"], maxCount: 1 },
    invalidExample: { maxCount: -1 },
    responseOk: { ok: true, files: [] },
    iosHandler: "VbMaSDK native file chooser",
    androidHandler: "VbMaFileChooserCoordinator",
  },
  {
    method: "upload_file",
    category: "ui",
    title: "Tải tệp lên server qua Native (upload_file)",
    summary: "Built-in SDK command streaming tệp đính kèm qua Native HTTP để tránh hạn chế WebView.",
    isHostAction: false,
    sdkCallSummary: "await sdk.uploadFile({ transferId, url })",
    requestSchema: [],
    validExample: { transferId: "tr_01", url: "https://api-dev.vbot.vn/v1/files" },
    invalidExample: { url: "" },
    responseOk: { ok: true, transferId: "tr_01" },
    iosHandler: "VbMaSDK native upload engine",
    androidHandler: "VbMaSDK native upload engine",
  },
  {
    method: "download_file",
    category: "ui",
    title: "Tải tệp xuống máy qua Native (download_file)",
    summary: "Built-in SDK command tải tệp hoặc blob streaming về bộ nhớ tạm an toàn của Mini App.",
    isHostAction: false,
    sdkCallSummary: "await sdk.downloadFile({ url, fileName })",
    requestSchema: [],
    validExample: { url: "https://api-dev.vbot.vn/v1/files/doc.pdf", fileName: "doc.pdf" },
    invalidExample: { url: "" },
    responseOk: { ok: true, transferId: "tr_dl_01" },
    iosHandler: "VbMaSDK native download engine",
    androidHandler: "VbMaSDK native download engine",
  },
  {
    method: "open_downloaded_file",
    category: "ui",
    title: "Mở tệp đã tải về (open_downloaded_file)",
    summary: "Built-in SDK command mở nhanh tệp đã tải xuống bằng trình xem hệ thống.",
    isHostAction: false,
    sdkCallSummary: "await sdk.openDownloadedFile({ transferId })",
    requestSchema: [],
    validExample: { transferId: "tr_dl_01" },
    invalidExample: {},
    responseOk: { ok: true },
    iosHandler: "QLPreviewController / UIDocumentInteractionController",
    androidHandler: "VbMaFileProvider ACTION_VIEW",
  },
  {
    method: "share_downloaded_file",
    category: "ui",
    title: "Chia sẻ tệp đã tải về (share_downloaded_file)",
    summary: "Built-in SDK command mở Share Sheet hệ thống cho tệp đã tải xuống.",
    isHostAction: false,
    sdkCallSummary: "await sdk.shareDownloadedFile({ transferId })",
    requestSchema: [],
    validExample: { transferId: "tr_dl_01" },
    invalidExample: {},
    responseOk: { ok: true },
    iosHandler: "UIActivityViewController",
    androidHandler: "VbMaFileProvider ACTION_SEND",
  },
  {
    method: "cancel_file_transfer",
    category: "ui",
    title: "Hủy truyền tệp đang chạy (cancel_file_transfer)",
    summary: "Built-in SDK command hủy upload/download đang diễn ra theo transferId.",
    isHostAction: false,
    sdkCallSummary: "await sdk.cancelFileTransfer({ transferId })",
    requestSchema: [],
    validExample: { transferId: "tr_01" },
    invalidExample: {},
    responseOk: { ok: true, cancelled: true },
    iosHandler: "VbMaSDK URLSessionTask.cancel()",
    androidHandler: "VbMaSDK Call.cancel()",
  },
];

export const COMMAND_BY_METHOD = new Map<string, ContractCommandSpec>(
  ALL_SANDBOX_COMMANDS.map((cmd) => [cmd.method, cmd]),
);

export const PUSH_EVENTS_CATALOG: Record<string, ContractEventSpec> = {
  theme_changed: {
    eventName: "theme_changed",
    source: "host_push",
    title: "Giao diện Host đổi Sáng ↔ Tối",
    summary:
      "Host chủ động đẩy khi user chuyển Dark/Light mode trong OS hoặc app.",
    payloadSchema: [
      {
        name: "theme",
        type: "'dark' | 'light'",
        required: true,
        description: "Chế độ giao diện mới",
      },
      {
        name: "theme_params",
        type: "object",
        required: true,
        description: "Bảng màu HEX đồng bộ với Host",
      },
    ],
    samplePayload: {
      theme: "dark",
      theme_params: {
        bg_color: "#0f172a",
        text_color: "#f8fafc",
        button_color: "#06b6d4",
      },
    },
    parityNote:
      "Android vb-ma-android-sdk tự phát theme_changed khi ready và khi onConfigurationChanged; iOS khóa Light mode toàn cục.",
  },
  refresh_data: {
    eventName: "refresh_data",
    source: "host_push",
    title: "Yêu cầu Mini App tải lại dữ liệu",
    summary:
      "Host đẩy xuống khi người dùng kéo làm mới (pull-to-refresh) hoặc chuyển tab ngoài shell native.",
    payloadSchema: [
      {
        name: "reason",
        type: "string",
        required: false,
        description: "Nguồn kích hoạt refresh",
      },
      {
        name: "timestamp",
        type: "number",
        required: true,
        description: "Unix timestamp ms",
      },
    ],
    samplePayload: { reason: "native_tab_resumed", timestamp: 1763605000000 },
  },
  filter_changed: {
    eventName: "filter_changed",
    source: "host_push",
    title: "Đổi bộ lọc Tất cả / Gọi nhỡ (History Call)",
    summary:
      "Thanh segmented control trên header Native của màn Lịch sử cuộc gọi gửi bộ lọc xuống Mini App.",
    payloadSchema: [
      {
        name: "filter",
        type: "'all' | 'missed'",
        required: true,
        description: "Bộ lọc đang chọn trên header native",
      },
    ],
    samplePayload: { filter: "missed" },
  },
  autodial_finished: {
    eventName: "autodial_finished",
    source: "host_push",
    title: "Chiến dịch Autodial hoàn tất / đã dừng",
    summary:
      "Host báo về JS ngay khi AutodialManager hết danh sách hoặc bị stop_autodial.",
    payloadSchema: [
      {
        name: "autoDialId",
        type: "number",
        required: true,
        description: "ID chiến dịch Autodial",
      },
      {
        name: "reason",
        type: "string",
        required: true,
        description: "completed | stopped_by_user",
      },
      {
        name: "dialed_count",
        type: "number",
        required: true,
        description: "Số cuộc gọi đã quay",
      },
    ],
    samplePayload: { autoDialId: 151, reason: "completed", dialed_count: 12 },
  },
  autodial_error: {
    eventName: "autodial_error",
    source: "host_push",
    title: "Lỗi runtime Autodial (WS / SIP)",
    summary:
      "AutodialManager phát hiện lỗi mất socket hoặc lỗi SIP khi đang chạy nền.",
    payloadSchema: [
      {
        name: "code",
        type: "string",
        required: true,
        description: "Mã lỗi từ Native",
      },
      {
        name: "message",
        type: "string",
        required: true,
        description: "Mô tả chi tiết lỗi",
      },
    ],
    samplePayload: {
      code: "WS_DISCONNECTED",
      message: "Mất kết nối WebSocket vbot.auto.dial quá 3 lần thử",
    },
  },
  monitor_call_state_changed: {
    eventName: "monitor_call_state_changed",
    source: "host_push",
    title: "Trạng thái giám sát cuộc gọi thay đổi",
    summary:
      "Host iOS & Android báo khi cuộc gọi giám sát chuyển trạng thái ACTIVE hoặc DISCONNECTED (kèm reason).",
    payloadSchema: [
      {
        name: "call_id",
        type: "string",
        required: true,
        description: "ID cuộc gọi",
      },
      {
        name: "mode",
        type: "number",
        required: true,
        description: "1=Listen, 2=Capture, 4=CaptureBot, 5=Whisper",
      },
      {
        name: "state",
        type: "string",
        required: true,
        description: "monitoring | ended",
      },
    ],
    samplePayload: { call_id: "call_live_77", mode: 1, state: "monitoring" },
    parityNote:
      "Cả Host iOS (MiniAppService) và Android (MiniAppHelper) đều phát event này; Android đồng thời cập nhật PiP overlay native.",
  },
  user_contacts_updated: {
    eventName: "user_contacts_updated",
    source: "host_push",
    title: "Danh bạ local đã cập nhật",
    summary:
      "Host thông báo Mini App Danh bạ cá nhân đọc lại danh sách mới từ SQLite.",
    payloadSchema: [
      {
        name: "source",
        type: "string",
        required: true,
        description: "server_refresh | device_import | local_delete",
      },
      {
        name: "total",
        type: "number",
        required: true,
        description: "Tổng số liên hệ hiện có",
      },
    ],
    samplePayload: { source: "server_refresh", total: 24 },
  },
  toggle_actions_menu: {
    eventName: "toggle_actions_menu",
    source: "host_push",
    title: "Bật/Tắt menu thao tác danh bạ (+)",
    summary:
      "Host đẩy xuống khi người dùng chạm nút + trên thanh điều hướng native của Tab Danh bạ cá nhân.",
    payloadSchema: [
      {
        name: "visible",
        type: "boolean",
        required: false,
        description: "Trạng thái mong muốn (nếu có)",
      },
    ],
    samplePayload: { visible: true },
  },
  setup_2fa: {
    eventName: "setup_2fa",
    source: "host_push",
    title: "Đồng bộ trạng thái 2FA từ WebSocket Server",
    summary:
      "Host dedup WebSocket SETUP_2FA trong 1000ms rồi đẩy xuống vb-ma-2fa-setting.",
    payloadSchema: [
      {
        name: "is_enable",
        type: "boolean",
        required: true,
        description: "Trạng thái bật/tắt 2FA mới nhất",
      },
      {
        name: "timestamp",
        type: "number",
        required: true,
        description: "Thời điểm nhận socket",
      },
    ],
    samplePayload: { is_enable: true, timestamp: 1763605000000 },
    parityNote:
      "Cả iOS và Android đều lọc đúng appId qua MiniAppActiveTracker + emitEventIfMiniAppOpen trước khi đẩy setup_2fa.",
  },
  mini_app_closed: {
    eventName: "mini_app_closed",
    source: "host_push",
    title: "Mini App con vừa đóng và trả dữ liệu",
    summary:
      "Host chuyển tiếp payload từ lệnh close({ data }) của app con về cho app cha.",
    payloadSchema: [
      {
        name: "app_id",
        type: "string",
        required: true,
        description: "ID của Mini App con vừa đóng",
      },
      {
        name: "data",
        type: "Record<string, unknown>",
        required: false,
        description: "Payload kết quả từ app con",
      },
    ],
    samplePayload: {
      app_id: "vb-ma-activity-history",
      data: { status: "success", updated: true },
    },
  },
  mini_app_error: {
    eventName: "mini_app_error",
    source: "host_push",
    title: "Cảnh báo lỗi vòng đời từ Native Host",
    summary:
      "Host đẩy xuống khi có lỗi giải mã launch params hoặc lỗi bridge nội bộ.",
    payloadSchema: [
      { name: "code", type: "string", required: true, description: "Mã lỗi" },
      {
        name: "message",
        type: "string",
        required: true,
        description: "Chi tiết lỗi",
      },
    ],
    samplePayload: {
      code: "BRIDGE_WARNING",
      message: "Một hành động mất nhiều thời gian phản hồi",
    },
  },
  back_button_pressed: {
    eventName: "back_button_pressed",
    source: "host_push",
    title: "Người dùng bấm nút Quay lại (Native Back)",
    summary:
      "Host đẩy xuống khi người dùng bấm nút Back hệ thống / thanh tiêu đề để Mini App đóng sheet/dialog theo thứ tự trước khi gọi close().",
    payloadSchema: [],
    samplePayload: {},
  },
  user_state_socket_event: {
    eventName: "user_state_socket_event",
    source: "host_push",
    title: "Sự kiện WebSocket Trạng thái thô (user_state_socket_event)",
    summary: "Host chuyển nguyên văn khung WebSocket trạng thái/thiết bị xuống vb-ma-user-status (đã chặn SETUP_2FA, SESSION_EXPIRED, CALL_INFO).",
    payloadSchema: [
      { name: "raw", type: "string", required: true, description: "Chuỗi JSON gốc từ WebSocket" },
    ],
    samplePayload: { raw: '{"event":"UPDATE_STATE","data":{"state":1}}' },
  },
  socket_connection_changed: {
    eventName: "socket_connection_changed",
    source: "host_push",
    title: "Trạng thái kết nối WebSocket thay đổi",
    summary: "Host đẩy xuống vb-ma-user-status mỗi khi WebSocket kết nối lại hoặc ngắt kết nối.",
    payloadSchema: [
      { name: "connected", type: "boolean", required: true, description: "WebSocket đang kết nối hay không" },
    ],
    samplePayload: { connected: true },
  },
  contact_config_updated: {
    eventName: "contact_config_updated",
    source: "host_push",
    title: "Cập nhật cấu hình Danh bạ (contact.config.v1)",
    summary: "Host đẩy xuống vb-ma-user-contact khi nhận sự kiện socket PROJECT_SETUP_CONFIG hoặc tải lại cấu hình dự án.",
    payloadSchema: [
      { name: "showMembersInContacts", type: "boolean", required: true, description: "Có hiển thị tab Thành viên trong Danh bạ hay không" },
      { name: "projectCode", type: "string", required: true, description: "Mã dự án" },
    ],
    samplePayload: { showMembersInContacts: true, projectCode: "PRJ01" },
  },
};
