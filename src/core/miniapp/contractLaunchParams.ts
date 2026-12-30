// src/core/miniapp/contractLaunchParams.ts
import type { MiniAppCatalogEntry } from "../../data/miniAppBridgeCatalog";
import type { LaunchParamFieldSpec } from "./contractTypes";

export function buildLaunchParamsForApp(
  app: MiniAppCatalogEntry,
): LaunchParamFieldSpec[] {
  const fields: LaunchParamFieldSpec[] = [
    {
      key: "#vbma_data",
      sourceField: "URL Fragment (JSON Base64 / URL-encoded)",
      required: true,
      type: "LaunchInitData",
      description:
        "Chứa user_id, project_code, app_id, platform, is_admin, language.",
      exampleValue: `{"user_id":"u_9812","project_code":"vbot-demo","app_id":"${app.id}"}`,
    },
    {
      key: "#vbma_theme",
      sourceField: "theme & theme_params",
      required: true,
      type: "'dark' | 'light' + ThemeParams",
      description:
        "Cấu hình màu nền, màu chữ, màu nút chủ đạo của Host lúc mở Mini App.",
      exampleValue: "dark",
    },
    {
      key: "#vbma_api_base_url",
      sourceField: "api_base_url",
      required: true,
      type: "string",
      description:
        "Base URL môi trường hiện tại (Dev/Staging/Prod) từ Host App.",
      exampleValue: "https://api-dev.vbot.vn/v1",
    },
    {
      key: "#vbma_extra_data",
      sourceField: "extra_data",
      required: false,
      type: "Record<string, unknown>",
      description:
        app.placement === "child_app"
          ? "Payload ngữ cảnh bắt buộc do app cha truyền sang qua open_mini_app(appId, extraData)."
          : "Ngữ cảnh tuỳ chọn khi mở từ deep link hoặc Mini App khác.",
      exampleValue:
        app.placement === "child_app"
          ? '{"customerId":"CUS-1042","phone":"0901234567"}'
          : "{}",
    },
  ];
  return fields;
}
