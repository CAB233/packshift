export type StickerFormat = 'webm' | 'webp' | 'tgs';

export type SourceType = 'telegram' | 'local';

export type ExportMode = 'convert' | 'original';

export type PresetId = 'wechat' | 'qq' | 'custom';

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
  description: string;
  targetFormat: TargetFormat;
  maxSizePx: number;
  fps: number;
  alphaThreshold: number;
  autoCompress: boolean;
  sizeLimitBytes: number | null;
  limitLabel: string;
}

export const PRESET_SPECS: Record<PresetId, PresetSpec> = {
  wechat: {
    id: 'wechat',
    label: '微信表情',
    description: '240px · 15fps · ≤ 1 MB',
    targetFormat: 'gif',
    maxSizePx: 240,
    fps: 15,
    alphaThreshold: 128,
    autoCompress: true,
    sizeLimitBytes: 1024 * 1024,
    limitLabel: '≤ 1 MB',
  },
  qq: {
    id: 'qq',
    label: 'QQ 表情',
    description: '300px · 20fps · ≤ 2 MB',
    targetFormat: 'gif',
    maxSizePx: 300,
    fps: 20,
    alphaThreshold: 128,
    autoCompress: true,
    sizeLimitBytes: 2 * 1024 * 1024,
    limitLabel: '≤ 2 MB',
  },
  custom: {
    id: 'custom',
    label: '自定义',
    description: '320px · 20fps · 不限体积',
    targetFormat: 'gif',
    maxSizePx: 320,
    fps: 20,
    alphaThreshold: 128,
    autoCompress: false,
    sizeLimitBytes: null,
    limitLabel: '不限体积',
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
