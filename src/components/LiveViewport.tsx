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
import {
  buildBeatSpeechCurve,
  extractSpeechEnvelope,
  measureAudioDuration,
  sampleSpeechCurve,
  type AudioSpeechEnvelope,
} from '../services/ttsService';
import { convertBlobToUniversalMp4 } from '../services/videoExportService';

interface LiveViewportProps {
  project: StudioProject;
  focusedBeat?: { beatId: string; nonce: number } | null;
  voiceoverUrl: string | null;
  useBrowserSpeech: boolean;
  exportQuality: ExportQuality;
  exportFps: ExportFps;
  autoExportTrigger?: number;
  onUpdateExportQuality: (quality: ExportQuality) => void;
  onUpdateExportFps: (fps: ExportFps) => void;
  onUpdateCaptionStyle: (style: CaptionStyle) => void;
  watermark: string;
  onUpdateWatermark: (value: string) => void;
  onUpdateMix: (patch: { musicVolume?: number; duckLevel?: number; autoDuck?: boolean }) => void;
  onSyncScenesToDuration?: (audioSec: number) => void;
  onVideoExported: (
    blobUrl: string,
    thumbnailUrl: string,
    ext: 'mp4' | 'webm',
    quality: ExportQuality,
    videoBlob: Blob,
  ) => void;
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
    videoBitsPerSecond: 5_000_000,
  },
  '1080p': {
    label: '1080p Full HD',
    short: '1080p',
    width: 1080,
    height: 1920,
    videoBitsPerSecond: 10_000_000,
  },
  '4k': {
    label: '4K Ultra HD',
    short: '4K',
    width: 2160,
    height: 3840,
    videoBitsPerSecond: 22_000_000,
  },
};

function pickBestRecordingFormat(quality: ExportQuality): { mimeType: string; ext: 'mp4' | 'webm' } {
  // Never use avc1.42E01E (H.264 Level 3.0) for 1080p/4K — it exceeds DPB/bitrate limits and stalls video frames mid-export.
  const candidatesByQuality: Record<ExportQuality, Array<{ mimeType: string; ext: 'mp4' | 'webm' }>> = {
    '720p': [
      { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/mp4;codecs=avc1.4d4028,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mimeType: 'video/mp4', ext: 'mp4' },
      { mimeType: 'video/webm', ext: 'webm' },
    ],
    '1080p': [
      { mimeType: 'video/mp4;codecs=avc1.64002a,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/mp4;codecs=avc1.4d402a,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mimeType: 'video/mp4', ext: 'mp4' },
      { mimeType: 'video/webm', ext: 'webm' },
    ],
    '4k': [
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mimeType: 'video/mp4;codecs=avc1.640034,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/mp4;codecs=avc1.640033,mp4a.40.2', ext: 'mp4' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mimeType: 'video/mp4', ext: 'mp4' },
      { mimeType: 'video/webm', ext: 'webm' },
    ],
  };

  for (const c of candidatesByQuality[quality]) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export function LiveViewport({
  project,
  focusedBeat,
  voiceoverUrl,
  useBrowserSpeech,
  exportQuality,
  exportFps,
  autoExportTrigger,
  onUpdateExportQuality,
  onUpdateExportFps,
  onUpdateCaptionStyle,
  watermark,
  onUpdateWatermark,
  onUpdateMix,
  onSyncScenesToDuration,
  onVideoExported,
}: LiveViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgMusicRef = useRef<HTMLAudioElement | null>(null);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastSfxBeatIndexRef = useRef<number>(-1);
  const lastSpokenBeatIndexRef = useRef<number>(-1);
  const lastTriggerRef = useRef<number | undefined>(autoExportTrigger);
  const lastExportProgressRef = useRef<number>(-1);
  const lastPreviewUiTickRef = useRef<number>(0);
  const voiceEnvelopeRef = useRef<AudioSpeechEnvelope | null>(null);
  const speechBoundaryRef = useRef<{ beatIndex: number; progress: number } | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const isExportingRef = useRef<boolean>(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportPhase, setExportPhase] = useState<'idle' | 'preparing' | 'recording' | 'finalizing' | 'converting'>('idle');
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatusLabel, setExportStatusLabel] = useState<string>('');
  const [currentTime, setCurrentTime] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [imageReadyTick, setImageReadyTick] = useState(0);
  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);
  const [voiceEnvelopeTick, setVoiceEnvelopeTick] = useState(0);
  const [ffmpegAvailable, setFfmpegAvailable] = useState(false);
  const [phoneReadyMp4, setPhoneReadyMp4] = useState(true);
  const exportCancelledRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isExportingRef.current = isExporting;
  }, [isExporting]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ffmpegAvailable?: boolean } | null) => {
        if (!cancelled && data) {
          setFfmpegAvailable(Boolean(data.ffmpegAvailable));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const hasScenes = project.beats.length > 0;
  const totalDuration = useMemo(
    () => (project.beats.length === 0 ? 0 : Math.max(1, project.beats.reduce((acc, b) => acc + b.duration, 0))),
    [project.beats],
  );

  useEffect(() => {
    if (!voiceoverUrl) {
      voiceEnvelopeRef.current = null;
      setVoiceDurationSec(null);
      setVoiceEnvelopeTick((n) => n + 1);
      return;
    }
    let cancelled = false;
    void (async () => {
      const env = await extractSpeechEnvelope(voiceoverUrl);
      if (cancelled) return;
      if (env) {
        voiceEnvelopeRef.current = env;
        setVoiceDurationSec(env.duration);
        setVoiceEnvelopeTick((n) => n + 1);
        return;
      }
      voiceEnvelopeRef.current = null;
      const dur = await measureAudioDuration(voiceoverUrl);
      if (!cancelled) {
        setVoiceDurationSec(dur);
        setVoiceEnvelopeTick((n) => n + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [voiceoverUrl]);

  // Precompute normalized cumulative speech-activity curves per beat so captions pause on real silences.
  const beatSpeechCurves = useMemo(() => {
    const env = voiceEnvelopeRef.current;
    if (!env || project.beats.length === 0) return [] as Array<Float32Array | null>;
    const curves: Array<Float32Array | null> = [];
    let offset = 0;
    for (const beat of project.beats) {
      const startSec = offset;
      const endSec = offset + beat.duration;
      curves.push(buildBeatSpeechCurve(env, startSec, endSec));
      offset = endSec;
    }
    return curves;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.beats, voiceEnvelopeTick]);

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
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (project.beats.length === 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#0a0e14';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const s = canvas.width / 720;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = Math.max(1, 1.5 * s);
        const pad = 44 * s;
        ctx.strokeRect(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2);

        ctx.fillStyle = '#64748b';
        ctx.font = `600 ${Math.round(22 * s)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText('Blank Canvas', canvas.width / 2, canvas.height / 2 - 16 * s);

        ctx.fillStyle = '#475569';
        ctx.font = `400 ${Math.round(16 * s)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText('Enter your idea or add a scene', canvas.width / 2, canvas.height / 2 + 18 * s);
        ctx.restore();
        return;
      }

      const { index, beat, progress, startTime } = getBeatAtTime(t);
      const prevBeat = index > 0 ? project.beats[index - 1] : null;
      const localElapsedSec = Math.max(0, t - startTime);
      const totalProgress = Math.max(0, Math.min(1, t / totalDuration));

      // Drive captions from real acoustic speech-activity curve when voiceover is decoded,
      // or from Browser Speech utterance boundary events during free browser-speech preview.
      let captionProgressOverride: number | undefined;
      if (voiceoverUrl && beatSpeechCurves[index]) {
        captionProgressOverride = sampleSpeechCurve(beatSpeechCurves[index], progress);
      } else if (
        !voiceoverUrl &&
        useBrowserSpeech &&
        speechBoundaryRef.current &&
        speechBoundaryRef.current.beatIndex === index
      ) {
        captionProgressOverride = speechBoundaryRef.current.progress;
      }

      renderFrameToCanvas(
        ctx,
        canvas.width,
        canvas.height,
        beat,
        progress,
        totalProgress,
        project.captionStyle,
        imageCacheRef.current,
        prevBeat,
        localElapsedSec,
        watermark,
        captionProgressOverride,
      );
    },
    [beatSpeechCurves, getBeatAtTime, project.beats, project.captionStyle, totalDuration, useBrowserSpeech, voiceoverUrl, watermark],
  );

  const drawCurrentTime = useCallback(
    (t: number) => {
      if (canvasRef.current) {
        drawToTarget(canvasRef.current, t);
      }
    },
    [drawToTarget],
  );

  // Reset playhead cleanly when switching to a blank project.
  useEffect(() => {
    if (project.beats.length === 0 && currentTime !== 0) {
      setCurrentTime(0);
    }
  }, [project.beats.length, currentTime]);

  // Only redraw from React currentTime state when paused/scrubbing so async commits never pull playback backwards.
  useEffect(() => {
    if (!isPlayingRef.current && !isExportingRef.current) {
      drawCurrentTime(currentTime);
    }
  }, [currentTime, drawCurrentTime, imageReadyTick]);

  // Keep the static live preview synced to whichever scene the user clicks or edits.
  useEffect(() => {
    if (!focusedBeat || isPlaying || isExporting) return;
    let offset = 0;
    for (const beat of project.beats) {
      if (beat.id === focusedBeat.beatId) {
        const beatEnd = offset + beat.duration;
        const alreadyInsideBeat = currentTime >= offset + 0.25 && currentTime <= beatEnd - 0.1;
        if (!alreadyInsideBeat) {
          setCurrentTime(offset + Math.min(0.85, beat.duration * 0.45));
        }
        return;
      }
      offset += beat.duration;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedBeat?.nonce, focusedBeat?.beatId]);

  const cleanupExportCanvas = useCallback(() => {
    if (exportTimerRef.current !== null) {
      window.clearInterval(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    if (exportCanvasRef.current && exportCanvasRef.current.parentNode) {
      exportCanvasRef.current.parentNode.removeChild(exportCanvasRef.current);
    }
    exportCanvasRef.current = null;
  }, []);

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
    if (exportTimerRef.current !== null) {
      window.clearInterval(exportTimerRef.current);
      exportTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      exportCancelledRef.current = true;
      stopAllAudio();
      cleanupExportCanvas();
    };
  }, [cleanupExportCanvas, stopAllAudio]);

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

    // Resolve voiceover duration before starting export so we never cut off trailing narration.
    let resolvedVoiceDur = voiceDurationSec;
    if (exportMode && voiceoverUrl && resolvedVoiceDur === null) {
      resolvedVoiceDur = await measureAudioDuration(voiceoverUrl);
      if (resolvedVoiceDur !== null) {
        setVoiceDurationSec(resolvedVoiceDur);
      }
    }

    const exportTargetDuration = exportMode
      ? Math.max(totalDuration, resolvedVoiceDur ?? 0)
      : totalDuration;
    const TAIL_HOLD_SEC = 0.85;
    const VOICE_EXTRA_CAP_SEC = 3.0;
    const ENCODER_WARMUP_MS = 90;

    const waitForMediaReadyAndSeek = async (
      el: HTMLAudioElement,
      src: string,
      targetTime: number,
      loop = false,
      timeoutMs = 2500,
    ) => {
      if (el.getAttribute('data-src') !== src) {
        el.src = src;
        el.setAttribute('data-src', src);
        el.preload = 'auto';
        el.load();
      }
      el.loop = loop;

      if (el.readyState < 2) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            el.removeEventListener('canplay', finish);
            el.removeEventListener('loadeddata', finish);
            el.removeEventListener('error', finish);
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, timeoutMs);
          el.addEventListener('canplay', finish, { once: true });
          el.addEventListener('loadeddata', finish, { once: true });
          el.addEventListener('error', finish, { once: true });
        });
      }

      const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
      const safeTarget = maxDur !== null ? Math.max(0, Math.min(maxDur - 0.01, targetTime)) : Math.max(0, targetTime);

      if (el.readyState >= 1 && Math.abs(el.currentTime - safeTarget) > 0.03) {
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            el.removeEventListener('seeked', finish);
            window.clearTimeout(timer);
            resolve();
          };
          const timer = window.setTimeout(finish, 800);
          el.addEventListener('seeked', finish, { once: true });
          try {
            el.currentTime = safeTarget;
          } catch {
            finish();
          }
        });
      }
    };

    const prepareAndPlayAudio = async () => {
      const tasks: Promise<void>[] = [];

      if (project.selectedTrack && bgMusicRef.current) {
        const bgEl = bgMusicRef.current;
        const bgTarget = startAtTime % 28;
        tasks.push(waitForMediaReadyAndSeek(bgEl, project.selectedTrack.previewUrl, bgTarget, true, 2000));
      }

      if (voiceoverUrl && voAudioRef.current) {
        const voEl = voAudioRef.current;
        tasks.push(waitForMediaReadyAndSeek(voEl, voiceoverUrl, Math.max(0, startAtTime), false, 3000));
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      if (project.selectedTrack && bgMusicRef.current) {
        const bgEl = bgMusicRef.current;
        audioEngine.connectMediaElement(bgEl, bgGain);
        bgEl.play().catch(() => {
          audioEngine.startSynthLoop(project.musicVibe, bgGain);
        });
      } else {
        audioEngine.startSynthLoop(project.musicVibe, bgGain);
      }

      if (voiceoverUrl && voAudioRef.current) {
        const voEl = voAudioRef.current;
        audioEngine.connectMediaElement(voEl, 1.0);
        try {
          await voEl.play();
        } catch {
          // Ignore autoplay rejection; timeline will gracefully fall back to wall-clock.
        }
      }
    };

    lastSfxBeatIndexRef.current = -1;
    lastSpokenBeatIndexRef.current = -1;
    speechBoundaryRef.current = null;
    lastExportProgressRef.current = -1;

    let mediaRecorder: MediaRecorder | null = null;
    let exportCanvas: HTMLCanvasElement | null = null;
    let exportVideoTrack: MediaStreamTrack | null = null;
    let useManualRequestFrame = false;
    const exportChunks: Blob[] = [];
    const activeQuality = QUALITY_CONFIG[exportQuality];
    const format = pickBestRecordingFormat(exportQuality);

    const requestCanvasFrame = () => {
      if (!useManualRequestFrame || !exportVideoTrack) return;
      const trackWithReq = exportVideoTrack as { requestFrame?: () => void };
      if (typeof trackWithReq.requestFrame === 'function') {
        try {
          trackWithReq.requestFrame();
        } catch {
          // Ignore if track already stopped
        }
      }
    };

    if (exportMode) {
      exportCancelledRef.current = false;
      cleanupExportCanvas();
      setExportError(null);
      setExportNote(null);
      setIsExporting(true);
      setExportPhase('preparing');
      setExportProgress(0);

      // Preload audio element sources before starting MediaRecorder so playback starts immediately after preroll.
      if (project.selectedTrack && bgMusicRef.current) {
        const bgEl = bgMusicRef.current;
        if (bgEl.getAttribute('data-src') !== project.selectedTrack.previewUrl) {
          bgEl.src = project.selectedTrack.previewUrl;
          bgEl.setAttribute('data-src', project.selectedTrack.previewUrl);
          bgEl.load();
        }
      }
      if (voiceoverUrl && voAudioRef.current) {
        const voEl = voAudioRef.current;
        if (voEl.getAttribute('data-src') !== voiceoverUrl) {
          voEl.src = voiceoverUrl;
          voEl.setAttribute('data-src', voiceoverUrl);
          voEl.load();
        }
      }

      try {
        // Keep the export canvas mounted offscreen in the DOM so Chromium never suspends compositing after ~15s.
        exportCanvas = document.createElement('canvas');
        exportCanvas.width = activeQuality.width;
        exportCanvas.height = activeQuality.height;
        exportCanvas.style.cssText =
          'position:fixed;left:-10000px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
        document.body.appendChild(exportCanvas);
        exportCanvasRef.current = exportCanvas;

        drawToTarget(exportCanvas, 0);

        let canvasStream: MediaStream;
        try {
          canvasStream = exportCanvas.captureStream(0);
          exportVideoTrack = canvasStream.getVideoTracks()[0] ?? null;
          useManualRequestFrame = Boolean(
            exportVideoTrack &&
              typeof (exportVideoTrack as { requestFrame?: () => void }).requestFrame === 'function',
          );
          if (!useManualRequestFrame) {
            canvasStream.getTracks().forEach((t) => t.stop());
            canvasStream = exportCanvas.captureStream(exportFps);
            exportVideoTrack = canvasStream.getVideoTracks()[0] ?? null;
          }
        } catch {
          canvasStream = exportCanvas.captureStream(exportFps);
          exportVideoTrack = canvasStream.getVideoTracks()[0] ?? null;
          useManualRequestFrame = false;
        }

        const audioStream = audioEngine.getExportStream();
        const tracks = [
          ...canvasStream.getVideoTracks(),
          ...(audioStream ? audioStream.getAudioTracks() : []),
        ];
        const combined = new MediaStream(tracks);

        const bitrateMultiplier = exportFps === 60 ? 1.25 : 1.0;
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
          if (ev.data && ev.data.size > 0) exportChunks.push(ev.data);
        };
        mediaRecorder.onstop = () => {
          const rawBlob = new Blob(exportChunks, { type: format.mimeType });
          const thumbUrl = exportCanvas
            ? exportCanvas.toDataURL('image/png')
            : canvasRef.current
              ? canvasRef.current.toDataURL('image/png')
              : '';

          if (exportVideoTrack) {
            exportVideoTrack.stop();
          }
          cleanupExportCanvas();

          void (async () => {
            let finalBlob: Blob = rawBlob;
            let finalExt: 'mp4' | 'webm' = format.ext;
            let finalUrl = '';
            let conversionFallbackNotice = '';

            if (phoneReadyMp4 && ffmpegAvailable) {
              setExportPhase('converting');
              setExportStatusLabel('Converting to phone-ready MP4 (H.264 / AAC)...');
              setExportProgress(10);
              try {
                const converted = await convertBlobToUniversalMp4(rawBlob, {
                  quality: exportQuality,
                  fps: exportFps,
                  onStatus: (msg, pct) => {
                    setExportStatusLabel(msg);
                    setExportProgress(pct);
                  },
                });
                finalBlob = converted.blob;
                finalExt = 'mp4';
                finalUrl = converted.url;
              } catch (convErr) {
                conversionFallbackNotice = ` (Saved raw ${format.ext.toUpperCase()}; MP4 converter fallback: ${convErr instanceof Error ? convErr.message : 'unavailable'})`;
                finalBlob = rawBlob;
                finalExt = format.ext;
                finalUrl = URL.createObjectURL(rawBlob);
              }
            } else {
              finalUrl = URL.createObjectURL(rawBlob);
            }

            const sizeMb = (finalBlob.size / (1024 * 1024)).toFixed(1);
            const filename = `devcast-${exportQuality}-${exportFps}fps-${Date.now()}.${finalExt}`;
            const a = document.createElement('a');
            a.href = finalUrl;
            a.download = filename;
            a.click();

            const formatLabel =
              finalExt === 'mp4' && phoneReadyMp4 && ffmpegAvailable && !conversionFallbackNotice
                ? 'MP4 (H.264 · Phone & Social Ready)'
                : finalExt.toUpperCase();

            setExportNote(
              `Exported ${activeQuality.short} (${activeQuality.width}×${activeQuality.height}) · ${exportTargetDuration.toFixed(1)}s · ${exportFps}fps · ${formatLabel} (${sizeMb} MB)${conversionFallbackNotice}`,
            );
            setIsExporting(false);
            setExportPhase('idle');
            setExportStatusLabel('');
            setExportProgress(100);
            onVideoExported(finalUrl, thumbUrl, finalExt, exportQuality, finalBlob);
          })();
        };
        mediaRecorder.start(1000);
        requestCanvasFrame();

        // Short header warmup only — the timeline stays pinned at 0 until audio actually starts advancing.
        await new Promise((resolve) => window.setTimeout(resolve, ENCODER_WARMUP_MS));
        if (exportCancelledRef.current) {
          if (mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
          }
          cleanupExportCanvas();
          return;
        }
        drawToTarget(exportCanvas, 0);
        requestCanvasFrame();
        setExportPhase('recording');
      } catch {
        setExportError(
          exportQuality === '4k'
            ? 'Your device ran low on encoder memory for 4K. Try 1080p Full HD (30fps) instead.'
            : 'Video export is unavailable in this browser context.',
        );
        setIsExporting(false);
        setExportPhase('idle');
        stopAllAudio();
        cleanupExportCanvas();
        return;
      }
    }

    // Await audio readiness & seek before starting the timeline clock so sample 0 matches frame 0.
    await prepareAndPlayAudio();
    if (exportMode && exportCancelledRef.current) {
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
      }
      stopAllAudio();
      cleanupExportCanvas();
      return;
    }

    if (!exportMode) {
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
    const playbackStartPerf = performance.now();
    let startPerf = playbackStartPerf - startAtTime * 1000;
    let voiceClockActivated = false;
    let lastClockTime = startAtTime;
    let voiceEndedHandoff: { wallPerf: number; time: number } | null = null;
    let finishing = false;
    let tailHoldStartPerf: number | null = null;

    const handleFinish = () => {
      if (finishing) return;
      finishing = true;
      if (exportTimerRef.current !== null) {
        window.clearInterval(exportTimerRef.current);
        exportTimerRef.current = null;
      }
      if (!exportMode) {
        setCurrentTime(totalDuration);
        drawCurrentTime(totalDuration);
        setIsPlaying(false);
      }
      if (exportCanvas) {
        drawToTarget(exportCanvas, totalDuration);
        requestCanvasFrame();
      }
      stopAllAudio();
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        // Let native MediaRecorder.stop() flush every buffered audio & video GOP chunk into ondataavailable -> onstop.
        mediaRecorder.stop();
      } else if (exportMode) {
        cleanupExportCanvas();
        setIsExporting(false);
        setExportPhase('idle');
      }
    };

    const advanceFrame = (now: number) => {
      if (finishing) return;

      // Authoritative clock: slave video & captions directly to voiceover currentTime whenever playing.
      let elapsed: number;
      const voEl = voAudioRef.current;
      const wallElapsed = (now - startPerf) / 1000;

      if (hasVoiceTrack && voEl && voEl.readyState >= 2) {
        if (!voEl.ended && !voEl.paused) {
          const voTime = voEl.currentTime;
          if (voTime > startAtTime + 0.008 || now - playbackStartPerf > 1200) {
            voiceClockActivated = true;
            elapsed = Math.max(lastClockTime, voTime);
            // Keep startPerf synchronized so any fallback after pause/end is seamless.
            startPerf = now - elapsed * 1000;
          } else {
            // Audio is still priming its first sample — hold canvas cleanly at startAtTime so video never leads.
            elapsed = startAtTime;
            startPerf = now - startAtTime * 1000;
          }
        } else if (voEl.ended) {
          if (!voiceEndedHandoff) {
            const voiceEndTime = Math.max(
              lastClockTime,
              Number.isFinite(voEl.duration) && voEl.duration > 0 ? voEl.duration : lastClockTime,
            );
            voiceEndedHandoff = { wallPerf: now, time: voiceEndTime };
          }
          elapsed = voiceEndedHandoff.time + (now - voiceEndedHandoff.wallPerf) / 1000;
        } else if (voiceClockActivated) {
          elapsed = wallElapsed;
        } else {
          elapsed = startAtTime;
        }
      } else {
        elapsed = wallElapsed;
      }

      lastClockTime = elapsed;
      const clampedTimelineTime = Math.min(elapsed, totalDuration);

      if (exportMode && exportCanvas) {
        const voiceStillPlaying =
          hasVoiceTrack &&
          voEl !== null &&
          !voEl.paused &&
          !voEl.ended &&
          voEl.readyState >= 2 &&
          elapsed < exportTargetDuration + VOICE_EXTRA_CAP_SEC;

        drawToTarget(exportCanvas, clampedTimelineTime);
        requestCanvasFrame();

        if (elapsed >= exportTargetDuration && !voiceStillPlaying) {
          if (tailHoldStartPerf === null) {
            tailHoldStartPerf = now;
            setExportPhase('finalizing');
            setExportProgress(99);
          }
          // Hold the final frame briefly while pumping timestamps so the encoder commits the full ending GOP & trailing audio.
          if ((now - tailHoldStartPerf) / 1000 >= TAIL_HOLD_SEC) {
            handleFinish();
          }
          return;
        }

        const nextPct = Math.min(98, Math.round((Math.min(elapsed, exportTargetDuration) / exportTargetDuration) * 100));
        if (nextPct !== lastExportProgressRef.current) {
          lastExportProgressRef.current = nextPct;
          setExportProgress(nextPct);
        }
      } else {
        const voiceStillSpeaking =
          hasVoiceTrack &&
          voEl !== null &&
          !voEl.paused &&
          !voEl.ended &&
          voEl.readyState >= 2 &&
          elapsed < totalDuration + VOICE_EXTRA_CAP_SEC;
        if (elapsed >= totalDuration && !voiceStillSpeaking) {
          handleFinish();
          return;
        }
        drawCurrentTime(clampedTimelineTime);
        if (now - lastPreviewUiTickRef.current >= 65) {
          lastPreviewUiTickRef.current = now;
          setCurrentTime(clampedTimelineTime);
        }
      }

      const { index, beat } = getBeatAtTime(clampedTimelineTime);
      if (index !== lastSfxBeatIndexRef.current) {
        lastSfxBeatIndexRef.current = index;
        audioEngine.playSfx(beat.sfx);
      }

      if (!voiceoverUrl && useBrowserSpeech && !exportMode && index !== lastSpokenBeatIndexRef.current) {
        lastSpokenBeatIndexRef.current = index;
        speechBoundaryRef.current = { beatIndex: index, progress: 0 };
        audioEngine.speakText(beat.narration, project.recommendation.voiceRate, (ratio) => {
          if (lastSpokenBeatIndexRef.current === index) {
            speechBoundaryRef.current = { beatIndex: index, progress: ratio };
          }
        });
      }
    };

    if (exportMode) {
      // Timer-driven export loop keeps frames pumping continuously even if rAF is throttled or tab loses focus.
      const intervalMs = Math.max(16, Math.round(1000 / exportFps));
      exportTimerRef.current = window.setInterval(() => {
        advanceFrame(performance.now());
      }, intervalMs);
    } else {
      const tick = (now: number) => {
        advanceFrame(now);
        if (!finishing) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }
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
  }, [isExporting, stopAllAudio, exportQuality, exportFps, totalDuration, project, voiceoverUrl, useBrowserSpeech, phoneReadyMp4, ffmpegAvailable]);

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
    <aside className="rounded-xl border border-[#232c3b] bg-[#11161f] p-3.5 md:p-3.5 sm:p-4 flex flex-col gap-3.5 md:gap-2.5 lg:gap-3">
      <audio ref={bgMusicRef} crossOrigin="anonymous" className="hidden" />
      <audio ref={voAudioRef} crossOrigin="anonymous" className="hidden" />

      {/* Header + Caption Style */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#f1f5f9] truncate">Live 9:16 Preview</h2>
          <p className="text-xs font-mono text-[#64748b]">
            {hasScenes ? `${currentTime.toFixed(1)}s / ${totalDuration.toFixed(1)}s` : '0.0s / 0.0s'} · {activeQualityMeta.short}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] p-1 shrink-0">
          {([
            { id: 'pop', label: 'Kinetic' },
            { id: 'box', label: 'Box' },
            { id: 'none', label: 'Off' },
          ] as const).map((styleOpt) => (
            <button
              key={styleOpt.id}
              type="button"
              onClick={() => onUpdateCaptionStyle(styleOpt.id)}
              className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                project.captionStyle === styleOpt.id
                  ? 'bg-[#3b82f6] text-white'
                  : 'text-[#94a3b8] hover:text-[#e2e8f0]'
              }`}
            >
              {styleOpt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Crisp 720x1280 On-Screen Canvas Viewport — Tap anywhere to Play / Pause */}
      <button
        type="button"
        onClick={handleTogglePlay}
        disabled={isExporting || !hasScenes}
        aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
        title={!hasScenes ? 'Add a scene or generate a script to preview' : isPlaying ? 'Tap to pause' : 'Tap to play'}
        className="group mx-auto aspect-9/16 w-full max-w-[236px] md:w-auto md:max-w-full md:h-[clamp(240px,calc(100vh-495px),475px)] rounded-xl overflow-hidden border border-[#232c3b] bg-[#0a0e14] relative block cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#3b82f6]"
      >
        <canvas
          ref={canvasRef}
          width={PREVIEW_WIDTH}
          height={PREVIEW_HEIGHT}
          className="w-full h-full block"
        />
        {hasScenes && !isPlaying && !isExporting && (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/25 transition-colors"
          >
            <span className="w-12 h-12 rounded-full bg-[#0a0e14]/75 border border-white/25 flex items-center justify-center text-white shadow-lg transition-transform duration-150 group-hover:scale-105">
              <Play className="w-5 h-5 ml-0.5 fill-current" />
            </span>
          </span>
        )}
      </button>

      {/* Customizable Creator Watermark */}
      <div className="flex items-center gap-2 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs">
        <span className="text-[#94a3b8] whitespace-nowrap shrink-0">Watermark</span>
        <input
          type="text"
          value={watermark}
          maxLength={28}
          onChange={(e) => onUpdateWatermark(e.target.value)}
          placeholder="None (hidden)"
          aria-label="Creator watermark text"
          className="flex-1 min-w-0 bg-transparent text-[#f1f5f9] placeholder:text-[#64748b] font-mono text-xs focus:outline-none"
        />
        {watermark.trim() && (
          <button
            type="button"
            onClick={() => onUpdateWatermark('')}
            className="text-[11px] text-[#64748b] hover:text-[#f1f5f9] cursor-pointer whitespace-nowrap shrink-0"
          >
            Hide
          </button>
        )}
      </div>

      {/* Active Track Indicator & Live Duck Control */}
      <div className="rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Music2 className="w-3.5 h-3.5 text-[#3b82f6] shrink-0" />
            <span className="text-[#cbd5e1] truncate">
              {project.selectedTrack
                ? `${project.selectedTrack.title} · ${project.selectedTrack.artist}`
                : `Procedural Synth · ${project.musicVibe.toUpperCase()}`}
            </span>
          </div>
          <span className="font-mono text-[#64748b] shrink-0">
            {voiceoverUrl ? (project.autoDuck ? `Duck ${duckLvl}%` : `Vol ${musicVol}%`) : `Vol ${musicVol}%`}
          </span>
        </div>

        {voiceoverUrl && onSyncScenesToDuration && (
          <div className="space-y-1.5 pt-1.5 border-t border-[#232c3b]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-emerald-300/90">
                Voiceover {voiceDurationSec ? `(${voiceDurationSec.toFixed(1)}s)` : 'attached'}
              </span>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const dur = voiceDurationSec ?? (await measureAudioDuration(voiceoverUrl));
                    if (dur) {
                      setVoiceDurationSec(dur);
                      onSyncScenesToDuration(dur);
                      setExportNote(`Synced ${project.beats.length} scenes to voiceover (${dur.toFixed(1)}s).`);
                    }
                  })();
                }}
                className="min-h-[34px] sm:min-h-0 rounded-md border border-[#3b82f6]/45 bg-[#3b82f6]/12 px-2.5 py-1 text-[11px] font-medium text-[#dbeafe] hover:bg-[#3b82f6]/20 cursor-pointer whitespace-nowrap"
              >
                Sync Scenes to Voice
              </button>
            </div>
            {voiceDurationSec !== null && Math.abs(voiceDurationSec - totalDuration) > 0.8 && (
              <p className="text-[11px] text-amber-300/90 leading-snug">
                Voice is {voiceDurationSec.toFixed(1)}s but scenes total {totalDuration.toFixed(1)}s. Tap Sync Scenes to Voice to match full length.
              </p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1 border-t border-[#232c3b]">
          <span className="text-[#94a3b8] whitespace-nowrap shrink-0">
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
            className="w-9 h-9 sm:w-6 sm:h-6 rounded border border-[#232c3b] bg-[#171e2a] font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer shrink-0 flex items-center justify-center"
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
            className="flex-1 min-w-0 accent-[#3b82f6] cursor-pointer"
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
            className="w-9 h-9 sm:w-6 sm:h-6 rounded border border-[#232c3b] bg-[#171e2a] font-mono text-[#cbd5e1] hover:bg-[#1e2736] cursor-pointer shrink-0 flex items-center justify-center"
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
                  ? 'border-[#3b82f6] bg-[#3b82f6]/18 text-[#dbeafe]'
                  : 'border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#e2e8f0]'
              }`}
            >
              S{idx + 1} · {Number(beat.duration.toFixed(1))}s
            </button>
          );
        })}
      </div>

      {/* Export Resolution & Frame Rate Controls */}
      <div className="rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#cbd5e1]">Export Resolution</span>
          <span className="font-mono text-[#64748b]">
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
                    ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#dbeafe]'
                    : 'border-[#232c3b] bg-[#171e2a] text-[#94a3b8] hover:text-[#e2e8f0]'
                }`}
              >
                {QUALITY_CONFIG[q].short}
                {q === '1080p' ? ' HD' : q === '4k' ? ' UHD' : ''}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
          <span className="text-[#94a3b8]">Frame Rate</span>
          <div className="flex items-center gap-1 rounded-md border border-[#232c3b] bg-[#171e2a] p-0.5">
            {([30, 60] as const).map((fps) => (
              <button
                key={fps}
                type="button"
                disabled={isExporting}
                onClick={() => onUpdateExportFps(fps)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-50 ${
                  exportFps === fps
                    ? 'bg-zinc-100 text-zinc-950 font-semibold'
                    : 'text-[#94a3b8] hover:text-[#e2e8f0]'
                }`}
              >
                {fps}fps
              </button>
            ))}
          </div>
        </div>
        {ffmpegAvailable && (
          <label className="flex items-start gap-2 pt-2 border-t border-[#232c3b] text-[11px] text-[#cbd5e1] cursor-pointer select-none leading-snug">
            <input
              type="checkbox"
              checked={phoneReadyMp4}
              disabled={isExporting}
              onChange={(e) => setPhoneReadyMp4(e.target.checked)}
              className="mt-0.5 w-3.5 h-3.5 accent-[#3b82f6] shrink-0"
            />
            <span>
              <span className="font-medium text-emerald-300">Universal Phone MP4 (H.264)</span>
              <span className="block text-[#64748b]">Plays in Gallery, WhatsApp, IG, TikTok &amp; Shorts — no VLC needed.</span>
            </span>
          </label>
        )}
      </div>

      {/* Transport & Export Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={isExporting || !hasScenes}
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
          disabled={!hasScenes}
          aria-label="Reset playhead"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#cbd5e1] hover:text-white hover:border-[#313d50] cursor-pointer shrink-0 disabled:opacity-40"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleDownloadThumbnail}
          disabled={!hasScenes}
          aria-label={`Download ${activeQualityMeta.short} cover PNG`}
          title={`Download ${activeQualityMeta.short} Cover PNG`}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#cbd5e1] hover:text-white hover:border-[#313d50] cursor-pointer shrink-0 disabled:opacity-40"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleExportVideo}
        disabled={isExporting || !hasScenes}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center leading-tight cursor-pointer disabled:opacity-60"
      >
        {isExporting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              {exportPhase === 'preparing'
                ? `Preparing ${activeQualityMeta.short}...`
                : exportPhase === 'finalizing'
                  ? `Finalizing full ${activeQualityMeta.short} video...`
                  : exportPhase === 'converting'
                    ? exportStatusLabel || `Converting to phone MP4 (${exportProgress}%)...`
                    : `Rendering ${activeQualityMeta.short} (${exportProgress}%) · Silent`}
            </span>
          </>
        ) : (
          <>
            <Video className="w-4 h-4 shrink-0" />
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>
              Export {activeQualityMeta.short} {phoneReadyMp4 && ffmpegAvailable ? 'MP4' : ''} · {exportFps}fps
            </span>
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
