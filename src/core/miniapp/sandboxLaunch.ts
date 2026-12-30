// src/core/miniapp/sandboxLaunch.ts
import { isSafeDevUrl } from '../../data/miniAppRegistrySchema';
import type {
  IframeUrlValidationResult,
  ParsedIframeMessage,
  SandboxHostConfig,
} from './sandboxTypes';

export function buildLaunchParamsObject(config: SandboxHostConfig): Record<string, unknown> {
  const result: Record<string, unknown> = {
    vbma_data: {
      user_id: config.userId,
      project_code: config.projectCode,
      app_id: config.appId,
      platform: config.platform,
      is_admin: config.roleState.isAdmin,
      language: config.language ?? 'vi',
    },
    vbma_api_base_url: config.apiBaseUrl,
    vbma_theme: {
      theme: config.theme,
      theme_params:
        config.theme === 'dark'
          ? { bg_color: '#0f172a', text_color: '#f8fafc', hint_color: '#94a3b8', button_color: '#06b6d4' }
          : { bg_color: '#ffffff', text_color: '#0f172a', hint_color: '#64748b', button_color: '#0284c7' },
    },
  };

  if (Object.keys(config.extraData).length > 0) {
    result.vbma_extra_data = config.extraData;
  }

  return result;
}

export function buildLaunchHashString(config: SandboxHostConfig): string {
  const params = buildLaunchParamsObject(config);
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    search.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  return `#${search.toString()}`;
}

export function validateIframeDevUrl(
  rawUrl: string,
  currentOrigin?: string,
): IframeUrlValidationResult {
  const result = isSafeDevUrl(rawUrl, currentOrigin);
  if (!result.ok) {
    return { valid: false, reason: result.reason };
  }
  return {
    valid: true,
    normalizedUrl: result.url.toString(),
    isRemoteHttps: result.isRemoteHttps,
  };
}

export function buildDevBridgeShimSnippet(studioOrigin = 'http://localhost:5173'): string {
  const originLiteral = JSON.stringify(studioOrigin);
  return [
    `<script>`,
    `  // CHỈ DÙNG CHO LOCALHOST DEV — thay targetOrigin trước khi build production`,
    `  // VBot Dev Studio Bridge Shim — Dán vào index.html lúc dev localhost`,
    `  (function () {`,
    `    if (window.parent === window) return;`,
    `    const STUDIO_ORIGIN = ${originLiteral};`,
    `    const postToStudio = (method, rawPayload) => {`,
    `      let payload = rawPayload;`,
    `      if (typeof rawPayload === 'string') {`,
    `        try { payload = JSON.parse(rawPayload); } catch (_) { payload = { raw: rawPayload }; }`,
    `      }`,
    `      window.parent.postMessage({ source: 'vbot-miniapp-shim', method, payload }, STUDIO_ORIGIN);`,
    `    };`,
    `    window.VbMABridge = { post: postToStudio };`,
    `    window.webkit = window.webkit || {};`,
    `    window.webkit.messageHandlers = window.webkit.messageHandlers || {};`,
    `    window.webkit.messageHandlers.vbma = {`,
    `      postMessage(msg) {`,
    `        const method = msg?.eventType || msg?.method || 'unknown';`,
    `        postToStudio(method, msg?.eventData ?? msg?.payload ?? msg ?? {});`,
    `      }`,
    `    };`,
    `    window.addEventListener('message', (event) => {`,
    `      if (event.source !== window.parent || event.origin !== STUDIO_ORIGIN) return;`,
    `      if (event.data?.source === 'vbot-studio-host' && event.data?.eventName) {`,
    `        window.VbMA?.receive?.(event.data.eventName, event.data.payload);`,
    `        window.VBot?.WebView?.receiveEvent?.(event.data.eventName, event.data.payload);`,
    `      }`,
    `    });`,
    `  })();`,
    `</script>`,
  ].join('\n');
}

export function parseIncomingIframeMessage(data: unknown): ParsedIframeMessage | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;

  if (record.source === 'vbot-miniapp-shim' && typeof record.method === 'string') {
    let payload: Record<string, unknown> = {};
    if (record.payload && typeof record.payload === 'object') {
      payload = record.payload as Record<string, unknown>;
    }
    if (record.method === 'request_host_action' && typeof payload.action === 'string') {
      return {
        method: payload.action,
        payload:
          payload.payload && typeof payload.payload === 'object'
            ? (payload.payload as Record<string, unknown>)
            : {},
        requestId: typeof payload.request_id === 'string' ? payload.request_id : undefined,
        isHostAction: true,
      };
    }
    return {
      method: record.method,
      payload,
      requestId: typeof payload.request_id === 'string' ? payload.request_id : undefined,
      isHostAction: false,
    };
  }

  if (typeof record.eventType === 'string') {
    const evData =
      record.eventData && typeof record.eventData === 'object'
        ? (record.eventData as Record<string, unknown>)
        : {};
    if (record.eventType === 'request_host_action' && typeof evData.action === 'string') {
      return {
        method: evData.action,
        payload:
          evData.payload && typeof evData.payload === 'object'
            ? (evData.payload as Record<string, unknown>)
            : {},
        requestId: typeof evData.request_id === 'string' ? evData.request_id : undefined,
        isHostAction: true,
      };
    }
    return {
      method: record.eventType,
      payload: evData,
      isHostAction: false,
    };
  }

  return null;
}
