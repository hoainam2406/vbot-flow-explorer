// src/core/miniapp/contractTypes.ts
import type {
  BridgeParityAlert,
  MiniAppCatalogEntry,
} from "../../data/miniAppBridgeCatalog";
import type { MiniAppPermissionProfile } from "../../data/miniAppPermissionMatrix";

export interface LaunchParamFieldSpec {
  key: string;
  sourceField: string;
  required: boolean;
  type: string;
  description: string;
  exampleValue: string;
  parityNote?: string;
}

export interface ContractFieldSpec {
  name: string;
  type: string;
  required: boolean;
  description: string;
  example?: string;
}

export interface ContractCommandSpec {
  method: string;
  category: "lifecycle" | "auth" | "calling" | "contacts" | "navigation" | "ui";
  title: string;
  summary: string;
  isHostAction: boolean;
  sdkCallSummary: string;
  requestSchema: ContractFieldSpec[];
  validExample: Record<string, unknown>;
  invalidExample: Record<string, unknown>;
  responseOk: Record<string, unknown>;
  responseError?: Record<string, unknown>;
  iosHandler: string;
  androidHandler: string;
  parityNote?: string;
}

export interface ContractEventSpec {
  eventName: string;
  source: "host_push" | "sdk_reply";
  title: string;
  summary: string;
  payloadSchema: ContractFieldSpec[];
  samplePayload: Record<string, unknown>;
  iosNote?: string;
  androidNote?: string;
  parityNote?: string;
}

export interface MiniAppContract {
  app: MiniAppCatalogEntry;
  isFeatured: boolean;
  launchParams: LaunchParamFieldSpec[];
  launchNotes: string[];
  incomingEvents: ContractEventSpec[];
  outgoingCommands: ContractCommandSpec[];
  allAvailableCommands: ContractCommandSpec[];
  permissionProfile: MiniAppPermissionProfile | undefined;
  parityAlerts: BridgeParityAlert[];
  manifestPermissionsJson: string;
}
