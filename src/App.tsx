import { SparklesIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ExportTab } from '@/components/studio/export-tab';
import { MaterialsTab } from '@/components/studio/materials-tab';
import { StickerPreviewDialog } from '@/components/studio/sticker-preview-dialog';
import { TokenDialog } from '@/components/studio/token-dialog';
import { ThemeProvider } from '@/components/theme-provider';
import { ThemeToggle } from '@/components/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useStickerStudio } from '@/hooks/use-sticker-studio';
import { cn } from '@/lib/utils';

type StudioTab = 'materials' | 'export';

function StickerStudioShell() {
  const studio = useStickerStudio();

  const [activeTab, setActiveTab] = useState<StudioTab>('materials');
  const [tokenDialogOpen, setTokenDialogOpen] = useState(false);
  const [previewStickerId, setPreviewStickerId] = useState<string | null>(null);

  const hasToken = Boolean(studio.tokenConfig.token.trim());
  const isTokenModalOpen = tokenDialogOpen || studio.needsTokenOnboarding;

  const previewSticker = useMemo(
    () =>
      previewStickerId ? (studio.stickers.find((s) => s.id === previewStickerId) ?? null) : null,
    [previewStickerId, studio.stickers],
  );

  const handleTokenOpenChange = (open: boolean) => {
    setTokenDialogOpen(open);
    if (!open && studio.needsTokenOnboarding) {
      studio.dismissTokenOnboarding();
    }
  };

  return (
    <Tabs
      value={activeTab}
      onValueChange={(next) => {
        if (next === 'materials' || next === 'export') {
          setActiveTab(next);
        }
      }}
      className="min-h-screen gap-0 bg-background text-foreground"
    >
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-4 text-primary" />
            <h1 className="text-sm font-semibold tracking-tight">贴纸工坊</h1>
          </div>

          <TabsList>
            <TabsTrigger value="materials">
              素材
              {studio.stickers.length > 0 && (
                <Badge variant="secondary" className="tabular-nums">
                  {studio.stickers.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="export">
              导出
              {studio.selectedStickers.length > 0 && (
                <Badge variant="secondary" className="tabular-nums">
                  {studio.selectedStickers.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" onClick={() => setTokenDialogOpen(true)}>
                  <span
                    className={cn(
                      'size-2 rounded-full',
                      hasToken ? 'bg-primary' : 'bg-muted-foreground/40',
                    )}
                  />
                  Token
                </Button>
              </TooltipTrigger>
              <TooltipContent>{hasToken ? '已配置 Bot Token' : '配置 Bot Token'}</TooltipContent>
            </Tooltip>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        <TabsContent value="materials" className="mt-0">
          <MaterialsTab
            sources={studio.sources}
            stickers={studio.stickers}
            selectedIds={studio.selectedIds}
            selectedCount={studio.selectedStickers.length}
            hasToken={hasToken}
            isFetchingPack={studio.isFetchingPack}
            previewBg={studio.previewBg}
            onSetPreviewBg={studio.setPreviewBg}
            onFetchPack={studio.fetchTelegramPack}
            onAddLocalFiles={studio.addLocalFiles}
            onRemoveSource={studio.removeSource}
            onClearAll={studio.clearAll}
            onToggleSelect={studio.toggleSelect}
            onSelectAll={studio.selectAll}
            onDeselectAll={studio.deselectAll}
            onSelectBySource={studio.selectBySource}
            onDownloadSingle={(id) => {
              void studio.downloadSingle(id);
            }}
            onZoomSticker={setPreviewStickerId}
            onRequireToken={() => setTokenDialogOpen(true)}
            onGoExport={() => setActiveTab('export')}
          />
        </TabsContent>

        <TabsContent value="export" className="mt-0">
          <ExportTab
            selectedStickers={studio.selectedStickers}
            convertConfig={studio.convertConfig}
            previewBg={studio.previewBg}
            ffmpegState={studio.ffmpegState}
            ffmpegMode={studio.ffmpegMode}
            isConverting={studio.isConverting}
            isExportingZip={studio.isExportingZip}
            onApplyPreset={studio.applyPreset}
            onUpdateConfig={studio.updateConvertConfig}
            onConvertSelected={() => {
              void studio.convertSelected();
            }}
            onConvertSingle={(id) => {
              void studio.convertSingle(id);
            }}
            onDownloadSingle={(id) => {
              void studio.downloadSingle(id);
            }}
            onExportZip={() => {
              void studio.exportZip();
            }}
            onZoomSticker={setPreviewStickerId}
            onGoSelect={() => setActiveTab('materials')}
          />
        </TabsContent>
      </main>

      <TokenDialog
        open={isTokenModalOpen}
        tokenConfig={studio.tokenConfig}
        onOpenChange={handleTokenOpenChange}
        onSave={studio.saveTokenConfig}
        onClear={studio.clearToken}
        onSkip={studio.dismissTokenOnboarding}
      />

      <StickerPreviewDialog
        sticker={previewSticker}
        previewBg={studio.previewBg}
        onClose={() => setPreviewStickerId(null)}
        onDownload={(id) => {
          void studio.downloadSingle(id);
        }}
      />
    </Tabs>
  );
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="system">
      <TooltipProvider>
        <StickerStudioShell />
        <Toaster position="top-right" richColors />
      </TooltipProvider>
    </ThemeProvider>
  );
}
