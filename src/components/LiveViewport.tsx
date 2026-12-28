import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Loader2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Video,
} from 'lucide-react';
import type { CaptionStyle, ExportFps, ExportQuality, StudioProject } from '../types/studio';
import { renderFrameToCanvas } from '../engine/canvasCompositor';
import { audioEngine } from '../engine/audioEngine';

interface LiveViewportProps {
  project: StudioProject;
  voiceoverUrl: string | null;
  useBrowserSpeech: boolean;
  exportQuality: ExportQuality;
  exportFps: ExportFps;
  autoExportTrigger?: number;
  onUpdateExportQuality: (quality: ExportQuality) => void;
  onUpdateExportFps: (fps: ExportFps) => void;
  onUpdateCaptionStyle: (style: CaptionStyle) => void;
  onUpdateMix: (patch: { musicVolume?: number; duckLevel?: number; autoDuck?: boolean }) => void;
  onVideoExported: (blobUrl: string, thumbnailUrl: string, ext: 'mp4' | 'webm', quality: ExportQuality) => void;
}

const PREVIEW_WIDTH = 720;
const PREVIEW_HEIGHT = 1280;

const QUALITY_CONFIG: Record<
  ExportQuality,
  { label: string; short: string; width: number; height: number; videoBitsPerSecond: number }
> = {
  '720p': {
    label: '720p HD (Fast)',
    short: '720p',
    width: 720,
    height: 1280,
    videoBitsPerSecond: 6_000_000,
  },
  '1080p': {
    label: '1080p Full HD',
    short: '1080p',
    width: 1080,
    height: 1920,
    videoBitsPerSecond: 14_000_000,
  },
  '4k': {
    label: '4K Ultra HD',
    short: '4K',
    width: 2160,
    height: 3840,
    videoBitsPerSecond: 32_000_000,
  },
};

function pickBestRecordingFormat(): { mimeType: string; ext: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export function LiveViewport({
  project,
  voiceoverUrl,
  useBrowserSpeech,
  exportQuality,
  exportFps,
  autoExportTrigger,
  onUpdateExportQuality,
  onUpdateExportFps,
  onUpdateCaptionStyle,
  onUpdateMix,
  onVideoExported,
}: LiveViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgMusicRef = useRef<HTMLAudioElement | null>(null);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastSfxBeatIndexRef = useRef<number>(-1);
  const lastSpokenBeatIndexRef = useRef<number>(-1);
  const lastTriggerRef = useRef<number | undefined>(autoExportTrigger);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [imageReadyTick, setImageReadyTick] = useState(0);

  const totalDuration = useMemo(
    () => Math.max(1, project.beats.reduce((acc, b) => acc + b.duration, 0)),
    [project.beats],
  );

  // Preload AI visual images cleanly into cache
  useEffect(() => {
    for (const beat of project.beats) {
      if (beat.visualType === 'ai' && beat.imageUrl && !imageCacheRef.current.has(beat.imageUrl)) {
        const img = new Image();
        if (!beat.imageUrl.startsWith('data:')) {
          img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'no-referrer';
        }
        img.onload = () => setImageReadyTick((n) => n + 1);
        img.onerror = () => setImageReadyTick((n) => n + 1);
        img.src = beat.imageUrl;
        imageCacheRef.current.set(beat.imageUrl, img);
      }
    }
  }, [project.beats]);

  const getBeatAtTime = useCallback(
    (t: number) => {
      let elapsed = 0;
      for (let i = 0; i < project.beats.length; i++) {
        const beat = project.beats[i];
        if (t <= elapsed + beat.duration || i === project.beats.length - 1) {
          const localProgress = Math.max(
            0,
            Math.min(1, (t - elapsed) / Math.max(0.5, beat.duration)),
          );
          return { index: i, beat, progress: localProgress, startTime: elapsed };
        }
        elapsed += beat.duration;
      }
      return {
        index: 0,
        beat: project.beats[0],
        progress: 0,
        startTime: 0,
      };
    },
    [project.beats],
  );

  const drawToTarget = useCallback(
    (canvas: HTMLCanvasElement, t: number) => {
      if (project.beats.length === 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { beat, progress } = getBeatAtTime(t);
      const totalProgress = Math.max(0, Math.min(1, t / totalDuration));
      renderFrameToCanvas(
        ctx,
        canvas.width,
        canvas.height,
        beat,
        progress,
        totalProgress,
        project.captionStyle,
        imageCacheRef.current,
      );
    },
    [getBeatAtTime, project.beats.length, project.captionStyle, totalDuration],
  );

  const drawCurrentTime = useCallback(
    (t: number) => {
      if (canvasRef.current) {
        drawToTarget(canvasRef.current, t);
      }
    },
    [drawToTarget],
  );

  useEffect(() => {
    drawCurrentTime(currentTime);
  }, [currentTime, drawCurrentTime, imageReadyTick]);

  const stopAllAudio = useCallback(() => {
    audioEngine.stopSynthLoop();
    audioEngine.stopSpeech();
    audioEngine.setMonitorMuted(false);
    if (bgMusicRef.current) {
      bgMusicRef.current.pause();
    }
    if (voAudioRef.current) {
      voAudioRef.current.pause();
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllAudio();
    };
  }, [stopAllAudio]);

  const musicVol = project.musicVolume ?? 75;
  const duckLvl = project.duckLevel ?? 25;
  const effectiveBgGain = Boolean(voiceoverUrl) && project.autoDuck ? duckLvl / 100 : musicVol / 100;

  useEffect(() => {
    if (!isPlaying) return;
    if (project.selectedTrack && bgMusicRef.current) {
      audioEngine.setMediaElementGain(bgMusicRef.current, effectiveBgGain);
    } else {
      audioEngine.setSynthGain(effectiveBgGain);
    }
  }, [effectiveBgGain, isPlaying, project.selectedTrack]);

  async function startPlayback(startAtTime: number, exportMode: boolean) {
    if (project.beats.length === 0) return;
    await audioEngine.resume();
    audioEngine.setMonitorMuted(exportMode);

    const hasVoiceTrack = Boolean(voiceoverUrl);
    const bgGain = hasVoiceTrack && project.autoDuck ? duckLvl / 100 : musicVol / 100;

    if (project.selectedTrack && bgMusicRef.current) {
      const bgEl = bgMusicRef.current;
      bgEl.src = project.selectedTrack.previewUrl;
      bgEl.loop = true;
      bgEl.currentTime = startAtTime % 28;
      audioEngine.connectMediaElement(bgEl, bgGain);
      bgEl.play().catch(() => {
        audioEngine.startSynthLoop(project.musicVibe, bgGain);
      });
    } else {
      audioEngine.startSynthLoop(project.musicVibe, bgGain);
    }

    if (voiceoverUrl && voAudioRef.current) {
      const voEl = voAudioRef.current;
      voEl.src = voiceoverUrl;
      voEl.currentTime = startAtTime;
      audioEngine.connectMediaElement(voEl, 1.0);
      voEl.play().catch(() => undefined);
    }

    lastSfxBeatIndexRef.current = -1;
    lastSpokenBeatIndexRef.current = -1;

    let mediaRecorder: MediaRecorder | null = null;
    let exportCanvas: HTMLCanvasElement | null = null;
    const exportChunks: Blob[] = [];
    const activeQuality = QUALITY_CONFIG[exportQuality];
    const format = pickBestRecordingFormat();

    if (exportMode) {
      setExportError(null);
      setExportNote(null);
      setIsExporting(true);
      setExportProgress(0);

      try {
        exportCanvas = document.createElement('canvas');
        exportCanvas.width = activeQuality.width;
        exportCanvas.height = activeQuality.height;
        drawToTarget(exportCanvas, 0);

        const canvasStream = exportCanvas.captureStream(exportFps);
        const audioStream = audioEngine.getExportStream();
        const tracks = [
          ...canvasStream.getVideoTracks(),
          ...(audioStream ? audioStream.getAudioTracks() : []),
        ];
        const combined = new MediaStream(tracks);

        const bitrateMultiplier = exportFps === 60 ? 1.35 : 1.0;
        const targetVideoBitrate = Math.round(activeQuality.videoBitsPerSecond * bitrateMultiplier);

        let recorderOptions: MediaRecorderOptions = {
          mimeType: format.mimeType,
          videoBitsPerSecond: targetVideoBitrate,
          audioBitsPerSecond: 192_000,
        };

        try {
          mediaRecorder = new MediaRecorder(combined, recorderOptions);
        } catch {
          recorderOptions = { mimeType: format.mimeType };
          mediaRecorder = new MediaRecorder(combined, recorderOptions);
        }

        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) exportChunks.push(ev.data);
        };
        mediaRecorder.onstop = () => {
          const videoBlob = new Blob(exportChunks, { type: format.mimeType });
          const blobUrl = URL.createObjectURL(videoBlob);
          const thumbUrl = exportCanvas
            ? exportCanvas.toDataURL('image/png')
            : canvasRef.current
              ? canvasRef.current.toDataURL('image/png')
              : '';
          onVideoExported(blobUrl, thumbUrl, format.ext, exportQuality);

          const sizeMb = (videoBlob.size / (1024 * 1024)).toFixed(1);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `devcast-${exportQuality}-${exportFps}fps-${Date.now()}.${format.ext}`;
          a.click();

          setExportNote(
            `Exported ${activeQuality.short} (${activeQuality.width}×${activeQuality.height}) · ${exportFps}fps · ${format.ext.toUpperCase()} (${sizeMb} MB)`,
          );
          setIsExporting(false);
          setExportProgress(100);
        };
        mediaRecorder.start(250);
      } catch {
        setExportError(
          exportQuality === '4k'
            ? 'Your device ran low on encoder memory for 4K. Try 1080p Full HD (30fps) instead.'
            : 'Video export is unavailable in this browser context.',
        );
        setIsExporting(false);
        stopAllAudio();
        return;
      }
    }

    if (!exportMode) {
      setIsPlaying(true);
    }
    const startPerf = performance.now() - startAtTime * 1000;

    const tick = (now: number) => {
      const elapsed = (now - startPerf) / 1000;
      if (elapsed >= totalDuration) {
        if (!exportMode) {
          setCurrentTime(totalDuration);
          drawCurrentTime(totalDuration);
          setIsPlaying(false);
        }
        if (exportCanvas) {
          drawToTarget(exportCanvas, totalDuration);
        }
        stopAllAudio();
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
        return;
      }

      if (!exportMode) {
        setCurrentTime(elapsed);
        drawCurrentTime(elapsed);
      }
      if (exportCanvas) {
        drawToTarget(exportCanvas, elapsed);
      }

      if (exportMode) {
        setExportProgress(Math.min(99, Math.round((elapsed / totalDuration) * 100)));
      }

      const { index, beat } = getBeatAtTime(elapsed);
      if (index !== lastSfxBeatIndexRef.current) {
        lastSfxBeatIndexRef.current = index;
        audioEngine.playSfx(beat.sfx);
      }

      if (!voiceoverUrl && useBrowserSpeech && !exportMode && index !== lastSpokenBeatIndexRef.current) {
        lastSpokenBeatIndexRef.current = index;
        audioEngine.speakText(beat.narration, project.recommendation.voiceRate);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }

  function handleTogglePlay() {
    if (isPlaying) {
      stopAllAudio();
      setIsPlaying(false);
      return;
    }
    const resumeFrom = currentTime >= totalDuration - 0.08 ? 0 : currentTime;
    void startPlayback(resumeFrom, false);
  }

  function handleJumpToBeat(index: number) {
    stopAllAudio();
    setIsPlaying(false);
    let offset = 0;
    for (let i = 0; i < index; i++) {
      offset += project.beats[i]?.duration ?? 0;
    }
    setCurrentTime(offset + 0.02);
  }

  const handleExportVideo = useCallback(() => {
    if (isExporting) return;
    stopAllAudio();
    setIsPlaying(false);
    void startPlayback(0, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExporting, stopAllAudio, exportQuality, exportFps, totalDuration, project, voiceoverUrl, useBrowserSpeech]);

  useEffect(() => {
    if (autoExportTrigger && autoExportTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoExportTrigger;
      const t = window.setTimeout(() => {
        handleExportVideo();
      }, 450);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [autoExportTrigger, handleExportVideo]);

  function handleDownloadThumbnail() {
    const activeQuality = QUALITY_CONFIG[exportQuality];
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = activeQuality.width;
    thumbCanvas.height = activeQuality.height;
    drawToTarget(thumbCanvas, currentTime);
    const url = thumbCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `devcast-cover-${exportQuality}-${Date.now()}.png`;
    a.click();
    setExportNote(`Saved cover PNG (${activeQuality.width}×${activeQuality.height}).`);
  }

  const activeBeat = getBeatAtTime(currentTime);
  const activeQualityMeta = QUALITY_CONFIG[exportQuality];

  return (
    <aside className="rounded-xl border border-zinc-800 bg-[#111116] p-3.5 sm:p-4 flex flex-col gap-3.5 sm:gap-4">
      <audio ref={bgMusicRef} crossOrigin="anonymous" className="hidden" />
      <audio ref={voAudioRef} crossOrigin="anonymous" className="hidden" />

      {/* Header + Caption Style */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-zinc-100 truncate">Live 9:16 Preview</h2>
          <p className="text-xs font-mono text-zinc-500">
            {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s · {activeQualityMeta.short}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1 shrink-0">
          {([
            { id: 'pop', label: 'Pop' },
            { id: 'box', label: 'Box' },
            { id: 'none', label: 'Off' },
          ] as const).map((styleOpt) => (
            <button
              key={styleOpt.id}
              type="button"
              onClick={() => onUpdateCaptionStyle(styleOpt.id)}
              className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                project.captionStyle === styleOpt.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {styleOpt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Crisp 720x1280 On-Screen Canvas Viewport */}
      <div className="mx-auto w-full max-w-[236px] sm:max-w-68 aspect-9/16 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 relative">
        <canvas
          ref={canvasRef}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
          className="w-full h-full block"
        />
      </div>

      {/* Active Track Indicator & Live Duck Control */}
      <div className="rounded-lg border border-zinc-800/80 bg-zinc-950 p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Music2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="text-zinc-300 truncate">
              {project.selectedTrack
                ? `${project.selectedTrack.title} · ${project.selectedTrack.artist}`
                : `Procedural Synth · ${project.musicVibe.toUpperCase()}`}
            </span>
          </div>
          <span className="font-mono text-zinc-500 shrink-0">
            {voiceoverUrl ? (project.autoDuck ? `Duck ${duckLvl}%` : `Vol ${musicVol}%`) : `Vol ${musicVol}%`}
          </span>
        </div>

        <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/70">
          <span className="text-zinc-400 whitespace-nowrap shrink-0">
            {voiceoverUrl && project.autoDuck ? 'Duck Vol' : 'Music Vol'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (voiceoverUrl && project.autoDuck) {
                onUpdateMix({ duckLevel: Math.max(0, duckLvl - 5) });
              } else {
                onUpdateMix({ musicVolume: Math.max(0, musicVol - 5) });
              }
            }}
            aria-label="Reduce music level"
            className="w-9 h-9 sm:w-6 sm:h-6 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer shrink-0 flex items-center justify-center"
          >
            -
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={voiceoverUrl && project.autoDuck ? duckLvl : musicVol}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (voiceoverUrl && project.autoDuck) {
                onUpdateMix({ duckLevel: val });
              } else {
                onUpdateMix({ musicVolume: val });
              }
            }}
            className="flex-1 min-w-0 accent-indigo-500 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => {
              if (voiceoverUrl && project.autoDuck) {
                onUpdateMix({ duckLevel: Math.min(100, duckLvl + 5) });
              } else {
                onUpdateMix({ musicVolume: Math.min(100, musicVol + 5) });
              }
            }}
            aria-label="Increase music level"
            className="w-9 h-9 sm:w-6 sm:h-6 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer shrink-0 flex items-center justify-center"
          >
            +
          </button>
        </div>
      </div>

      {/* Clickable Scene Timeline Pills */}
      <div className="flex sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
        {project.beats.map((beat, idx) => {
          const active = activeBeat.index === idx;
          return (
            <button
              key={beat.id}
              type="button"
              onClick={() => handleJumpToBeat(idx)}
              className={`min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-md border text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              S{idx + 1} · {beat.duration}s
            </button>
          );
        })}
      </div>

      {/* Export Resolution & Frame Rate Controls */}
      <div className="rounded-lg border border-zinc-800/80 bg-zinc-950 p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">Export Resolution</span>
          <span className="font-mono text-zinc-500">
            {activeQualityMeta.width}×{activeQualityMeta.height}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['720p', '1080p', '4k'] as const).map((q) => {
            const active = exportQuality === q;
            return (
              <button
                key={q}
                type="button"
                disabled={isExporting}
                onClick={() => onUpdateExportQuality(q)}
                className={`min-h-[36px] rounded-md border px-2 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'border-[#32b69f] bg-[#32b69f]/15 text-[#5ce1ca]'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {QUALITY_CONFIG[q].short}
                {q === '1080p' ? ' HD' : q === '4k' ? ' UHD' : ''}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
          <span className="text-zinc-400">Frame Rate</span>
          <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 p-0.5">
            {([30, 60] as const).map((fps) => (
              <button
                key={fps}
                type="button"
                disabled={isExporting}
                onClick={() => onUpdateExportFps(fps)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-50 ${
                  exportFps === fps
                    ? 'bg-zinc-100 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {fps}fps
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Transport & Export Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={isExporting}
          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 px-3 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {isPlaying ? 'Pause' : 'Play Preview'}
        </button>

        <button
          type="button"
          onClick={() => {
            stopAllAudio();
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          aria-label="Reset playhead"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleDownloadThumbnail}
          aria-label={`Download ${activeQualityMeta.short} cover PNG`}
          title={`Download ${activeQualityMeta.short} Cover PNG`}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer shrink-0"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleExportVideo}
        disabled={isExporting}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
      >
        {isExporting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Rendering {activeQualityMeta.short} ({exportProgress}%) · Silent
          </>
        ) : (
          <>
            <Video className="w-4 h-4" />
            <Download className="w-3.5 h-3.5" />
            Export {activeQualityMeta.short} · {exportFps}fps
          </>
        )}
      </button>

      {exportNote && !exportError && (
        <p className="text-[11px] text-emerald-400 leading-relaxed">{exportNote}</p>
      )}
      {exportError && (
        <p className="text-xs text-rose-400">{exportError}</p>
      )}
    </aside>
  );
}
