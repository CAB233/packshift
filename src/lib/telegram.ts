import { parseTelegramPackName, type StickerFormat } from '@/types/sticker';

export interface TelegramStickerMeta {
  fileId: string;
  fileUniqueId: string;
  thumbFileId?: string;
  emoji: string;
  width: number;
  height: number;
  fileSize?: number;
  format: StickerFormat;
  isAnimated: boolean;
}

export interface TelegramStickerSetResponse {
  name: string;
  title: string;
  stickers: TelegramStickerMeta[];
}

export class TelegramApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'TelegramApiError';
    this.status = status;
    this.code = code;
  }
}

const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{20,80}$/;
const FILE_ID_RE = /^[A-Za-z0-9_-]{8,160}$/;

interface ProxyErrorBody {
  code?: unknown;
  message?: unknown;
}

interface ProxyStickerSetBody {
  ok?: unknown;
  name?: unknown;
  title?: unknown;
  stickers?: unknown;
}

function validateBotToken(token: string): string {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new TelegramApiError('请先填写 Bot Token', 400, 'MISSING_TOKEN');
  }
  if (!BOT_TOKEN_RE.test(trimmed)) {
    throw new TelegramApiError('Token 无效', 400, 'INVALID_TOKEN');
  }
  return trimmed;
}

function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  return error instanceof Error && error.name === 'AbortError';
}

function defaultErrorMessage(status: number, context: 'sticker-set' | 'file'): string {
  if (status === 401) {
    return 'Token 无效';
  }
  if (status === 404) {
    return context === 'sticker-set' ? '贴纸包不存在' : '贴纸文件不存在';
  }
  if (status === 400) {
    return '参数无效';
  }
  if (status === 429) {
    return '请求过于频繁，请稍后重试';
  }
  return 'Telegram 请求失败';
}

async function parseErrorResponse(
  response: Response,
  context: 'sticker-set' | 'file',
): Promise<TelegramApiError> {
  try {
    const data = (await response.json()) as ProxyErrorBody;
    const message =
      typeof data.message === 'string' && data.message.trim().length > 0
        ? data.message.trim()
        : defaultErrorMessage(response.status, context);
    const code =
      typeof data.code === 'string' && data.code.trim().length > 0
        ? data.code.trim()
        : 'REQUEST_FAILED';
    return new TelegramApiError(message, response.status, code);
  } catch {
    return new TelegramApiError(
      defaultErrorMessage(response.status, context),
      response.status,
      'REQUEST_FAILED',
    );
  }
}

export async function fetchTelegramStickerSet(
  token: string,
  packInput: string,
  signal?: AbortSignal,
): Promise<TelegramStickerSetResponse> {
  const cleanToken = validateBotToken(token);
  const packName = parseTelegramPackName(packInput);
  if (!packName) {
    throw new TelegramApiError('参数无效', 400, 'INVALID_PACK_NAME');
  }

  let response: Response;
  try {
    response = await fetch('/api/tg/sticker-set', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: cleanToken,
        name: packName,
      }),
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }
    throw new TelegramApiError('Telegram 请求失败', 0, 'NETWORK_ERROR');
  }

  if (!response.ok) {
    throw await parseErrorResponse(response, 'sticker-set');
  }

  let data: ProxyStickerSetBody;
  try {
    data = (await response.json()) as ProxyStickerSetBody;
  } catch {
    throw new TelegramApiError('Telegram 请求失败', 502, 'INVALID_RESPONSE');
  }

  if (
    data.ok !== true ||
    typeof data.name !== 'string' ||
    typeof data.title !== 'string' ||
    !Array.isArray(data.stickers)
  ) {
    throw new TelegramApiError('Telegram 请求失败', 502, 'INVALID_RESPONSE');
  }

  return {
    name: data.name,
    title: data.title,
    stickers: data.stickers as TelegramStickerMeta[],
  };
}

export async function fetchTelegramFileBlob(
  token: string,
  fileId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const cleanToken = validateBotToken(token);
  const cleanFileId = fileId.trim();
  if (!FILE_ID_RE.test(cleanFileId)) {
    throw new TelegramApiError('参数无效', 400, 'INVALID_FILE_ID');
  }

  let response: Response;
  try {
    response = await fetch('/api/tg/file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: cleanToken,
        fileId: cleanFileId,
      }),
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }
    throw new TelegramApiError('Telegram 请求失败', 0, 'NETWORK_ERROR');
  }

  if (!response.ok) {
    throw await parseErrorResponse(response, 'file');
  }

  return response.blob();
}
