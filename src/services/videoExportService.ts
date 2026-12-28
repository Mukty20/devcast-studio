import type { ExportFps, ExportQuality } from '../types/studio';

const CHUNK_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB keeps uploads well under proxy body limits.

export interface ConvertMp4Options {
  quality: ExportQuality;
  fps: ExportFps;
  onStatus?: (message: string, progressPct: number) => void;
}

export interface ConvertMp4Result {
  blob: Blob;
  url: string;
}

export async function convertBlobToUniversalMp4(
  sourceBlob: Blob,
  { quality, fps, onStatus }: ConvertMp4Options,
): Promise<ConvertMp4Result> {
  onStatus?.('Preparing universal phone MP4...', 5);

  const initRes = await fetch('/api/video/convert-mp4/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quality, fps }),
  });

  if (!initRes.ok) {
    const err = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'MP4 converter is unavailable on this server.');
  }

  const { jobId } = (await initRes.json()) as { jobId: string };
  const totalBytes = Math.max(1, sourceBlob.size);
  let offset = 0;

  while (offset < sourceBlob.size) {
    const end = Math.min(sourceBlob.size, offset + CHUNK_SIZE_BYTES);
    const slice = sourceBlob.slice(offset, end);
    const chunkRes = await fetch(`/api/video/convert-mp4/chunk/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: slice,
    });

    if (!chunkRes.ok) {
      const err = (await chunkRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Failed to upload video chunk for MP4 conversion.');
    }

    offset = end;
    const uploadPct = 5 + Math.round((offset / totalBytes) * 45);
    onStatus?.(`Encoding phone MP4 (uploading ${Math.round((offset / totalBytes) * 100)}%)...`, uploadPct);
  }

  onStatus?.('Converting to H.264 / AAC MP4 for mobile...', 60);

  const finishRes = await fetch(`/api/video/convert-mp4/finish/${encodeURIComponent(jobId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quality, fps }),
  });

  if (!finishRes.ok) {
    const err = (await finishRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Server could not convert video to MP4.');
  }

  onStatus?.('Finalizing universal MP4...', 95);
  const mp4Blob = await finishRes.blob();
  if (mp4Blob.size < 1024) {
    throw new Error('Converted MP4 file was empty.');
  }
  const url = URL.createObjectURL(mp4Blob);
  return { blob: mp4Blob, url };
}

export function canNativeShareVideo(blob: Blob | null, filename: string): boolean {
  if (!blob || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [file] });
    }
    return false;
  } catch {
    return false;
  }
}

export async function shareVideoNatively(
  blob: Blob,
  filename: string,
  title: string,
  text: string,
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canNativeShareVideo(blob, filename)) return 'unsupported';
  try {
    const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
    await navigator.share({
      files: [file],
      title,
      text,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}
