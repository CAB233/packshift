import { AlertCircleIcon, SparklesIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import type { PreviewBg, StickerItem } from '@/types/sticker';

export function getPreviewBgClass(previewBg: PreviewBg): string {
  switch (previewBg) {
    case 'light':
      return 'bg-white';
    case 'dark':
      return 'bg-zinc-950';
    case 'checker':
    default:
      return 'bg-checkerboard';
  }
}

export interface StickerMediaProps {
  sticker: StickerItem;
  preferOutput?: boolean;
  compact?: boolean;
  className?: string;
}

export function StickerMedia({
  sticker,
  preferOutput = false,
  compact = false,
  className,
}: StickerMediaProps) {
  const showingOutput = Boolean(preferOutput && sticker.outputPreviewUrl);
  const displayUrl = showingOutput ? sticker.outputPreviewUrl : sticker.previewUrl;

  if (sticker.status === 'error' && !displayUrl) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg bg-muted/50 text-destructive',
          compact ? 'size-full' : 'size-24',
          className,
        )}
      >
        <AlertCircleIcon className={compact ? 'size-4' : 'size-6'} />
      </div>
    );
  }

  if (sticker.status === 'loading' || (!displayUrl && sticker.format !== 'tgs')) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg bg-muted/50 text-muted-foreground',
          compact ? 'size-full' : 'size-24',
          className,
        )}
      >
        <Spinner />
      </div>
    );
  }

  if (!displayUrl && sticker.format === 'tgs') {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1.5 text-muted-foreground',
          compact ? 'size-full' : 'size-24',
          className,
        )}
      >
        <SparklesIcon className={compact ? 'size-4' : 'size-6'} />
        {!compact && <Badge variant="secondary">TGS</Badge>}
      </div>
    );
  }

  if (!showingOutput && sticker.format === 'webm' && displayUrl) {
    return (
      <video
        src={displayUrl}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        className={cn('size-full object-contain', className)}
      />
    );
  }

  return (
    <img
      src={displayUrl}
      alt={sticker.name}
      loading="lazy"
      decoding="async"
      className={cn('size-full object-contain', className)}
    />
  );
}
