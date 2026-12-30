import type { FFmpeg } from '@ffmpeg/ffmpeg';
import type { ConvertConfig, FfmpegLoadState, FfmpegMode, TargetFormat } from '@/types/sticker';

export interface ConvertCallbacks {
  onLoadState?: (state: FfmpegLoadState, mode: FfmpegMode) => void;
  onProgress?: (pct: number) => void;
}

export interface ConvertResult {
  blob: Blob;
  format: TargetFormat;
  autoCompressedNote?: string;
}

const MT_CDN_BASES = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.6/dist/esm',
  'https://unpkg.com/@ffmpeg/core-mt@0.12.6/dist/esm',
] as const;

const ST_CDN_BASES = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
] as const;

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadState: FfmpegLoadState = 'idle';
let ffmpegMode: FfmpegMode = null;
let loadPromise: Promise<FFmpeg> | null = null;
let jobQueue: Promise<unknown> = Promise.resolve();
let jobCounter = 0;

const loadListeners = new Set<(state: FfmpegLoadState, mode: FfmpegMode) => void>();

function notifyLoadState(state: FfmpegLoadState, mode: FfmpegMode): void {
  ffmpegLoadState = state;
  ffmpegMode = mode;
  for (const listener of loadListeners) {
    listener(state, mode);
  }
}

export function getFfmpegState(): { state: FfmpegLoadState; mode: FfmpegMode } {
  return { state: ffmpegLoadState, mode: ffmpegMode };
}

async function tryLoadVariant(
  variant: 'mt' | 'st',
  bases: readonly string[],
): Promise<FFmpeg | null> {
  const [{ FFmpeg: FFmpegCtor }, { toBlobURL }] = await Promise.all([
    import('@ffmpeg/ffmpeg'),
    import('@ffmpeg/util'),
  ]);

  for (const baseURL of bases) {
    const instance = new FFmpegCtor();
    const createdBlobUrls: string[] = [];
    try {
      const coreURL = await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript');
      createdBlobUrls.push(coreURL);
      const wasmURL = await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm');
      createdBlobUrls.push(wasmURL);

      if (variant === 'mt') {
        const workerURL = await toBlobURL(`${baseURL}/ffmpeg-core.worker.js`, 'text/javascript');
        createdBlobUrls.push(workerURL);
        await instance.load({ coreURL, wasmURL, workerURL });
      } else {
        await instance.load({ coreURL, wasmURL });
      }

      return instance;
    } catch {
      try {
        instance.terminate();
      } catch {
        // Ignore termination cleanup errors on failed load.
      }
      for (const url of createdBlobUrls) {
        URL.revokeObjectURL(url);
      }
    }
  }

  return null;
}

async function ensureFfmpegLoaded(
  onLoadState?: (state: FfmpegLoadState, mode: FfmpegMode) => void,
): Promise<FFmpeg> {
  if (onLoadState) {
    loadListeners.add(onLoadState);
  }

  try {
    if (ffmpegInstance && ffmpegLoadState === 'ready') {
      onLoadState?.(ffmpegLoadState, ffmpegMode);
      return ffmpegInstance;
    }

    if (loadPromise) {
      onLoadState?.(ffmpegLoadState, ffmpegMode);
      return await loadPromise;
    }

    notifyLoadState('loading', null);

    loadPromise = (async () => {
      const canUseMt = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

      if (canUseMt) {
        const mtInstance = await tryLoadVariant('mt', MT_CDN_BASES);
        if (mtInstance) {
          ffmpegInstance = mtInstance;
          notifyLoadState('ready', 'mt');
          return mtInstance;
        }
      }

      const stInstance = await tryLoadVariant('st', ST_CDN_BASES);
      if (stInstance) {
        ffmpegInstance = stInstance;
        notifyLoadState('ready', 'st');
        return stInstance;
      }

      loadPromise = null;
      notifyLoadState('error', null);
      throw new Error('FFmpeg WASM 引擎加载失败');
    })();

    return await loadPromise;
  } finally {
    if (onLoadState) {
      loadListeners.delete(onLoadState);
    }
  }
}

function enqueueFfmpegJob<T>(task: () => Promise<T>): Promise<T> {
  const next = jobQueue.then(task, task);
  jobQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function fileDataToBlob(data: Uint8Array | string, mimeType: string): Blob {
  if (typeof data === 'string') {
    return new Blob([data], { type: mimeType });
  }
  // Copy into a dedicated non-shared ArrayBuffer (required in MT SharedArrayBuffer mode).
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return new Blob([copy.buffer], { type: mimeType });
}

function getMimeType(format: TargetFormat): string {
  switch (format) {
    case 'gif':
      return 'image/gif';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
  }
}

function clampSize(maxSizePx: number): number {
  return Math.max(32, Math.min(2048, Math.round(maxSizePx || 240)));
}

function clampFps(fps: number): number {
  return Math.max(1, Math.min(60, Math.round(fps || 15)));
}

function buildScaleExpr(size: number): string {
  return `scale='min(${size},iw)':'min(${size},ih)':force_original_aspect_ratio=decrease:flags=lanczos`;
}

function clampAlphaThreshold(alphaThreshold: number): number {
  return Math.max(1, Math.min(255, Math.round(alphaThreshold || 128)));
}

function scaleDownSize(baseSize: number, ratio: number): number {
  return Math.min(baseSize, Math.max(128, Math.round(baseSize * ratio)));
}

function scaleDownFps(baseFps: number, ratio: number): number {
  return Math.min(baseFps, Math.max(8, Math.round(baseFps * ratio)));
}

async function execFfmpeg(
  ffmpeg: FFmpeg,
  args: string[],
  progressStart: number,
  progressEnd: number,
  onProgress?: (pct: number) => void,
): Promise<void> {
  const logs: string[] = [];

  const handleLog = ({ message }: { message: string }) => {
    if (message) {
      logs.push(message);
      if (logs.length > 20) {
        logs.shift();
      }
    }
  };

  const handleProgress = ({ progress }: { progress: number }) => {
    if (!onProgress || !Number.isFinite(progress)) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, progress));
    const pct = Math.round(progressStart + clamped * (progressEnd - progressStart));
    onProgress(Math.max(progressStart, Math.min(progressEnd, pct)));
  };

  ffmpeg.on('log', handleLog);
  ffmpeg.on('progress', handleProgress);

  try {
    onProgress?.(progressStart);
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      const detail = logs[logs.length - 1] ?? `exit ${exitCode}`;
      throw new Error(`FFmpeg 转换失败: ${detail}`);
    }
    onProgress?.(progressEnd);
  } finally {
    ffmpeg.off('log', handleLog);
    ffmpeg.off('progress', handleProgress);
  }
}

async function cleanupVfsFiles(ffmpeg: FFmpeg, paths: Iterable<string>): Promise<void> {
  for (const path of paths) {
    try {
      await ffmpeg.deleteFile(path);
    } catch {
      // File may not exist if conversion failed before creating it.
    }
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('Canvas 导出失败'));
        }
      },
      mimeType,
      quality,
    );
  });
}

async function convertStaticWebpViaCanvas(
  blob: Blob,
  config: ConvertConfig,
  callbacks?: ConvertCallbacks,
): Promise<ConvertResult> {
  callbacks?.onProgress?.(10);

  const baseMaxSize = config.maxSizePx === null ? null : clampSize(config.maxSizePx);
  const mimeType = getMimeType(config.targetFormat);

  // Preserve original WebP bytes without lossy re-encoding when no resize or size-limit compression is requested.
  if (
    config.targetFormat === 'webp' &&
    baseMaxSize === null &&
    (!config.autoCompress || !config.sizeLimitBytes || blob.size <= config.sizeLimitBytes)
  ) {
    callbacks?.onProgress?.(100);
    const preservedBlob =
      blob.type === 'image/webp' ? blob : new Blob([blob], { type: 'image/webp' });
    return {
      blob: preservedBlob,
      format: 'webp',
    };
  }

  const bitmap = await createImageBitmap(blob);

  const renderAtSize = async (
    targetMax: number | null,
    quality?: number,
  ): Promise<{ blob: Blob; maxEdge: number }> => {
    const scale =
      targetMax === null ? 1 : Math.min(1, targetMax / bitmap.width, targetMax / bitmap.height);
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法创建 Canvas 2D 上下文');
    }

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const outBlob = await canvasToBlob(canvas, mimeType, quality);
    return { blob: outBlob, maxEdge: Math.max(targetW, targetH) };
  };

  try {
    const initialQuality =
      config.targetFormat === 'webp' ? (config.autoCompress ? 0.85 : 0.92) : undefined;
    let best = await renderAtSize(baseMaxSize, initialQuality);
    let autoCompressedNote: string | undefined;

    callbacks?.onProgress?.(60);

    if (config.autoCompress && config.sizeLimitBytes && best.blob.size > config.sizeLimitBytes) {
      const compressBaseSize = baseMaxSize ?? Math.max(bitmap.width, bitmap.height);
      const steps =
        config.targetFormat === 'webp'
          ? [
              { size: scaleDownSize(compressBaseSize, 0.85), quality: 0.72 },
              { size: scaleDownSize(compressBaseSize, 0.72), quality: 0.58 },
              { size: scaleDownSize(compressBaseSize, 0.6), quality: 0.45 },
              { size: Math.min(compressBaseSize, 128), quality: 0.36 },
            ]
          : [
              { size: scaleDownSize(compressBaseSize, 0.85), quality: undefined },
              { size: scaleDownSize(compressBaseSize, 0.72), quality: undefined },
              { size: scaleDownSize(compressBaseSize, 0.6), quality: undefined },
              { size: Math.min(compressBaseSize, 128), quality: undefined },
            ];

      for (const step of steps) {
        const candidate = await renderAtSize(step.size, step.quality);
        if (candidate.blob.size < best.blob.size) {
          best = candidate;
          autoCompressedNote = `${candidate.maxEdge}px`;
        }
        if (best.blob.size <= config.sizeLimitBytes) {
          break;
        }
      }
    }

    callbacks?.onProgress?.(100);
    return {
      blob: best.blob,
      format: config.targetFormat,
      autoCompressedNote,
    };
  } finally {
    bitmap.close();
  }
}

interface GifStep {
  colors: number;
  fps: number;
  size: number;
}

function buildGifCompressionSteps(baseSize: number, baseFps: number): GifStep[] {
  return [
    {
      colors: 128,
      fps: scaleDownFps(baseFps, 0.85),
      size: scaleDownSize(baseSize, 0.85),
    },
    {
      colors: 96,
      fps: scaleDownFps(baseFps, 0.72),
      size: scaleDownSize(baseSize, 0.72),
    },
    {
      colors: 64,
      fps: scaleDownFps(baseFps, 0.6),
      size: scaleDownSize(baseSize, 0.6),
    },
    {
      colors: 64,
      fps: Math.min(baseFps, 8),
      size: Math.min(baseSize, 128),
    },
  ];
}

async function runGifTwoPass(
  ffmpeg: FFmpeg,
  sourceFormat: 'webm' | 'webp',
  inputName: string,
  paletteName: string,
  outputName: string,
  params: { size: number | null; fps: number | null; colors: number; alphaThreshold: number },
  progressStart: number,
  progressEnd: number,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  const { size, fps, colors, alphaThreshold } = params;
  const mid = Math.round(progressStart + (progressEnd - progressStart) * 0.45);
  const preFilters: string[] = [];
  if (sourceFormat === 'webm' && fps !== null) {
    preFilters.push(`fps=${fps}`);
  }
  if (size !== null) {
    preFilters.push(buildScaleExpr(size));
  }

  const paletteFilter =
    sourceFormat === 'webm'
      ? `palettegen=stats_mode=diff:reserve_transparent=1:max_colors=${colors}`
      : `palettegen=stats_mode=full:reserve_transparent=1:max_colors=${colors}`;
  const pass1Vf = [...preFilters, paletteFilter].join(',');
  const pass2FilterComplex =
    preFilters.length > 0
      ? `${preFilters.join(',')}[x];[x][1:v]paletteuse=alpha_threshold=${alphaThreshold}:dither=bayer:bayer_scale=3`
      : `[0:v][1:v]paletteuse=alpha_threshold=${alphaThreshold}:dither=bayer:bayer_scale=3`;

  const inputArgs =
    sourceFormat === 'webm' ? ['-c:v', 'libvpx-vp9', '-i', inputName] : ['-i', inputName];

  await execFfmpeg(
    ffmpeg,
    [...inputArgs, '-vf', pass1Vf, '-y', paletteName],
    progressStart,
    mid,
    onProgress,
  );

  await execFfmpeg(
    ffmpeg,
    [
      ...inputArgs,
      '-i',
      paletteName,
      '-filter_complex',
      pass2FilterComplex,
      ...(sourceFormat === 'webm' ? ['-loop', '0'] : []),
      '-y',
      outputName,
    ],
    mid,
    progressEnd,
    onProgress,
  );

  const data = await ffmpeg.readFile(outputName);
  return fileDataToBlob(data, 'image/gif');
}

export async function convertStickerBlob(
  blob: Blob,
  sourceFormat: 'webm' | 'webp',
  config: ConvertConfig,
  callbacks?: ConvertCallbacks,
): Promise<ConvertResult> {
  // Fast native Canvas path for static WebP -> PNG / WebP (no WASM wait).
  if (
    sourceFormat === 'webp' &&
    (config.targetFormat === 'png' || config.targetFormat === 'webp')
  ) {
    return await convertStaticWebpViaCanvas(blob, config, callbacks);
  }

  const ffmpeg = await ensureFfmpegLoaded(callbacks?.onLoadState);
  const { fetchFile } = await import('@ffmpeg/util');

  return await enqueueFfmpegJob(async () => {
    const jobId = ++jobCounter;
    const inputName = `in_${jobId}.${sourceFormat}`;
    const paletteName = `pal_${jobId}.png`;
    const outputName = `out_${jobId}.${config.targetFormat}`;
    const tempFiles = new Set<string>([inputName, paletteName, outputName]);

    const baseSize = config.maxSizePx === null ? null : clampSize(config.maxSizePx);
    const baseFps = config.fps === null ? null : clampFps(config.fps);
    const alphaThreshold = clampAlphaThreshold(config.alphaThreshold);

    try {
      callbacks?.onProgress?.(2);
      const inputBytes = await fetchFile(blob);
      await ffmpeg.writeFile(inputName, inputBytes);

      if (config.targetFormat === 'gif') {
        const hasLimit = Boolean(config.autoCompress && config.sizeLimitBytes);
        const firstPassEnd = hasLimit ? 60 : 98;

        let bestBlob = await runGifTwoPass(
          ffmpeg,
          sourceFormat,
          inputName,
          paletteName,
          outputName,
          { size: baseSize, fps: baseFps, colors: 256, alphaThreshold },
          5,
          firstPassEnd,
          callbacks?.onProgress,
        );
        let autoCompressedNote: string | undefined;

        if (config.autoCompress && config.sizeLimitBytes && bestBlob.size > config.sizeLimitBytes) {
          const steps = buildGifCompressionSteps(baseSize ?? 512, baseFps ?? 30);
          const slice = Math.floor((98 - firstPassEnd) / steps.length);

          for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const rangeStart = firstPassEnd + i * slice;
            const rangeEnd = i === steps.length - 1 ? 98 : rangeStart + slice;

            const candidate = await runGifTwoPass(
              ffmpeg,
              sourceFormat,
              inputName,
              paletteName,
              outputName,
              {
                size: step.size,
                fps: step.fps,
                colors: step.colors,
                alphaThreshold,
              },
              rangeStart,
              rangeEnd,
              callbacks?.onProgress,
            );

            if (candidate.size < bestBlob.size) {
              bestBlob = candidate;
              autoCompressedNote =
                sourceFormat === 'webm' ? `${step.size}px·${step.fps}fps` : `${step.size}px`;
            }

            if (bestBlob.size <= config.sizeLimitBytes) {
              break;
            }
          }
        }

        callbacks?.onProgress?.(100);
        return {
          blob: bestBlob,
          format: 'gif',
          autoCompressedNote,
        };
      }

      if (config.targetFormat === 'webp') {
        const encodeWebp = async (
          size: number | null,
          fps: number | null,
          quality: number,
          start: number,
          end: number,
        ): Promise<Blob> => {
          const filters: string[] = [];
          if (fps !== null) {
            filters.push(`fps=${fps}`);
          }
          if (size !== null) {
            filters.push(buildScaleExpr(size));
          }
          const args = ['-c:v', 'libvpx-vp9', '-i', inputName];
          if (filters.length > 0) {
            args.push('-vf', filters.join(','));
          }
          args.push(
            '-c:v',
            'libwebp',
            '-lossless',
            '0',
            '-compression_level',
            '4',
            '-q:v',
            String(quality),
            '-loop',
            '0',
            '-an',
            '-y',
            outputName,
          );
          await execFfmpeg(ffmpeg, args, start, end, callbacks?.onProgress);
          const data = await ffmpeg.readFile(outputName);
          return fileDataToBlob(data, 'image/webp');
        };

        const hasLimit = Boolean(config.autoCompress && config.sizeLimitBytes);
        const firstPassEnd = hasLimit ? 60 : 98;
        const initialQuality = config.autoCompress ? 75 : 90;
        let bestBlob = await encodeWebp(baseSize, baseFps, initialQuality, 5, firstPassEnd);
        let autoCompressedNote: string | undefined;

        if (config.autoCompress && config.sizeLimitBytes && bestBlob.size > config.sizeLimitBytes) {
          const compressBaseSize = baseSize ?? 512;
          const compressBaseFps = baseFps ?? 30;
          const steps = [
            {
              size: scaleDownSize(compressBaseSize, 0.85),
              fps: scaleDownFps(compressBaseFps, 0.85),
              q: 60,
            },
            {
              size: scaleDownSize(compressBaseSize, 0.72),
              fps: scaleDownFps(compressBaseFps, 0.72),
              q: 48,
            },
            {
              size: scaleDownSize(compressBaseSize, 0.6),
              fps: scaleDownFps(compressBaseFps, 0.6),
              q: 38,
            },
            { size: Math.min(compressBaseSize, 128), fps: Math.min(compressBaseFps, 8), q: 30 },
          ];
          const slice = Math.floor((98 - firstPassEnd) / steps.length);

          for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            const rangeStart = firstPassEnd + i * slice;
            const rangeEnd = i === steps.length - 1 ? 98 : rangeStart + slice;
            const candidate = await encodeWebp(step.size, step.fps, step.q, rangeStart, rangeEnd);
            if (candidate.size < bestBlob.size) {
              bestBlob = candidate;
              autoCompressedNote = `${step.size}px·${step.fps}fps`;
            }
            if (bestBlob.size <= config.sizeLimitBytes) {
              break;
            }
          }
        }

        callbacks?.onProgress?.(100);
        return {
          blob: bestBlob,
          format: 'webp',
          autoCompressedNote,
        };
      }

      // WebM -> PNG (single transparent frame)
      const pngArgs = ['-c:v', 'libvpx-vp9', '-i', inputName];
      if (baseSize !== null) {
        pngArgs.push('-vf', buildScaleExpr(baseSize));
      }
      pngArgs.push('-vframes', '1', '-y', outputName);
      await execFfmpeg(ffmpeg, pngArgs, 5, 98, callbacks?.onProgress);

      const data = await ffmpeg.readFile(outputName);
      callbacks?.onProgress?.(100);
      return {
        blob: fileDataToBlob(data, 'image/png'),
        format: 'png',
      };
    } finally {
      await cleanupVfsFiles(ffmpeg, tempFiles);
    }
  });
}
