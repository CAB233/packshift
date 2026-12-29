import {
  ArrowRightIcon,
  CheckSquareIcon,
  DownloadIcon,
  FileDownIcon,
  Grid2x2Icon,
  MoonIcon,
  SparklesIcon,
  SquareIcon,
  SunIcon,
  Trash2Icon,
  XIcon,
  ZoomInIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { ImportPanel } from '@/components/studio/import-panel';
import { StickerMedia, getPreviewBgClass } from '@/components/studio/sticker-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { DownloadKind } from '@/hooks/use-sticker-studio';
import { cn } from '@/lib/utils';
import { formatBytes, type PreviewBg, type StickerItem, type StickerSource } from '@/types/sticker';

export interface MaterialsTabProps {
  sources: StickerSource[];
  stickers: StickerItem[];
  selectedIds: Set<string>;
  selectedCount: number;
  hasToken: boolean;
  isFetchingPack: boolean;
  previewBg: PreviewBg;
  onSetPreviewBg: (bg: PreviewBg) => void;
  onFetchPack: (input: string) => Promise<boolean>;
  onAddLocalFiles: (files: FileList | File[]) => void;
  onRemoveSource: (sourceId: string) => void;
  onClearAll: () => void;
  onToggleSelect: (id: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onSelectBySource: (sourceId: string, selected: boolean) => void;
  onDownloadSingle: (id: string, kind?: DownloadKind) => void;
  onZoomSticker: (id: string) => void;
  onRequireToken: () => void;
  onGoExport: () => void;
}

const PREVIEW_BG_ITEMS: { value: PreviewBg; label: string; icon: typeof Grid2x2Icon }[] = [
  { value: 'checker', label: '棋盘格', icon: Grid2x2Icon },
  { value: 'light', label: '浅底', icon: SunIcon },
  { value: 'dark', label: '深底', icon: MoonIcon },
];

export function MaterialsTab({
  sources,
  stickers,
  selectedIds,
  selectedCount,
  hasToken,
  isFetchingPack,
  previewBg,
  onSetPreviewBg,
  onFetchPack,
  onAddLocalFiles,
  onRemoveSource,
  onClearAll,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
  onSelectBySource,
  onDownloadSingle,
  onZoomSticker,
  onRequireToken,
  onGoExport,
}: MaterialsTabProps) {
  const [activeSourceId, setActiveSourceId] = useState<string>('all');

  const resolvedSourceId = useMemo(() => {
    if (activeSourceId === 'all') {
      return 'all';
    }
    return sources.some((s) => s.id === activeSourceId) ? activeSourceId : 'all';
  }, [activeSourceId, sources]);

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sticker of stickers) {
      counts.set(sticker.sourceId, (counts.get(sticker.sourceId) ?? 0) + 1);
    }
    return counts;
  }, [stickers]);

  const visibleStickers = useMemo(() => {
    if (resolvedSourceId === 'all') {
      return stickers;
    }
    return stickers.filter((s) => s.sourceId === resolvedSourceId);
  }, [stickers, resolvedSourceId]);

  const allVisibleSelected =
    visibleStickers.length > 0 && visibleStickers.every((s) => selectedIds.has(s.id));

  const handleToggleSelectAll = () => {
    if (resolvedSourceId === 'all') {
      if (allVisibleSelected) {
        onDeselectAll();
      } else {
        onSelectAll();
      }
      return;
    }
    onSelectBySource(resolvedSourceId, !allVisibleSelected);
  };

  return (
    <div className="flex flex-col gap-5">
      <ImportPanel
        hasToken={hasToken}
        isFetchingPack={isFetchingPack}
        onFetchPack={onFetchPack}
        onAddLocalFiles={onAddLocalFiles}
        onRequireToken={onRequireToken}
      />

      {stickers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={resolvedSourceId === 'all' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setActiveSourceId('all')}
            >
              全部
              <Badge variant="outline" className="tabular-nums">
                {stickers.length}
              </Badge>
            </Button>

            {sources.map((source) => {
              const count = sourceCounts.get(source.id) ?? 0;
              const isActive = resolvedSourceId === source.id;
              return (
                <div
                  key={source.id}
                  className={cn(
                    'inline-flex h-8 items-center rounded-md border text-xs transition-colors',
                    isActive
                      ? 'border-primary/40 bg-secondary text-secondary-foreground'
                      : 'border-input bg-background text-foreground',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSourceId(source.id)}
                    className="flex h-full cursor-pointer items-center gap-1.5 px-2.5 font-medium outline-none"
                  >
                    <span className="max-w-28 truncate">{source.title}</span>
                    <span className="text-muted-foreground tabular-nums">{count}</span>
                  </button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onRemoveSource(source.id)}
                        aria-label={`移除 ${source.title}`}
                        className="flex size-7 cursor-pointer items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground outline-none"
                      >
                        <XIcon className="size-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>移除来源</TooltipContent>
                  </Tooltip>
                </div>
              );
            })}

            {sources.length > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" onClick={onClearAll} aria-label="清空全部">
                    <Trash2Icon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>清空</TooltipContent>
              </Tooltip>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleToggleSelectAll}>
              {allVisibleSelected ? (
                <SquareIcon data-icon="inline-start" />
              ) : (
                <CheckSquareIcon data-icon="inline-start" />
              )}
              {allVisibleSelected ? '取消' : '全选'}
            </Button>

            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={previewBg}
              onValueChange={(next) => {
                if (next === 'checker' || next === 'light' || next === 'dark') {
                  onSetPreviewBg(next);
                }
              }}
            >
              {PREVIEW_BG_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <Tooltip key={item.value}>
                    <TooltipTrigger asChild>
                      <ToggleGroupItem value={item.value} aria-label={item.label}>
                        <Icon />
                      </ToggleGroupItem>
                    </TooltipTrigger>
                    <TooltipContent>{item.label}</TooltipContent>
                  </Tooltip>
                );
              })}
            </ToggleGroup>
          </div>
        </div>
      )}

      {visibleStickers.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SparklesIcon />
            </EmptyMedia>
            <EmptyTitle>暂无素材</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {visibleStickers.map((sticker) => {
            const isSelected = selectedIds.has(sticker.id);
            const hasConvertedOutput = Boolean(sticker.outputBlob);
            return (
              <Card
                key={sticker.id}
                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 200px' }}
                className={cn(
                  'group gap-0 overflow-hidden py-0 transition-colors',
                  isSelected && 'border-primary ring-1 ring-primary/30',
                )}
              >
                <CardHeader className="flex flex-row items-center justify-between gap-2 px-2.5 py-2">
                  <CardTitle className="sr-only">{sticker.name}</CardTitle>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => onToggleSelect(sticker.id)}
                    aria-label={sticker.name}
                  />
                  <Badge variant="secondary" className="uppercase">
                    {sticker.format}
                  </Badge>
                </CardHeader>

                <CardContent className="p-0">
                  <div
                    className={cn(
                      'relative flex aspect-square items-center justify-center overflow-hidden border-y p-3',
                      getPreviewBgClass(previewBg),
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleSelect(sticker.id)}
                      aria-label={`选择 ${sticker.name}`}
                      className="flex size-full cursor-pointer items-center justify-center outline-none"
                    >
                      <StickerMedia sticker={sticker} />
                    </button>

                    <div className="absolute right-2 bottom-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="secondary"
                            size="icon-sm"
                            onClick={() => onZoomSticker(sticker.id)}
                            aria-label="放大预览"
                          >
                            <ZoomInIcon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>预览</TooltipContent>
                      </Tooltip>

                      {hasConvertedOutput && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="secondary"
                              size="icon-sm"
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
                            variant="secondary"
                            size="icon-sm"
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
                </CardContent>

                <CardFooter className="flex items-center justify-between gap-1.5 px-2.5 py-2 text-xs text-muted-foreground">
                  <span className="truncate tabular-nums">
                    {formatBytes(sticker.originalSizeBytes)}
                    {sticker.outputSizeBytes != null && (
                      <span className="text-foreground">
                        {' '}
                        → {formatBytes(sticker.outputSizeBytes)}
                      </span>
                    )}
                  </span>
                  {sticker.autoCompressedNote && (
                    <Badge variant="outline" className="tabular-nums">
                      {sticker.autoCompressedNote}
                    </Badge>
                  )}
                  {!sticker.autoCompressedNote && sticker.status === 'error' && (
                    <Badge variant="destructive">失败</Badge>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {selectedCount > 0 && (
        <div className="sticky bottom-4 flex items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-2.5 shadow-sm backdrop-blur-sm">
          <span className="text-sm font-medium tabular-nums">已选 {selectedCount} 张</span>
          <Button size="sm" onClick={onGoExport}>
            去导出
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        </div>
      )}
    </div>
  );
}
