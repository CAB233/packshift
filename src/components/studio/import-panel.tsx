import { DownloadIcon, SendIcon, UploadCloudIcon, UploadIcon } from 'lucide-react';
import { useId, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

export interface ImportPanelProps {
  hasToken: boolean;
  isFetchingPack: boolean;
  onFetchPack: (input: string) => Promise<boolean>;
  onAddLocalFiles: (files: FileList | File[]) => void;
  onRequireToken: () => void;
}

export function ImportPanel({
  hasToken,
  isFetchingPack,
  onFetchPack,
  onAddLocalFiles,
  onRequireToken,
}: ImportPanelProps) {
  const packInputId = useId();
  const packInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [packInput, setPackInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const handleFetchSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasToken) {
      onRequireToken();
      return;
    }
    const trimmed = packInput.trim();
    if (!trimmed) {
      packInputRef.current?.focus();
      return;
    }
    const ok = await onFetchPack(trimmed);
    if (ok) {
      setPackInput('');
    }
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) {
      onAddLocalFiles(event.dataTransfer.files);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="flex items-center gap-2 text-sm">
            <SendIcon className="size-4 text-muted-foreground" />
            Telegram
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          <form onSubmit={handleFetchSubmit}>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={packInputId} className="sr-only">
                  Telegram 贴纸包链接
                </FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    ref={packInputRef}
                    id={packInputId}
                    value={packInput}
                    onChange={(e) => setPackInput(e.target.value)}
                    placeholder="t.me/addstickers/..."
                    disabled={isFetchingPack}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <Button type="submit" disabled={isFetchingPack}>
                    {isFetchingPack ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <DownloadIcon data-icon="inline-start" />
                    )}
                    拉取
                  </Button>
                </div>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="flex items-center gap-2 text-sm">
            <UploadIcon className="size-4 text-muted-foreground" />
            本地上传
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".webm,.webp,.tgs,video/webm,image/webp"
            className="sr-only"
            onChange={(event) => {
              if (event.target.files && event.target.files.length > 0) {
                onAddLocalFiles(event.target.files);
              }
              event.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              'flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-dashed px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
              isDragging
                ? 'border-primary bg-accent text-accent-foreground'
                : 'border-border bg-muted/30 text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <UploadCloudIcon className="size-4 shrink-0" />
              <span className="truncate">拖入或点击</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Badge variant="secondary">.webm</Badge>
              <Badge variant="secondary">.webp</Badge>
              <Badge variant="secondary">.tgs</Badge>
            </span>
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
