// src/core/sdkDiagramBuilder.ts
import type { SdkCapabilityDomain, SdkPackage } from '../data/sdkSchema';

export type SdkDiagramTone =
  | 'host'
  | 'sdk'
  | 'patch'
  | 'engine'
  | 'os'
  | 'backend'
  | 'miniapp';

export interface SdkDiagramNode {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  tone: SdkDiagramTone;
  domainFilter?: SdkCapabilityDomain;
  items?: string[];
}

export interface SdkDiagramScenario {
  id: string;
  label: string;
  summary: string;
  activeNodeIds: string[];
  steps: string[];
}

export interface SdkArchitectureDiagramModel {
  title: string;
  subtitle: string;
  leftTitle: string;
  centerTitle: string;
  rightTitle: string;
  leftNodes: SdkDiagramNode[];
  centerLayers: SdkDiagramNode[];
  rightNodes: SdkDiagramNode[];
  leftToCenterLabel: string;
  centerToLeftLabel: string;
  centerToRightLabel: string;
  rightToCenterLabel: string;
  scenarios: SdkDiagramScenario[];
  versionCompareNote?: {
    baseTitle: string;
    baseChain: string[];
    targetTitle: string;
    targetChain: string[];
    goalNote: string;
  };
}

function buildCallIosHostDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  return {
    title: 'Sơ đồ tổng quan: TelephoneSDK (VBot-iOS) đứng ở đâu?',
    subtitle:
      'SDK nằm giữa App VBot-iOS (và các Mini App) với Hệ điều hành iPhone (CallKit/PushKit/Loa) & Tổng đài VBot. Bấm vào lớp giữa để lọc nhanh chức năng tương ứng.',
    leftTitle: 'Phía gọi vào (App & Mini App)',
    centerTitle: `Bên trong ${sdk.name}`,
    rightTitle: 'Hệ điều hành & Tổng đài',
    leftToCenterLabel: 'App gọi hàm SDK',
    centerToLeftLabel: 'Báo sự kiện (Delegate)',
    centerToRightLabel: 'CallKit / SIP / RTP',
    rightToCenterLabel: 'Push / Tín hiệu SIP',
    leftNodes: [
      {
        id: 'app-vbot-ios',
        title: 'App VBot-iOS (Host)',
        subtitle: 'Màn hình Gọi đi, Nhận cuộc gọi, Đổi loa/Mute/DTMF',
        badge: 'Host App',
        tone: 'host',
        items: ['startOutgoingCall()', 'startIncomingCall()', 'endCall()'],
      },
      {
        id: 'miniapp-monitoring',
        title: 'Mini App Giám sát (1#) / Autodial',
        subtitle: 'Bấm gọi từ web hoặc nghe giám sát không mở mic',
        badge: 'VbMaSDK',
        tone: 'miniapp',
        items: ['makeCall()', 'monitor_call (1#)', 'PiP & CALL_BUSY guard'],
      },
    ],
    centerLayers: [
      {
        id: 'layer-wrapper-swizzle',
        title: 'Lớp 1: TelephoneSDK.swift (Wrapper + 13 Swizzles)',
        subtitle: 'Giữ tên hàm cũ 0.0.1, miễn quyền Mic đầu số 1#, vá thread DTMF & ngắt máy',
        badge: 'Đang vá tạm',
        tone: 'patch',
        domainFilter: 'monitoring_transfer',
        items: ['VBotMonitoringPermissionUtils (1#)', 'VBotSIPRuntimePatcher (13 patches)'],
      },
      {
        id: 'layer-vbotphonesdk',
        title: 'Lớp 2: VBotPhoneSDK 1.1.11 (Public Core)',
        subtitle: 'Quản lý CallKit, đăng nhập token, 44 mã lỗi SIP, externalCallId & endedBy',
        badge: 'v1.1.11',
        tone: 'sdk',
        domainFilter: 'call_core',
        items: ['connect(token:)', '44 mã VBotEndCallReason', 'endedBy & externalCallId'],
      },
      {
        id: 'layer-voicelib-pjsip',
        title: 'Lớp 3: VoiceLib / PJSIP Engine',
        subtitle: 'Xử lý gói SIP INVITE/BYE, âm thanh RTP, loa ngoài/Bluetooth & MOS',
        badge: 'Lõi thoại',
        tone: 'engine',
        domainFilter: 'audio_device',
        items: ['SIP & RTP Media', 'AVAudioSession (.playback / .playAndRecord)'],
      },
    ],
    rightNodes: [
      {
        id: 'ios-os-services',
        title: 'Hệ điều hành iOS',
        subtitle: 'Đánh thức app khi tắt màn hình, hiện UI CallKit & điều phối âm thanh',
        badge: 'Apple iOS',
        tone: 'os',
        items: ['PushKit VoIP', 'CallKit (CXProvider)', 'AVAudioSession & Bluetooth'],
      },
      {
        id: 'vbot-sip-server',
        title: 'Tổng đài VBot (SIP & Socket)',
        subtitle: 'Định tuyến cuộc gọi đi/đến, trả 44 mã SIP & đồng bộ trạng thái Online',
        badge: 'Backend',
        tone: 'backend',
        items: ['SIP Server / WSS', 'Event Push & UserState'],
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Bức tranh tổng thể',
        summary: 'Toàn bộ đường đi từ App VBot-iOS / Mini App qua 3 lớp của TelephoneSDK ra iPhone và Tổng đài.',
        activeNodeIds: [
          'app-vbot-ios',
          'miniapp-monitoring',
          'layer-wrapper-swizzle',
          'layer-vbotphonesdk',
          'layer-voicelib-pjsip',
          'ios-os-services',
          'vbot-sip-server',
        ],
        steps: [
          'App / Mini App gọi vào Wrapper TelephoneSDK',
          'Wrapper chuyển tiếp + áp 13 bản vá xuống VBotPhoneSDK 1.1.11',
          'Lõi VoiceLib / PJSIP giao tiếp trực tiếp với CallKit iOS & Tổng đài VBot',
          'Sự kiện trạng thái & kết thúc trả ngược về App qua TelephoneDelegate',
        ],
      },
      {
        id: 'incoming',
        label: 'Cuộc gọi đến (PushKit)',
        summary: 'Khi có người gọi tới dù app đang tắt: PushKit đánh thức -> Reset cờ 1# -> Hiện CallKit iPhone.',
        activeNodeIds: [
          'vbot-sip-server',
          'ios-os-services',
          'layer-wrapper-swizzle',
          'layer-vbotphonesdk',
          'app-vbot-ios',
        ],
        steps: [
          'Tổng đài gửi PushKit VoIP về iPhone',
          'App đẩy payload vào Wrapper -> Reset cờ bypass mic (chống dính từ 1#)',
          'VBotPhoneSDK dựng màn hình nhận cuộc gọi chuẩn CallKit',
          'Khi bấm Nghe -> Audio bật & Delegate báo callAccepted về App',
        ],
      },
      {
        id: 'listen-1hash',
        label: 'Giám sát 1# (Không bật Mic)',
        summary: 'Quản lý nghe cuộc gọi 1# từ Mini App không cần quyền Micro, ép loa ngoài chế độ chỉ nghe.',
        activeNodeIds: [
          'miniapp-monitoring',
          'layer-wrapper-swizzle',
          'layer-voicelib-pjsip',
          'ios-os-services',
          'vbot-sip-server',
        ],
        steps: [
          'Mini App gửi lệnh gọi đầu số prefix 1#',
          'Wrapper phát hiện 1# -> Chặn popup xin quyền Micro & khóa Mute',
          'Ép AVAudioSession sang .playback + Loa ngoài, gọi SIP tới tổng đài',
          'Nghe âm thanh 1 chiều ổn định trên PiP mà không phát tiếng nền',
        ],
      },
    ],
    versionCompareNote: {
      baseTitle: 'Bản 0.0.1 (Ổn định cũ)',
      baseChain: [
        'App gọi thẳng TelephoneSDK + VBotPJSIP',
        'Không cần ObjC Swizzle',
        'Có CallQuality MOS & SIP Log',
        'Thiếu 44 mã SIP & đầu số 1#',
      ],
      targetTitle: 'Bản 1.1.11 (Hiện tại)',
      targetChain: [
        'App → 13 ObjC Swizzles → VBotPhoneSDK + VoiceLib',
        'Đủ 44 mã SIP, externalCallId, endedBy & 1#',
        'Mất callQualityReport / sendSIPLog',
        'Rủi ro vỡ nếu nâng SDK Public tiếp',
      ],
      goalNote:
        'Mục tiêu gộp: Giữ nhân CallKit/PJSIP & Telemetry (0.0.1) + Đủ 44 mã SIP, token auth, 1# native (1.1.11) → Xóa hoàn toàn 13 swizzles.',
    },
  };
}

function buildCallAndroidPrivateDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  return {
    title: 'Sơ đồ tổng quan: VBotPhoneSDK Android đứng ở đâu?',
    subtitle:
      'SDK bọc lõi C++ PJSUA2 (hỗ trợ 16KB Android 15+) kết nối App VBot-Android / Mini App với Telecom Android, FCM & Tổng đài VBot.',
    leftTitle: 'Phía gọi vào (Android App)',
    centerTitle: `Bên trong ${sdk.name}`,
    rightTitle: 'Android OS & Tổng đài',
    leftToCenterLabel: 'Kotlin gọi VBotPhone',
    centerToLeftLabel: 'Listener & LiveData',
    centerToRightLabel: 'SIP / RTP / Telecom',
    rightToCenterLabel: 'FCM Push / SIP / Trace',
    leftNodes: [
      {
        id: 'app-vbot-and',
        title: 'App VBot-Android & TelecomService',
        subtitle: 'Quản lý CallActivity, CallStyle Notification, Audio & Logout',
        badge: 'Host App',
        tone: 'host',
        items: ['startOutgoingCall()', 'answerCall() / hangup()', 'MiniAppHelper'],
      },
      {
        id: 'miniapp-and-call',
        title: 'Mini App gọi / Nghe 1#',
        subtitle: 'Gọi ra hoặc nghe giám sát không đòi quyền RECORD_AUDIO',
        badge: 'VbMaSDK',
        tone: 'miniapp',
        items: ['makeCall()', 'monitor_call (1#)', 'Null Audio Capture Device'],
      },
    ],
    centerLayers: [
      {
        id: 'and-layer-gate',
        title: 'Lớp 1: Readiness Gate & Pending Decline 5s',
        subtitle: 'Chặn race push FCM tới trước SIP INVITE; giữ lệnh từ chối sớm 5s',
        badge: 'Ổn định cao',
        tone: 'sdk',
        domainFilter: 'call_core',
        items: ['trySendIncomingReady()', 'pendingDeclineCalls (5s)'],
      },
      {
        id: 'and-layer-socket',
        title: 'Lớp 2: WebSocket Backoff, 1# & Teardown Đa lớp',
        subtitle: 'Chống Retry Storm, xử lý LOGIN_OTHER_DEVICE & ngắt máy chống ANR',
        badge: 'Bảo vệ',
        tone: 'patch',
        domainFilter: 'signaling_network',
        items: ['WS Exponential Backoff', 'Multi-layer PJSIP Teardown'],
      },
      {
        id: 'and-layer-pjsua2',
        title: 'Lớp 3: Native libpjsua2 (16KB) & PJ Thread Guard',
        subtitle: 'Thư viện C++ tương thích Android 15+ với tự đăng ký Thread chống SIGABRT',
        badge: 'C++ Core',
        tone: 'engine',
        domainFilter: 'auth_session',
        items: ['16KB ELF Alignment', 'libPjThreadRegister()'],
      },
    ],
    rightNodes: [
      {
        id: 'android-os',
        title: 'Hệ điều hành Android (14 / Xiaomi / Telecom)',
        subtitle: 'FCM Push đánh thức, CallStyle Notification, Full-Screen Intent & AudioManager',
        badge: 'Android OS',
        tone: 'os',
        items: ['FCM High Priority', 'CallStyle / FSI Notification', 'AudioManager & Bluetooth'],
      },
      {
        id: 'vbot-and-server',
        title: 'Tổng đài VBot & SigNoz Telemetry',
        subtitle: 'Xử lý SIP INVITE/BYE, tính MOS và nhận OpenTelemetry trace debug rớt mạng',
        badge: 'Backend',
        tone: 'backend',
        items: ['SIP / WebSocket', 'OpenTelemetry SigNoz'],
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Bức tranh tổng thể',
        summary: 'Luồng điều phối từ Kotlin UI qua Readiness Gate, PJSIP C++ 16KB ra FCM/Telecom và Tổng đài.',
        activeNodeIds: [
          'app-vbot-and',
          'miniapp-and-call',
          'and-layer-gate',
          'and-layer-socket',
          'and-layer-pjsua2',
          'android-os',
          'vbot-and-server',
        ],
        steps: [
          'App / Mini App gọi lệnh sang VBotPhone (Kotlin)',
          'Readiness Gate & Thread Guard bảo vệ trạng thái trước khi xuống C++',
          'libpjsua2 16KB kết nối SIP/RTP ra Tổng đài & Telecom Android',
          'Socket Backoff & OTel Telemetry báo kết quả và log trace về app/SigNoz',
        ],
      },
      {
        id: 'fcm-early',
        label: 'FCM đến sớm / Từ chối sớm 5s',
        summary: 'Chống mất cuộc gọi đến khi FCM tới trước SIP INVITE, hoặc user bấm Từ chối ngay lập tức.',
        activeNodeIds: [
          'vbot-and-server',
          'android-os',
          'and-layer-gate',
          'and-layer-pjsua2',
          'app-vbot-and',
        ],
        steps: [
          'FCM báo push incoming -> Android hiện Notification CallStyle',
          'Readiness Gate đợi cả PJSIP Account registered mới cho bắt tay',
          'Nếu user bấm Từ chối trước khi INVITE tới -> Lưu vào Pending Decline 5s',
          'Gói SIP INVITE vừa tới là SDK tự động gửi 486/603 từ chối ngay',
        ],
      },
    ],
  };
}

function buildPublicCallDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  const isIos = sdk.platform === 'ios';
  return {
    title: `Sơ đồ tổng quan: ${sdk.name} dùng cho App Đối tác ra sao?`,
    subtitle:
      'Đây là bản SDK Public đóng gói sẵn để khách hàng/đối tác tích hợp tính năng gọi VBot vào ứng dụng của riêng họ bằng Access Token.',
    leftTitle: 'App của Khách hàng / Đối tác',
    centerTitle: sdk.name,
    rightTitle: `${isIos ? 'Apple iOS' : 'Android OS'} & Tổng đài VBot`,
    leftToCenterLabel: 'Gọi API Public',
    centerToLeftLabel: isIos ? 'VBotPhoneDelegate' : 'VBotCallListener',
    centerToRightLabel: 'Token Auth + SIP/RTP',
    rightToCenterLabel: 'Push & Trạng thái SIP',
    leftNodes: [
      {
        id: 'partner-app',
        title: `Ứng dụng ${isIos ? 'iOS' : 'Android'} Đối tác`,
        subtitle: 'Chỉ cần truyền Token của user và giao diện gọi của đối tác',
        badge: 'Client App',
        tone: 'host',
        items: [
          isIos ? 'connect(token:pushkitToken:)' : 'VBotClient.Builder(context)',
          'startOutgoingCall(..., externalCallId)',
        ],
      },
    ],
    centerLayers: [
      {
        id: 'pub-api-layer',
        title: isIos ? 'Public Swift/ObjC API (VBotPhone)' : 'Public Shaded AAR (VBotClient)',
        subtitle: 'Cô lập namespace, kết nối bằng Token & lấy danh sách Hotline',
        badge: 'Public API',
        tone: 'sdk',
        domainFilter: 'auth_session',
        items: ['Token Auth', 'Get Hotlines', 'Cô lập thư viện ngoài'],
      },
      {
        id: 'pub-core-layer',
        title: isIos ? 'CallKit + 44 mã VBotEndCallReason' : 'Teardown đa lớp + Auto-Terminate 404/481',
        subtitle: 'Chuẩn hóa nguyên nhân kết thúc cuộc gọi và dọn phiên tránh ANR/treo',
        badge: `v${sdk.currentVersion}`,
        tone: 'engine',
        domainFilter: 'call_core',
        items: ['External Call ID', 'Reason codes', 'Clean Teardown'],
      },
    ],
    rightNodes: [
      {
        id: 'pub-os',
        title: isIos ? 'iOS CallKit & PushKit' : 'Android Permissions & Telecom',
        subtitle: 'Quản lý màn hình gọi hệ thống và quyền micro',
        badge: 'OS',
        tone: 'os',
      },
      {
        id: 'pub-vbot-srv',
        title: 'Tổng đài VBot Cloud',
        subtitle: 'Xác thực Token & định tuyến cuộc gọi qua SIP/WebRTC',
        badge: 'VBot Cloud',
        tone: 'backend',
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Luồng tích hợp Public',
        summary: 'App đối tác xác thực bằng Token, khởi tạo cuộc gọi và nhận lại mã kết thúc chuẩn hóa.',
        activeNodeIds: ['partner-app', 'pub-api-layer', 'pub-core-layer', 'pub-os', 'pub-vbot-srv'],
        steps: [
          'App đối tác xin Token từ backend và nạp vào SDK Public',
          'Gọi hàm Start Call (có thể gắn externalCallId để đối chiếu CRM)',
          'SDK tự làm việc với OS & Tổng đài VBot Cloud để nối máy',
          'Kết thúc cuộc gọi, SDK trả nguyên nhân SIP rõ ràng về cho App đối tác',
        ],
      },
    ],
  };
}

function buildMiniAppWebDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  return {
    title: 'Sơ đồ tổng quan: @vbotma/sdk giúp Web Mini App nói chuyện với App VBot thế nào?',
    subtitle:
      'Mini App thực chất là trang web chạy bên trong App mẹ VBot (iOS/Android). SDK này là "cầu nối" giúp code Web gọi được tính năng điện thoại của App mẹ.',
    leftTitle: 'Trang Web Mini App (React / Vue)',
    centerTitle: sdk.name,
    rightTitle: 'App Mẹ VBot (iOS / Android)',
    leftToCenterLabel: 'Gọi hàm JS (async)',
    centerToLeftLabel: 'Trả Promise kết quả',
    centerToRightLabel: 'VbMABridge.post()',
    rightToCenterLabel: 'VbMA.receive(reqId)',
    leftNodes: [
      {
        id: 'ma-web-ui',
        title: 'Giao diện Mini App (Autodial, Tổng đài, Lịch...)',
        subtitle: 'Chạy trong WebView; không thể tự gọi CallKit hay tự xin JWT VBot',
        badge: 'Web App',
        tone: 'miniapp',
        items: ['Nút Bấm gọi', 'Check quyền nhân viên', 'Gọi API backend Mini App'],
      },
    ],
    centerLayers: [
      {
        id: 'ma-web-protocol',
        title: 'Lớp 1: Bộ điều phối Promise & RequestId',
        subtitle: 'Gắn mã createRequestId() cho từng lệnh để khớp đúng kết quả trả về',
        badge: 'Bridge JS',
        tone: 'sdk',
        domainFilter: 'miniapp_bridge',
        items: ['ready()', 'postEvent(type, payload)', 'Timeout & Response Matching'],
      },
      {
        id: 'ma-web-auth',
        title: 'Lớp 2: Token & Kiểm tra quyền RBAC',
        subtitle: 'Xin JWT xác thực và hỏi quyền Admin / nhân sự từ App mẹ',
        badge: 'Bảo mật',
        tone: 'patch',
        domainFilter: 'security_rbac',
        items: ['getMiniAppToken({ force })', 'checkPermission()', 'isAdmin()'],
      },
      {
        id: 'ma-web-call',
        title: 'Lớp 3: Lệnh gọi thoại qua Host (makeCall)',
        subtitle: 'Chuyển tiếp số điện thoại, hotline & chế độ giám sát xuống lõi VoIP',
        badge: 'Calling',
        tone: 'engine',
        domainFilter: 'call_core',
        items: ['makeCall(phone, hotline)', 'monitor_call action'],
      },
    ],
    rightNodes: [
      {
        id: 'ma-host-ios',
        title: 'VBot-iOS (VbMaSDK iOS)',
        subtitle: 'Nhận qua WKScriptMessageHandler -> Gọi TelephoneSDK',
        badge: 'iOS Host',
        tone: 'host',
      },
      {
        id: 'ma-host-android',
        title: 'VBot-Android (VbMaSDK Android)',
        subtitle: 'Nhận qua @JavascriptInterface -> Gọi VBotPhoneSDK',
        badge: 'Android Host',
        tone: 'host',
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Luồng Web ↔ App Mẹ',
        summary: 'Mỗi lời gọi từ Web được gắn requestId, gửi sang VbMaSDK Host thực thi rồi trả Promise về Web.',
        activeNodeIds: [
          'ma-web-ui',
          'ma-web-protocol',
          'ma-web-auth',
          'ma-web-call',
          'ma-host-ios',
          'ma-host-android',
        ],
        steps: [
          'Mini App mở lên và gọi ready() báo cho App mẹ xả hàng đợi sự kiện',
          'Khi cần Token hoặc Bấm gọi, Web gọi API của @vbotma/sdk',
          'SDK gửi JSON + requestId qua VbMABridge sang App mẹ VBot',
          'App mẹ xử lý (xin JWT, check RBAC hoặc bật cuộc gọi) rồi trả kết quả qua VbMA.receive()',
        ],
      },
    ],
  };
}

function buildMiniAppHostDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  const isIos = sdk.platform === 'ios';
  return {
    title: `Sơ đồ tổng quan: ${sdk.name} quản lý & bảo vệ Mini App như thế nào?`,
    subtitle:
      `Nằm trong app mẹ VBot-${isIos ? 'iOS' : 'Android'}: tải gói web Mini App về máy an toàn, mở WebView cô lập, cấp JWT token và làm "người gác cổng" cho mọi lệnh từ Mini App.`,
    leftTitle: 'Trang Web Mini App (@vbotma/sdk)',
    centerTitle: `Bên trong ${sdk.name}`,
    rightTitle: `App VBot-${isIos ? 'iOS' : 'Android'} & Server Bundle`,
    leftToCenterLabel: isIos ? 'WKScriptMessage' : '@JavascriptInterface',
    centerToLeftLabel: 'queuedEvents / JS Callback',
    centerToRightLabel: 'Delegate & Tải Bundle',
    rightToCenterLabel: 'Token, Quyền & Bundle .zip',
    leftNodes: [
      {
        id: 'ma-webview-js',
        title: 'Mã Web Mini App đang chạy trong Sandbox',
        subtitle: 'Bấm nút gọi, hỏi token, check quyền hoặc yêu cầu monitor_call',
        badge: 'Untrusted Web',
        tone: 'miniapp',
        items: ['ready()', 'getMiniAppToken()', 'makeCall() / whisper'],
      },
    ],
    centerLayers: [
      {
        id: 'ma-host-bridge',
        title: isIos ? 'Lớp 1: Bridge & Hàng đợi Event (ready)' : 'Lớp 1: Cầu nối Bridge & Monitor Whitelist',
        subtitle: 'Xếp hàng sự kiện chờ Web ready(), kiểm tra whitelist với lệnh nhạy cảm',
        badge: 'Bridge',
        tone: 'sdk',
        domainFilter: isIos ? 'miniapp_bridge' : 'miniapp_bridge',
        items: isIos
          ? ['queuedHostEvents', 'Monitor Whisper Whitelist']
          : ['VbMABridge.post', 'Check permission & whisper'],
      },
      {
        id: 'ma-host-auth',
        title: 'Lớp 2: Cache Token, Auto-Refresh 401 & Brand Theme',
        subtitle: 'Quản lý vòng đời JWT của từng Mini App và dọn sạch khi user Logout',
        badge: 'Phiên & UI',
        tone: 'patch',
        domainFilter: isIos ? 'monitoring_transfer' : 'auth_session',
        items: ['JWT exp fallback', 'Refresh khi 401', 'clearAllMiniAppData()'],
      },
      {
        id: 'ma-host-sandbox',
        title: isIos ? 'Lớp 3: Xác thực ECDSA P-256 & Sandbox' : 'Lớp 3: Chống Zip Slip & Bundle Extractor',
        subtitle: 'Kiểm tra chữ ký/đường dẫn an toàn trước khi giải nén bundle web ra ổ đĩa',
        badge: 'An toàn Bundle',
        tone: 'engine',
        domainFilter: 'security_rbac',
        items: isIos
          ? ['ECDSA P-256 Verify', 'Atomic Swap & LRU Evict']
          : ['Zip Slip Canonical Guard', 'vbotma-sdk Local AAR'],
      },
    ],
    rightNodes: [
      {
        id: 'host-delegate',
        title: `Lớp Service của VBot-${isIos ? 'iOS' : 'Android'}`,
        subtitle: isIos ? 'MiniAppService.swift + TelephoneSDK' : 'MiniAppHelper.kt + VBotPhoneSDK',
        badge: 'Host App',
        tone: 'host',
        items: ['Cấp Token & RBAC', 'Chạy cuộc gọi qua Call SDK'],
      },
      {
        id: 'bundle-cdn',
        title: 'Mini App Bundle Server & Auth API',
        subtitle: 'Lưu gói .zip Mini App, khóa công khai ký số & cấp token mới',
        badge: 'Backend',
        tone: 'backend',
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Luồng chạy 1 Mini App an toàn',
        summary: 'Tải & kiểm tra chữ ký bundle -> Mở WebView sandbox -> Cấp Token & chuyển tiếp lệnh hợp lệ về Host App.',
        activeNodeIds: [
          'ma-webview-js',
          'ma-host-bridge',
          'ma-host-auth',
          'ma-host-sandbox',
          'host-delegate',
          'bundle-cdn',
        ],
        steps: [
          'Host SDK tải gói .zip từ Server và kiểm tra chữ ký / chống Zip Slip',
          'Mở WebView Sandbox riêng (áp Brand Theme & CSP)',
          'Web gọi ready() -> nhận Token & bắt đầu giao tiếp 2 chiều qua Bridge',
          'Mọi lệnh gọi thoại hay quyền RBAC đều được Delegate kiểm tra trước khi chạy',
        ],
      },
    ],
  };
}

export function buildSdkArchitectureDiagram(sdk: SdkPackage): SdkArchitectureDiagramModel {
  if (sdk.id === 'call-ios-host') return buildCallIosHostDiagram(sdk);
  if (sdk.id === 'call-android-private') return buildCallAndroidPrivateDiagram(sdk);
  if (sdk.id === 'call-ios-public' || sdk.id === 'call-android-public') {
    return buildPublicCallDiagram(sdk);
  }
  if (sdk.id === 'miniapp-web') return buildMiniAppWebDiagram(sdk);
  if (sdk.id === 'miniapp-ios' || sdk.id === 'miniapp-android') {
    return buildMiniAppHostDiagram(sdk);
  }

  // Fallback generic diagram for newly added custom SDKs
  const domains = [...new Set(sdk.capabilities.map((c) => c.domain))];
  return {
    title: `Sơ đồ tổng quan: ${sdk.name}`,
    subtitle: sdk.summary,
    leftTitle: 'Ứng dụng gọi vào',
    centerTitle: sdk.name,
    rightTitle: 'Hệ điều hành & Dịch vụ đích',
    leftToCenterLabel: 'Gọi API SDK',
    centerToLeftLabel: 'Callback / Sự kiện',
    centerToRightLabel: 'Xử lý giao thức',
    rightToCenterLabel: 'Phản hồi / Tín hiệu',
    leftNodes: [
      {
        id: 'generic-caller',
        title: sdk.group === 'call' ? 'Host App / Client App' : 'Mini App / Host App',
        subtitle: `Tích hợp gói ${sdk.packageName}`,
        badge: 'Caller',
        tone: 'host',
      },
    ],
    centerLayers: [
      {
        id: 'generic-sdk-core',
        title: `${sdk.name} (v${sdk.currentVersion})`,
        subtitle: sdk.summary,
        badge: sdk.platform.toUpperCase(),
        tone: 'sdk',
        domainFilter: domains[0],
        items: sdk.coreDependencies.slice(0, 4),
      },
    ],
    rightNodes: [
      {
        id: 'generic-target',
        title: `Hệ điều hành (${sdk.minOsVersion}) & Backend VBot`,
        subtitle: 'Thực thi hạ tầng OS và kết nối tổng đài / server',
        badge: 'Target',
        tone: 'backend',
      },
    ],
    scenarios: [
      {
        id: 'overview',
        label: 'Luồng tổng quan',
        summary: `Luồng dữ liệu cơ bản của ${sdk.name}.`,
        activeNodeIds: ['generic-caller', 'generic-sdk-core', 'generic-target'],
        steps: [
          `App khởi tạo ${sdk.name}`,
          'SDK xử lý nghiệp vụ và thành phần lõi',
          'Kết nối với OS / Backend và trả sự kiện về cho App',
        ],
      },
    ],
  };
}
