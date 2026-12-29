export type StickerFormat = 'webm' | 'webp' | 'tgs';

export type SourceType = 'telegram' | 'local';

export type ExportMode = 'convert' | 'original';

export type PresetId = 'original' | 'wechat' | 'qq' | 'custom';

export type TargetFormat = 'gif' | 'png' | 'webp';

export type PreviewBg = 'checker' | 'light' | 'dark';

export type StickerStatus = 'idle' | 'loading' | 'converting' | 'done' | 'error';

export type FfmpegLoadState = 'idle' | 'loading' | 'ready' | 'error';

export type FfmpegMode = 'mt' | 'st' | null;

export interface StickerSource {
  id: string;
  type: SourceType;
  title: string;
  packName?: string;
  createdAt: number;
}

export interface StickerItem {
  id: string;
  sourceId: string;
  name: string;
  emoji: string;
  format: StickerFormat;
  isAnimated: boolean;
  width: number;
  height: number;
  originalSizeBytes: number;
  fileId?: string;
  thumbFileId?: string;
  rawBlob?: Blob;
  previewUrl?: string;
  status: StickerStatus;
  progress: number;
  outputBlob?: Blob;
  outputPreviewUrl?: string;
  outputFormat?: TargetFormat;
  outputSizeBytes?: number;
  autoCompressedNote?: string;
  skipReason?: string;
  errorMessage?: string;
}

export interface ConvertConfig {
  exportMode: ExportMode;
  preset: PresetId;
  autoCompress: boolean;
  targetFormat: TargetFormat;
  maxSizePx: number;
  fps: number;
  alphaThreshold: number;
  sizeLimitBytes: number | null;
}

export interface PresetSpec {
  id: PresetId;
  label: string;
  focus: string;
  targetFormat: TargetFormat;
  maxSizePx: number;
  fps: number;
  alphaThreshold: number;
  autoCompress: boolean;
  sizeLimitBytes: number | null;
}

export const PRESET_SPECS: Record<PresetId, PresetSpec> = {
  original: {
    id: 'original',
    label: '原样',
    focus: '保留原始格式与画质',
    targetFormat: 'gif',
    maxSizePx: 240,
    fps: 15,
    alphaThreshold: 128,
    autoCompress: false,
    sizeLimitBytes: null,
  },
  wechat: {
    id: 'wechat',
    label: '微信',
    focus: '240px 透明 GIF · 适配微信收藏限制',
    targetFormat: 'gif',
    maxSizePx: 240,
    fps: 15,
    alphaThreshold: 128,
    autoCompress: true,
    sizeLimitBytes: 1024 * 1024,
  },
  qq: {
    id: 'qq',
    label: 'QQ',
    focus: '300px 透明 GIF · 更高清更流畅',
    targetFormat: 'gif',
    maxSizePx: 300,
    fps: 20,
    alphaThreshold: 128,
    autoCompress: true,
    sizeLimitBytes: 2 * 1024 * 1024,
  },
  custom: {
    id: 'custom',
    label: '自定义',
    focus: '自由调整格式、尺寸与帧率',
    targetFormat: 'gif',
    maxSizePx: 320,
    fps: 20,
    alphaThreshold: 128,
    autoCompress: false,
    sizeLimitBytes: null,
  },
};

export interface TokenConfig {
  token: string;
  rememberToken: boolean;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${Math.round(kb)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

const TELEGRAM_PACK_URL_RE =
  /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/addstickers\/([A-Za-z0-9_]{1,64})\/?(?:[?#].*)?$/i;

const BARE_PACK_NAME_RE = /^[A-Za-z0-9_]{1,64}$/;

const PACK_BY_BOT_SUFFIX_RE = /_by_[A-Za-z0-9_]+$/i;

export function cleanStickerPackName(packName: string): string {
  const trimmed = packName.trim();
  if (!trimmed) {
    return packName;
  }
  const cleaned = trimmed.replace(PACK_BY_BOT_SUFFIX_RE, '').trim();
  return cleaned || trimmed;
}

export function parseTelegramPackName(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  const urlMatch = trimmed.match(TELEGRAM_PACK_URL_RE);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }
  if (BARE_PACK_NAME_RE.test(trimmed)) {
    return trimmed;
  }
  return null;
}
