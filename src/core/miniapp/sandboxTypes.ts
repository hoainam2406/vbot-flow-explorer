// src/core/miniapp/sandboxTypes.ts
import type {
  RolePresetId,
  SimulatedUserRoleState,
} from '../../data/miniAppPermissionMatrix';

export type SandboxPlatform = 'ios' | 'android';
export type SandboxLanguage = 'vi' | 'en' | 'my';

export type SandboxFaultId =
  | 'none'
  | 'token_401_refresh_ok'
  | 'token_401_refresh_fail'
  | 'token_401_transient_5xx'
  | 'token_401_session_invalidated'
  | 'socket_disconnected'
  | 'hotline_outside_schedule'
  | 'rbac_denied'
  | 'android_hotline_picker'
  | 'autodial_busy'
  | 'contacts_limited_ios'
  | 'ios_toast_unsupported'
  | 'timeout_5000ms';

export interface SandboxFaultOption {
  id: SandboxFaultId;
  label: string;
  description: string;
  badge?: string;
}

export interface SandboxHostConfig {
  appId: string;
  platform: SandboxPlatform;
  rolePreset: RolePresetId;
  roleState: SimulatedUserRoleState;
  theme: 'dark' | 'light';
  fault: SandboxFaultId;
  apiBaseUrl: string;
  projectCode: string;
  userId: string;
  defaultHotline: string;
  extraData: Record<string, unknown>;
  language?: SandboxLanguage;
  callProjectCode?: string;
}

export interface SandboxUserStatusState {
  state: number;
  label: string;
  color: string;
  iconKey: string;
  resumeAt: number | null;
  devices: string[];
  pendingCount: number;
  lastRawSent: string | null;
}

export interface SandboxContactConfigState {
  showMembersInContacts: boolean;
  updatedAt: number;
}

export interface SandboxFileTransferItem {
  transferId: string;
  kind: 'upload' | 'download';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'picked' | 'uploading' | 'downloading' | 'completed' | 'cancelled';
}

export interface SandboxChildAppEntry {
  appId: string;
  appName: string;
  extraData: Record<string, unknown>;
}

export interface PendingHotlinePickerState {
  requestId: string;
  phone: string;
  name?: string;
  availableHotlines: string[];
}

export interface SandboxActiveCallState {
  callId: string;
  phone: string;
  hotline: string;
  name?: string;
  state: 'ringing' | 'connected' | 'monitoring';
  modeLabel?: string;
}

export interface SandboxAutodialState {
  status: 'idle' | 'running' | 'paused' | 'stopped';
  autoDialId: number | null;
  campaignName: string;
  hotline: string;
  currentPhone: string;
  dialedCount: number;
  totalCount: number;
}

export interface SandboxHostState {
  isReady: boolean;
  isExpanded: boolean;
  closingConfirmation: boolean;
  closingModalOpen: boolean;
  theme: 'dark' | 'light';
  viewportHeight: number;
  sessionLogoutTriggered: boolean;
  deferredSessionExpiredLogout: boolean;
  socketConnected: boolean;
  tokenRefreshCount: number;
  currentAccessToken: string;
  activeCall: SandboxActiveCallState | null;
  autodial: SandboxAutodialState;
  monitor: {
    activeCallId: string | null;
    mode: number | null;
    modeName: string | null;
    isCapturing: boolean;
  };
  contacts: {
    localCount: number;
    devicePermission: 'granted' | 'limited' | 'denied';
    hasPromptedReadContacts: boolean;
    signatureHash: string;
  };
  userStatus: SandboxUserStatusState;
  contactConfig: SandboxContactConfigState;
  fileTransfers: SandboxFileTransferItem[];
  createdCustomers: Array<{ customerId: number; fullName: string; phone: string }>;
  pendingHotlinePicker: PendingHotlinePickerState | null;
  activeToast: { message: string; type: 'info' | 'success' | 'error'; timestamp: number } | null;
  openedChildApp: SandboxChildAppEntry | null;
  childAppStack: SandboxChildAppEntry[];
  lastPushEvent: { eventName: string; payload: Record<string, unknown>; timestamp: number } | null;
  lastHaptic: string | null;
  closedCount: number;
  lastOpenedUrl: string | null;
}

export interface SandboxWireLogEntry {
  id: string;
  timestamp: string;
  direction: 'miniapp_to_host' | 'native_process' | 'host_to_miniapp' | 'system';
  channel: string;
  methodOrEvent: string;
  status: 'ok' | 'pending' | 'error' | 'warning';
  payload: Record<string, unknown>;
  note?: string;
}

export interface SandboxCommandResult {
  ok: boolean;
  status: 'ok' | 'pending' | 'error' | 'warning';
  method: string;
  requestId: string;
  responseEvent: string;
  responsePayload: Record<string, unknown>;
  nextState: SandboxHostState;
  wireFrames: SandboxWireLogEntry[];
  emittedPushEvents: Array<{ eventName: string; payload: Record<string, unknown> }>;
  parityAlertNote?: string;
  nativeIosTrace: { fn: string; detail: string; codeRef: string };
  nativeAndroidTrace: { fn: string; detail: string; codeRef: string };
}

export interface IframeUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
  isRemoteHttps?: boolean;
}

export interface ParsedIframeMessage {
  method: string;
  payload: Record<string, unknown>;
  requestId?: string;
  isHostAction?: boolean;
}
