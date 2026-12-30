export const todayStr = () => new Date().toISOString().slice(0, 10);

export const parseLines = (raw: string): string[] =>
  raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

export const parseCommaOrLines = (raw: string): string[] =>
  raw
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export type SdkEditorBuildResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
