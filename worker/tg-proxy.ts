export const SECURITY_HEADERS: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{20,80}$/;
const PACK_NAME_RE = /^[A-Za-z0-9_]{1,64}$/;
const PACK_URL_RE =
  /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:addstickers|addemoji)\/([A-Za-z0-9_]{1,64})\/?(?:[?#].*)?$/i;
const FILE_ID_RE = /^[A-Za-z0-9_-]{8,160}$/;
const MAX_JSON_BODY_BYTES = 16 * 1024;

interface TelegramThumbnailRaw {
  file_id?: unknown;
}

interface TelegramStickerRaw {
  file_id?: unknown;
  file_unique_id?: unknown;
  thumbnail?: TelegramThumbnailRaw;
  thumb?: TelegramThumbnailRaw;
  emoji?: unknown;
  width?: unknown;
  height?: unknown;
  file_size?: unknown;
  is_animated?: unknown;
  is_video?: unknown;
}

interface TelegramStickerSetRaw {
  name?: unknown;
  title?: unknown;
  stickers?: unknown;
}

interface TelegramFileRaw {
  file_path?: unknown;
}

interface TelegramEnvelope<T> {
  ok?: unknown;
  result?: T;
  error_code?: unknown;
  description?: unknown;
}

export interface ProxyStickerMeta {
  fileId: string;
  fileUniqueId: string;
  thumbFileId?: string;
  emoji: string;
  width: number;
  height: number;
  fileSize?: number;
  format: 'webm' | 'webp' | 'tgs';
  isAnimated: boolean;
}

export function withIsolationHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function apiJson(data: unknown, status = 200): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    ...SECURITY_HEADERS,
  });
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

function apiError(status: number, code: string, message: string): Response {
  return apiJson(
    {
      ok: false,
      code,
      message,
    },
    status,
  );
}

function parseBotToken(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return BOT_TOKEN_RE.test(trimmed) ? trimmed : null;
}

function parsePackName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const urlMatch = trimmed.match(PACK_URL_RE);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }
  return PACK_NAME_RE.test(trimmed) ? trimmed : null;
}

function parseFileId(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return FILE_ID_RE.test(trimmed) ? trimmed : null;
}

function isSafeTelegramFilePath(filePath: unknown): filePath is string {
  if (typeof filePath !== 'string') {
    return false;
  }
  if (filePath.length === 0 || filePath.length > 512) {
    return false;
  }
  if (filePath.startsWith('/') || filePath.startsWith('\\')) {
    return false;
  }
  if (
    filePath.includes('..') ||
    filePath.includes('\\') ||
    filePath.includes('?') ||
    filePath.includes('#') ||
    filePath.includes('://')
  ) {
    return false;
  }
  // Reject whitespace and ASCII control characters
  for (let i = 0; i < filePath.length; i += 1) {
    const code = filePath.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return false;
    }
  }
  const segments = filePath.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

function resolveStickerContentType(filePath: string, upstreamContentType: string | null): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.webm')) {
    return 'video/webm';
  }
  if (lower.endsWith('.webp')) {
    return 'image/webp';
  }
  if (lower.endsWith('.tgs')) {
    return 'application/x-tgsticker';
  }
  if (lower.endsWith('.png')) {
    return 'image/png';
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (lower.endsWith('.gif')) {
    return 'image/gif';
  }
  const cleaned = upstreamContentType?.trim();
  return cleaned && cleaned.length > 0 ? cleaned : 'application/octet-stream';
}

function mapTelegramError(
  httpStatus: number,
  errorCode?: unknown,
  description?: unknown,
): Response {
  const numericCode = typeof errorCode === 'number' ? errorCode : undefined;
  const desc = typeof description === 'string' ? description.trim() : '';
  const descLower = desc.toLowerCase();

  if (
    httpStatus === 401 ||
    numericCode === 401 ||
    descLower.includes('unauthorized') ||
    ((httpStatus === 404 || numericCode === 404) && descLower === 'not found')
  ) {
    return apiError(401, 'UNAUTHORIZED', 'Token 无效');
  }

  if (
    descLower.includes('stickerset_invalid') ||
    descLower.includes('sticker set not found') ||
    descLower.includes('stickerset not found')
  ) {
    return apiError(404, 'STICKER_SET_NOT_FOUND', '贴纸包不存在');
  }

  if (httpStatus === 429 || numericCode === 429) {
    return apiError(429, 'RATE_LIMITED', '请求过于频繁，请稍后重试');
  }

  if (descLower.includes('file is too big')) {
    return apiError(400, 'FILE_TOO_BIG', '文件过大，超出 Telegram 限制');
  }

  if (httpStatus === 400 || numericCode === 400) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  if (httpStatus === 404 || numericCode === 404) {
    return apiError(404, 'NOT_FOUND', '贴纸包不存在');
  }

  return apiError(502, 'UPSTREAM_ERROR', 'Telegram 请求失败');
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const rawText = await request.text();
    if (rawText.length === 0 || rawText.length > MAX_JSON_BODY_BYTES) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawText);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function handleStickerSet(request: Request, url: URL): Promise<Response> {
  if (request.method !== 'POST') {
    return apiError(405, 'METHOD_NOT_ALLOWED', '仅支持 POST 请求');
  }
  if (url.searchParams.has('token')) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const body = await readJsonObject(request);
  if (!body) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const token = parseBotToken(body.token);
  const name = parsePackName(body.name);
  if (!token || !name) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const endpoint = `${TELEGRAM_API_ORIGIN}/bot${token}/getStickerSet?name=${encodeURIComponent(name)}`;
  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });
  } catch {
    return apiError(502, 'UPSTREAM_ERROR', 'Telegram 请求失败');
  }

  let payload: TelegramEnvelope<TelegramStickerSetRaw>;
  try {
    payload = (await upstream.json()) as TelegramEnvelope<TelegramStickerSetRaw>;
  } catch {
    return mapTelegramError(upstream.status);
  }

  if (!upstream.ok || payload.ok !== true || !payload.result) {
    return mapTelegramError(upstream.status, payload.error_code, payload.description);
  }

  const rawStickers = Array.isArray(payload.result.stickers)
    ? (payload.result.stickers as TelegramStickerRaw[])
    : [];

  const stickers: ProxyStickerMeta[] = [];
  for (const item of rawStickers) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.file_id !== 'string' ||
      typeof item.file_unique_id !== 'string'
    ) {
      continue;
    }
    const isVideo = Boolean(item.is_video);
    const isAnimatedFlag = Boolean(item.is_animated);
    const format: ProxyStickerMeta['format'] = isVideo ? 'webm' : isAnimatedFlag ? 'tgs' : 'webp';
    const thumbFileId =
      typeof item.thumbnail?.file_id === 'string' && item.thumbnail.file_id.length > 0
        ? item.thumbnail.file_id
        : typeof item.thumb?.file_id === 'string' && item.thumb.file_id.length > 0
          ? item.thumb.file_id
          : undefined;

    const mapped: ProxyStickerMeta = {
      fileId: item.file_id,
      fileUniqueId: item.file_unique_id,
      emoji: typeof item.emoji === 'string' ? item.emoji : '',
      width: typeof item.width === 'number' && item.width > 0 ? item.width : 512,
      height: typeof item.height === 'number' && item.height > 0 ? item.height : 512,
      format,
      isAnimated: Boolean(isVideo || isAnimatedFlag),
    };
    if (thumbFileId !== undefined) {
      mapped.thumbFileId = thumbFileId;
    }
    if (typeof item.file_size === 'number' && Number.isFinite(item.file_size)) {
      mapped.fileSize = item.file_size;
    }
    stickers.push(mapped);
  }

  const resolvedName =
    typeof payload.result.name === 'string' && payload.result.name.length > 0
      ? payload.result.name
      : name;
  const resolvedTitle =
    typeof payload.result.title === 'string' && payload.result.title.length > 0
      ? payload.result.title
      : resolvedName;

  return apiJson({
    ok: true,
    name: resolvedName,
    title: resolvedTitle,
    stickers,
  });
}

async function handleFile(request: Request, url: URL): Promise<Response> {
  if (request.method !== 'POST') {
    return apiError(405, 'METHOD_NOT_ALLOWED', '仅支持 POST 请求');
  }
  if (url.searchParams.has('token')) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const body = await readJsonObject(request);
  if (!body) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const token = parseBotToken(body.token);
  const fileId = parseFileId(body.fileId);
  if (!token || !fileId) {
    return apiError(400, 'INVALID_PARAMS', '参数无效');
  }

  const getFileUrl = `${TELEGRAM_API_ORIGIN}/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`;
  let metaResponse: Response;
  try {
    metaResponse = await fetch(getFileUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });
  } catch {
    return apiError(502, 'UPSTREAM_ERROR', 'Telegram 请求失败');
  }

  let metaPayload: TelegramEnvelope<TelegramFileRaw>;
  try {
    metaPayload = (await metaResponse.json()) as TelegramEnvelope<TelegramFileRaw>;
  } catch {
    return mapTelegramError(metaResponse.status);
  }

  if (!metaResponse.ok || metaPayload.ok !== true || !metaPayload.result) {
    return mapTelegramError(metaResponse.status, metaPayload.error_code, metaPayload.description);
  }

  const filePath = metaPayload.result.file_path;
  if (!isSafeTelegramFilePath(filePath)) {
    return apiError(502, 'INVALID_FILE_PATH', 'Telegram 请求失败');
  }

  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const downloadUrl = `${TELEGRAM_API_ORIGIN}/file/bot${token}/${encodedPath}`;

  let fileResponse: Response;
  try {
    fileResponse = await fetch(downloadUrl, {
      method: 'GET',
    });
  } catch {
    return apiError(502, 'UPSTREAM_ERROR', 'Telegram 请求失败');
  }

  if (!fileResponse.ok) {
    if (fileResponse.status === 401) {
      return apiError(401, 'UNAUTHORIZED', 'Token 无效');
    }
    if (fileResponse.status === 404) {
      return apiError(404, 'FILE_NOT_FOUND', '贴纸文件不存在');
    }
    return apiError(502, 'UPSTREAM_ERROR', 'Telegram 请求失败');
  }

  const headers = new Headers({
    'Content-Type': resolveStickerContentType(filePath, fileResponse.headers.get('content-type')),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    ...SECURITY_HEADERS,
  });

  const contentLength = fileResponse.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  return new Response(fileResponse.body, {
    status: 200,
    headers,
  });
}

export async function handleTelegramProxyRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/tg/')) {
    return apiError(404, 'NOT_FOUND', '接口不存在');
  }

  const action = url.pathname.slice('/api/tg/'.length);

  switch (action) {
    case 'health': {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return apiError(405, 'METHOD_NOT_ALLOWED', '不支持的请求方法');
      }
      return apiJson({ ok: true }, 200);
    }
    case 'sticker-set':
      return handleStickerSet(request, url);
    case 'file':
      return handleFile(request, url);
    default:
      return apiError(404, 'NOT_FOUND', '接口不存在');
  }
}
