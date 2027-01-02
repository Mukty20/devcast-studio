import type { ReferenceAsset, ReferenceStyleDNA } from '../types/studio';
import { deleteMediaBlob, loadMediaBlob, saveMediaBlob } from './storageService';

export interface QuestionDetectionResult {
  isQuestion: boolean;
  exactQuestion: string;
}

const QUESTION_STARTERS =
  /^(why|how|what|when|where|who|whom|whose|which|should|can|could|will|would|is|are|do|does|did|has|have|won['’]?t|can['’]?t|don['’]?t|isn['’]?t|aren['’]?t)\b/i;

export function detectQuestionTopic(rawInput: string): QuestionDetectionResult {
  const cleaned = rawInput.trim().replace(/\s+/g, ' ');
  if (!cleaned) return { isQuestion: false, exactQuestion: '' };

  // Prefer the first explicit question sentence if the user wrote one.
  const qMatch = cleaned.match(/^([^?!.\n]{4,180}\?)/);
  if (qMatch) {
    return { isQuestion: true, exactQuestion: qMatch[1].trim() };
  }

  // Also detect a question written anywhere as the lead line or with trailing ?
  const lines = rawInput
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstLine = lines[0] ?? cleaned;
  if (firstLine.endsWith('?') && firstLine.length >= 4 && firstLine.length <= 180) {
    return { isQuestion: true, exactQuestion: firstLine };
  }

  if (firstLine.length <= 140 && QUESTION_STARTERS.test(firstLine)) {
    const normalized = firstLine.replace(/[.,;:]+$/, '') + '?';
    return { isQuestion: true, exactQuestion: normalized };
  }

  return { isQuestion: false, exactQuestion: '' };
}

function assetsKey(projectId: string): string {
  return `devcast_ref_assets_${projectId}`;
}

function dnaKey(projectId: string): string {
  return `devcast_ref_dna_${projectId}`;
}

function applyKey(projectId: string): string {
  return `devcast_ref_apply_${projectId}`;
}

export function loadProjectReferences(projectId: string): {
  assets: ReferenceAsset[];
  dna: ReferenceStyleDNA | null;
  applyDna: boolean;
} {
  try {
    const rawAssets = localStorage.getItem(assetsKey(projectId));
    const rawDna = localStorage.getItem(dnaKey(projectId));
    const rawApply = localStorage.getItem(applyKey(projectId));
    const assets: ReferenceAsset[] = rawAssets ? JSON.parse(rawAssets) : [];
    const dna: ReferenceStyleDNA | null = rawDna ? JSON.parse(rawDna) : null;
    const applyDna = rawApply === null ? true : rawApply === 'true';
    return {
      assets: Array.isArray(assets) ? assets : [],
      dna: dna && typeof dna === 'object' ? dna : null,
      applyDna,
    };
  } catch {
    return { assets: [], dna: null, applyDna: true };
  }
}

export function saveProjectReferenceAssets(projectId: string, assets: ReferenceAsset[]): void {
  try {
    localStorage.setItem(assetsKey(projectId), JSON.stringify(assets));
  } catch {
    // Non-fatal
  }
}

export function saveProjectReferenceDna(
  projectId: string,
  dna: ReferenceStyleDNA | null,
  applyDna: boolean,
): void {
  try {
    if (dna) {
      localStorage.setItem(dnaKey(projectId), JSON.stringify(dna));
    } else {
      localStorage.removeItem(dnaKey(projectId));
    }
    localStorage.setItem(applyKey(projectId), String(applyDna));
  } catch {
    // Non-fatal
  }
}

export async function clearProjectReferences(
  projectId: string,
  assets: ReferenceAsset[],
): Promise<void> {
  await Promise.all(assets.map((a) => deleteMediaBlob(a.blobKey)));
  try {
    localStorage.removeItem(assetsKey(projectId));
    localStorage.removeItem(dnaKey(projectId));
    localStorage.removeItem(applyKey(projectId));
  } catch {
    // Non-fatal
  }
}

export async function storeReferenceFile(
  projectId: string,
  file: File,
  kind: 'video' | 'image',
  meta: { durationSec?: number; thumbnailUrl?: string },
): Promise<ReferenceAsset> {
  const id = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const blobKey = `ref_blob_${projectId}_${id}`;
  await saveMediaBlob(blobKey, file);
  return {
    id,
    kind,
    name: file.name,
    mimeType: file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
    sizeBytes: file.size,
    durationSec: meta.durationSec,
    thumbnailUrl: meta.thumbnailUrl,
    blobKey,
  };
}

export async function removeReferenceAsset(asset: ReferenceAsset): Promise<void> {
  await deleteMediaBlob(asset.blobKey);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

function stripDataUrlPrefix(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (match) return { mimeType: match[1], data: match[2] };
  return { mimeType: 'image/jpeg', data: dataUrl };
}

export async function compressImageBlobToJpeg(
  blob: Blob,
  maxDim = 840,
  quality = 0.78,
): Promise<{ dataUrl: string; mimeType: string; data: string }> {
  const srcUrl = await blobToDataUrl(blob);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || maxDim) * ratio));
      const h = Math.max(1, Math.round((img.height || maxDim) * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const parsed = stripDataUrlPrefix(srcUrl);
        resolve({ dataUrl: srcUrl, ...parsed });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const outUrl = canvas.toDataURL('image/jpeg', quality);
      resolve({ dataUrl: outUrl, ...stripDataUrlPrefix(outUrl) });
    };
    img.onerror = () => {
      const parsed = stripDataUrlPrefix(srcUrl);
      resolve({ dataUrl: srcUrl, ...parsed });
    };
    img.src = srcUrl;
  });
}

export interface ExtractedVideoInfo {
  durationSec: number;
  thumbnailUrl: string;
  estimatedCuts: number;
  frames: Array<{ mimeType: string; data: string }>;
}

export async function extractVideoKeyframes(
  file: Blob,
  maxFrames = 6,
): Promise<ExtractedVideoInfo> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video load timed out')), 12000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode reference video'));
      };
    });

    const durationSec = Math.max(0.5, Number.isFinite(video.duration) ? video.duration : 6);
    const maxW = 540;
    const scale = Math.min(1, maxW / Math.max(video.videoWidth || 540, 1));
    const w = Math.max(160, Math.round((video.videoWidth || 540) * scale));
    const h = Math.max(160, Math.round((video.videoHeight || 960) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable for frame extraction');

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = 48;
    diffCanvas.height = 48;
    const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true });

    const sampleCount = Math.min(maxFrames, Math.max(3, Math.round(durationSec / 2.2) + 2));
    const frames: Array<{ mimeType: string; data: string }> = [];
    let thumbnailUrl = '';

    for (let i = 0; i < sampleCount; i += 1) {
      const frac = sampleCount === 1 ? 0.15 : 0.06 + (i / (sampleCount - 1)) * 0.86;
      const targetTime = Math.min(durationSec - 0.05, Math.max(0, durationSec * frac));
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = targetTime;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
      ctx.drawImage(video, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (i === 0) {
        thumbnailUrl = canvas.toDataURL('image/jpeg', 0.62);
      }
      frames.push(stripDataUrlPrefix(dataUrl));
    }

    // Quick cut-density estimate by sampling lightweight grayscale frames
    let estimatedCuts = 0;
    if (diffCtx && durationSec >= 2) {
      const probes = Math.min(18, Math.max(6, Math.round(durationSec * 1.4)));
      let prevLum: Uint8Array | null = null;
      for (let i = 0; i < probes; i += 1) {
        const t = Math.min(durationSec - 0.05, (i / probes) * durationSec);
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1200);
          video.onseeked = () => {
            window.clearTimeout(timer);
            resolve();
          };
          try {
            video.currentTime = t;
          } catch {
            window.clearTimeout(timer);
            resolve();
          }
        });
        diffCtx.drawImage(video, 0, 0, 48, 48);
        const img = diffCtx.getImageData(0, 0, 48, 48).data;
        const lum = new Uint8Array(48 * 48);
        let diffSum = 0;
        for (let p = 0, q = 0; p < img.length; p += 4, q += 1) {
          const v = Math.round(img[p] * 0.299 + img[p + 1] * 0.587 + img[p + 2] * 0.114);
          lum[q] = v;
          if (prevLum) diffSum += Math.abs(v - prevLum[q]);
        }
        if (prevLum && diffSum / lum.length > 34) {
          estimatedCuts += 1;
        }
        prevLum = lum;
      }
    }

    return {
      durationSec: Number(durationSec.toFixed(1)),
      thumbnailUrl,
      estimatedCuts,
      frames,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function analyzeProjectReferences(
  assets: ReferenceAsset[],
  onStatus?: (msg: string) => void,
): Promise<ReferenceStyleDNA> {
  if (assets.length === 0) {
    throw new Error('Upload at least one reference video or image first.');
  }

  const images: Array<{ mimeType: string; data: string }> = [];
  let videoMeta: { durationSec: number; estimatedCuts: number; fileName: string } | undefined;

  for (const asset of assets) {
    const blob = await loadMediaBlob(asset.blobKey);
    if (!blob) continue;

    if (asset.kind === 'video') {
      onStatus?.('Reading video pacing and keyframes...');
      const info = await extractVideoKeyframes(blob, 6);
      videoMeta = {
        durationSec: info.durationSec,
        estimatedCuts: info.estimatedCuts,
        fileName: asset.name,
      };
      images.push(...info.frames);
    } else {
      onStatus?.('Preparing reference images...');
      const compressed = await compressImageBlobToJpeg(blob, 840, 0.78);
      images.push({ mimeType: compressed.mimeType, data: compressed.data });
    }
  }

  if (images.length === 0) {
    throw new Error('Could not read uploaded reference files. Please re-upload them.');
  }

  onStatus?.('Extracting style, pacing, and motion energy...');
  const response = await fetch('/api/ai/analyze-reference', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      images: images.slice(0, 10),
      videoMeta,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    let msg = `Reference analysis failed (${response.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (errText) msg = errText.slice(0, 140);
    }
    throw new Error(msg);
  }

  const data = (await response.json()) as { dna?: ReferenceStyleDNA };
  if (!data?.dna) {
    throw new Error('Reference analysis returned empty style DNA.');
  }
  return {
    ...data.dna,
    sourceCount: assets.length,
    analyzedAt: Date.now(),
  };
}
