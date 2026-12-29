import {
  ArrowLeftIcon,
  ChevronDownIcon,
  DownloadIcon,
  FileDownIcon,
  PackageOpenIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { StickerMedia, getPreviewBgClass } from '@/components/studio/sticker-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { DownloadKind } from '@/hooks/use-sticker-studio';
import { cn } from '@/lib/utils';
import {
  PRESET_SPECS,
  formatBytes,
  type ConvertConfig,
  type FfmpegLoadState,
  type FfmpegMode,
  type PresetId,
  type PreviewBg,
  type StickerItem,
  type TargetFormat,
} from '@/types/sticker';

const PRESET_ORDER: PresetId[] = ['original', 'wechat', 'qq', 'custom'];

export interface ExportTabProps {
  selectedStickers: StickerItem[];
  convertConfig: ConvertConfig;
  previewBg: PreviewBg;
  ffmpegState: FfmpegLoadState;
  ffmpegMode: FfmpegMode;
  isConverting: boolean;
  isDownloading: boolean;
  onApplyPreset: (preset: PresetId) => void;
  onUpdateConfig: (patch: Partial<ConvertConfig>) => void;
  onConvertSingle: (id: string) => void;
  onDownloadSingle: (id: string, kind?: DownloadKind) => void;
  onDownloadConverted: () => Promise<void>;
  onDownloadOriginal: () => Promise<void>;
  onZoomSticker: (id: string) => void;
  onGoSelect: () => void;
}

export function ExportTab({
  selectedStickers,
  convertConfig,
  previewBg,
  ffmpegState,
  ffmpegMode,
  isConverting,
  isDownloading,
  onApplyPreset,
  onUpdateConfig,
  onConvertSingle,
  onDownloadSingle,
  onDownloadConverted,
  onDownloadOriginal,
  onZoomSticker,
  onGoSelect,
}: ExportTabProps) {
  const autoCompressId = useId();
  const formatId = useId();
  const sizeId = useId();
  const fpsId = useId();
  const alphaId = useId();

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activeAction, setActiveAction] = useState<'converted' | 'original' | null>(null);

  if (selectedStickers.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PackageOpenIcon />
          </EmptyMedia>
          <EmptyTitle>未选择素材</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" onClick={onGoSelect}>
            <ArrowLeftIcon data-icon="inline-start" />
            去选择
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const isOriginalPreset = convertConfig.preset === 'original';
  const isConvertMode = !isOriginalPreset;
  const activePresetSpec = PRESET_SPECS[convertConfig.preset];

  const isRunningConverted = activeAction === 'converted' && (isConverting || isDownloading);
  const isRunningOriginal = activeAction === 'original' && isDownloading;

  const handleDownloadConverted = async () => {
    setActiveAction('converted');
    try {
      await onDownloadConverted();
    } finally {
      setActiveAction(null);
    }
  };

  const handleDownloadOriginal = async () => {
    setActiveAction('original');
    try {
      await onDownloadOriginal();
    } finally {
      setActiveAction(null);
    }
  };

  const convertDownloadButton = (
    <Button
      variant={isOriginalPreset ? 'outline' : 'default'}
      size="sm"
      onClick={() => {
        void handleDownloadConverted();
      }}
      disabled={isOriginalPreset || isConverting || isDownloading}
    >
      {isRunningConverted ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <SparklesIcon data-icon="inline-start" />
      )}
      转换后下载
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-3 py-4">
        <CardHeader className="px-5">
          <CardTitle className="text-sm">预设</CardTitle>
        </CardHeader>

        <CardContent className="flex flex-col gap-3 px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={convertConfig.preset}
              onValueChange={(next) => {
                if (
                  next === 'original' ||
                  next === 'wechat' ||
                  next === 'qq' ||
                  next === 'custom'
                ) {
                  onApplyPreset(next);
                }
              }}
            >
              {PRESET_ORDER.map((presetId) => (
                <ToggleGroupItem key={presetId} value={presetId}>
                  {PRESET_SPECS[presetId].label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            {isConvertMode && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-2">
                    <Field orientation="horizontal" className="w-auto gap-2">
                      <FieldLabel htmlFor={autoCompressId} className="text-xs">
                        自动达标
                      </FieldLabel>
                      <Switch
                        id={autoCompressId}
                        checked={convertConfig.autoCompress}
                        onCheckedChange={(checked) => onUpdateConfig({ autoCompress: checked })}
                      />
                    </Field>
                  </div>
                </TooltipTrigger>
                <TooltipContent>超限时自动降帧缩尺寸</TooltipContent>
              </Tooltip>
            )}
          </div>

          <p className="text-xs text-muted-foreground">{activePresetSpec.focus}</p>

          {isConvertMode && (
            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm">
                  <SlidersHorizontalIcon data-icon="inline-start" />
                  高级参数
                  <ChevronDownIcon
                    data-icon="inline-end"
                    className={cn('transition-transform', advancedOpen && 'rotate-180')}
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="flex flex-col gap-4 pt-3">
                <Separator />
                <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor={formatId}>格式</FieldLabel>
                    <Select
                      value={convertConfig.targetFormat}
                      onValueChange={(val) =>
                        onUpdateConfig({
                          targetFormat: val as TargetFormat,
                          preset: 'custom',
                        })
                      }
                    >
                      <SelectTrigger id={formatId} size="sm" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="gif">GIF</SelectItem>
                          <SelectItem value="png">PNG</SelectItem>
                          <SelectItem value="webp">WebP</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor={sizeId}>尺寸</FieldLabel>
                      <Badge variant="secondary" className="tabular-nums">
                        {convertConfig.maxSizePx}px
                      </Badge>
                    </div>
                    <Slider
                      id={sizeId}
                      min={128}
                      max={512}
                      step={8}
                      value={[convertConfig.maxSizePx]}
                      onValueChange={([value]) => {
                        if (value !== undefined) {
                          onUpdateConfig({ maxSizePx: value, preset: 'custom' });
                        }
                      }}
                    />
                  </Field>

                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor={fpsId}>帧率</FieldLabel>
                      <Badge variant="secondary" className="tabular-nums">
                        {convertConfig.fps}fps
                      </Badge>
                    </div>
                    <Slider
                      id={fpsId}
                      min={8}
                      max={30}
                      step={1}
                      value={[convertConfig.fps]}
                      onValueChange={([value]) => {
                        if (value !== undefined) {
                          onUpdateConfig({ fps: value, preset: 'custom' });
                        }
                      }}
                    />
                  </Field>

                  <Field>
                    <div className="flex items-center justify-between gap-2">
                      <FieldLabel htmlFor={alphaId}>透明阈值</FieldLabel>
                      <Badge variant="secondary" className="tabular-nums">
                        {convertConfig.alphaThreshold}
                      </Badge>
                    </div>
                    <Slider
                      id={alphaId}
                      min={1}
                      max={255}
                      step={1}
                      value={[convertConfig.alphaThreshold]}
                      onValueChange={([value]) => {
                        if (value !== undefined) {
                          onUpdateConfig({ alphaThreshold: value, preset: 'custom' });
                        }
                      }}
                    />
                  </Field>
                </FieldGroup>
              </CollapsibleContent>
            </Collapsible>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm tabular-nums">
              已选 {selectedStickers.length} 张
            </CardTitle>
            {ffmpegMode && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="uppercase">
                    {ffmpegMode}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>{ffmpegMode === 'mt' ? '多线程引擎' : '单线程引擎'}</TooltipContent>
              </Tooltip>
            )}
            {ffmpegState === 'loading' && (
              <Badge variant="secondary">
                <Spinner />
                引擎
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isOriginalPreset ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">{convertDownloadButton}</span>
                </TooltipTrigger>
                <TooltipContent>选择微信/QQ/自定义后可用</TooltipContent>
              </Tooltip>
            ) : (
              convertDownloadButton
            )}

            <Button
              variant={isOriginalPreset ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                void handleDownloadOriginal();
              }}
              disabled={isDownloading}
            >
              {isRunningOriginal ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <DownloadIcon data-icon="inline-start" />
              )}
              直接下载
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[28rem] divide-y divide-border overflow-y-auto">
            {selectedStickers.map((sticker) => {
              const isItemConverting = sticker.status === 'converting';
              const hasConvertedOutput = Boolean(sticker.outputBlob);
              const displayFormat =
                isConvertMode && sticker.outputFormat ? sticker.outputFormat : sticker.format;

              return (
                <div key={sticker.id} className="flex items-center gap-3 px-5 py-2.5">
                  <button
                    type="button"
                    onClick={() => onZoomSticker(sticker.id)}
                    aria-label={`预览 ${sticker.name}`}
                    className={cn(
                      'flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      getPreviewBgClass(previewBg),
                    )}
                  >
                    <StickerMedia sticker={sticker} preferOutput={isConvertMode} compact />
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">
                        {sticker.emoji ? `${sticker.emoji} ` : ''}
                        {sticker.name}
                      </span>
                      <Badge variant="secondary" className="uppercase">
                        {displayFormat}
                      </Badge>
                      {sticker.autoCompressedNote && (
                        <Badge variant="outline" className="tabular-nums">
                          {sticker.autoCompressedNote}
                        </Badge>
                      )}
                      {isConvertMode && sticker.skipReason && (
                        <Badge variant="outline">{sticker.skipReason}</Badge>
                      )}
                      {!isConvertMode && <Badge variant="outline">原样</Badge>}
                      {sticker.status === 'error' && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge variant="destructive">失败</Badge>
                          </TooltipTrigger>
                          <TooltipContent>{sticker.errorMessage ?? '转换失败'}</TooltipContent>
                        </Tooltip>
                      )}
                    </div>

                    {isItemConverting ? (
                      <Progress value={sticker.progress} className="h-1.5" />
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <span>{formatBytes(sticker.originalSizeBytes)}</span>
                        {isConvertMode && sticker.outputSizeBytes != null && (
                          <>
                            <span>→</span>
                            <span className="font-medium text-foreground">
                              {formatBytes(sticker.outputSizeBytes)}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isConvertMode && sticker.format !== 'tgs' && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={isConverting || isItemConverting}
                            onClick={() => onConvertSingle(sticker.id)}
                            aria-label="单张转换"
                          >
                            {isItemConverting ? <Spinner /> : <RefreshCwIcon />}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>单张转换</TooltipContent>
                      </Tooltip>
                    )}

                    {hasConvertedOutput && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={isItemConverting}
                            onClick={() => onDownloadSingle(sticker.id, 'converted')}
                            aria-label="下载转换后"
                          >
                            <DownloadIcon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>下载转换后</TooltipContent>
                      </Tooltip>
                    )}

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isItemConverting}
                          onClick={() => onDownloadSingle(sticker.id, 'original')}
                          aria-label="下载原文件"
                        >
                          {hasConvertedOutput ? <FileDownIcon /> : <DownloadIcon />}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>下载原文件</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
