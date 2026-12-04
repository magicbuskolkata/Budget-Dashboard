import type { DriveFileMeta } from '../types/budget';
import { API_BASE_URL, buildApiUrl } from './apiConfig';
import {
  cacheDriveFile,
  getCachedDriveFile,
  makeDriveFileCacheKey,
  pruneCachedDriveFiles,
} from './indexedDb';

export const DEFAULT_GDRIVE_FOLDER_ID =
  (import.meta.env?.VITE_GDRIVE_FOLDER_ID || '').trim() || '112eWkpJaq_W3FOxvDN_pWYEkBVRW-KID';

export const DEFAULT_APPS_SCRIPT_URL =
  (import.meta.env?.VITE_APPS_SCRIPT_URL || '').trim() ||
  'https://script.google.com/macros/s/AKfycbx90uwVWdNED1TmW1txLi4FEZS-Nq1DyHKIEEzcQO1nYA6CkqZuF_Ad6pb6GJuekxT3bQ/exec';

export const AUTO_REFRESH_INTERVAL_MS = 60 * 1000;

export class AppsScriptGatewayError extends Error {
  public readonly code: 'HTML_RESPONSE' | 'NETWORK' | 'CORS_BLOCKED' | 'BAD_RESPONSE' | 'INVALID_FILE';

  constructor(
    message: string,
    code: 'HTML_RESPONSE' | 'NETWORK' | 'CORS_BLOCKED' | 'BAD_RESPONSE' | 'INVALID_FILE' = 'BAD_RESPONSE',
  ) {
    super(message);
    this.name = 'AppsScriptGatewayError';
    this.code = code;
  }
}

interface AppsScriptManifestResponse {
  ok?: boolean;
  version?: string;
  developer?: string;
  folderId?: string;
  folderName?: string;
  fileCount?: number;
  files?: Array<Partial<DriveFileMeta>>;
  cached?: boolean;
  generatedAt?: string;
  error?: string;
}

interface AppsScriptFileResponse {
  ok?: boolean;
  version?: string;
  developer?: string;
  folderId?: string;
  file?: Partial<DriveFileMeta> & { base64?: string };
  generatedAt?: string;
  error?: string;
}

export interface AppsScriptHealthResponse {
  ok: boolean;
  service?: string;
  version?: string;
  developer?: string;
  folderId?: string;
  folderName?: string;
  excelFileCount?: number;
  generatedAt?: string;
  error?: string;
}

function isSupportedExcelName(name: string): boolean {
  const lower = String(name || '').toLowerCase().trim();
  return lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.xlsm');
}

function buildAppsScriptActionUrl(
  action: 'manifest' | 'file' | 'health',
  params: Record<string, string> = {},
): string {
  const url = new URL(DEFAULT_APPS_SCRIPT_URL);
  url.searchParams.set('action', action);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') url.searchParams.set(k, v);
  });
  url.searchParams.set('t', String(Date.now()));
  return url.toString();
}

function canUseBackendDiagnosticProxy(): boolean {
  if (typeof window === 'undefined') return false;
  if (API_BASE_URL) return true;
  return !window.location.hostname.endsWith('github.io');
}

/**
 * Simple GET fetch with NO custom headers so Google Apps Script 302 redirects
 * to script.googleusercontent.com never trigger a CORS preflight OPTIONS request.
 * If browser CORS blocks the request (e.g. when Apps Script still serves HtmlService),
 * inspects/relays via /api/apps-script-proxy when an Express backend is running.
 */
async function fetchAppsScriptJson<T>(
  action: 'manifest' | 'file' | 'health',
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  const directUrl = buildAppsScriptActionUrl(action, params);
  let res: Response | null = null;

  try {
    res = await fetch(directUrl, {
      method: 'GET',
      mode: 'cors',
      redirect: 'follow',
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    // Direct browser fetch failed (most commonly CORS block because Apps Script still returns HtmlService HTML)
    if (canUseBackendDiagnosticProxy()) {
      const proxyParams = new URLSearchParams({ action, ...params });
      try {
        const proxyRes = await fetch(
          buildApiUrl(`/api/apps-script-proxy?${proxyParams.toString()}`),
          { method: 'GET', cache: 'no-store', signal },
        );
        const proxyCt = proxyRes.headers.get('content-type') || '';
        if (proxyCt.includes('application/json')) {
          const proxyData = (await proxyRes.json()) as {
            ok?: boolean;
            code?: string;
            error?: string;
          } & T;
          if (!proxyRes.ok || proxyData.ok === false) {
            throw new AppsScriptGatewayError(
              proxyData.error || 'Apps Script gateway returned an error.',
              proxyData.code === 'HTML_RESPONSE' ? 'HTML_RESPONSE' : 'BAD_RESPONSE',
            );
          }
          return proxyData;
        }
      } catch (proxyErr) {
        if (proxyErr instanceof AppsScriptGatewayError) {
          throw proxyErr;
        }
      }
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new AppsScriptGatewayError(
        'Your device appears offline. Reconnect to the internet and click Refresh Data.',
        'NETWORK',
      );
    }

    throw new AppsScriptGatewayError(
      'Browser CORS blocked the Google Apps Script response. Verify that Code.gs (ContentService JSON) is deployed as a NEW version in Google Apps Script with "Execute as: Me" and "Who has access: Anyone".',
      'CORS_BLOCKED',
    );
  }

  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!res.ok) {
    throw new AppsScriptGatewayError(
      `Apps Script gateway returned HTTP ${res.status}. Verify deployment is set to "Execute as: Me" and "Who has access: Anyone".`,
      'BAD_RESPONSE',
    );
  }

  if (!trimmed || trimmed.startsWith('<')) {
    throw new AppsScriptGatewayError(
      'Your Google Apps Script Web App is still serving legacy HTML (HtmlService) instead of JSON data. Update Code.gs in Google Apps Script with the JSON doGet() code and deploy a NEW version ("Execute as: Me", "Who has access: Anyone").',
      'HTML_RESPONSE',
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new AppsScriptGatewayError(
      'Apps Script endpoint returned malformed JSON data.',
      'BAD_RESPONSE',
    );
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function testAppsScriptGateway(
  signal?: AbortSignal,
): Promise<AppsScriptHealthResponse> {
  const data = await fetchAppsScriptJson<AppsScriptHealthResponse>('health', {}, signal);
  if (!data.ok) {
    throw new AppsScriptGatewayError(
      data.error || 'Apps Script health check failed.',
      'BAD_RESPONSE',
    );
  }
  return data;
}

export async function fetchDriveManifestViaAppsScript(options?: {
  bypassCache?: boolean;
  signal?: AbortSignal;
}): Promise<{
  manifest: DriveFileMeta[];
  folderName: string;
  generatedAt: string;
  cached: boolean;
  appsScriptVersion?: string;
  appsScriptDeveloper?: string;
}> {
  const bypass = options?.bypassCache !== false;
  const data = await fetchAppsScriptJson<AppsScriptManifestResponse>(
    'manifest',
    bypass ? { nocache: '1' } : {},
    options?.signal,
  );

  if (!data.ok || !Array.isArray(data.files)) {
    throw new AppsScriptGatewayError(
      data.error || 'Apps Script did not return a valid Excel file manifest.',
      'BAD_RESPONSE',
    );
  }

  const manifest: DriveFileMeta[] = [];
  data.files.forEach((f) => {
    if (!f.id || !f.name || !isSupportedExcelName(f.name)) return;
    const modifiedTime = String(f.modifiedTime || '');
    const size = String(f.size || '0');
    manifest.push({
      id: String(f.id),
      name: String(f.name),
      mimeType:
        String(f.mimeType || '') ||
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      modifiedTime,
      size,
      md5Checksum: String(f.md5Checksum || `v1|${modifiedTime}|${size}`),
    });
  });

  manifest.sort((a, b) => a.id.localeCompare(b.id));

  return {
    manifest,
    folderName: data.folderName || `Google Drive (${DEFAULT_GDRIVE_FOLDER_ID.substring(0, 8)}...)`,
    generatedAt: data.generatedAt || new Date().toISOString(),
    cached: Boolean(data.cached),
    appsScriptVersion:
      typeof data.version === 'string' && data.version.trim() ? data.version.trim() : undefined,
    appsScriptDeveloper:
      typeof data.developer === 'string' && data.developer.trim()
        ? data.developer.trim()
        : undefined,
  };
}

export function isManifestIdentical(
  a: DriveFileMeta[] | null | undefined,
  b: DriveFileMeta[] | null | undefined,
): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const sortedA = [...a].sort((x, y) => x.id.localeCompare(y.id));
  const sortedB = [...b].sort((x, y) => x.id.localeCompare(y.id));
  return sortedA.every((fa, idx) => {
    const fb = sortedB[idx];
    return (
      fa.id === fb.id &&
      fa.name === fb.name &&
      fa.mimeType === fb.mimeType &&
      fa.modifiedTime === fb.modifiedTime &&
      String(fa.size || '') === String(fb.size || '') &&
      String(fa.md5Checksum || '') === String(fb.md5Checksum || '')
    );
  });
}

export async function downloadDriveExcelFilesViaAppsScript(
  manifest: DriveFileMeta[],
  onProgress?: (percent: number, text: string) => void,
  signal?: AbortSignal,
): Promise<{
  files: File[];
  downloadedCount: number;
  cachedHitCount: number;
}> {
  let completed = 0;
  let downloadedCount = 0;
  let cachedHitCount = 0;
  const total = manifest.length;
  const files: File[] = [];

  // Sequential or bounded fetch keeps Apps Script quota & memory clean on mobile/low-RAM devices
  for (const meta of manifest) {
    const cached = await getCachedDriveFile(meta);
    let buffer: ArrayBuffer;

    if (cached && cached.buffer) {
      buffer = cached.buffer;
      cachedHitCount += 1;
    } else {
      const data = await fetchAppsScriptJson<AppsScriptFileResponse>(
        'file',
        { fileId: meta.id },
        signal,
      );

      if (!data.ok || !data.file || typeof data.file.base64 !== 'string') {
        throw new AppsScriptGatewayError(
          data.error || `Unable to read Excel file "${meta.name}" via Apps Script.`,
          'INVALID_FILE',
        );
      }

      buffer = base64ToArrayBuffer(data.file.base64);
      downloadedCount += 1;
      await cacheDriveFile(meta, buffer);
    }

    completed += 1;
    onProgress?.(
      Math.round(15 + (completed / Math.max(total, 1)) * 60),
      cached && cached.buffer
        ? `Verified cached ${meta.name} (${completed}/${total})...`
        : `Downloaded ${meta.name} (${completed}/${total})...`,
    );

    files.push(
      new File([buffer], meta.name, {
        type:
          meta.mimeType ||
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
  }

  // Evict stale cache entries from deleted or superseded files in Google Drive
  await pruneCachedDriveFiles(manifest.map(makeDriveFileCacheKey));

  return { files, downloadedCount, cachedHitCount };
}

export function formatSyncDateTime(dateObj: Date = new Date()): string {
  return `${dateObj.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}, ${dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}
