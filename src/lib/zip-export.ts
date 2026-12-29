const INVALID_FILENAME_CHARS_RE = /[<>:"/\\|?*]/g;

function sanitizeFilename(name: string): string {
  let withoutControl = '';
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    withoutControl += code < 32 ? '_' : name[i];
  }
  const cleaned = withoutControl.replace(INVALID_FILENAME_CHARS_RE, '_').trim();
  return cleaned || 'sticker';
}

function splitNameAndExt(filename: string): { stem: string; ext: string } {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === filename.length - 1) {
    return { stem: filename, ext: '' };
  }
  return {
    stem: filename.slice(0, dotIndex),
    ext: filename.slice(dotIndex),
  };
}

function deduplicateFilename(rawFilename: string, usedLowerNames: Set<string>): string {
  const safe = sanitizeFilename(rawFilename);
  const lower = safe.toLowerCase();
  if (!usedLowerNames.has(lower)) {
    usedLowerNames.add(lower);
    return safe;
  }

  const { stem, ext } = splitNameAndExt(safe);
  let suffix = 2;
  while (true) {
    const candidate = `${stem}_${suffix}${ext}`;
    const candidateLower = candidate.toLowerCase();
    if (!usedLowerNames.has(candidateLower)) {
      usedLowerNames.add(candidateLower);
      return candidate;
    }
    suffix += 1;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = sanitizeFilename(filename);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export async function exportStickersZip(
  items: Array<{ filename: string; blob: Blob }>,
  zipFilename: string,
): Promise<number> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedLowerNames = new Set<string>();

  for (const item of items) {
    const uniqueName = deduplicateFilename(item.filename, usedLowerNames);
    zip.file(uniqueName, item.blob);
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });

  const safeZipName = sanitizeFilename(zipFilename);
  const finalZipName = safeZipName.toLowerCase().endsWith('.zip')
    ? safeZipName
    : `${safeZipName}.zip`;

  triggerBlobDownload(zipBlob, finalZipName);
  return zipBlob.size;
}
