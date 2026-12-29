import { DownloadIcon, FileDownIcon } from 'lucide-react';
import { useState } from 'react';
import { StickerMedia, getPreviewBgClass } from '@/components/studio/sticker-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { DownloadKind } from '@/hooks/use-sticker-studio';
import { cn } from '@/lib/utils';
import { formatBytes, type PreviewBg, type StickerItem } from '@/types/sticker';

export interface StickerPreviewDialogProps {
  sticker: StickerItem | null;
  previewBg: PreviewBg;
  onClose: () => void;
  onDownload: (id: string, kind?: DownloadKind) => void;
}

export function StickerPreviewDialog({
  sticker,
  previewBg,
  onClose,
  onDownload,
}: StickerPreviewDialogProps) {
  const [overrideMode, setOverrideMode] = useState<{
    stickerId: string;
    mode: 'original' | 'output';
  } | null>(null);

  const hasOutput = Boolean(sticker?.outputPreviewUrl);
  const hasConvertedBlob = Boolean(sticker?.outputBlob);
  const viewMode: 'original' | 'output' =
    sticker && overrideMode?.stickerId === sticker.id
      ? overrideMode.mode
      : hasOutput
        ? 'output'
        : 'original';
  const preferOutput = hasOutput && viewMode === 'output';

  return (
    <Dialog open={Boolean(sticker)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">
            {sticker ? `${sticker.emoji ? `${sticker.emoji} ` : ''}${sticker.name}` : ''}
          </DialogTitle>
          <DialogDescription className="sr-only">贴纸放大预览</DialogDescription>
        </DialogHeader>
        {sticker && (
          <div className="flex flex-col gap-4">
            <div
              className={cn(
                'mx-auto flex aspect-square w-full max-w-72 items-center justify-center overflow-hidden rounded-lg border p-4',
                getPreviewBgClass(previewBg),
              )}
            >
              <StickerMedia sticker={sticker} preferOutput={preferOutput} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="uppercase">
                  {preferOutput && sticker.outputFormat ? sticker.outputFormat : sticker.format}
                </Badge>
                {sticker.width > 0 && sticker.height > 0 && (
                  <Badge variant="outline" className="tabular-nums">
                    {sticker.width}×{sticker.height}
                  </Badge>
                )}
                <Badge variant="outline" className="tabular-nums">
                  {formatBytes(
                    preferOutput && sticker.outputSizeBytes != null
                      ? sticker.outputSizeBytes
                      : sticker.originalSizeBytes,
                  )}
                </Badge>
                {sticker.autoCompressedNote && (
                  <Badge variant="secondary" className="tabular-nums">
                    {sticker.autoCompressedNote}
                  </Badge>
                )}
              </div>
              {hasOutput && (
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={viewMode}
                  onValueChange={(next) => {
                    if (next === 'original' || next === 'output') {
                      setOverrideMode({ stickerId: sticker.id, mode: next });
                    }
                  }}
                >
                  <ToggleGroupItem value="original">原图</ToggleGroupItem>
                  <ToggleGroupItem value="output">成品</ToggleGroupItem>
                </ToggleGroup>
              )}
            </div>
          </div>
        )}
        {sticker && (
          <DialogFooter>
            {hasConvertedBlob ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onDownload(sticker.id, 'original')}
                >
                  <FileDownIcon data-icon="inline-start" />
                  下载原文件
                </Button>
                <Button size="sm" onClick={() => onDownload(sticker.id, 'converted')}>
                  <DownloadIcon data-icon="inline-start" />
                  下载转换后
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => onDownload(sticker.id, 'original')}>
                <DownloadIcon data-icon="inline-start" />
                下载原文件
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
