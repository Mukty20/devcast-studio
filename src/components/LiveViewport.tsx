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
import type { CaptionStyle, StudioProject } from '../types/studio';
import { renderFrameToCanvas } from '../engine/canvasCompositor';
import { audioEngine } from '../engine/audioEngine';

interface LiveViewportProps {
  project: StudioProject;
  voiceoverUrl: string | null;
  useBrowserSpeech: boolean;
  onUpdateCaptionStyle: (style: CaptionStyle) => void;
  onUpdateMix: (patch: { musicVolume?: number; duckLevel?: number; autoDuck?: boolean }) => void;
  onVideoExported: (blobUrl: string, thumbnailUrl: string) => void;
}

const CANVAS_WIDTH = 540;
const CANVAS_HEIGHT = 960;

export function LiveViewport({
  project,
  voiceoverUrl,
  useBrowserSpeech,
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

  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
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

  const drawCurrentTime = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas || project.beats.length === 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { beat, progress } = getBeatAtTime(t);
      const totalProgress = Math.max(0, Math.min(1, t / totalDuration));
      renderFrameToCanvas(
        ctx,
        CANVAS_WIDTH,
        CANVAS_HEIGHT,
        beat,
        progress,
        totalProgress,
        project.captionStyle,
        imageCacheRef.current,
      );
    },
    [getBeatAtTime, project.beats.length, project.captionStyle, totalDuration],
  );

  useEffect(() => {
    drawCurrentTime(currentTime);
  }, [currentTime, drawCurrentTime, imageReadyTick]);

  const stopAllAudio = useCallback(() => {
    audioEngine.stopSynthLoop();
    audioEngine.stopSpeech();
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
    const exportChunks: Blob[] = [];

    if (exportMode && canvasRef.current) {
      setExportError(null);
      setIsExporting(true);
      setExportProgress(0);

      try {
        const canvasStream = canvasRef.current.captureStream(30);
        const audioStream = audioEngine.getExportStream();
        const tracks = [
          ...canvasStream.getVideoTracks(),
          ...(audioStream ? audioStream.getAudioTracks() : []),
        ];
        const combined = new MediaStream(tracks);
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : 'video/webm';

        mediaRecorder = new MediaRecorder(combined, { mimeType });
        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) exportChunks.push(ev.data);
        };
        mediaRecorder.onstop = () => {
          const videoBlob = new Blob(exportChunks, { type: mimeType });
          const blobUrl = URL.createObjectURL(videoBlob);
          const thumbUrl = canvasRef.current
            ? canvasRef.current.toDataURL('image/png')
            : '';
          onVideoExported(blobUrl, thumbUrl);

          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `devcast-short-${Date.now()}.webm`;
          a.click();

          setIsExporting(false);
          setExportProgress(100);
        };
        mediaRecorder.start(250);
      } catch {
        setExportError('Video export is unavailable in this browser context.');
        setIsExporting(false);
        stopAllAudio();
        return;
      }
    }

    setIsPlaying(true);
    const startPerf = performance.now() - startAtTime * 1000;

    const tick = (now: number) => {
      const elapsed = (now - startPerf) / 1000;
      if (elapsed >= totalDuration) {
        setCurrentTime(totalDuration);
        drawCurrentTime(totalDuration);
        stopAllAudio();
        setIsPlaying(false);
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
        return;
      }

      setCurrentTime(elapsed);
      drawCurrentTime(elapsed);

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

  function handleExportVideo() {
    if (isExporting) return;
    stopAllAudio();
    setIsPlaying(false);
    setCurrentTime(0);
    void startPlayback(0, true);
  }

  function handleDownloadThumbnail() {
    if (!canvasRef.current) return;
    drawCurrentTime(currentTime);
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `devcast-cover-${Date.now()}.png`;
    a.click();
  }

  const activeBeat = getBeatAtTime(currentTime);

  return (
    <aside className="rounded-xl border border-zinc-800 bg-[#111116] p-4 flex flex-col gap-4">
      <audio ref={bgMusicRef} crossOrigin="anonymous" className="hidden" />
      <audio ref={voAudioRef} crossOrigin="anonymous" className="hidden" />

      {/* Header + Caption Style */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">Live 9:16 Preview</h2>
          <p className="text-xs font-mono text-zinc-500">
            {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
          {([
            { id: 'pop', label: 'Pop' },
            { id: 'box', label: 'Box' },
            { id: 'none', label: 'Off' },
          ] as const).map((styleOpt) => (
            <button
              key={styleOpt.id}
              type="button"
              onClick={() => onUpdateCaptionStyle(styleOpt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      {/* 540x960 Scaled Canvas Viewport */}
      <div className="mx-auto w-full max-w-68 aspect-9/16 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950 relative">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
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
            className="w-6 h-6 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer shrink-0"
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
            className="flex-1 accent-indigo-500 cursor-pointer"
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
            className="w-6 h-6 rounded border border-zinc-800 bg-zinc-900 font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            +
          </button>
        </div>
      </div>

      {/* Clickable Scene Timeline Pills */}
      <div className="flex flex-wrap gap-1.5">
        {project.beats.map((beat, idx) => {
          const active = activeBeat.index === idx;
          return (
            <button
              key={beat.id}
              type="button"
              onClick={() => handleJumpToBeat(idx)}
              className={`px-2.5 py-1 rounded-md border text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

      {/* Transport & Export Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={isExporting}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-100 px-3 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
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
          className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleDownloadThumbnail}
          aria-label="Download cover PNG"
          title="Download Cover PNG"
          className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleExportVideo}
        disabled={isExporting}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
      >
        {isExporting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Rendering .webm ({exportProgress}%)
          </>
        ) : (
          <>
            <Video className="w-4 h-4" />
            <Download className="w-3.5 h-3.5" />
            Export Video (.webm)
          </>
        )}
      </button>

      {exportError && (
        <p className="text-xs text-rose-400">{exportError}</p>
      )}
    </aside>
  );
}
