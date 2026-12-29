import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { convertStickerBlob } from '@/lib/ffmpeg-engine';
import { TelegramApiError, fetchTelegramFileBlob, fetchTelegramStickerSet } from '@/lib/telegram';
import { exportStickersZip, triggerBlobDownload } from '@/lib/zip-export';
import {
  PRESET_SPECS,
  cleanStickerPackName,
  parseTelegramPackName,
  type ConvertConfig,
  type FfmpegLoadState,
  type FfmpegMode,
  type PresetId,
  type PreviewBg,
  type StickerFormat,
  type StickerItem,
  type StickerSource,
  type TokenConfig,
} from '@/types/sticker';

const TOKEN_STORAGE_KEY = 'sticker_convert_tg_token';
const FETCH_CONCURRENCY = 4;

export type DownloadKind = 'auto' | 'converted' | 'original';

export interface StickerStudioState {
  sources: StickerSource[];
  stickers: StickerItem[];
  selectedIds: Set<string>;
  selectedStickers: StickerItem[];
  tokenConfig: TokenConfig;
  needsTokenOnboarding: boolean;
  dismissTokenOnboarding: () => void;
  setToken: (token: string) => void;
  setRememberToken: (remember: boolean) => void;
  saveTokenConfig: (token: string, remember: boolean) => void;
  clearToken: () => void;
  convertConfig: ConvertConfig;
  applyPreset: (preset: PresetId) => void;
  updateConvertConfig: (patch: Partial<ConvertConfig>) => void;
  previewBg: PreviewBg;
  setPreviewBg: (bg: PreviewBg) => void;
  isFetchingPack: boolean;
  fetchTelegramPack: (input: string) => Promise<boolean>;
  addLocalFiles: (files: FileList | File[]) => void;
  removeSource: (sourceId: string) => void;
  clearAll: () => void;
  toggleSelect: (id: string) => void;
  selectAll: () => void;
  deselectAll: () => void;
  selectBySource: (sourceId: string, selected: boolean) => void;
  ffmpegState: FfmpegLoadState;
  ffmpegMode: FfmpegMode;
  isConverting: boolean;
  isDownloading: boolean;
  convertSelected: () => Promise<void>;
  convertSingle: (id: string) => Promise<void>;
  downloadSingle: (id: string, kind?: DownloadKind) => Promise<void>;
  downloadConverted: () => Promise<void>;
  downloadOriginal: () => Promise<void>;
}

function readStoredToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

function writeStoredToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (trimmed) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function removeStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function buildConfigFromPreset(preset: PresetId): ConvertConfig {
  const spec = PRESET_SPECS[preset];
  return {
    exportMode: preset === 'original' ? 'original' : 'convert',
    preset: spec.id,
    autoCompress: spec.autoCompress,
    targetFormat: spec.targetFormat,
    maxSizePx: spec.maxSizePx,
    fps: spec.fps,
    alphaThreshold: spec.alphaThreshold,
    sizeLimitBytes: spec.sizeLimitBytes,
  };
}

function getConfigSignature(config: ConvertConfig): string {
  return [
    config.targetFormat,
    config.maxSizePx,
    config.fps,
    config.alphaThreshold,
    config.autoCompress ? '1' : '0',
    config.sizeLimitBytes ?? 'none',
  ].join('|');
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function detectLocalFormat(file: File): StickerFormat | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.webm') || file.type === 'video/webm') {
    return 'webm';
  }
  if (lower.endsWith('.webp') || file.type === 'image/webp') {
    return 'webp';
  }
  if (lower.endsWith('.tgs')) {
    return 'tgs';
  }
  return null;
}

function stripFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

function getTelegramErrorToast(err: unknown): string {
  if (err instanceof TelegramApiError) {
    const msg = err.message || '';
    const lower = msg.toLowerCase();
    const status =
      'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : undefined;

    if (status === 401 || lower.includes('unauthorized') || lower.includes('token')) {
      return 'Token 无效';
    }
    if (status === 404 || lower.includes('stickerset_invalid') || lower.includes('not found')) {
      return '贴纸包不存在';
    }
    return msg || '导入失败';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return '导入失败';
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      if (signal?.aborted) {
        return;
      }
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  const tasks: Array<Promise<void>> = [];
  for (let i = 0; i < workerCount; i++) {
    tasks.push(next());
  }
  await Promise.all(tasks);
}

export function useStickerStudio(): StickerStudioState {
  const [initialToken] = useState<string>(() => readStoredToken());

  const [sources, setSources] = useState<StickerSource[]>([]);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [tokenConfig, setTokenConfig] = useState<TokenConfig>(() => ({
    token: initialToken,
    rememberToken: true,
  }));
  const [needsTokenOnboarding, setNeedsTokenOnboarding] = useState<boolean>(
    () => initialToken.length === 0,
  );

  const [convertConfig, setConvertConfig] = useState<ConvertConfig>(() =>
    buildConfigFromPreset('original'),
  );
  const [previewBg, setPreviewBg] = useState<PreviewBg>('checker');

  const [isFetchingPack, setIsFetchingPack] = useState(false);
  const [ffmpegState, setFfmpegState] = useState<FfmpegLoadState>('idle');
  const [ffmpegMode, setFfmpegMode] = useState<FfmpegMode>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  // Refs for latest state inside async flows and resource lifecycle management.
  const sourcesRef = useRef(sources);
  const stickersRef = useRef(stickers);
  const selectedIdsRef = useRef(selectedIds);
  const tokenConfigRef = useRef(tokenConfig);
  const convertConfigRef = useRef(convertConfig);
  const isConvertingRef = useRef(isConverting);
  const isDownloadingRef = useRef(isDownloading);

  // Keep refs synchronized with latest state for async callbacks without mutating during render.
  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  useEffect(() => {
    stickersRef.current = stickers;
  }, [stickers]);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  useEffect(() => {
    tokenConfigRef.current = tokenConfig;
  }, [tokenConfig]);

  useEffect(() => {
    convertConfigRef.current = convertConfig;
  }, [convertConfig]);

  useEffect(() => {
    isConvertingRef.current = isConverting;
  }, [isConverting]);

  useEffect(() => {
    isDownloadingRef.current = isDownloading;
  }, [isDownloading]);

  const objectUrlsRef = useRef<Set<string>>(new Set());
  const activeSourceIdsRef = useRef<Set<string>>(new Set());
  const sourceAbortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const rawBlobCacheRef = useRef<Map<string, Blob>>(new Map());
  const inFlightRawBlobsRef = useRef<Map<string, Promise<Blob>>>(new Map());
  const convertedConfigSigRef = useRef<Map<string, string>>(new Map());

  const createTrackedUrl = useCallback((blob: Blob): string => {
    const url = URL.createObjectURL(blob);
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  const revokeTrackedUrl = useCallback((url?: string): void => {
    if (!url) {
      return;
    }
    if (objectUrlsRef.current.has(url)) {
      objectUrlsRef.current.delete(url);
    }
    URL.revokeObjectURL(url);
  }, []);

  // Revoke all created object URLs and abort pending network fetches on unmount.
  useEffect(() => {
    const activeSourceIds = activeSourceIdsRef.current;
    const abortControllers = sourceAbortControllersRef.current;
    const objectUrls = objectUrlsRef.current;
    const rawBlobCache = rawBlobCacheRef.current;
    const inFlightRawBlobs = inFlightRawBlobsRef.current;
    const convertedConfigSig = convertedConfigSigRef.current;

    return () => {
      activeSourceIds.clear();
      for (const controller of abortControllers.values()) {
        controller.abort();
      }
      abortControllers.clear();

      for (const url of objectUrls) {
        URL.revokeObjectURL(url);
      }
      objectUrls.clear();
      rawBlobCache.clear();
      inFlightRawBlobs.clear();
      convertedConfigSig.clear();
    };
  }, []);

  const updateStickerById = useCallback(
    (id: string, updater: (item: StickerItem) => StickerItem) => {
      setStickers((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (item.id !== id) {
            return item;
          }
          changed = true;
          return updater(item);
        });
        return changed ? next : prev;
      });
    },
    [],
  );

  const dismissTokenOnboarding = useCallback(() => {
    setNeedsTokenOnboarding(false);
  }, []);

  const setToken = useCallback((token: string) => {
    setTokenConfig((prev) => {
      const next = { ...prev, token };
      if (prev.rememberToken) {
        writeStoredToken(token);
      }
      return next;
    });
  }, []);

  const setRememberToken = useCallback((remember: boolean) => {
    setTokenConfig((prev) => {
      if (remember) {
        writeStoredToken(prev.token);
      } else {
        removeStoredToken();
      }
      return { ...prev, rememberToken: remember };
    });
  }, []);

  const saveTokenConfig = useCallback((token: string, remember: boolean) => {
    const trimmed = token.trim();
    const nextConfig: TokenConfig = { token: trimmed, rememberToken: remember };
    tokenConfigRef.current = nextConfig;
    setTokenConfig(nextConfig);
    if (remember && trimmed) {
      writeStoredToken(trimmed);
    } else {
      removeStoredToken();
    }
    setNeedsTokenOnboarding(false);
    if (trimmed) {
      toast.success('Token 已保存');
    }
  }, []);

  const clearToken = useCallback(() => {
    removeStoredToken();
    tokenConfigRef.current = { ...tokenConfigRef.current, token: '' };
    setTokenConfig((prev) => ({ ...prev, token: '' }));
    toast.info('已清除 Token');
  }, []);

  const applyPreset = useCallback((preset: PresetId) => {
    const next = buildConfigFromPreset(preset);
    convertConfigRef.current = next;
    setConvertConfig(next);
  }, []);

  const updateConvertConfig = useCallback((patch: Partial<ConvertConfig>) => {
    setConvertConfig((prev) => {
      const isEditingConvertParam =
        patch.targetFormat !== undefined ||
        patch.maxSizePx !== undefined ||
        patch.fps !== undefined ||
        patch.alphaThreshold !== undefined ||
        patch.autoCompress !== undefined ||
        patch.sizeLimitBytes !== undefined;

      const nextPreset =
        patch.preset ??
        (isEditingConvertParam && prev.preset === 'original' ? 'custom' : prev.preset);
      const nextExportMode =
        patch.exportMode ??
        (isEditingConvertParam || nextPreset !== 'original' ? 'convert' : 'original');

      return {
        ...prev,
        ...patch,
        preset: nextPreset,
        exportMode: nextExportMode,
      };
    });
  }, []);

  const ensureRawBlob = useCallback(
    async (sticker: StickerItem): Promise<Blob> => {
      const cached = rawBlobCacheRef.current.get(sticker.id);
      if (cached) {
        return cached;
      }
      const latest = stickersRef.current.find((s) => s.id === sticker.id);
      if (latest?.rawBlob) {
        rawBlobCacheRef.current.set(sticker.id, latest.rawBlob);
        return latest.rawBlob;
      }
      if (sticker.rawBlob) {
        rawBlobCacheRef.current.set(sticker.id, sticker.rawBlob);
        return sticker.rawBlob;
      }

      const existingPromise = inFlightRawBlobsRef.current.get(sticker.id);
      if (existingPromise) {
        return await existingPromise;
      }

      if (!sticker.fileId) {
        throw new Error('缺少贴纸源文件');
      }

      const token = tokenConfigRef.current.token.trim();
      if (!token) {
        setNeedsTokenOnboarding(true);
        throw new Error('请先配置 Bot Token');
      }

      const controller = sourceAbortControllersRef.current.get(sticker.sourceId);
      const promise = fetchTelegramFileBlob(token, sticker.fileId, controller?.signal)
        .then((blob) => {
          if (activeSourceIdsRef.current.has(sticker.sourceId) && !controller?.signal.aborted) {
            rawBlobCacheRef.current.set(sticker.id, blob);
            const existingPreview = stickersRef.current.find(
              (s) => s.id === sticker.id,
            )?.previewUrl;
            const previewUrl =
              sticker.format !== 'tgs' && !existingPreview ? createTrackedUrl(blob) : undefined;
            updateStickerById(sticker.id, (current) => ({
              ...current,
              rawBlob: blob,
              originalSizeBytes: blob.size || current.originalSizeBytes,
              previewUrl: current.previewUrl ?? previewUrl,
              status: current.status === 'loading' ? 'idle' : current.status,
            }));
          }
          return blob;
        })
        .finally(() => {
          inFlightRawBlobsRef.current.delete(sticker.id);
        });

      inFlightRawBlobsRef.current.set(sticker.id, promise);
      return await promise;
    },
    [createTrackedUrl, updateStickerById],
  );

  const fetchTelegramPack = useCallback(
    async (input: string): Promise<boolean> => {
      const token = tokenConfigRef.current.token.trim();
      if (!token) {
        setNeedsTokenOnboarding(true);
        toast.error('请先配置 Bot Token');
        return false;
      }

      const parsedPackName = parseTelegramPackName(input);
      if (!parsedPackName) {
        toast.error('贴纸包链接无效');
        return false;
      }

      setIsFetchingPack(true);
      const controller = new AbortController();

      try {
        const pack = await fetchTelegramStickerSet(token, input.trim(), controller.signal);
        const sourceId = createId('tg');
        activeSourceIdsRef.current.add(sourceId);
        sourceAbortControllersRef.current.set(sourceId, controller);

        const cleanPackName = cleanStickerPackName(pack.name);
        const source: StickerSource = {
          id: sourceId,
          type: 'telegram',
          title: pack.title || cleanPackName,
          packName: pack.name,
          createdAt: Date.now(),
        };

        const newStickers: StickerItem[] = pack.stickers.map((s, index) => {
          const indexLabel = String(index + 1).padStart(2, '0');
          const needsInitialLoad = s.format === 'tgs' ? Boolean(s.thumbFileId) : true;
          return {
            id: `${sourceId}_${index}_${s.fileUniqueId}`,
            sourceId,
            name: `${cleanPackName}_${indexLabel}`,
            emoji: s.emoji || '',
            format: s.format,
            isAnimated: s.isAnimated,
            width: s.width,
            height: s.height,
            originalSizeBytes: s.fileSize ?? 0,
            fileId: s.fileId,
            thumbFileId: s.thumbFileId,
            status: needsInitialLoad ? 'loading' : 'idle',
            progress: 0,
            skipReason: s.format === 'tgs' ? '原样' : undefined,
          };
        });

        setSources((prev) => [...prev, source]);
        setStickers((prev) => [...prev, ...newStickers]);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const item of newStickers) {
            next.add(item.id);
          }
          return next;
        });

        toast.success(`已导入 ${newStickers.length} 张`);

        // Stream sticker blobs & TGS thumbnails in the background with bounded concurrency=4.
        void runWithConcurrency(
          newStickers,
          FETCH_CONCURRENCY,
          async (item) => {
            if (controller.signal.aborted) {
              return;
            }
            try {
              if (item.format === 'tgs') {
                if (!item.thumbFileId) {
                  return;
                }
                const thumbBlob = await fetchTelegramFileBlob(
                  token,
                  item.thumbFileId,
                  controller.signal,
                );
                if (controller.signal.aborted || !activeSourceIdsRef.current.has(sourceId)) {
                  return;
                }
                const existingPreview = stickersRef.current.find(
                  (s) => s.id === item.id,
                )?.previewUrl;
                if (existingPreview) {
                  revokeTrackedUrl(existingPreview);
                }
                const thumbUrl = createTrackedUrl(thumbBlob);
                updateStickerById(item.id, (current) => ({
                  ...current,
                  previewUrl: thumbUrl,
                  status: current.status === 'loading' ? 'idle' : current.status,
                }));
                return;
              }

              await ensureRawBlob(item);
            } catch {
              if (controller.signal.aborted) {
                return;
              }
              updateStickerById(item.id, (current) => ({
                ...current,
                status: current.format === 'tgs' ? 'idle' : 'error',
                errorMessage: current.format === 'tgs' ? undefined : '加载失败',
              }));
            }
          },
          controller.signal,
        );

        return true;
      } catch (err) {
        if (controller.signal.aborted) {
          return false;
        }
        toast.error(getTelegramErrorToast(err));
        return false;
      } finally {
        setIsFetchingPack(false);
      }
    },
    [createTrackedUrl, ensureRawBlob, revokeTrackedUrl, updateStickerById],
  );

  const addLocalFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) {
        return;
      }

      const validEntries: Array<{ file: File; format: StickerFormat }> = [];
      for (const file of list) {
        const format = detectLocalFormat(file);
        if (format) {
          validEntries.push({ file, format });
        }
      }

      if (validEntries.length === 0) {
        toast.error('仅支持 .webm / .webp / .tgs');
        return;
      }

      const sourceId = createId('local');
      activeSourceIdsRef.current.add(sourceId);
      const source: StickerSource = {
        id: sourceId,
        type: 'local',
        title:
          validEntries.length === 1
            ? validEntries[0].file.name
            : `本地文件 (${validEntries.length})`,
        createdAt: Date.now(),
      };

      const newStickers: StickerItem[] = validEntries.map(({ file, format }, index) => {
        const id = `${sourceId}_${index}`;
        rawBlobCacheRef.current.set(id, file);
        return {
          id,
          sourceId,
          name: stripFileExtension(file.name),
          emoji: '',
          format,
          isAnimated: format === 'webm' || format === 'tgs',
          width: 0,
          height: 0,
          originalSizeBytes: file.size,
          rawBlob: file,
          previewUrl: format === 'tgs' ? undefined : createTrackedUrl(file),
          status: 'idle',
          progress: 0,
          skipReason: format === 'tgs' ? '原样' : undefined,
        };
      });

      setSources((prev) => [...prev, source]);
      setStickers((prev) => [...prev, ...newStickers]);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const item of newStickers) {
          next.add(item.id);
        }
        return next;
      });

      toast.success(`已导入 ${newStickers.length} 张`);
    },
    [createTrackedUrl],
  );

  const removeSource = useCallback(
    (sourceId: string) => {
      activeSourceIdsRef.current.delete(sourceId);
      const controller = sourceAbortControllersRef.current.get(sourceId);
      if (controller) {
        controller.abort();
        sourceAbortControllersRef.current.delete(sourceId);
      }

      const removedIds = new Set<string>();
      for (const sticker of stickersRef.current) {
        if (sticker.sourceId === sourceId) {
          removedIds.add(sticker.id);
          revokeTrackedUrl(sticker.previewUrl);
          revokeTrackedUrl(sticker.outputPreviewUrl);
          rawBlobCacheRef.current.delete(sticker.id);
          inFlightRawBlobsRef.current.delete(sticker.id);
          convertedConfigSigRef.current.delete(sticker.id);
        }
      }

      setSources((prev) => prev.filter((s) => s.id !== sourceId));
      setStickers((prev) => prev.filter((s) => s.sourceId !== sourceId));
      setSelectedIds((prev) => {
        if (removedIds.size === 0) {
          return prev;
        }
        const next = new Set(prev);
        for (const id of removedIds) {
          next.delete(id);
        }
        return next;
      });
    },
    [revokeTrackedUrl],
  );

  const clearAll = useCallback(() => {
    activeSourceIdsRef.current.clear();
    for (const controller of sourceAbortControllersRef.current.values()) {
      controller.abort();
    }
    sourceAbortControllersRef.current.clear();

    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current.clear();
    rawBlobCacheRef.current.clear();
    inFlightRawBlobsRef.current.clear();
    convertedConfigSigRef.current.clear();

    setSources([]);
    setStickers([]);
    setSelectedIds(new Set());
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(stickersRef.current.map((s) => s.id)));
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const selectBySource = useCallback((sourceId: string, selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const sticker of stickersRef.current) {
        if (sticker.sourceId === sourceId) {
          if (selected) {
            next.add(sticker.id);
          } else {
            next.delete(sticker.id);
          }
        }
      }
      return next;
    });
  }, []);

  const convertOneSticker = useCallback(
    async (
      id: string,
      config: ConvertConfig,
    ): Promise<
      | { outcome: 'converted'; blob: Blob; format: ConvertConfig['targetFormat'] }
      | { outcome: 'skipped' }
      | { outcome: 'failed' }
    > => {
      const current = stickersRef.current.find((s) => s.id === id);
      if (!current) {
        return { outcome: 'failed' };
      }

      if (current.format === 'tgs') {
        updateStickerById(id, (item) => ({
          ...item,
          status: 'idle',
          progress: 0,
          skipReason: '原样',
        }));
        return { outcome: 'skipped' };
      }

      let rawBlob: Blob;
      try {
        rawBlob = await ensureRawBlob(current);
      } catch (err) {
        updateStickerById(id, (item) => ({
          ...item,
          status: 'error',
          progress: 0,
          errorMessage: err instanceof Error ? err.message : '原图加载失败',
        }));
        return { outcome: 'failed' };
      }

      if (!activeSourceIdsRef.current.has(current.sourceId)) {
        return { outcome: 'failed' };
      }

      updateStickerById(id, (item) => ({
        ...item,
        status: 'converting',
        progress: 1,
        errorMessage: undefined,
        skipReason: undefined,
      }));

      let lastPct = 1;
      try {
        const result = await convertStickerBlob(rawBlob, current.format, config, {
          onLoadState: (state, mode) => {
            setFfmpegState(state);
            setFfmpegMode(mode);
          },
          onProgress: (pct) => {
            const rounded = Math.max(1, Math.min(99, Math.round(pct)));
            if (rounded === lastPct) {
              return;
            }
            lastPct = rounded;
            updateStickerById(id, (item) =>
              item.status === 'converting' ? { ...item, progress: rounded } : item,
            );
          },
        });

        if (!activeSourceIdsRef.current.has(current.sourceId)) {
          return { outcome: 'failed' };
        }

        const latest = stickersRef.current.find((s) => s.id === id);
        if (latest?.outputPreviewUrl) {
          revokeTrackedUrl(latest.outputPreviewUrl);
        }
        const outputPreviewUrl = createTrackedUrl(result.blob);
        convertedConfigSigRef.current.set(id, getConfigSignature(config));

        updateStickerById(id, (item) => ({
          ...item,
          status: 'done',
          progress: 100,
          outputBlob: result.blob,
          outputPreviewUrl,
          outputFormat: result.format,
          outputSizeBytes: result.blob.size,
          autoCompressedNote: result.autoCompressedNote,
          errorMessage: undefined,
        }));

        return { outcome: 'converted', blob: result.blob, format: result.format };
      } catch (err) {
        updateStickerById(id, (item) => ({
          ...item,
          status: 'error',
          progress: 0,
          errorMessage: err instanceof Error ? err.message : '转换失败',
        }));
        return { outcome: 'failed' };
      }
    },
    [createTrackedUrl, ensureRawBlob, revokeTrackedUrl, updateStickerById],
  );

  const convertSelected = useCallback(async () => {
    if (isConvertingRef.current || isDownloadingRef.current) {
      return;
    }

    const targets = stickersRef.current.filter((s) => selectedIdsRef.current.has(s.id));
    if (targets.length === 0) {
      toast.info('请先选择贴纸');
      return;
    }

    const config = convertConfigRef.current;
    isConvertingRef.current = true;
    setIsConverting(true);
    let convertedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (const target of targets) {
        const res = await convertOneSticker(target.id, config);
        if (res.outcome === 'converted') {
          convertedCount += 1;
        } else if (res.outcome === 'skipped') {
          skippedCount += 1;
        } else {
          failedCount += 1;
        }
      }

      if (failedCount > 0 && convertedCount > 0) {
        toast.warning(`转换完成 ${convertedCount} 张，失败 ${failedCount} 张`);
      } else if (failedCount > 0) {
        toast.error(`转换失败 ${failedCount} 张`);
      } else if (convertedCount > 0) {
        toast.success('转换完成');
      } else if (skippedCount > 0) {
        toast.info('TGS 贴纸将原样导出');
      }
    } finally {
      isConvertingRef.current = false;
      setIsConverting(false);
    }
  }, [convertOneSticker]);

  const convertSingle = useCallback(
    async (id: string) => {
      if (isConvertingRef.current || isDownloadingRef.current) {
        return;
      }

      const config = convertConfigRef.current;
      isConvertingRef.current = true;
      setIsConverting(true);
      try {
        const res = await convertOneSticker(id, config);
        if (res.outcome === 'converted') {
          toast.success('转换完成');
        } else if (res.outcome === 'skipped') {
          toast.info('TGS 贴纸将原样导出');
        } else {
          toast.error('转换失败');
        }
      } finally {
        isConvertingRef.current = false;
        setIsConverting(false);
      }
    },
    [convertOneSticker],
  );

  const buildZipFilename = useCallback(
    (targets: StickerItem[], count: number, modeSuffix: string): string => {
      const uniqueSourceIds = new Set(targets.map((t) => t.sourceId));
      let zipBaseName = `stickers_${count}_${modeSuffix}`;
      if (uniqueSourceIds.size === 1) {
        const onlySourceId = Array.from(uniqueSourceIds)[0];
        const source = sourcesRef.current.find((s) => s.id === onlySourceId);
        if (source) {
          const cleanName = source.packName ? cleanStickerPackName(source.packName) : source.title;
          zipBaseName = `${cleanName}_${modeSuffix}`;
        }
      }
      return `${zipBaseName}.zip`;
    },
    [],
  );

  const downloadSingle = useCallback(
    async (id: string, kind: DownloadKind = 'auto') => {
      const sticker = stickersRef.current.find((s) => s.id === id);
      if (!sticker) {
        return;
      }

      const config = convertConfigRef.current;
      const shouldUseConverted =
        kind === 'converted'
          ? sticker.format !== 'tgs' && Boolean(sticker.outputBlob && sticker.outputFormat)
          : kind === 'auto'
            ? config.preset !== 'original' &&
              sticker.format !== 'tgs' &&
              Boolean(sticker.outputBlob && sticker.outputFormat)
            : false;

      if (shouldUseConverted && sticker.outputBlob && sticker.outputFormat) {
        triggerBlobDownload(sticker.outputBlob, `${sticker.name}.${sticker.outputFormat}`);
        toast.success('已开始下载');
        return;
      }

      try {
        const blob = await ensureRawBlob(sticker);
        triggerBlobDownload(blob, `${sticker.name}.${sticker.format}`);
        toast.success('已开始下载');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : '下载失败');
      }
    },
    [ensureRawBlob],
  );

  const downloadConverted = useCallback(async () => {
    if (isDownloadingRef.current || isConvertingRef.current) {
      return;
    }

    const targets = stickersRef.current.filter((s) => selectedIdsRef.current.has(s.id));
    if (targets.length === 0) {
      toast.info('请先选择贴纸');
      return;
    }

    const config = convertConfigRef.current;
    if (config.preset === 'original') {
      toast.info('请先选择转换预设');
      return;
    }

    const configSig = getConfigSignature(config);
    isDownloadingRef.current = true;
    setIsDownloading(true);

    try {
      const freshOutputs = new Map<string, { blob: Blob; format: ConvertConfig['targetFormat'] }>();
      const needConvert = targets.filter(
        (s) =>
          s.format !== 'tgs' &&
          (!s.outputBlob || convertedConfigSigRef.current.get(s.id) !== configSig),
      );

      if (needConvert.length > 0) {
        isConvertingRef.current = true;
        setIsConverting(true);
        try {
          for (const item of needConvert) {
            const res = await convertOneSticker(item.id, config);
            if (res.outcome === 'converted') {
              freshOutputs.set(item.id, { blob: res.blob, format: res.format });
            }
          }
        } finally {
          isConvertingRef.current = false;
          setIsConverting(false);
        }
      }

      const entries: Array<{ filename: string; blob: Blob }> = [];
      for (const target of targets) {
        const latest = stickersRef.current.find((s) => s.id === target.id);
        if (!latest) {
          continue;
        }

        if (latest.format === 'tgs') {
          try {
            const rawBlob = await ensureRawBlob(latest);
            entries.push({ filename: `${latest.name}.tgs`, blob: rawBlob });
          } catch {
            // Skip unreadable TGS items without blocking remaining downloads.
          }
        } else {
          const fresh = freshOutputs.get(latest.id);
          if (fresh) {
            entries.push({
              filename: `${latest.name}.${fresh.format}`,
              blob: fresh.blob,
            });
          } else if (latest.outputBlob && latest.outputFormat) {
            entries.push({
              filename: `${latest.name}.${latest.outputFormat}`,
              blob: latest.outputBlob,
            });
          }
        }
      }

      if (entries.length === 0) {
        toast.error('没有可下载的贴纸');
        return;
      }

      if (entries.length === 1) {
        triggerBlobDownload(entries[0].blob, entries[0].filename);
      } else {
        await exportStickersZip(
          entries,
          buildZipFilename(targets, entries.length, config.targetFormat),
        );
      }
      toast.success('已开始下载');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载失败');
    } finally {
      isDownloadingRef.current = false;
      setIsDownloading(false);
    }
  }, [buildZipFilename, convertOneSticker, ensureRawBlob]);

  const downloadOriginal = useCallback(async () => {
    if (isDownloadingRef.current || isConvertingRef.current) {
      return;
    }

    const targets = stickersRef.current.filter((s) => selectedIdsRef.current.has(s.id));
    if (targets.length === 0) {
      toast.info('请先选择贴纸');
      return;
    }

    isDownloadingRef.current = true;
    setIsDownloading(true);

    try {
      const entries: Array<{ filename: string; blob: Blob }> = [];
      for (const target of targets) {
        const latest = stickersRef.current.find((s) => s.id === target.id);
        if (!latest) {
          continue;
        }
        try {
          const rawBlob = await ensureRawBlob(latest);
          entries.push({ filename: `${latest.name}.${latest.format}`, blob: rawBlob });
        } catch {
          // Skip failed items without blocking remaining downloads.
        }
      }

      if (entries.length === 0) {
        toast.error('没有可下载的贴纸');
        return;
      }

      if (entries.length === 1) {
        triggerBlobDownload(entries[0].blob, entries[0].filename);
      } else {
        await exportStickersZip(entries, buildZipFilename(targets, entries.length, 'original'));
      }
      toast.success('已开始下载');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载失败');
    } finally {
      isDownloadingRef.current = false;
      setIsDownloading(false);
    }
  }, [buildZipFilename, ensureRawBlob]);

  const selectedStickers = useMemo(
    () => stickers.filter((s) => selectedIds.has(s.id)),
    [stickers, selectedIds],
  );

  return {
    sources,
    stickers,
    selectedIds,
    selectedStickers,
    tokenConfig,
    needsTokenOnboarding,
    dismissTokenOnboarding,
    setToken,
    setRememberToken,
    saveTokenConfig,
    clearToken,
    convertConfig,
    applyPreset,
    updateConvertConfig,
    previewBg,
    setPreviewBg,
    isFetchingPack,
    fetchTelegramPack,
    addLocalFiles,
    removeSource,
    clearAll,
    toggleSelect,
    selectAll,
    deselectAll,
    selectBySource,
    ffmpegState,
    ffmpegMode,
    isConverting,
    isDownloading,
    convertSelected,
    convertSingle,
    downloadSingle,
    downloadConverted,
    downloadOriginal,
  };
}
