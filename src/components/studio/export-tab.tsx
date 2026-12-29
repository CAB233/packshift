import {
  ArchiveIcon,
  ArrowLeftIcon,
  ChevronDownIcon,
  DownloadIcon,
  PackageOpenIcon,
  PlayIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { useId, useState } from 'react';
import { StickerMedia, getPreviewBgClass } from '@/components/studio/sticker-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { cn } from '@/lib/utils';
import {
  formatBytes,
  type ConvertConfig,
  type ExportMode,
  type FfmpegLoadState,
  type FfmpegMode,
  type PresetId,
  type PreviewBg,
  type StickerItem,
  type TargetFormat,
} from '@/types/sticker';

export interface ExportTabProps {
  selectedStickers: StickerItem[];
  convertConfig: ConvertConfig;
  previewBg: PreviewBg;
  ffmpegState: FfmpegLoadState;
  ffmpegMode: FfmpegMode;
  isConverting: boolean;
  isExportingZip: boolean;
  onApplyPreset: (preset: PresetId) => void;
  onUpdateConfig: (patch: Partial<ConvertConfig>) => void;
  onConvertSelected: () => void;
  onConvertSingle: (id: string) => void;
  onDownloadSingle: (id: string) => void;
  onExportZip: () => void;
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
  isExportingZip,
  onApplyPreset,
  onUpdateConfig,
  onConvertSelected,
  onConvertSingle,
  onDownloadSingle,
  onExportZip,
  onZoomSticker,
  onGoSelect,
}: ExportTabProps) {
  const autoCompressId = useId();
  const formatId = useId();
  const sizeId = useId();
  const fpsId = useId();
  const alphaId = useId();

  const [advancedOpen, setAdvancedOpen] = useState(false);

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

  const isConvertMode = convertConfig.exportMode === 'convert';

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-4 py-4">
        <CardHeader className="items-center px-5">
          <CardTitle className="text-sm">配置</CardTitle>
          <CardAction>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={convertConfig.exportMode}
              onValueChange={(next) => {
                if (next === 'convert' || next === 'original') {
                  onUpdateConfig({ exportMode: next as ExportMode });
                }
              }}
            >
              <ToggleGroupItem value="convert">转换</ToggleGroupItem>
              <ToggleGroupItem value="original">原样</ToggleGroupItem>
            </ToggleGroup>
          </CardAction>
        </CardHeader>

        {isConvertMode && (
          <CardContent className="flex flex-col gap-3 px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={convertConfig.preset}
                onValueChange={(next) => {
                  if (next === 'wechat' || next === 'qq' || next === 'custom') {
                    onApplyPreset(next);
                  }
                }}
              >
                <ToggleGroupItem value="wechat">微信 ≤1MB</ToggleGroupItem>
                <ToggleGroupItem value="qq">QQ ≤2MB</ToggleGroupItem>
                <ToggleGroupItem value="custom">自定义</ToggleGroupItem>
              </ToggleGroup>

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
            </div>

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
          </CardContent>
        )}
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
            {isConvertMode && (
              <Button
                variant="outline"
                size="sm"
                onClick={onConvertSelected}
                disabled={isConverting || isExportingZip}
              >
                {isConverting ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <PlayIcon data-icon="inline-start" />
                )}
                转换
              </Button>
            )}
            <Button size="sm" onClick={onExportZip} disabled={isExportingZip || isConverting}>
              {isExportingZip ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <ArchiveIcon data-icon="inline-start" />
              )}
              打包 ZIP
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[28rem] divide-y divide-border overflow-y-auto">
            {selectedStickers.map((sticker) => {
              const isItemConverting = sticker.status === 'converting';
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

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={isItemConverting}
                          onClick={() => onDownloadSingle(sticker.id)}
                          aria-label="下载"
                        >
                          <DownloadIcon />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>下载</TooltipContent>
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
