// src/core/realtimeEventScanner.ts
import type {
  RealtimeEventEntry,
  RealtimeEventKind,
  RealtimeEventParityStatus,
  RealtimeEventPlatformPresence,
  RealtimeEventSite,
  RealtimeEventsRegistryFile,
} from '../data/realtimeEventSchema.ts';
import {
  redactSnippetSecrets,
  stripCommentsPreservingLines,
  type HostApiSourceFile,
} from './hostApiScanner.ts';

export interface RealtimeEventsScanInput {
  branchId: string;
  mode: 'git_ref' | 'working_tree';
  scannedAt?: string;
  iosRef?: string;
  iosCommit?: string;
  androidRef?: string;
  androidCommit?: string;
  iosFiles: readonly HostApiSourceFile[];
  androidFiles: readonly HostApiSourceFile[];
}

export interface RealtimeEventStats {
  total: number;
  both: number;
  iosOnly: number;
  androidOnly: number;
  caseMismatchCount: number;
  byKind: Record<RealtimeEventKind, number>;
}

const MAX_SITES_PER_PLATFORM = 20;

const SOCKET_FILE_RE =
  /(?:Socket|CallEndSignal|FirebaseService|Noti\+AppDelegate|CallForwardDTMF|ContactConfigStore|VbUserStateHolder|VbDeviceInboundHolder|VbTwoFactorSocketHandler)/i;
const PUSH_FILE_RE =
  /(?:FirebaseService|Noti\+AppDelegate|AppDelegate|CallEndSignal|NotificationHelper|ShowNotification|Push|VoIP)/i;

const SOCKET_PATTERNS: readonly RegExp[] = [
  /\b(?:eventName|event)\s*(?:==|!=)\s*"([^"]+)"/g,
  /\b(?:eventName|event)\.equals\(\s*"([^"]+)"/g,
  /\b(?:EVENT_[A-Z0-9_]+|eventSetup2FA)\s*=\s*"([^"]+)"/g,
  /"(vbot\.[a-z0-9._-]{3,60})"/g,
];

const IOS_PUSH_KEY_RE =
  /\b(?:userInfo|dictionaryPayload|payload|aps)\s*\[\s*"([A-Za-z_][A-Za-z0-9_.-]{1,50})"\s*\]/g;
const ANDROID_PUSH_KEY_RE =
  /\b(?:remoteMessage\.data|message\.data|data|extras|bundle)\s*\[\s*"([A-Za-z_][A-Za-z0-9_.-]{1,50})"\s*\]|intent\.get[A-Za-z]+Extra\(\s*"([A-Za-z_][A-Za-z0-9_.-]{1,50})"/g;
const MINIAPP_EVENT_RE = /\b(?:emitEvent|dispatchEvent)\(\s*"([A-Za-z0-9_.:-]{2,60})"/g;

function isValidEventToken(raw: string): boolean {
  const s = raw.trim();
  if (s.length < 3 || s.length > 120) return false;
  if (/^\d+$/.test(s)) return false;
  if (s === 'true' || s === 'false' || s === 'null') return false;
  if (s.includes('/') || /\s/.test(s)) return false;
  return true;
}

interface RawHit {
  rawName: string;
  site: RealtimeEventSite;
}

function scanPlatformEvents(
  files: readonly HostApiSourceFile[],
  platform: 'ios' | 'android',
): Map<string, { kind: RealtimeEventKind; rawNames: Set<string>; hits: RawHit[] }> {
  const map = new Map<string, { kind: RealtimeEventKind; rawNames: Set<string>; hits: RawHit[] }>();
  const addHit = (
    kind: RealtimeEventKind,
    rawName: string,
    file: string,
    line: number,
    rawLine: string,
  ) => {
    const cleanName = rawName.trim();
    if (!isValidEventToken(cleanName)) return;
    const key = `${kind}:${cleanName.toLowerCase()}`;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { kind, rawNames: new Set<string>(), hits: [] };
      map.set(key, bucket);
    }
    bucket.rawNames.add(cleanName);
    const snippet = redactSnippetSecrets(rawLine);
    if (!bucket.hits.some((h) => h.site.file === file && h.site.line === line)) {
      bucket.hits.push({ rawName: cleanName, site: { file, line, snippet } });
    }
  };

  for (const file of files) {
    const relPath = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const tokens = stripCommentsPreservingLines(file.content);
    const rawLines = file.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const isSocketFile =
      SOCKET_FILE_RE.test(relPath) ||
      file.content.includes('onSocketEvent') ||
      file.content.includes('handleSocketEvent');
    const isPushFile = PUSH_FILE_RE.test(relPath);

    for (let i = 0; i < tokens.activeLines.length; i += 1) {
      const line = tokens.activeLines[i];
      if (!line.trim()) continue;
      const rawLine = rawLines[i] ?? line;

      if (isSocketFile) {
        for (const re of SOCKET_PATTERNS) {
          re.lastIndex = 0;
          let m = re.exec(line);
          while (m !== null) {
            if (m[1]) addHit('socket_event', m[1], relPath, i + 1, rawLine);
            m = re.exec(line);
          }
        }
      }

      if (isPushFile) {
        const pushRe = platform === 'ios' ? IOS_PUSH_KEY_RE : ANDROID_PUSH_KEY_RE;
        pushRe.lastIndex = 0;
        let m = pushRe.exec(line);
        while (m !== null) {
          const val = m[1] ?? m[2];
          if (val) addHit('push_key', val, relPath, i + 1, rawLine);
          m = pushRe.exec(line);
        }
      }

      if (line.includes('emitEvent(') || line.includes('dispatchEvent(')) {
        MINIAPP_EVENT_RE.lastIndex = 0;
        let m = MINIAPP_EVENT_RE.exec(line);
        while (m !== null) {
          if (m[1]) addHit('miniapp_event', m[1], relPath, i + 1, rawLine);
          m = MINIAPP_EVENT_RE.exec(line);
        }
      }
    }
  }

  return map;
}

function toPresence(bucket: {
  rawNames: Set<string>;
  hits: RawHit[];
}): RealtimeEventPlatformPresence {
  return {
    rawNames: [...bucket.rawNames].slice(0, 10),
    count: bucket.hits.length,
    sites: bucket.hits.slice(0, MAX_SITES_PER_PLATFORM).map((h) => h.site),
  };
}

const PARITY_SORT_ORDER: Record<RealtimeEventParityStatus, number> = {
  ios_only: 0,
  android_only: 1,
  both: 2,
};

export function scanRealtimeEvents(input: RealtimeEventsScanInput): RealtimeEventsRegistryFile {
  const scannedAt = input.scannedAt ?? new Date().toISOString();
  const iosMap = scanPlatformEvents(input.iosFiles, 'ios');
  const androidMap = scanPlatformEvents(input.androidFiles, 'android');

  const allKeys = new Set<string>([...iosMap.keys(), ...androidMap.keys()]);
  const entries: RealtimeEventEntry[] = [];

  for (const key of allKeys) {
    const iosBucket = iosMap.get(key);
    const androidBucket = androidMap.get(key);
    const primary = iosBucket ?? androidBucket;
    if (!primary) continue;

    const ios = iosBucket ? toPresence(iosBucket) : undefined;
    const android = androidBucket ? toPresence(androidBucket) : undefined;
    const parityStatus: RealtimeEventParityStatus =
      ios && android ? 'both' : ios ? 'ios_only' : 'android_only';
    const caseMismatch = Boolean(ios && android && ios.rawNames[0] !== android.rawNames[0]);
    const name = ios?.rawNames[0] ?? android?.rawNames[0] ?? key;

    entries.push({
      id: `${primary.kind}:${name.toLowerCase()}`,
      kind: primary.kind,
      name,
      parityStatus,
      ...(caseMismatch ? { caseMismatch: true } : {}),
      ...(ios ? { ios } : {}),
      ...(android ? { android } : {}),
    });
  }

  entries.sort((a, b) => {
    const pDiff = PARITY_SORT_ORDER[a.parityStatus] - PARITY_SORT_ORDER[b.parityStatus];
    if (pDiff !== 0) return pDiff;
    const cDiff = Number(Boolean(b.caseMismatch)) - Number(Boolean(a.caseMismatch));
    if (cDiff !== 0) return cDiff;
    const kDiff = a.kind.localeCompare(b.kind);
    if (kDiff !== 0) return kDiff;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });

  return {
    schemaVersion: '1.0',
    branchId: input.branchId,
    scanMeta: {
      mode: input.mode,
      scannedAt,
      ...(input.iosRef ? { iosRef: input.iosRef } : {}),
      ...(input.iosCommit ? { iosCommit: input.iosCommit } : {}),
      ...(input.androidRef ? { androidRef: input.androidRef } : {}),
      ...(input.androidCommit ? { androidCommit: input.androidCommit } : {}),
      iosFileCount: input.iosFiles.length,
      androidFileCount: input.androidFiles.length,
    },
    entries: entries.slice(0, 2000),
  };
}

export function computeRealtimeEventStats(
  entries: readonly RealtimeEventEntry[],
): RealtimeEventStats {
  const byKind: Record<RealtimeEventKind, number> = {
    socket_event: 0,
    push_key: 0,
    miniapp_event: 0,
  };
  let both = 0;
  let iosOnly = 0;
  let androidOnly = 0;
  let caseMismatchCount = 0;

  for (const e of entries) {
    byKind[e.kind] += 1;
    if (e.parityStatus === 'both') both += 1;
    else if (e.parityStatus === 'ios_only') iosOnly += 1;
    else androidOnly += 1;
    if (e.caseMismatch) caseMismatchCount += 1;
  }

  return {
    total: entries.length,
    both,
    iosOnly,
    androidOnly,
    caseMismatchCount,
    byKind,
  };
}

function escapeMd(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, '\\`')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

export function exportRealtimeEventsMarkdown(
  registry: RealtimeEventsRegistryFile,
  entries: readonly RealtimeEventEntry[],
): string {
  const stats = computeRealtimeEventStats(entries);
  const lines: string[] = [
    `# Báo cáo Parity Realtime & Push — ${escapeMd(registry.branchId)}`,
    '',
    `- **Tổng:** ${stats.total} (Socket: ${stats.byKind.socket_event} · Push key: ${stats.byKind.push_key} · Mini App event: ${stats.byKind.miniapp_event})`,
    `- **Cả 2 nền tảng:** ${stats.both} · **Chỉ iOS:** ${stats.iosOnly} · **Chỉ Android:** ${stats.androidOnly} · **Lệch hoa/thường:** ${stats.caseMismatchCount}`,
    '',
    '| Loại | Tên | Parity | iOS | Android |',
    '| --- | --- | --- | --- | --- |',
  ];

  for (const e of entries) {
    const iosCol = e.ios ? `${e.ios.rawNames.join(', ')} (${e.ios.count})` : '—';
    const andCol = e.android ? `${e.android.rawNames.join(', ')} (${e.android.count})` : '—';
    const pCol = e.caseMismatch ? `${e.parityStatus} (case!)` : e.parityStatus;
    lines.push(
      `| \`${e.kind}\` | \`${escapeMd(e.name)}\` | ${pCol} | ${escapeMd(iosCol)} | ${escapeMd(andCol)} |`,
    );
  }

  return lines.join('\n');
}
