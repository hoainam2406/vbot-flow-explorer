// src/core/miniapp/contractCodegen.ts
import {
  BRIDGE_PARITY_ALERTS,
  MINI_APP_CATALOG,
  type MiniAppCatalogEntry,
} from "../../data/miniAppBridgeCatalog";
import {
  buildManifestPermissionsJson,
  MINI_APP_PERMISSION_PROFILES,
} from "../../data/miniAppPermissionMatrix";
import {
  ALL_SANDBOX_COMMANDS,
  COMMAND_BY_METHOD,
  PUSH_EVENTS_CATALOG,
} from "./contractCommands";
import { buildLaunchParamsForApp } from "./contractLaunchParams";
import type {
  ContractCommandSpec,
  ContractEventSpec,
  MiniAppContract,
} from "./contractTypes";

export const FEATURED_STUDIO_APP_IDS: readonly string[] = [
  "vb-ma-autodial",
  "vb-ma-monitoring",
  "vb-ma-user-status",
  "vb-ma-user-contact",
  "vb-ma-crm",
  "vb-ma-ticket",
  "vb-ma-user-history-call",
  "vb-ma-contact-forward",
  "vb-ma-2fa-setting",
];

const BASE_CORE_METHODS = [
  "ready",
  "request_mini_app_token",
  "request_module_token",
  "host_fetch",
  "check_permissions",
  "setup_closing_behavior",
  "expand",
  "close",
  "open_link",
  "open_vb_link",
  "trigger_haptic",
  "show_toast",
  "request_theme",
  "request_viewport",
];

function resolveAppCommandMethods(app: MiniAppCatalogEntry): string[] {
  const methods = new Set<string>(BASE_CORE_METHODS);

  if (app.id === "vb-ma-autodial") {
    for (const m of [
      "get_supported_actions",
      "get_session_info",
      "make_call",
      "start_autodial",
      "pause_autodial",
      "resume_autodial",
      "stop_autodial",
      "get_autodial_state",
    ]) {
      methods.add(m);
    }
  } else if (app.id === "vb-ma-monitoring") {
    methods.add("monitor_call");
    methods.add("get_supported_actions");
    methods.add("get_session_info");
  } else if (app.id === "vb-ma-user-contact") {
    for (const m of [
      "user_contact_get_local",
      "user_contact_refresh_server",
      "user_contact_import_device",
      "user_contact_delete_local",
      "user_contact_open_settings",
      "user_contact_get_config",
    ]) {
      methods.add(m);
    }
  } else if (app.id === "vb-ma-user-status") {
    for (const m of [
      "user_state_get_socket_status",
      "user_state_socket_send",
      "user_state_sync_display",
    ]) {
      methods.add(m);
    }
  } else if (app.id === "vb-ma-crm" || app.id === "vb-ma-crm-v2") {
    methods.add("customer_created");
  }

  for (const act of app.customActions ?? []) {
    if (COMMAND_BY_METHOD.has(act)) {
      methods.add(act);
    }
  }

  if (app.placement !== "child_app") {
    if (
      [
        "vb-ma-crm",
        "vb-ma-crm-v2",
        "vb-ma-ticket",
        "vb-ma-contact-forward",
      ].includes(app.id)
    ) {
      methods.add("open_mini_app");
    }
  }

  return Array.from(methods);
}

function resolveAppIncomingEvents(
  app: MiniAppCatalogEntry,
): ContractEventSpec[] {
  const names = new Set<string>([
    "theme_changed",
    "refresh_data",
    "mini_app_closed",
    "mini_app_error",
  ]);

  if (app.id === "vb-ma-autodial") {
    names.add("autodial_finished");
    names.add("autodial_error");
  } else if (app.id === "vb-ma-monitoring") {
    names.add("monitor_call_state_changed");
  } else if (app.id === "vb-ma-user-contact") {
    names.add("user_contacts_updated");
    names.add("toggle_actions_menu");
    names.add("contact_config_updated");
  } else if (app.id === "vb-ma-user-status") {
    names.add("user_state_socket_event");
    names.add("socket_connection_changed");
  } else if (app.id === "vb-ma-user-history-call") {
    names.add("filter_changed");
  } else if (app.id === "vb-ma-2fa-setting") {
    names.add("setup_2fa");
  } else if (app.id === "vb-ma-work-schedule") {
    names.add("back_button_pressed");
  }

  return Array.from(names)
    .map((name) => PUSH_EVENTS_CATALOG[name])
    .filter((item): item is ContractEventSpec => Boolean(item));
}

export function buildMiniAppContract(
  appId: string,
  catalog: readonly MiniAppCatalogEntry[] = MINI_APP_CATALOG,
): MiniAppContract {
  const app =
    catalog.find((item) => item.id === appId) ?? catalog[0] ?? MINI_APP_CATALOG[0];
  const commandMethods = resolveAppCommandMethods(app);
  const outgoingCommands = commandMethods
    .map((m) => COMMAND_BY_METHOD.get(m))
    .filter((cmd): cmd is ContractCommandSpec => Boolean(cmd));

  const permissionProfile = MINI_APP_PERMISSION_PROFILES[app.id];
  const manifestPermissionsJson = buildManifestPermissionsJson(app.id);

  const parityAlerts = BRIDGE_PARITY_ALERTS.filter((alert) => {
    if (app.simulatorFlowId && alert.simulatorFlowId === app.simulatorFlowId)
      return true;
    const text =
      `${alert.scope} ${alert.title} ${alert.recommendationForMiniApp}`.toLowerCase();
    return text.includes(app.id.replace("vb-ma-", "")) || text.includes(app.id);
  });

  const launchNotes: string[] = [
    `Host truyền toàn bộ dữ liệu khởi tạo qua URL Fragment (#vbma_data=...&vbma_api_base_url=...) ngay lúc nạp WebView.`,
    `Tầng 1 (Hiển thị): iOS [${app.iosPermissionRule}] · Android [${app.androidPermissionRule}].`,
  ];
  if (app.parityNote) {
    launchNotes.push(`Lưu ý Parity: ${app.parityNote}`);
  }

  return {
    app,
    isFeatured: FEATURED_STUDIO_APP_IDS.includes(app.id),
    launchParams: buildLaunchParamsForApp(app),
    launchNotes,
    incomingEvents: resolveAppIncomingEvents(app),
    outgoingCommands,
    allAvailableCommands: ALL_SANDBOX_COMMANDS,
    permissionProfile,
    parityAlerts,
    manifestPermissionsJson,
  };
}

export function buildCommandSdkSnippet(
  method: string,
  payload: Record<string, unknown>,
  isHostAction: boolean,
): string {
  const jsonPayload = JSON.stringify(payload, null, 2);

  if (isHostAction) {
    return [
      `import { postEvent, onEvent } from '@vbotma/sdk';`,
      ``,
      `const requestId = \`req-\${Date.now()}\`;`,
      ``,
      `// 1. Lắng nghe kết quả Native trả về theo request_id`,
      `const offResult = onEvent('host_action_result', (res) => {`,
      `  if (res.request_id !== requestId) return;`,
      `  offResult();`,
      `  if (!res.success) {`,
      `    console.error('[${method}] Lỗi từ Host:', res.error_code ?? res.reason);`,
      `    return;`,
      `  }`,
      `  console.log('[${method}] Kết quả:', res);`,
      `});`,
      ``,
      `// 2. Gửi yêu cầu Host Action lên Native`,
      `postEvent('request_host_action', {`,
      `  request_id: requestId,`,
      `  action: '${method}',`,
      `  payload: ${jsonPayload.replace(/\n/g, "\n  ")},`,
      `});`,
    ].join("\n");
  }

  switch (method) {
    case "ready":
      return `import { ready } from '@vbotma/sdk';\n\n// Gọi ngay sau khi gắn xong các onEvent listener\nawait ready();`;
    case "close":
      return `import { close } from '@vbotma/sdk';\n\nawait close(${jsonPayload});`;
    case "expand":
      return `import { expand } from '@vbotma/sdk';\n\nawait expand();`;
    case "setup_closing_behavior":
      return `import { setupClosingBehavior } from '@vbotma/sdk';\n\nawait setupClosingBehavior(${jsonPayload});`;
    case "request_mini_app_token":
      return `import { requestMiniAppToken } from '@vbotma/sdk';\n\nconst { token } = await requestMiniAppToken();`;
    case "request_module_token":
      return `import { requestModuleToken } from '@vbotma/sdk';\n\nconst { token } = await requestModuleToken(${jsonPayload});`;
    case "host_fetch":
      return `import { hostFetch } from '@vbotma/sdk';\n\n// Lưu ý: Không cần truyền header Authorization — Host tự gắn Token an toàn\nconst res = await hostFetch(${jsonPayload});`;
    case "check_permissions":
      return `import { checkPermissions } from '@vbotma/sdk';\n\nconst granted = await checkPermissions(${jsonPayload});`;
    case "open_mini_app":
      return `import { openMiniApp } from '@vbotma/sdk';\n\nawait openMiniApp(${jsonPayload});`;
    case "open_link":
      return `import { openLink } from '@vbotma/sdk';\n\nawait openLink(${jsonPayload});`;
    case "open_vb_link":
      return `import { openVbLink } from '@vbotma/sdk';\n\nawait openVbLink(${jsonPayload});`;
    case "show_toast":
      return `import { showToast } from '@vbotma/sdk';\n\n// Lưu ý Parity: iOS chưa hỗ trợ show_toast — cần fallback Toast trên Web\nshowToast(${jsonPayload});`;
    default:
      return `import { postEvent } from '@vbotma/sdk';\n\npostEvent('${method}', ${jsonPayload});`;
  }
}

export function buildStarterSdkCode(contract: MiniAppContract): string {
  const { app, incomingEvents, outgoingCommands, permissionProfile } = contract;
  const hostActions = outgoingCommands.filter((c) => c.isHostAction);
  const hasCaps = (permissionProfile?.manifestCapabilities.length ?? 0) > 0;
  const firstCap = permissionProfile?.manifestCapabilities[0];

  const lines: string[] = [
    `/**`,
    ` * Starter Integration cho Mini App: ${app.nameVi} (${app.id})`,
    ` * Tự động sinh từ VBot Dev Studio Contract`,
    ` */`,
    `import {`,
    `  ready,`,
    `  onEvent,`,
    `  requestMiniAppToken,`,
    hasCaps ? `  checkPermissions,` : `  isAdmin,`,
    hostActions.length > 0 ? `  postEvent,` : `  requestTheme,`,
    `} from '@vbotma/sdk';`,
    ``,
    `// 1. Đọc Launch Params Host truyền qua URL Hash (#vbma_data=...)`,
    `export function parseVBotLaunchHash() {`,
    `  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));`,
    `  const rawData = params.get('vbma_data');`,
    `  return {`,
    `    launchData: rawData ? JSON.parse(decodeURIComponent(rawData)) : null,`,
    `    theme: params.get('vbma_theme') ?? 'light',`,
    `    apiBaseUrl: params.get('vbma_api_base_url') ?? '',`,
    `    extraData: params.get('vbma_extra_data') ? JSON.parse(decodeURIComponent(params.get('vbma_extra_data')!)) : {},`,
    `  };`,
    `}`,
    ``,
    `// 2. Đăng ký nhận sự kiện Host đẩy xuống TRƯỚC khi gọi ready()`,
    `export function bootstrapMiniApp() {`,
    `  const launch = parseVBotLaunchHash();`,
    `  console.log('[${app.id}] Khởi tạo từ Host:', launch);`,
    ``,
  ];

  for (const evt of incomingEvents) {
    lines.push(`  onEvent('${evt.eventName}', (payload) => {`);
    lines.push(`    console.log('[Host Push → ${evt.eventName}]', payload);`);
    lines.push(`  });`);
  }

  lines.push(``);
  lines.push(`  // Báo Host WebView sẵn sàng nhận sự kiện`);
  lines.push(`  ready().then(async () => {`);
  lines.push(`    const { token } = await requestMiniAppToken();`);

  if (hasCaps && firstCap) {
    const actionsList =
      firstCap.actions.length > 0 ? firstCap.actions : ["XEM"];
    lines.push(
      `    const grants = await checkPermissions('${firstCap.module}', ${JSON.stringify(actionsList)});`,
    );
    lines.push(
      `    console.log('Token & Grants:', { hasToken: Boolean(token), grants });`,
    );
  } else {
    lines.push(
      `    console.log('Token & isAdmin:', { hasToken: Boolean(token), admin: isAdmin() });`,
    );
  }
  lines.push(`  });`);
  lines.push(`}`);

  if (hostActions.length > 0) {
    lines.push(``);
    lines.push(`// 3. Helper gọi Host Actions đặc thù cho ${app.id}`);
    lines.push(
      `export function callHostAction(action: string, payload: Record<string, unknown> = {}) {`,
    );
    lines.push(`  return new Promise((resolve, reject) => {`);
    lines.push(
      `    const requestId = \`req-\${Date.now()}-\${Math.random().toString(16).slice(2, 6)}\`;`,
    );
    lines.push(`    const timer = setTimeout(() => {`);
    lines.push(`      off();`);
    lines.push(
      `      reject(new Error(\`Host action \${action} timeout sau 5000ms\`));`,
    );
    lines.push(`    }, 5000);`);
    lines.push(`    const off = onEvent('host_action_result', (res) => {`);
    lines.push(`      if (res.request_id !== requestId) return;`);
    lines.push(`      clearTimeout(timer);`);
    lines.push(`      off();`);
    lines.push(`      res.success ? resolve(res) : reject(res);`);
    lines.push(`    });`);
    lines.push(
      `    postEvent('request_host_action', { request_id: requestId, action, payload });`,
    );
    lines.push(`  });`);
    lines.push(`}`);
  }

  return lines.join("\n");
}

export function exportAppIntegrationMarkdown(
  contract: MiniAppContract,
): string {
  const {
    app,
    launchParams,
    incomingEvents,
    outgoingCommands,
    parityAlerts,
    manifestPermissionsJson,
  } = contract;
  const sections: string[] = [
    `# Spec Tích Hợp Mini App: ${app.nameVi} (\`${app.id}\`)`,
    ``,
    `- **Tên tiếng Anh:** ${app.nameEn}`,
    `- **Nhóm:** ${app.category} · **Vị trí hiển thị:** \`${app.placement}\``,
    `- **Phân quyền tầng 1:** iOS (${app.iosPermissionRule}) | Android (${app.androidPermissionRule})`,
    ``,
    `## 1. Host → Mini App (Dữ liệu Host truyền khi khởi tạo Launch Params)`,
    ``,
    `| Tham số URL Hash | Bắt buộc | Kiểu dữ liệu | Mô tả |`,
    `| --- | :---: | --- | --- |`,
    ...launchParams.map(
      (lp) =>
        `| \`${lp.key}\` | ${lp.required ? "Có" : "Tuỳ chọn"} | \`${lp.type}\` | ${lp.description}${lp.parityNote ? ` (**Parity:** ${lp.parityNote})` : ""} |`,
    ),
    ``,
    `## 2. Host → Mini App (Sự kiện Host đẩy chủ động qua onEvent)`,
    ``,
    ...incomingEvents.flatMap((evt) => [
      `### \`${evt.eventName}\` — ${evt.title}`,
      `${evt.summary}${evt.parityNote ? ` (${evt.parityNote})` : ""}`,
      "```json",
      JSON.stringify(evt.samplePayload, null, 2),
      "```",
      ``,
    ]),
    `## 3. Mini App → Host (Lệnh gửi lên Host & Giá trị trả về)`,
    ``,
    ...outgoingCommands.flatMap((cmd) =>
      [
        `### \`${cmd.method}\` (${cmd.isHostAction ? "Host Action" : "Core SDK"})`,
        `${cmd.summary}`,
        `- **SDK:** \`${cmd.sdkCallSummary}\``,
        `- **iOS:** \`${cmd.iosHandler}\``,
        `- **Android:** \`${cmd.androidHandler}\``,
        cmd.parityNote ? `- **Lưu ý Parity:** ${cmd.parityNote}` : "",
        `**Payload mẫu gửi lên:**`,
        "```json",
        JSON.stringify(cmd.validExample, null, 2),
        "```",
        `**Kết quả Host trả về:**`,
        "```json",
        JSON.stringify(cmd.responseOk, null, 2),
        "```",
        ``,
      ].filter(Boolean),
    ),
  ];

  if (parityAlerts.length > 0) {
    sections.push(`## 4. Cảnh báo lệch iOS ↔ Android liên quan`);
    for (const alert of parityAlerts) {
      sections.push(
        `- **${alert.title}** (\`${alert.scope}\`): ${alert.recommendationForMiniApp}`,
      );
    }
    sections.push("");
  }

  sections.push(`## 5. manifest.json (Khai báo quyền)`);
  sections.push("```json");
  sections.push(manifestPermissionsJson);
  sections.push("```");
  sections.push("");
  sections.push(`## 6. Starter Code (@vbotma/sdk)`);
  sections.push("```typescript");
  sections.push(buildStarterSdkCode(contract));
  sections.push("```");

  return sections.join("\n");
}
