import React, { useCallback, useRef, useState } from 'react';
import {
  Film,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ReferenceAsset, ReferenceStyleDNA } from '../types/studio';
import {
  analyzeProjectReferences,
  clearProjectReferences,
  compressImageBlobToJpeg,
  extractVideoKeyframes,
  removeReferenceAsset,
  storeReferenceFile,
} from '../services/referenceService';

interface ReferenceStudioProps {
  projectId: string;
  assets: ReferenceAsset[];
  dna: ReferenceStyleDNA | null;
  applyDna: boolean;
  onAssetsChange: (next: ReferenceAsset[]) => void;
  onDnaChange: (next: ReferenceStyleDNA | null) => void;
  onApplyDnaChange: (next: boolean) => void;
}

const MAX_IMAGES = 4;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ReferenceStudio: React.FC<ReferenceStudioProps> = ({
  projectId,
  assets,
  dna,
  applyDna,
  onAssetsChange,
  onDnaChange,
  onApplyDnaChange,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      setErrorMsg('');
      setUploading(true);
      setStatusMsg('Processing reference media...');

      let nextAssets = [...assets];
      try {
        for (const file of incoming) {
          const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
          const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

          if (!isVideo && !isImage) {
            setErrorMsg('Only video (MP4/WebM/MOV) or image (PNG/JPG/WebP) files are supported.');
            continue;
          }

          if (isVideo) {
            if (file.size > MAX_VIDEO_BYTES) {
              setErrorMsg('Reference video must be under 80 MB.');
              continue;
            }
            const existingVideo = nextAssets.find((a) => a.kind === 'video');
            if (existingVideo) {
              await removeReferenceAsset(existingVideo);
              nextAssets = nextAssets.filter((a) => a.id !== existingVideo.id);
            }
            setStatusMsg('Reading video duration and preview frame...');
            const info = await extractVideoKeyframes(file, 3).catch(() => ({
              durationSec: undefined,
              thumbnailUrl: undefined,
            }));
            const saved = await storeReferenceFile(projectId, file, 'video', {
              durationSec: info.durationSec,
              thumbnailUrl: info.thumbnailUrl,
            });
            nextAssets = [saved, ...nextAssets];
          } else {
            if (file.size > MAX_IMAGE_BYTES) {
              setErrorMsg('Each reference image must be under 12 MB.');
              continue;
            }
            const currentImages = nextAssets.filter((a) => a.kind === 'image');
            if (currentImages.length >= MAX_IMAGES) {
              setErrorMsg(`Up to ${MAX_IMAGES} reference images can be attached per project.`);
              continue;
            }
            const thumb = await compressImageBlobToJpeg(file, 320, 0.72).catch(() => ({
              dataUrl: undefined,
            }));
            const saved = await storeReferenceFile(projectId, file, 'image', {
              thumbnailUrl: thumb.dataUrl,
            });
            nextAssets = [...nextAssets, saved];
          }
        }
        onAssetsChange(nextAssets);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to store reference file.');
      } finally {
        setUploading(false);
        setStatusMsg('');
      }
    },
    [assets, onAssetsChange, projectId],
  );

  const handleRemove = useCallback(
    async (asset: ReferenceAsset) => {
      await removeReferenceAsset(asset);
      const next = assets.filter((a) => a.id !== asset.id);
      onAssetsChange(next);
      if (next.length === 0) {
        onDnaChange(null);
      }
    },
    [assets, onAssetsChange, onDnaChange],
  );

  const handleAnalyze = useCallback(async () => {
    if (assets.length === 0 || analyzing) return;
    setErrorMsg('');
    setAnalyzing(true);
    try {
      const result = await analyzeProjectReferences(assets, (msg) => setStatusMsg(msg));
      onDnaChange(result);
      onApplyDnaChange(true);
      setStatusMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not analyze references.');
      setStatusMsg('');
    } finally {
      setAnalyzing(false);
    }
  }, [analyzing, assets, onApplyDnaChange, onDnaChange]);

  const handleClearAll = useCallback(async () => {
    await clearProjectReferences(projectId, assets);
    onAssetsChange([]);
    onDnaChange(null);
    setErrorMsg('');
    setStatusMsg('');
  }, [assets, onAssetsChange, onDnaChange, projectId]);

  const videoCount = assets.filter((a) => a.kind === 'video').length;
  const imageCount = assets.filter((a) => a.kind === 'image').length;

  return (
    <div className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Reference Studio</h3>
          <p className="text-xs text-slate-400">
            Match pacing, color mood, and motion energy from 1 video and up to 4 images. Never copies text or logos.
          </p>
        </div>
        {assets.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex items-center justify-between gap-3 rounded-lg border border-dashed px-4 py-3 cursor-pointer transition-colors ${
          dragging
            ? 'border-[#3b82f6] bg-[#3b82f6]/10'
            : 'border-[#2c384b] bg-[#0a0e14]/70 hover:border-[#3b82f6]/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#162030] border border-[#232c3b] flex items-center justify-center text-[#3b82f6] shrink-0">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-200 truncate">
              Drop a reference video or style frames, or click to upload
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              {videoCount}/1 video · {imageCount}/{MAX_IMAGES} images
            </p>
          </div>
        </div>
        <span className="text-xs font-medium text-[#3b82f6] shrink-0">Browse</span>
      </div>

      {/* Uploaded thumbnails */}
      {assets.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="group relative rounded-lg border border-[#232c3b] bg-[#0a0e14] overflow-hidden"
            >
              <div className="aspect-[9/12] w-full bg-[#0d131d] flex items-center justify-center overflow-hidden">
                {asset.thumbnailUrl ? (
                  <img
                    src={asset.thumbnailUrl}
                    alt={asset.name}
                    className="w-full h-full object-cover"
                  />
                ) : asset.kind === 'video' ? (
                  <Film className="w-5 h-5 text-slate-500" />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-500" />
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleRemove(asset);
                }}
                aria-label={`Remove ${asset.name}`}
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-slate-200 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                <span className="truncate">{asset.kind === 'video' ? 'Video' : 'Frame'}</span>
                <span className="font-mono tabular-nums shrink-0">
                  {asset.durationSec ? `${asset.durationSec}s` : formatFileSize(asset.sizeBytes)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Action row */}
      {assets.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing || uploading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3b82f6] hover:bg-[#2563eb] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {analyzing ? 'Analyzing...' : dna ? 'Re-analyze Reference' : 'Analyze Reference'}
          </button>

          {dna && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyDna}
                onChange={(e) => onApplyDnaChange(e.target.checked)}
                className="accent-[#3b82f6] rounded cursor-pointer"
              />
              Apply style DNA to next generation
            </label>
          )}
        </div>
      )}

      {statusMsg && <p className="text-xs text-[#60a5fa]">{statusMsg}</p>}
      {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

      {/* Unboxed Style DNA Readout */}
      {dna && (
        <div className="border-t border-[#232c3b] pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200">Extracted Style DNA</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {dna.pacing.minCutSec.toFixed(1)}–{dna.pacing.maxCutSec.toFixed(1)}s cuts · {dna.energyLevel} · {dna.sourceCount} ref{dna.sourceCount === 1 ? '' : 's'}
            </span>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">{dna.summary}</p>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: 'BG', color: dna.palette.background },
              { label: 'Surface', color: dna.palette.surface },
              { label: 'Text', color: dna.palette.primaryText },
              { label: 'Accent', color: dna.palette.accent },
              { label: 'Alt', color: dna.palette.secondaryAccent },
            ].map((sw) => (
              <div key={sw.label} className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-white/15 shrink-0"
                  style={{ backgroundColor: sw.color }}
                />
                <span className="font-mono">{sw.color}</span>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-400">
            <span className="text-slate-300 font-medium">Motion:</span> {dna.motionVocabulary}
            {dna.typographyFeel ? (
              <>
                {' · '}
                <span className="text-slate-300 font-medium">Type:</span> {dna.typographyFeel}
              </>
            ) : null}
          </p>
        </div>
      )}
    </div>
  );
};
