// src/core/miniapp/sandboxHandlers.ts
import { MINI_APP_CATALOG } from '../../data/miniAppBridgeCatalog';
import {
  evaluateHostFetchMockRule,
  matchHostFetchMockRule,
  type HostFetchMockRule,
} from '../miniAppHostFetchMock';
import {
  createRoleStateFromPreset,
  evaluateActionGrant,
  MINI_APP_PERMISSION_PROFILES,
  type PermissionModuleCode,
} from '../../data/miniAppPermissionMatrix';
import type {
  SandboxChildAppEntry,
  SandboxCommandResult,
  SandboxFaultOption,
  SandboxFileTransferItem,
  SandboxHostConfig,
  SandboxHostState,
  SandboxPlatform,
  SandboxWireLogEntry,
} from './sandboxTypes';

export const SANDBOX_FAULT_OPTIONS: SandboxFaultOption[] = [
  {
    id: 'none',
    label: 'Bình thường (Happy Path)',
    description: 'Host xử lý bình thường theo logic thực tế trên iOS / Android.',
  },
  {
    id: 'token_401_refresh_ok',
    label: '401 → Refresh Token OK',
    description: 'Giả lập API hết hạn 401 nhưng Native refresh token thành công và cấp token mới.',
    badge: '401 OK',
  },
  {
    id: 'token_401_refresh_fail',
    label: '401 → Refresh Fail (Logout)',
    description: 'Refresh token thất bại — Android kích hoạt sessionLogoutTriggered = true (1 lần).',
    badge: '401 FAIL',
  },
  {
    id: 'token_401_transient_5xx',
    label: '401 → Transient 5xx / 429 (Giữ phiên)',
    description: 'API refreshToken lỗi mạng/5xx/429 — Recover-First giữ nguyên phiên, KHÔNG logout.',
    badge: '5xx/429',
  },
  {
    id: 'token_401_session_invalidated',
    label: '401 → session_invalidated (Hoãn khi gọi)',
    description: 'Refresh token bị từ chối: nếu đang gọi sẽ hoãn logout (deferredSessionExpiredLogout); nếu rảnh mới logout.',
    badge: 'SESSION',
  },
  {
    id: 'socket_disconnected',
    label: 'WebSocket Mất kết nối / Zombie',
    description: 'Giả lập socket offline — user_state_get_socket_status trả connected: false, gửi lệnh báo lỗi.',
    badge: 'WS OFF',
  },
  {
    id: 'hotline_outside_schedule',
    label: 'Hotline ngoài giờ gọi ra (VbM-816)',
    description: 'make_call bị chặn với reason: "OUTSIDE_CALL_SCHEDULE" theo lịch hoạt động Hotline.',
    badge: 'Schedule',
  },
  {
    id: 'rbac_denied',
    label: 'Bị chặn phân quyền (RBAC 403)',
    description: 'Host từ chối mọi kiểm tra quyền và các lệnh gọi/giám sát do thiếu Role.',
    badge: 'RBAC',
  },
  {
    id: 'android_hotline_picker',
    label: 'Android Chọn Hotline (Sheet)',
    description: 'make_call trên Android tạm dừng ở pending để hiện ChooseHotlineCallBottomSheet.',
    badge: 'Android',
  },
  {
    id: 'autodial_busy',
    label: 'Đang bận cuộc gọi (Autodial Busy)',
    description: 'Host báo đang có cuộc gọi active nên từ chối start_autodial (CALL_BUSY).',
    badge: 'SIP Busy',
  },
  {
    id: 'contacts_limited_ios',
    label: 'iOS 18+ Danh bạ Limited',
    description: 'user_contact_import_device trên iOS trả quyền limited (chỉ lấy contact user chọn).',
    badge: 'iOS 18+',
  },
  {
    id: 'ios_toast_unsupported',
    label: 'show_toast lỗi trên iOS',
    description: 'Nhấn mạnh hành vi iOS chưa hỗ trợ show_toast.',
    badge: 'Parity',
  },
  {
    id: 'timeout_5000ms',
    label: 'Bridge Timeout 5000ms',
    description: 'Giả lập Native treo không trả callback quá 5000ms để test error boundary JS.',
    badge: 'Timeout',
  },
];

let wireSeq = 0;
function nextWireId(prefix = 'wire'): string {
  wireSeq += 1;
  return `${prefix}-${Date.now()}-${wireSeq}`;
}

function nowTimeStr(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function cloneState(state: SandboxHostState): SandboxHostState {
  return JSON.parse(JSON.stringify(state)) as SandboxHostState;
}

export function createDefaultHostConfig(appId = 'vb-ma-autodial'): SandboxHostConfig {
  return {
    appId,
    platform: 'ios',
    rolePreset: 'member_sales',
    roleState: createRoleStateFromPreset('member_sales'),
    theme: 'dark',
    fault: 'none',
    apiBaseUrl: 'https://api-dev.vbot.vn/v1',
    projectCode: 'vbot-demo',
    userId: 'u_9812',
    defaultHotline: '02499998888',
    extraData: { customerId: 'CUS-1042', source: 'sandbox' },
    language: 'vi',
    callProjectCode: '',
  };
}

export function createInitialHostState(config: SandboxHostConfig): SandboxHostState {
  return {
    isReady: false,
    isExpanded: false,
    closingConfirmation: false,
    closingModalOpen: false,
    theme: config.theme,
    viewportHeight: 620,
    sessionLogoutTriggered: false,
    deferredSessionExpiredLogout: false,
    socketConnected: config.fault !== 'socket_disconnected',
    tokenRefreshCount: 0,
    currentAccessToken: `vbt_ma_${config.projectCode}_initial`,
    activeCall: null,
    autodial: {
      status: 'idle',
      autoDialId: null,
      campaignName: '',
      hotline: config.defaultHotline,
      currentPhone: '',
      dialedCount: 0,
      totalCount: 12,
    },
    monitor: {
      activeCallId: null,
      mode: null,
      modeName: null,
      isCapturing: false,
    },
    contacts: {
      localCount: 18,
      devicePermission: config.fault === 'contacts_limited_ios' ? 'limited' : 'granted',
      hasPromptedReadContacts: false,
      signatureHash: 'sig_91ab2c',
    },
    userStatus: {
      state: 1,
      label: 'Trực tuyến',
      color: '#10B981',
      iconKey: 'online',
      resumeAt: null,
      devices: ['mobile'],
      pendingCount: 0,
      lastRawSent: null,
    },
    contactConfig: {
      showMembersInContacts: true,
      updatedAt: Date.now(),
    },
    fileTransfers: [],
    createdCustomers: [],
    pendingHotlinePicker: null,
    activeToast: null,
    openedChildApp: null,
    childAppStack: [],
    lastPushEvent: null,
    lastHaptic: null,
    closedCount: 0,
    lastOpenedUrl: null,
  };
}

const BUILTIN_SDK_FILE_ACTIONS = [
  'choose_file',
  'upload_file',
  'download_file',
  'open_downloaded_file',
  'share_downloaded_file',
  'cancel_file_transfer',
] as const;

const HOST_ACTION_METHODS = new Set([
  'get_supported_actions',
  'get_session_info',
  'make_call',
  'start_autodial',
  'pause_autodial',
  'resume_autodial',
  'stop_autodial',
  'get_autodial_state',
  'monitor_call',
  'user_contact_get_local',
  'user_contact_refresh_server',
  'user_contact_import_device',
  'user_contact_delete_local',
  'user_contact_open_settings',
  'user_contact_get_config',
  'user_state_get_socket_status',
  'user_state_socket_send',
  'user_state_sync_display',
  'customer_created',
]);

function formatIdempotentCapsuleText(label: string, stateCode: number, resumeAt: number | null): string {
  if ((stateCode === 5 || stateCode === 6) && resumeAt && resumeAt > 0) {
    const dt = new Date(resumeAt);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const suffix = `(${hh}:${mm})`;
    return label.includes(suffix) ? label : `${label} ${suffix}`;
  }
  return label;
}

function makeChannelLabel(platform: SandboxPlatform, method: string): string {
  const hostAction = HOST_ACTION_METHODS.has(method);
  const postName = hostAction ? 'request_host_action' : method;
  return platform === 'ios'
    ? `webkit.messageHandlers.vbma.postMessage("${postName}")`
    : `VbMABridge.post("${postName}", json)`;
}

function buildTraces(method: string) {
  const hostAction = HOST_ACTION_METHODS.has(method);
  if (hostAction) {
    return {
      ios: {
        fn: `VbMaViewController.handleRequestHostAction("${method}")`,
        detail: `Swift Delegate xác nhận supportedHostActions.contains("${method}") và điều hướng về VBot Host Service.`,
        codeRef: 'VBot/Service/MiniAppService.swift',
      },
      android: {
        fn: `MiniAppHelper.dispatchHostAction("${method}")`,
        detail: `Kotlin @JavascriptInterface parse JSONObject và gọi handler tương ứng trên Main/IO dispatcher.`,
        codeRef: 'VBot-Android/app/src/main/java/com/vpmedia/vbot/utils/MiniAppHelper.kt',
      },
    };
  }
  return {
    ios: {
      fn: `VbMaViewController.handleCoreBridge("${method}")`,
      detail: `Xử lý sự kiện Core SDK trong VbMaSDK và đẩy phản hồi lại WebView qua evaluateJavaScript.`,
      codeRef: 'vb-ma-ios-sdk/VbMaSDK/UI/VbMaViewController.swift',
    },
    android: {
      fn: `VbMABridge.post("${method}", paramsStr)`,
      detail: `VbMABridge xử lý Core SDK method và trả callback qua webView.evaluateJavascript.`,
      codeRef: 'vb-ma-android-sdk/vbotma-sdk/src/main/java/com/vbot/miniapp/sdk/VbMABridge.kt',
    },
  };
}

export function executeHostCommand(
  method: string,
  rawPayload: Record<string, unknown>,
  config: SandboxHostConfig,
  state: SandboxHostState,
  options?: { mockRules?: readonly HostFetchMockRule[] },
): SandboxCommandResult {
  const payload = rawPayload ?? {};
  const requestId =
    typeof payload.request_id === 'string' && payload.request_id.trim()
      ? payload.request_id.trim()
      : `req-${Date.now().toString(36)}`;
  const nextState = cloneState(state);
  const channel = makeChannelLabel(config.platform, method);
  const traces = buildTraces(method);
  const wireFrames: SandboxWireLogEntry[] = [
    {
      id: nextWireId('tx'),
      timestamp: nowTimeStr(),
      direction: 'miniapp_to_host',
      channel,
      methodOrEvent: method,
      status: 'ok',
      payload: HOST_ACTION_METHODS.has(method)
        ? { request_id: requestId, action: method, payload }
        : payload,
    },
  ];

  const emittedPushEvents: Array<{ eventName: string; payload: Record<string, unknown> }> = [];
  let parityAlertNote: string | undefined;

  const finalize = (
    ok: boolean,
    status: 'ok' | 'pending' | 'error' | 'warning',
    responseEvent: string,
    responsePayload: Record<string, unknown>,
    nativeNote?: string,
  ): SandboxCommandResult => {
    wireFrames.push({
      id: nextWireId('native'),
      timestamp: nowTimeStr(),
      direction: 'native_process',
      channel: config.platform === 'ios' ? 'Swift Native Host' : 'Kotlin Native Host',
      methodOrEvent: method,
      status,
      payload: { platform: config.platform, fault: config.fault, appId: config.appId },
      note: nativeNote ?? (config.platform === 'ios' ? traces.ios.fn : traces.android.fn),
    });

    wireFrames.push({
      id: nextWireId('rx'),
      timestamp: nowTimeStr(),
      direction: 'host_to_miniapp',
      channel: `VbMA.receive("${responseEvent}", payload)`,
      methodOrEvent: responseEvent,
      status,
      payload: responsePayload,
    });

    for (const pushed of emittedPushEvents) {
      wireFrames.push({
        id: nextWireId('push'),
        timestamp: nowTimeStr(),
        direction: 'host_to_miniapp',
        channel: `Host Push → onEvent("${pushed.eventName}")`,
        methodOrEvent: pushed.eventName,
        status: 'ok',
        payload: pushed.payload,
      });
      nextState.lastPushEvent = {
        eventName: pushed.eventName,
        payload: pushed.payload,
        timestamp: Date.now(),
      };
    }

    return {
      ok,
      status,
      method,
      requestId,
      responseEvent,
      responsePayload,
      nextState,
      wireFrames,
      emittedPushEvents,
      parityAlertNote,
      nativeIosTrace: traces.ios,
      nativeAndroidTrace: traces.android,
    };
  };

  // Timeout fault simulation on async commands
  const asyncMethods = new Set([
    'request_mini_app_token',
    'request_module_token',
    'host_fetch',
    'make_call',
    'start_autodial',
    'monitor_call',
    'user_contact_refresh_server',
    'user_contact_import_device',
  ]);
  if (config.fault === 'timeout_5000ms' && asyncMethods.has(method)) {
    return finalize(
      false,
      'error',
      HOST_ACTION_METHODS.has(method) ? 'host_action_result' : `${method}_error`,
      {
        request_id: requestId,
        success: false,
        error_code: 'BRIDGE_TIMEOUT_5000MS',
        message: 'Host Native không phản hồi sau 5000ms (mô phỏng Timeout — JS cần fallback).',
      },
      'Simulated 5000ms bridge hang',
    );
  }

  switch (method) {
    case 'ready': {
      nextState.isReady = true;
      return finalize(
        true,
        'ok',
        'ready_ack',
        {
          success: true,
          ready: true,
          platform: config.platform,
          flushed_queued_events: config.platform === 'ios' ? 1 : 0,
        },
        config.platform === 'ios'
          ? 'iOS xả queuedHostEvents ngay sau ready()'
          : 'Android đánh dấu WebView ready',
      );
    }

    case 'expand': {
      nextState.isExpanded = true;
      nextState.viewportHeight = 760;
      return finalize(true, 'ok', 'viewport_changed', {
        success: true,
        is_expanded: true,
        viewport_height: 760,
      });
    }

    case 'setup_closing_behavior': {
      const needConfirm = Boolean(payload.need_confirm ?? payload.is_confirmation_enabled ?? true);
      nextState.closingConfirmation = needConfirm;
      return finalize(true, 'ok', 'closing_behavior_updated', {
        success: true,
        closingConfirmation: needConfirm,
      });
    }

    case 'close': {
      const force = Boolean(payload.force);
      if (state.closingConfirmation && !force) {
        nextState.closingModalOpen = true;
        return finalize(
          true,
          'pending',
          'close_confirmation_pending',
          {
            success: false,
            pending_confirmation: true,
            message: 'closingConfirmation=true — Host mở dialog hỏi xác nhận người dùng trước khi đóng.',
          },
          'Hiển thị modal xác nhận đóng Mini App',
        );
      }
      nextState.closingModalOpen = false;
      nextState.closedCount += 1;
      const hadChild = state.openedChildApp;
      nextState.openedChildApp = null;
      if (hadChild) {
        emittedPushEvents.push({
          eventName: 'mini_app_closed',
          payload: {
            app_id: hadChild.appId,
            data: (payload.data as Record<string, unknown>) ?? { status: 'success', updated: true },
          },
        });
      }
      return finalize(true, 'ok', 'mini_app_close_ack', {
        success: true,
        closed: true,
        closed_count: nextState.closedCount,
        return_data: payload.data ?? null,
      });
    }

    case 'open_link':
    case 'open_vb_link': {
      const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : '';
      if (!rawUrl || (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://'))) {
        return finalize(false, 'error', `${method}_result`, {
          success: false,
          error_code: 'INVALID_URL',
          message: 'URL phải bắt đầu bằng http:// hoặc https://',
        });
      }
      nextState.lastOpenedUrl = rawUrl;
      return finalize(true, 'ok', `${method}_result`, {
        success: true,
        url: rawUrl,
        mode: method === 'open_vb_link' ? 'in_app_webview' : 'external_browser',
      });
    }

    case 'open_mini_app': {
      const targetId = typeof payload.app_id === 'string' ? payload.app_id.trim() : '';
      if (!targetId) {
        return finalize(false, 'error', 'open_mini_app_result', {
          success: false,
          error_code: 'MISSING_APP_ID',
          message: 'Thiếu trường app_id khi gọi open_mini_app',
        });
      }
      const catalogApp = MINI_APP_CATALOG.find((a) => a.id === targetId);
      const extraData =
        payload.extra_data && typeof payload.extra_data === 'object'
          ? (payload.extra_data as Record<string, unknown>)
          : {};
      const childEntry: SandboxChildAppEntry = {
        appId: targetId,
        appName: catalogApp?.nameVi ?? targetId,
        extraData,
      };
      nextState.childAppStack = [...(nextState.childAppStack ?? []), childEntry];
      nextState.openedChildApp = childEntry;
      return finalize(true, 'ok', 'open_mini_app_result', {
        success: true,
        opened_app_id: targetId,
        stack_depth: nextState.childAppStack.length,
        extra_data: extraData,
      });
    }

    case 'trigger_haptic': {
      const style = typeof payload.style === 'string' ? payload.style : 'impact_medium';
      nextState.lastHaptic = style;
      return finalize(true, 'ok', 'haptic_ack', { success: true, style });
    }

    case 'show_toast': {
      const msg = typeof payload.message === 'string' ? payload.message.trim() : '';
      if (!msg) {
        return finalize(false, 'error', 'show_toast_result', {
          success: false,
          error_code: 'MISSING_MESSAGE',
          message: 'Thiếu trường message khi gọi show_toast',
        });
      }
      if (config.platform === 'ios' || config.fault === 'ios_toast_unsupported') {
        parityAlertNote =
          'Host iOS chưa hỗ trợ show_toast! Mini App cần tự kiểm tra platform hoặc dùng web Toast fallback.';
        return finalize(
          false,
          'warning',
          'show_toast_result',
          {
            success: false,
            error_code: 'UNSUPPORTED_ON_IOS',
            platform: config.platform,
            message: 'Host iOS hiện không xử lý show_toast — chỉ Android có HandleShowToast().',
          },
          'Parity mismatch: UNSUPPORTED_ON_IOS',
        );
      }
      const toastType =
        payload.type === 'error' || payload.type === 'success' ? payload.type : 'info';
      nextState.activeToast = { message: msg, type: toastType, timestamp: Date.now() };
      return finalize(true, 'ok', 'show_toast_result', {
        success: true,
        platform: 'android',
        message: msg,
        type: toastType,
      });
    }

    case 'request_theme': {
      return finalize(true, 'ok', 'theme_response', {
        theme: nextState.theme,
        theme_params:
          nextState.theme === 'dark'
            ? { bg_color: '#0f172a', text_color: '#f8fafc', button_color: '#06b6d4' }
            : { bg_color: '#ffffff', text_color: '#0f172a', button_color: '#0284c7' },
      });
    }

    case 'request_viewport': {
      return finalize(true, 'ok', 'viewport_response', {
        width: 390,
        height: nextState.viewportHeight,
        is_expanded: nextState.isExpanded,
      });
    }

    case 'request_mini_app_token':
    case 'request_module_token': {
      const mod = typeof payload.module === 'string' && payload.module.trim() ? payload.module.trim() : 'vbot';
      const force = Boolean(payload.force);
      if (method === 'request_module_token' && !mod) {
        return finalize(false, 'error', 'module_token_result', {
          success: false,
          error_code: 'INVALID_MODULE',
          message: 'Thiếu tên module',
        });
      }
      if (config.fault === 'token_401_transient_5xx') {
        nextState.tokenRefreshCount += 1;
        parityAlertNote = 'Recover-First (Tầng 1b): lỗi mạng/5xx/429 KHÔNG logout và KHÔNG xóa token.';
        return finalize(false, 'warning', `${method}_result`, {
          success: false,
          module: mod,
          code: 'transient_error',
          error_code: 'TRANSIENT_ERROR',
          session_logout_triggered: false,
          message: 'Lỗi tạm thời (5xx/429) khi làm mới token — giữ nguyên phiên để thử lại.',
        });
      }
      if (config.fault === 'token_401_session_invalidated') {
        nextState.tokenRefreshCount += 1;
        if (nextState.activeCall) {
          nextState.deferredSessionExpiredLogout = true;
          parityAlertNote = 'Recover-First (Tầng 2): đang có cuộc gọi active -> hoãn SESSION_EXPIRED logout đến khi kết thúc cuộc gọi.';
        } else {
          nextState.sessionLogoutTriggered = true;
          parityAlertNote = 'Recover-First (Tầng 2): không có cuộc gọi -> kích hoạt dialog SESSION_EXPIRED đăng nhập lại.';
        }
        return finalize(false, 'error', `${method}_result`, {
          success: false,
          module: mod,
          code: 'session_invalidated',
          error_code: 'SESSION_INVALIDATED',
          session_logout_triggered: nextState.sessionLogoutTriggered,
          deferred_until_call_ends: nextState.deferredSessionExpiredLogout,
          message: 'Phiên đăng nhập đã hết hạn (session_invalidated).',
        });
      }
      if (config.fault === 'token_401_refresh_fail') {
        nextState.tokenRefreshCount += 1;
        const androidLogout = config.platform === 'android';
        if (androidLogout) {
          nextState.sessionLogoutTriggered = true;
        }
        parityAlertNote = androidLogout
          ? 'Android gọi logout VbMaSDK & xoá credentials 1 lần khi 401 refresh fail.'
          : 'iOS báo lỗi 401 token thất bại và đóng phiên module an toàn.';
        return finalize(false, 'error', `${method}_result`, {
          success: false,
          module: mod,
          error_code: 'REFRESH_TOKEN_FAILED',
          session_logout_triggered: androidLogout,
          message: 'Refresh token thất bại (401) — không thể cấp token mới.',
        });
      }
      if (force || config.fault === 'token_401_refresh_ok') {
        nextState.tokenRefreshCount += 1;
        nextState.currentAccessToken = `vbt_${mod}_refreshed_${nextState.tokenRefreshCount}`;
      }
      return finalize(true, 'ok', `${method}_result`, {
        success: true,
        module: mod,
        token: nextState.currentAccessToken,
        refreshed: force || config.fault === 'token_401_refresh_ok',
        refresh_count: nextState.tokenRefreshCount,
      });
    }

    case 'host_fetch': {
      const targetUrl = typeof payload.url === 'string' ? payload.url.trim() : '';
      if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://') && !targetUrl.startsWith('/'))) {
        return finalize(false, 'error', 'host_fetch_result', {
          success: false,
          error_code: 'INVALID_FETCH_URL',
          message: 'URL proxy không hợp lệ',
        });
      }
      const reqHeaders =
        payload.headers && typeof payload.headers === 'object'
          ? { ...(payload.headers as Record<string, unknown>) }
          : {};
      const hadSpoofedAuth = 'Authorization' in reqHeaders || 'authorization' in reqHeaders;
      delete reqHeaders.Authorization;
      delete reqHeaders.authorization;

      if (config.fault === 'token_401_transient_5xx') {
        nextState.tokenRefreshCount += 1;
        return finalize(false, 'warning', 'host_fetch_result', {
          success: false,
          status: 503,
          code: 'transient_error',
          session_logout_triggered: false,
          stripped_js_authorization: hadSpoofedAuth,
          message: 'API refreshToken tạm thời lỗi 503/429 — giữ nguyên phiên.',
        });
      }

      if (config.fault === 'token_401_session_invalidated') {
        if (nextState.activeCall) {
          nextState.deferredSessionExpiredLogout = true;
        } else {
          nextState.sessionLogoutTriggered = true;
        }
        return finalize(false, 'error', 'host_fetch_result', {
          success: false,
          status: 401,
          code: 'session_invalidated',
          session_logout_triggered: nextState.sessionLogoutTriggered,
          deferred_until_call_ends: nextState.deferredSessionExpiredLogout,
          stripped_js_authorization: hadSpoofedAuth,
        });
      }

      if (config.fault === 'token_401_refresh_fail') {
        if (config.platform === 'android') {
          nextState.sessionLogoutTriggered = true;
        }
        return finalize(false, 'error', 'host_fetch_result', {
          success: false,
          status: 401,
          error_code: 'UNAUTHORIZED_LOGOUT',
          session_logout_triggered: nextState.sessionLogoutTriggered,
          stripped_js_authorization: hadSpoofedAuth,
        });
      }

      if (config.fault === 'token_401_refresh_ok') {
        nextState.tokenRefreshCount += 1;
        nextState.currentAccessToken = `vbt_proxy_refreshed_${nextState.tokenRefreshCount}`;
      }

      const reqMethod =
        typeof payload.method === 'string' && payload.method.trim()
          ? payload.method.trim().toUpperCase()
          : 'GET';
      const matchedMock = options?.mockRules?.length
        ? matchHostFetchMockRule(options.mockRules, reqMethod, targetUrl)
        : null;
      if (matchedMock) {
        const evalRes = evaluateHostFetchMockRule(matchedMock);
        return finalize(
          evalRes.ok,
          evalRes.ok ? (hadSpoofedAuth ? 'warning' : 'ok') : 'error',
          'host_fetch_result',
          {
            success: evalRes.ok,
            status: evalRes.status,
            url: targetUrl,
            method: reqMethod,
            matched_mock_rule: matchedMock.name,
            delay_ms: matchedMock.delayMs,
            stripped_js_authorization: hadSpoofedAuth,
            injected_native_bearer: true,
            ...(evalRes.error ? { mock_json_warning: evalRes.error } : {}),
            data: evalRes.data,
          },
          `Mock Rule "${matchedMock.name}" → HTTP ${evalRes.status}`,
        );
      }

      return finalize(
        true,
        hadSpoofedAuth ? 'warning' : 'ok',
        'host_fetch_result',
        {
          success: true,
          status: 200,
          url: targetUrl,
          stripped_js_authorization: hadSpoofedAuth,
          injected_native_bearer: true,
          note: hadSpoofedAuth
            ? 'Native đã gỡ bỏ header Authorization truyền từ JS và tự gắn Bearer token an toàn.'
            : 'Host Native proxy request thành công.',
          data: {
            items: [{ id: 'CUS-1042', name: 'Nguyễn Văn A', phone: '0901234567' }],
            refreshed_on_retry: config.fault === 'token_401_refresh_ok',
          },
        },
        hadSpoofedAuth ? 'Đã chặn & ghi đè Authorization spoofed từ JS' : undefined,
      );
    }

    case 'check_permissions': {
      const modRaw = typeof payload.module === 'string' ? payload.module.trim() : 'KHACH_HANG';
      const modCode = modRaw as PermissionModuleCode;
      const rawActions = Array.isArray(payload.actions)
        ? payload.actions.map((a) => String(a))
        : typeof payload.action === 'string'
          ? [payload.action]
          : ['XEM'];
      if (!modRaw || rawActions.length === 0) {
        return finalize(false, 'error', 'check_permissions_result', {
          success: false,
          error_code: 'INVALID_PERMISSION_QUERY',
          message: 'Cần truyền module và danh sách actions không rỗng.',
        });
      }

      const profile = MINI_APP_PERMISSION_PROFILES[config.appId];
      const grantedMap: Record<string, boolean> = {};
      const details: Array<{ action: string; granted: boolean; reason: string }> = [];

      for (const act of rawActions) {
        if (config.fault === 'hotline_outside_schedule') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'make_call',
          success: false,
          reason: 'OUTSIDE_CALL_SCHEDULE',
          error_code: 'OUTSIDE_CALL_SCHEDULE',
          message: 'Đầu số Hotline đang ngoài khung giờ được phép gọi ra (VbM-816).',
        });
      }

      if (config.fault === 'rbac_denied') {
          grantedMap[act] = false;
          details.push({ action: act, granted: false, reason: 'Mô phỏng Fault rbac_denied' });
          continue;
        }
        if (profile) {
          const evalRes = evaluateActionGrant(profile, modCode, act, config.roleState);
          grantedMap[act] = evalRes.finalGranted;
          const reason = evalRes.finalGranted
            ? evalRes.wildcard
              ? 'Được cấp qua Wildcard manifest'
              : 'Cấp quyền đầy đủ (Manifest ∩ Role)'
            : !evalRes.manifestGranted
              ? 'Chưa khai báo trong manifest.json'
              : 'User Role chưa có quyền này';
          details.push({
            action: act,
            granted: evalRes.finalGranted,
            reason,
          });
        } else {
          const fallbackGranted = config.roleState.isAdmin || Boolean(config.roleState.modules[modCode]);
          grantedMap[act] = fallbackGranted;
          details.push({
            action: act,
            granted: fallbackGranted,
            reason: fallbackGranted ? 'Cấp quyền theo Role' : 'Thiếu quyền module',
          });
        }
      }

      return finalize(true, 'ok', 'check_permissions_result', {
        success: true,
        app_id: config.appId,
        module: modRaw,
        isAdmin: config.fault === 'rbac_denied' ? false : config.roleState.isAdmin,
        granted: grantedMap,
        details,
      });
    }

    case 'get_supported_actions': {
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'get_supported_actions',
        success: true,
        actions: [...BUILTIN_SDK_FILE_ACTIONS, ...Array.from(HOST_ACTION_METHODS)],
      });
    }

    case 'get_session_info': {
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'get_session_info',
        success: true,
        user_id: config.userId,
        project_code: config.projectCode,
        is_admin: config.roleState.isAdmin,
        role_preset: config.rolePreset,
        platform: config.platform,
        active_call: nextState.activeCall,
        autodial: nextState.autodial,
      });
    }

    case 'make_call': {
      const phone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
      const hotline = typeof payload.hotline === 'string' ? payload.hotline.trim() : '';
      const callerName = typeof payload.name === 'string' ? payload.name.trim() : undefined;

      if (!phone) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'make_call',
          success: false,
          error_code: 'INVALID_PHONE',
          message: 'Thiếu số điện thoại (phone) khi gọi make_call.',
        });
      }

      if (config.fault === 'hotline_outside_schedule') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'make_call',
          success: false,
          reason: 'OUTSIDE_CALL_SCHEDULE',
          error_code: 'OUTSIDE_CALL_SCHEDULE',
          message: 'Đầu số Hotline đang ngoài khung giờ được phép gọi ra (VbM-816).',
        });
      }

      if (config.fault === 'rbac_denied') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'make_call',
          success: false,
          error_code: 'PERMISSION_DENIED',
          message: 'Vai trò hiện tại không được phép thực hiện cuộc gọi ra.',
        });
      }

      if (config.platform === 'android' && (!hotline || config.fault === 'android_hotline_picker')) {
        nextState.pendingHotlinePicker = {
          requestId,
          phone,
          name: callerName,
          availableHotlines: [config.defaultHotline, '02873009999', '1900636363'],
        };
        parityAlertNote =
          'Android mở ChooseHotlineCallBottomSheet khi thiếu hotline — nếu user đóng sheet sẽ trả về { success: false, reason: "USER_CANCELLED" }.';
        return finalize(
          true,
          'pending',
          'host_action_pending',
          {
            request_id: requestId,
            action: 'make_call',
            status: 'pending_picker',
            phone,
            message: 'Đang chờ người dùng chọn Hotline trên ChooseHotlineCallBottomSheet Android',
          },
          'Pending user selection on Android BottomSheet',
        );
      }

      const chosenHotline = hotline || config.defaultHotline;
      const callId = `call_${Date.now().toString(36)}`;
      nextState.activeCall = {
        callId,
        phone,
        hotline: chosenHotline,
        name: callerName,
        state: 'ringing',
      };
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'make_call',
        success: true,
        call_id: callId,
        phone,
        hotline: chosenHotline,
        state: 'ringing',
      });
    }

    case 'start_autodial': {
      const autoDialId = Number(payload.autoDialId ?? 0);
      const hotline = typeof payload.hotline === 'string' ? payload.hotline.trim() : '';
      const campaignName =
        typeof payload.campaignName === 'string' && payload.campaignName.trim()
          ? payload.campaignName.trim()
          : `Chiến dịch #${autoDialId || 'N/A'}`;

      if (!Number.isFinite(autoDialId) || autoDialId <= 0 || !hotline) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'start_autodial',
          success: false,
          error_code: 'INVALID_PARAMS',
          message: 'autoDialId phải > 0 và hotline không được để trống.',
        });
      }

      if (config.fault === 'autodial_busy' || state.activeCall) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'start_autodial',
          success: false,
          error_code: 'CALL_BUSY',
          message: 'Host đang bận cuộc gọi active — AutodialManager từ chối start_autodial.',
        });
      }

      nextState.autodial = {
        status: 'running',
        autoDialId,
        campaignName,
        hotline,
        currentPhone: '0901234567',
        dialedCount: 1,
        totalCount: 12,
      };
      nextState.activeCall = {
        callId: `call_ad_${autoDialId}`,
        phone: '0901234567',
        hotline,
        name: campaignName,
        state: 'connected',
      };
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'start_autodial',
        success: true,
        state: 'running',
        autoDialId,
        hotline,
        campaignName,
      });
    }

    case 'pause_autodial': {
      if (state.autodial.status !== 'running') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'pause_autodial',
          success: false,
          error_code: 'INVALID_STATE',
          message: `Không thể pause khi Autodial đang ở trạng thái "${state.autodial.status}".`,
        });
      }
      nextState.autodial.status = 'paused';
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'pause_autodial',
        success: true,
        state: 'paused',
        autoDialId: nextState.autodial.autoDialId,
      });
    }

    case 'resume_autodial': {
      if (state.autodial.status !== 'paused') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'resume_autodial',
          success: false,
          error_code: 'INVALID_STATE',
          message: `Không thể resume khi Autodial đang ở trạng thái "${state.autodial.status}".`,
        });
      }
      nextState.autodial.status = 'running';
      nextState.autodial.dialedCount += 1;
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'resume_autodial',
        success: true,
        state: 'running',
        autoDialId: nextState.autodial.autoDialId,
      });
    }

    case 'stop_autodial': {
      const prevId = state.autodial.autoDialId ?? 151;
      const dialed = state.autodial.dialedCount;
      nextState.autodial.status = 'stopped';
      if (nextState.activeCall?.callId.startsWith('call_ad_')) {
        nextState.activeCall = null;
      }
      emittedPushEvents.push({
        eventName: 'autodial_finished',
        payload: {
          autoDialId: prevId,
          reason: 'stopped_by_user',
          dialed_count: dialed,
        },
      });
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'stop_autodial',
        success: true,
        state: 'stopped',
        autoDialId: prevId,
      });
    }

    case 'get_autodial_state': {
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'get_autodial_state',
        success: true,
        ...nextState.autodial,
        state: nextState.autodial.status,
      });
    }

    case 'monitor_call': {
      const callId = typeof payload.call_id === 'string' ? payload.call_id.trim() : '';
      const mode = Number(payload.mode ?? 0);
      const modeLabels: Record<number, string> = {
        1: 'listen',
        2: 'capture',
        4: 'capture_bot',
        5: 'whisper',
      };
      const modeName = modeLabels[mode];
      if (!callId || !modeName) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'monitor_call',
          success: false,
          error_code: 'INVALID_MONITOR_PARAMS',
          message: 'Cần truyền call_id hợp lệ và mode thuộc {1, 2, 4, 5}.',
        });
      }

      const canMonitor =
        config.fault !== 'rbac_denied' &&
        (config.roleState.isAdmin || Boolean(config.roleState.actions['CUOC_GOI-DANG_DIEN_RA']));
      if (!canMonitor) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'monitor_call',
          success: false,
          error_code: 'PERMISSION_DENIED',
          message: 'Thiếu quyền CUOC_GOI-DANG_DIEN_RA để giám sát cuộc gọi.',
        });
      }

      nextState.monitor = {
        activeCallId: callId,
        mode,
        modeName,
        isCapturing: mode === 2 || mode === 4,
      };
      nextState.activeCall = {
        callId,
        phone: '0909888777',
        hotline: config.defaultHotline,
        name: `Giám sát (${modeName})`,
        state: 'monitoring',
        modeLabel: `${mode} · ${modeName}`,
      };

      emittedPushEvents.push({
        eventName: 'monitor_call_state_changed',
        payload: {
          call_id: callId,
          mode,
          mode_name: modeName,
          state: 'monitoring',
        },
      });

      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'monitor_call',
        success: true,
        call_id: callId,
        mode,
        mode_name: modeName,
      });
    }

    case 'user_contact_get_local': {
      const limit = payload.limit !== undefined ? Number(payload.limit) : 20;
      if (!Number.isFinite(limit) || limit <= 0) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_contact_get_local',
          success: false,
          error_code: 'INVALID_LIMIT',
          message: 'limit phải là số nguyên dương.',
        });
      }
      const perm =
        config.platform === 'ios' && config.fault === 'contacts_limited_ios'
          ? 'limited'
          : nextState.contacts.devicePermission;
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_get_local',
        success: true,
        total: nextState.contacts.localCount,
        permission_status: perm,
        contacts:
          nextState.contacts.localCount === 0
            ? []
            : [
                { id: 'c_01', name: 'Trần Minh Tâm', phone: '0912345678' },
                { id: 'c_02', name: 'Lê Thu Hà', phone: '0987654321' },
              ],
      });
    }

    case 'user_contact_refresh_server': {
      nextState.contacts.localCount += 3;
      nextState.contacts.signatureHash = `sig_${Date.now().toString(36)}`;
      emittedPushEvents.push({
        eventName: 'user_contacts_updated',
        payload: {
          source: 'server_refresh',
          total: nextState.contacts.localCount,
        },
      });
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_refresh_server',
        success: true,
        total: nextState.contacts.localCount,
        signature_hash: nextState.contacts.signatureHash,
      });
    }

    case 'user_contact_import_device': {
      if (config.platform === 'ios' && config.fault === 'contacts_limited_ios') {
        nextState.contacts.devicePermission = 'limited';
        nextState.contacts.localCount += 2;
        parityAlertNote =
          'iOS 18+ trả trạng thái CNAuthorizationStatus.limited: Mini App nên nhắc user mở Cài đặt nếu muốn cấp full danh bạ.';
        return finalize(true, 'warning', 'host_action_result', {
          request_id: requestId,
          action: 'user_contact_import_device',
          success: true,
          imported: 2,
          permission_status: 'limited',
        });
      }
      if (config.platform === 'android') {
        nextState.contacts.hasPromptedReadContacts = true;
      }
      nextState.contacts.devicePermission = 'granted';
      nextState.contacts.localCount += 5;
      emittedPushEvents.push({
        eventName: 'user_contacts_updated',
        payload: { source: 'device_import', total: nextState.contacts.localCount },
      });
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_import_device',
        success: true,
        imported: 5,
        permission_status: 'granted',
        total: nextState.contacts.localCount,
      });
    }

    case 'user_contact_delete_local': {
      const deleteAll = Boolean(payload.delete_all);
      const contactId = typeof payload.contact_id === 'string' ? payload.contact_id.trim() : '';
      if (!deleteAll && !contactId) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_contact_delete_local',
          success: false,
          error_code: 'MISSING_TARGET',
          message: 'Cần truyền contact_id hoặc delete_all: true.',
        });
      }
      nextState.contacts.localCount = deleteAll
        ? 0
        : Math.max(0, nextState.contacts.localCount - 1);
      emittedPushEvents.push({
        eventName: 'user_contacts_updated',
        payload: { source: 'local_delete', total: nextState.contacts.localCount },
      });
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_delete_local',
        success: true,
        remaining: nextState.contacts.localCount,
      });
    }

    case 'user_contact_open_settings': {
      nextState.lastOpenedUrl =
        config.platform === 'ios' ? 'app-settings:' : 'package:com.vpmedia.vbot';
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_open_settings',
        success: true,
        opened_os_settings: true,
      });
    }

    case 'user_contact_get_config': {
      const cfg = nextState.contactConfig ?? { showMembersInContacts: true, updatedAt: Date.now() };
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_contact_get_config',
        ok: true,
        success: true,
        showMembersInContacts: cfg.showMembersInContacts,
        projectCode: config.projectCode,
        updatedAt: cfg.updatedAt,
      });
    }

    case 'user_state_get_socket_status': {
      const connected = config.fault === 'socket_disconnected' ? false : nextState.socketConnected;
      nextState.socketConnected = connected;
      return finalize(true, connected ? 'ok' : 'warning', 'host_action_result', {
        request_id: requestId,
        action: 'user_state_get_socket_status',
        ok: true,
        connected,
        bridgeVersion: 1,
        projectCode: config.projectCode,
        isPureSip: !config.projectCode.trim(),
      });
    }

    case 'user_state_socket_send': {
      const wsMethod = typeof payload.method === 'string' ? payload.method.trim() : '';
      const rawPayload = typeof payload.raw_payload === 'string' ? payload.raw_payload : '';
      if (wsMethod !== 'vbot.state') {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_socket_send',
          ok: false,
          error_code: 'METHOD_NOT_ALLOWED',
          message: 'Chỉ chấp nhận method = "vbot.state".',
        });
      }
      if (!rawPayload.trim()) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_socket_send',
          ok: false,
          error_code: 'EMPTY_PAYLOAD',
          message: 'raw_payload không được để trống.',
        });
      }
      const byteSize = new TextEncoder().encode(rawPayload).length;
      if (byteSize > 8192) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_socket_send',
          ok: false,
          error_code: 'PAYLOAD_TOO_LARGE',
          message: `raw_payload vượt quá 8KB (${byteSize} bytes).`,
        });
      }
      if (config.fault === 'socket_disconnected' || !nextState.socketConnected) {
        nextState.socketConnected = false;
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_socket_send',
          ok: false,
          error_code: 'SOCKET_DISCONNECTED',
          message: 'WebSocket đang ngắt kết nối (hoặc zombie socket nền).',
        });
      }
      if (nextState.userStatus.pendingCount >= 16) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_socket_send',
          ok: false,
          error_code: 'PENDING_LIMIT_EXCEEDED',
          message: 'Đã đạt giới hạn 16 yêu cầu đang chờ ACK (FIFO cap).',
        });
      }
      nextState.userStatus.lastRawSent = rawPayload;
      emittedPushEvents.push({
        eventName: 'user_state_socket_event',
        payload: { raw: JSON.stringify({ event: 'UPDATE_STATE', ack: true, rawEcho: rawPayload }) },
      });
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_state_socket_send',
        ok: true,
        queued: false,
      });
    }

    case 'user_state_sync_display': {
      const stateCode = Number(payload.state);
      if (!Number.isInteger(stateCode) || stateCode < 1 || stateCode > 6) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'user_state_sync_display',
          ok: false,
          error_code: 'INVALID_STATE_RANGE',
          message: 'state phải là số nguyên trong khoảng 1..6.',
        });
      }
      const label = typeof payload.label === 'string' && payload.label.trim() ? payload.label.trim() : `State ${stateCode}`;
      const color = typeof payload.color === 'string' && payload.color.trim() ? payload.color.trim() : nextState.userStatus.color;
      const iconKey = typeof payload.iconKey === 'string' && payload.iconKey.trim() ? payload.iconKey.trim() : nextState.userStatus.iconKey;
      const resumeAt = typeof payload.resumeAt === 'number' && payload.resumeAt > 0 ? payload.resumeAt : null;
      const devices = Array.isArray(payload.devices) ? payload.devices.map((d) => String(d)) : nextState.userStatus.devices;
      nextState.userStatus = {
        ...nextState.userStatus,
        state: stateCode,
        label,
        color,
        iconKey,
        resumeAt,
        devices,
      };
      const capsulePreview = formatIdempotentCapsuleText(label, stateCode, resumeAt);
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'user_state_sync_display',
        ok: true,
        capsulePreview,
        devices,
      });
    }

    case 'customer_created': {
      const customerId = Number(payload.customerId ?? payload.id ?? 0);
      const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
      const phone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
      if (!customerId || customerId <= 0 || !fullName) {
        return finalize(false, 'error', 'host_action_result', {
          request_id: requestId,
          action: 'customer_created',
          ok: false,
          error_code: 'INVALID_CUSTOMER',
          message: 'Thiếu customerId (>0) hoặc fullName.',
        });
      }
      nextState.createdCustomers = [
        ...nextState.createdCustomers,
        { customerId, fullName, phone },
      ];
      if (nextState.activeCall) {
        nextState.activeCall.name = fullName;
      }
      const effectiveScope = config.callProjectCode?.trim() || config.projectCode;
      return finalize(true, 'ok', 'host_action_result', {
        request_id: requestId,
        action: 'customer_created',
        ok: true,
        customerId,
        fullName,
        phone,
        projectCode: effectiveScope,
      });
    }

    case 'choose_file': {
      const accepts = Array.isArray(payload.accept) ? payload.accept.map(String) : ['application/pdf'];
      const firstMime = accepts[0] ?? 'application/pdf';
      const isAudio = firstMime.includes('audio');
      const fileName = isAudio ? 'greeting.m4a' : firstMime.includes('image') ? 'receipt.png' : 'contract.pdf';
      const normalizedMime =
        config.platform === 'android' && isAudio ? 'audio/mp4' : firstMime;
      const transferId = `tr_${Date.now().toString(36)}`;
      const item: SandboxFileTransferItem = {
        transferId,
        kind: 'upload',
        fileName,
        mimeType: normalizedMime,
        sizeBytes: 245760,
        status: 'picked',
      };
      nextState.fileTransfers = [...nextState.fileTransfers, item];
      if (config.platform === 'android' && isAudio) {
        parityAlertNote = 'Android VbMaSDK 1.5.0 tự chuẩn hóa MIME alias (.m4a/.wav/.ogg) cho trình chọn file OEM.';
      }
      return finalize(true, 'ok', 'file_chooser_result', {
        request_id: requestId,
        ok: true,
        files: [{ transferId, name: fileName, mimeType: normalizedMime, sizeBytes: item.sizeBytes }],
      });
    }

    case 'upload_file': {
      const url = typeof payload.url === 'string' ? payload.url.trim() : '';
      if (!url) {
        return finalize(false, 'error', 'file_transfer_result', {
          request_id: requestId,
          ok: false,
          error_code: 'MISSING_URL',
          message: 'Thiếu url khi gọi upload_file.',
        });
      }
      const transferId = typeof payload.transferId === 'string' && payload.transferId.trim()
        ? payload.transferId.trim()
        : `tr_up_${Date.now().toString(36)}`;
      const existing = nextState.fileTransfers.find((t) => t.transferId === transferId);
      if (existing) {
        existing.status = 'completed';
      } else {
        nextState.fileTransfers.push({
          transferId,
          kind: 'upload',
          fileName: typeof payload.fileName === 'string' ? payload.fileName : 'upload.bin',
          mimeType: 'application/octet-stream',
          sizeBytes: 102400,
          status: 'completed',
        });
      }
      return finalize(true, 'ok', 'file_transfer_result', {
        request_id: requestId,
        ok: true,
        transferId,
        status: 'completed',
      });
    }

    case 'download_file': {
      const url = typeof payload.url === 'string' ? payload.url.trim() : '';
      if (!url) {
        return finalize(false, 'error', 'file_transfer_result', {
          request_id: requestId,
          ok: false,
          error_code: 'MISSING_URL',
          message: 'Thiếu url khi gọi download_file.',
        });
      }
      const transferId = `tr_dl_${Date.now().toString(36)}`;
      const fileName = typeof payload.fileName === 'string' && payload.fileName.trim() ? payload.fileName.trim() : 'document.pdf';
      nextState.fileTransfers.push({
        transferId,
        kind: 'download',
        fileName,
        mimeType: 'application/pdf',
        sizeBytes: 512000,
        status: 'completed',
      });
      return finalize(true, 'ok', 'file_transfer_result', {
        request_id: requestId,
        ok: true,
        transferId,
        fileName,
        localPath: `/sandbox/downloads/${fileName}`,
      });
    }

    case 'open_downloaded_file': {
      const transferId = typeof payload.transferId === 'string' ? payload.transferId.trim() : '';
      if (!transferId) {
        return finalize(false, 'error', 'file_transfer_result', {
          request_id: requestId,
          ok: false,
          error_code: 'MISSING_TRANSFER_ID',
          message: 'Thiếu transferId.',
        });
      }
      return finalize(true, 'ok', 'file_transfer_result', {
        request_id: requestId,
        ok: true,
        transferId,
        opened: true,
      });
    }

    case 'share_downloaded_file': {
      const transferId = typeof payload.transferId === 'string' ? payload.transferId.trim() : '';
      if (!transferId) {
        return finalize(false, 'error', 'file_transfer_result', {
          request_id: requestId,
          ok: false,
          error_code: 'MISSING_TRANSFER_ID',
          message: 'Thiếu transferId.',
        });
      }
      return finalize(true, 'ok', 'file_transfer_result', {
        request_id: requestId,
        ok: true,
        transferId,
        shared: true,
      });
    }

    case 'cancel_file_transfer': {
      const transferId = typeof payload.transferId === 'string' ? payload.transferId.trim() : '';
      if (!transferId) {
        return finalize(false, 'error', 'file_transfer_result', {
          request_id: requestId,
          ok: false,
          error_code: 'MISSING_TRANSFER_ID',
          message: 'Thiếu transferId.',
        });
      }
      const existing = nextState.fileTransfers.find((t) => t.transferId === transferId);
      if (existing) existing.status = 'cancelled';
      return finalize(true, 'ok', 'file_transfer_result', {
        request_id: requestId,
        ok: true,
        transferId,
        cancelled: true,
      });
    }

    default: {
      return finalize(false, 'error', `${method}_result`, {
        request_id: requestId,
        success: false,
        error_code: 'UNSUPPORTED_ACTION',
        message: `Lệnh "${method}" không tồn tại hoặc chưa được hỗ trợ trong Sandbox.`,
      });
    }
  }
}

export function resolveHotlinePicker(
  _config: SandboxHostConfig,
  state: SandboxHostState,
  selectedHotline: string | null,
): SandboxCommandResult {
  const nextState = cloneState(state);
  const picker = nextState.pendingHotlinePicker;
  nextState.pendingHotlinePicker = null;
  const requestId = picker?.requestId ?? `req-${Date.now().toString(36)}`;
  const phone = picker?.phone ?? '0901234567';
  const traces = buildTraces('make_call');

  if (selectedHotline === null) {
    const errPayload = {
      request_id: requestId,
      action: 'make_call',
      success: false,
      reason: 'USER_CANCELLED',
      message: 'Người dùng huỷ chọn hotline trên ChooseHotlineCallBottomSheet Android.',
    };
    return {
      ok: false,
      status: 'error',
      method: 'make_call',
      requestId,
      responseEvent: 'host_action_result',
      responsePayload: errPayload,
      nextState,
      emittedPushEvents: [],
      parityAlertNote: 'Android trả { success: false, reason: "USER_CANCELLED" } khi đóng BottomSheet.',
      wireFrames: [
        {
          id: nextWireId('rx'),
          timestamp: nowTimeStr(),
          direction: 'host_to_miniapp',
          channel: 'VbMA.receive("host_action_result", payload)',
          methodOrEvent: 'host_action_result',
          status: 'error',
          payload: errPayload,
        },
      ],
      nativeIosTrace: traces.ios,
      nativeAndroidTrace: traces.android,
    };
  }

  const callId = `call_${Date.now().toString(36)}`;
  nextState.activeCall = {
    callId,
    phone,
    hotline: selectedHotline,
    name: picker?.name,
    state: 'ringing',
  };
  const okPayload = {
    request_id: requestId,
    action: 'make_call',
    success: true,
    call_id: callId,
    phone,
    hotline: selectedHotline,
    state: 'ringing',
  };
  return {
    ok: true,
    status: 'ok',
    method: 'make_call',
    requestId,
    responseEvent: 'host_action_result',
    responsePayload: okPayload,
    nextState,
    emittedPushEvents: [],
    wireFrames: [
      {
        id: nextWireId('rx'),
        timestamp: nowTimeStr(),
        direction: 'host_to_miniapp',
        channel: 'VbMA.receive("host_action_result", payload)',
        methodOrEvent: 'host_action_result',
        status: 'ok',
        payload: okPayload,
      },
    ],
    nativeIosTrace: traces.ios,
    nativeAndroidTrace: traces.android,
  };
}

export function buildHostPushEvent(
  eventName: string,
  customPayload: Record<string, unknown>,
  _config: SandboxHostConfig,
  state: SandboxHostState,
): {
  nextState: SandboxHostState;
  eventName: string;
  payload: Record<string, unknown>;
  wireFrames: SandboxWireLogEntry[];
  parityAlertNote?: string;
} {
  const nextState = cloneState(state);
  let payload: Record<string, unknown> = { ...customPayload };

  if (eventName === 'theme_changed') {
    const nextTheme =
      payload.theme === 'light' || payload.theme === 'dark'
        ? payload.theme
        : nextState.theme === 'dark'
          ? 'light'
          : 'dark';
    nextState.theme = nextTheme;
    payload = {
      theme: nextTheme,
      theme_params:
        nextTheme === 'dark'
          ? { bg_color: '#0f172a', text_color: '#f8fafc', button_color: '#06b6d4' }
          : { bg_color: '#ffffff', text_color: '#0f172a', button_color: '#0284c7' },
    };
  } else if (eventName === 'autodial_finished') {
    nextState.autodial.status = 'stopped';
    if (nextState.activeCall?.callId.startsWith('call_ad_')) {
      nextState.activeCall = null;
    }
  } else if (eventName === 'contact_config_updated') {
    const show =
      typeof payload.showMembersInContacts === 'boolean'
        ? payload.showMembersInContacts
        : !nextState.contactConfig.showMembersInContacts;
    const updatedAt = Date.now();
    nextState.contactConfig = { showMembersInContacts: show, updatedAt };
    payload = { showMembersInContacts: show, projectCode: _config.projectCode, updatedAt };
  } else if (eventName === 'socket_connection_changed') {
    const connected =
      typeof payload.connected === 'boolean' ? payload.connected : !nextState.socketConnected;
    nextState.socketConnected = connected;
    payload = { connected };
  } else if (eventName === 'user_state_socket_event') {
    payload =
      typeof payload.raw === 'string'
        ? payload
        : { raw: JSON.stringify({ event: 'UPDATE_STATE', data: { state: 2 } }) };
  }

  nextState.lastPushEvent = {
    eventName,
    payload,
    timestamp: Date.now(),
  };

  return {
    nextState,
    eventName,
    payload,
    wireFrames: [
      {
        id: nextWireId('push'),
        timestamp: nowTimeStr(),
        direction: 'host_to_miniapp',
        channel: `VbMA.receive("${eventName}", payload)`,
        methodOrEvent: eventName,
        status: 'ok',
        payload,
        note: 'Host chủ động đẩy sự kiện xuống WebView',
      },
    ],
  };
}

export function popChildAppFromStack(
  state: SandboxHostState,
  resultData: Record<string, unknown> = { status: 'closed' },
): {
  nextState: SandboxHostState;
  closedApp: SandboxChildAppEntry | null;
  emittedEvent: { eventName: 'mini_app_closed'; payload: Record<string, unknown> } | null;
  wireFrames: SandboxWireLogEntry[];
} {
  const nextState = cloneState(state);
  const stack = [...(nextState.childAppStack ?? [])];
  if (stack.length === 0 && nextState.openedChildApp) {
    stack.push(nextState.openedChildApp);
  }
  const closedApp = stack.pop() ?? null;
  nextState.childAppStack = stack;
  nextState.openedChildApp = stack[stack.length - 1] ?? null;

  if (!closedApp) {
    return { nextState, closedApp: null, emittedEvent: null, wireFrames: [] };
  }

  const eventPayload = {
    app_id: closedApp.appId,
    data: resultData,
  };
  nextState.lastPushEvent = {
    eventName: 'mini_app_closed',
    payload: eventPayload,
    timestamp: Date.now(),
  };

  return {
    nextState,
    closedApp,
    emittedEvent: { eventName: 'mini_app_closed', payload: eventPayload },
    wireFrames: [
      {
        id: nextWireId('push'),
        timestamp: nowTimeStr(),
        direction: 'host_to_miniapp',
        channel: 'VbMA.receive("mini_app_closed", payload)',
        methodOrEvent: 'mini_app_closed',
        status: 'ok',
        payload: eventPayload,
        note: `Đóng Mini App con ${closedApp.appId} khỏi stack (còn ${stack.length} lớp)`,
      },
    ],
  };
}

export function triggerNativeBackButton(
  config: SandboxHostConfig,
  state: SandboxHostState,
) {
  return buildHostPushEvent('back_button_pressed', {}, config, state);
}
