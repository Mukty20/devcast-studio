import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Loader2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  Beat,
  ContentAngle,
  ExportFps,
  ExportQuality,
  GrowthLogEntry,
  ImageEngine,
  ImageStyle,
  ScheduledPost,
  SfxType,
  StudioProject,
  StudioStep,
  TransitionType,
  VisualType,
} from './types/studio';
import {
  IMAGE_ENGINE_OPTIONS,
  IMAGE_STYLE_OPTIONS,
  STUDIO_BROLL_PRESETS,
  TRANSITION_OPTIONS,
  autoPairTransitionsAndSfx,
  buildFluxImageUrl,
  generateProjectFromPrompt,
  generateProjectFromScript,
  generatePublishMetadata,
  generateSceneImage,
  isLegacyBrokenImageUrl,
  stripSubtitleTimestamps,
} from './services/aiService';
import {
  generateGeminiVoiceover,
  measureAudioDuration,
  recommendAudioDirection,
  syncBeatsToAudioDuration,
} from './services/ttsService';
import { deleteMediaBlob, loadMediaBlob, saveMediaBlob } from './services/storageService';
import {
  canNativeShareVideo,
  convertBlobToUniversalMp4,
  shareVideoNatively,
} from './services/videoExportService';
import { audioEngine } from './engine/audioEngine';
import { SoundStudio } from './components/SoundStudio';
import { LiveViewport } from './components/LiveViewport';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SchedulePlanner } from './components/SchedulePlanner';

const STORAGE_KEY = 'devcast_studio_project_v2';
const GROWTH_LOG_KEY = 'devcast_studio_growth_logs_v1';
const SCHEDULE_KEY = 'devcast_studio_schedule_v1';
const VOICEOVER_BLOB_KEY = 'active_voiceover_blob';

function createDefaultProject(): StudioProject {
  const prompt1 =
    'Moody cinematic software developer desk with dark ultrawide monitor showing glowing TypeScript code, cobalt rim lighting, shallow depth of field, 9:16 vertical';
  const prompt2 =
    'Minimalist dark server infrastructure rack with subtle indigo fiber glow, precision hardware photography, 9:16 vertical';

  return {
    angle: 'breakdown',
    rawInput:
      'Built a zero-cost short-form tech video studio inside the browser using HTML5 Canvas, Web Audio API auto-ducking, and Gemini AI.',
    hooks: [
      {
        tag: 'Builder Proof',
        text: 'I replaced five paid video tools with one browser canvas.',
      },
      {
        tag: 'Curiosity Gap',
        text: 'How a 9:16 video editor runs locally with zero render servers.',
      },
      {
        tag: 'Fast Breakdown',
        text: 'Inside the Web Audio and Canvas pipeline behind DevCast Studio.',
      },
    ],
    beats: [
      {
        id: 'beat-default-1',
        duration: 4,
        narration: 'I replaced five paid video tools with one browser canvas.',
        visualType: 'ai',
        prompt: prompt1,
        codeSnippet: '',
        sfx: 'subdrop',
        imageUrl: buildFluxImageUrl(prompt1, 101),
      },
      {
        id: 'beat-default-2',
        duration: 5,
        narration: 'Every frame renders live at 1080p vertical with syntax-highlighted code cards.',
        visualType: 'code',
        prompt: prompt1,
        codeSnippet: `const stream = canvas.captureStream(30);\nconst audio = engine.getExportStream();\n\nconst recorder = new MediaRecorder(\n  new MediaStream([...stream.getTracks(),\n    ...(audio?.getTracks() ?? [])])\n);\nrecorder.start();`,
        sfx: 'keystroke',
      },
      {
        id: 'beat-default-3',
        duration: 5,
        narration: 'Web Audio automatically ducks your synth beat whenever your voiceover speaks.',
        visualType: 'ai',
        prompt: prompt2,
        codeSnippet: '',
        sfx: 'whoosh',
        imageUrl: buildFluxImageUrl(prompt2, 202),
      },
      {
        id: 'beat-default-4',
        duration: 4,
        narration: 'Export straight to WebM and ship to Shorts, Reels, or TikTok in seconds.',
        visualType: 'code',
        prompt: prompt2,
        codeSnippet: `// Zero monthly cloud render fees\nexport async function publishShort() {\n  return { format: "9:16", cost: "$0/mo" };\n}`,
        sfx: 'keystroke',
      },
    ],
    musicVibe: 'synthwave',
    selectedTrack: null,
    recommendation: {
      recommendedSearch: 'dark synthwave cyberpunk',
      vibeReason: 'Crisp 114 BPM synthwave pulse keeps technical breakdowns energetic and readable.',
      voicePersona: 'Clear, analytical systems explainer',
      voiceRate: 1.04,
    },
    captionStyle: 'pop',
    autoDuck: true,
    musicVolume: 75,
    duckLevel: 25,
    metadata: {
      title: 'How I built a $0 in-browser short-form video studio',
      caption:
        'Combining HTML5 Canvas, Web Audio auto-ducking, and AI scripting inside a local-first browser studio.',
      tags: '#coding #webdev #typescript #buildinpublic #softwareengineer',
    },
  };
}

function loadSavedProject(): StudioProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProject();
    const parsed = JSON.parse(raw) as Partial<StudioProject>;
    if (!parsed.beats || !Array.isArray(parsed.beats) || parsed.beats.length === 0) {
      return createDefaultProject();
    }
    const sanitizedBeats: Beat[] = parsed.beats.map((b, idx) => {
      const normalizedType: VisualType = b.visualType === 'code' ? 'code' : 'ai';
      const needsImage =
        normalizedType === 'ai' && (!b.imageUrl || isLegacyBrokenImageUrl(b.imageUrl));
      return {
        ...b,
        visualType: normalizedType,
        imageUrl: needsImage
          ? buildFluxImageUrl(b.prompt || '', 101 + idx * 17)
          : b.imageUrl,
      };
    });
    return {
      ...createDefaultProject(),
      ...parsed,
      beats: sanitizedBeats,
      musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 75,
      duckLevel: typeof parsed.duckLevel === 'number' ? parsed.duckLevel : 25,
    };
  } catch {
    return createDefaultProject();
  }
}

function loadGrowthLogs(): GrowthLogEntry[] {
  try {
    const raw = localStorage.getItem(GROWTH_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadScheduledPosts(): ScheduledPost[] {
  try {
    const raw = localStorage.getItem(SCHEDULE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [step, setStep] = useState<StudioStep>('idea');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [project, setProject] = useState<StudioProject>(loadSavedProject);
  const [focusedBeat, setFocusedBeat] = useState<{ beatId: string; nonce: number } | null>(null);
  const editorPaneRef = useRef<HTMLDivElement | null>(null);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [useBrowserSpeech, setUseBrowserSpeech] = useState(true);

  const [ideaMode, setIdeaMode] = useState<'topic' | 'script'>('topic');
  const [uploadedScriptText, setUploadedScriptText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [autoGenImages, setAutoGenImages] = useState(true);
  const [autoGenVoice, setAutoGenVoice] = useState(true);
  const [autoExportAfterBuild, setAutoExportAfterBuild] = useState(false);

  const [generatingScript, setGeneratingScript] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [regeneratingBeatId, setRegeneratingBeatId] = useState<string | null>(null);
  const [regeneratingMeta, setRegeneratingMeta] = useState(false);
  const [imageNotices, setImageNotices] = useState<Record<string, string>>({});
  const [imageEngine, setImageEngine] = useState<ImageEngine>('auto');

  const [exportQuality, setExportQuality] = useState<ExportQuality>('1080p');
  const [exportFps, setExportFps] = useState<ExportFps>(30);
  const [autoExportTrigger, setAutoExportTrigger] = useState(0);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportedVideoBlob, setExportedVideoBlob] = useState<Blob | null>(null);
  const [exportedThumbUrl, setExportedThumbUrl] = useState<string | null>(null);
  const [exportedExt, setExportedExt] = useState<'mp4' | 'webm'>('mp4');
  const [exportedQuality, setExportedQuality] = useState<ExportQuality>('1080p');
  const [convertingToMp4, setConvertingToMp4] = useState(false);
  const [manualPostNotice, setManualPostNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSending, setWebhookSending] = useState(false);
  const [webhookResult, setWebhookResult] = useState<string | null>(null);

  const [growthLogs, setGrowthLogs] = useState<GrowthLogEntry[]>(loadGrowthLogs);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>(loadScheduledPosts);
  const [logPlatform, setLogPlatform] = useState<'TikTok' | 'Instagram Reels' | 'YouTube Shorts'>('YouTube Shorts');
  const [logViews, setLogViews] = useState('');
  const [logRetention, setLogRetention] = useState('');
  const [logNotes, setLogNotes] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // Ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(GROWTH_LOG_KEY, JSON.stringify(growthLogs));
    } catch {
      // Ignore quota errors
    }
  }, [growthLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(SCHEDULE_KEY, JSON.stringify(scheduledPosts));
    } catch {
      // Ignore quota errors
    }
  }, [scheduledPosts]);

  useEffect(() => {
    void (async () => {
      const blob = await loadMediaBlob(VOICEOVER_BLOB_KEY);
      if (blob) {
        setVoiceoverUrl(URL.createObjectURL(blob));
      }
    })();
  }, []);

  function handleVoiceoverChange(url: string | null, blob?: Blob | null) {
    setVoiceoverUrl(url);
    if (blob) {
      void saveMediaBlob(VOICEOVER_BLOB_KEY, blob);
    } else if (url === null) {
      void deleteMediaBlob(VOICEOVER_BLOB_KEY);
    }
  }

  async function handleGenerateProject() {
    if (!project.rawInput.trim()) {
      setScriptError('Enter a topic, story, commit diff, or code snippet first.');
      return;
    }

    setGeneratingScript(true);
    setGenerationStatus('Analyzing topic, writing 5-scene arc & sound plan...');
    setScriptError(null);
    try {
      const groqKey = localStorage.getItem('dc_groq') || '';
      const pollinationsKey = localStorage.getItem('dc_pollinations') || '';
      const generated = await generateProjectFromPrompt(
        project.rawInput,
        project.angle,
        '',
        groqKey,
        pollinationsKey,
      );

      const nextBeats = generated.beats && generated.beats.length > 0 ? generated.beats : project.beats;
      const scriptText = nextBeats.map((b) => b.narration).join(' ');
      const audioRec =
        generated.recommendation ?? (await recommendAudioDirection(scriptText, project.angle, '', groqKey));

      setProject((prev) => ({
        ...prev,
        hooks: generated.hooks && generated.hooks.length > 0 ? generated.hooks : prev.hooks,
        beats: nextBeats,
        musicVibe: generated.musicVibe ?? audioRec.recommendedMusicVibe ?? prev.musicVibe,
        duckLevel: audioRec.suggestedDuckLevel ?? prev.duckLevel,
        metadata: generated.metadata ?? prev.metadata,
        recommendation: audioRec,
      }));

      // Auto-generate bespoke scene visuals for AI beats (all if key configured, else up to 2 with vector fallback)
      const healthRes = await fetch('/api/health').catch(() => null);
      const health = healthRes && healthRes.ok
        ? ((await healthRes.json()) as { cloudflareConfigured?: boolean; pollinationsKeyConfigured?: boolean })
        : null;
      const aiBeats = nextBeats.filter((b) => b.visualType === 'ai');
      const maxAuto = health?.cloudflareConfigured || health?.pollinationsKeyConfigured
        ? aiBeats.length
        : Math.min(2, aiBeats.length);

      for (let i = 0; i < maxAuto; i++) {
        const beat = aiBeats[i];
        setGenerationStatus(`Generating scene visual ${i + 1}/${maxAuto}...`);
        const imgResult = await generateSceneImage({
          prompt: beat.prompt,
          style: beat.imageStyle ?? 'freeform',
          negativePrompt: beat.negativePrompt ?? '',
          engine: imageEngine,
        });
        if (imgResult.imageUrl) {
          setProject((prev) => ({
            ...prev,
            beats: prev.beats.map((b) =>
              b.id === beat.id ? { ...b, imageUrl: imgResult.imageUrl } : b,
            ),
          }));
        }
        if (imgResult.notice) {
          setImageNotices((prev) => ({ ...prev, [beat.id]: imgResult.notice! }));
        }
      }
      setGenerationStatus(
        maxAuto > 0
          ? `Ready — generated ${nextBeats.length} scenes, ${maxAuto} bespoke visual${maxAuto === 1 ? '' : 's'}, sound plan & titles.`
          : 'Ready — storyboard, sound plan & title options updated.',
      );
      goToStep('scenes');
    } catch {
      setScriptError('Could not generate script. Please try again.');
      setGenerationStatus(null);
    } finally {
      setGeneratingScript(false);
    }
  }

  function handleUploadScriptFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedScriptText(reader.result);
        setUploadedFileName(file.name);
        setScriptError(null);
      }
    };
    reader.readAsText(file);
  }

  async function handleAutomateScriptToVideo() {
    const cleaned = stripSubtitleTimestamps(uploadedScriptText);
    if (cleaned.length < 10) {
      setScriptError('Paste or upload a script (.txt, .md, .srt, .vtt) with at least one sentence.');
      return;
    }

    setGeneratingScript(true);
    setGenerationStatus('Analyzing your script & building timed scenes...');
    setScriptError(null);
    try {
      const groqKey = localStorage.getItem('dc_groq') || '';
      const pollinationsKey = localStorage.getItem('dc_pollinations') || '';
      const generated = await generateProjectFromScript(cleaned, project.angle, pollinationsKey);

      const nextBeats = generated.beats && generated.beats.length > 0 ? generated.beats : project.beats;
      const scriptNarration = nextBeats.map((b) => b.narration).join(' ');
      const audioRec =
        generated.recommendation ??
        (await recommendAudioDirection(scriptNarration, project.angle, '', groqKey));

      setProject((prev) => ({
        ...prev,
        rawInput: cleaned,
        hooks: generated.hooks && generated.hooks.length > 0 ? generated.hooks : prev.hooks,
        beats: nextBeats,
        musicVibe: generated.musicVibe ?? audioRec.recommendedMusicVibe ?? prev.musicVibe,
        duckLevel: audioRec.suggestedDuckLevel ?? prev.duckLevel,
        metadata: generated.metadata ?? prev.metadata,
        recommendation: audioRec,
      }));

      let visualsCreated = 0;
      if (autoGenImages) {
        const healthRes = await fetch('/api/health').catch(() => null);
        const health = healthRes && healthRes.ok
          ? ((await healthRes.json()) as { cloudflareConfigured?: boolean; pollinationsKeyConfigured?: boolean })
          : null;
        const aiBeats = nextBeats.filter((b) => b.visualType === 'ai');
        const maxAuto =
          health?.cloudflareConfigured || health?.pollinationsKeyConfigured
            ? aiBeats.length
            : Math.min(2, aiBeats.length);

        for (let i = 0; i < maxAuto; i++) {
          const beat = aiBeats[i];
          setGenerationStatus(`Generating visual ${i + 1}/${maxAuto} for your script...`);
          const imgResult = await generateSceneImage({
            prompt: beat.prompt,
            style: beat.imageStyle ?? 'freeform',
            negativePrompt: beat.negativePrompt ?? '',
            engine: imageEngine,
          });
          if (imgResult.imageUrl) {
            visualsCreated += 1;
            setProject((prev) => ({
              ...prev,
              beats: prev.beats.map((b) =>
                b.id === beat.id ? { ...b, imageUrl: imgResult.imageUrl } : b,
              ),
            }));
          }
          if (imgResult.notice) {
            setImageNotices((prev) => ({ ...prev, [beat.id]: imgResult.notice! }));
          }
        }
      }

      let voiceReady = false;
      if (autoGenVoice) {
        setGenerationStatus('Synthesizing AI voiceover for your script...');
        const voiceResult = await generateGeminiVoiceover(
          scriptNarration,
          audioRec.recommendedVoice ?? 'Kore',
          audioRec.voicePersona,
        );
        if (voiceResult) {
          handleVoiceoverChange(voiceResult.url, voiceResult.blob);
          setUseBrowserSpeech(false);
          voiceReady = true;
          const dur = await measureAudioDuration(voiceResult.blob);
          if (dur) {
            setProject((prev) => ({
              ...prev,
              beats: syncBeatsToAudioDuration(prev.beats, dur),
            }));
          }
        }
      }

      if (autoExportAfterBuild) {
        setGenerationStatus(
          `Video built (${nextBeats.length} scenes${voiceReady ? ', AI voice' : ''}) — starting ${exportQuality.toUpperCase()} export...`,
        );
        setMobilePreview(true);
        window.setTimeout(() => {
          setAutoExportTrigger((n) => n + 1);
        }, 450);
      } else {
        setGenerationStatus(
          `Ready — turned your script into ${nextBeats.length} scenes` +
            `${visualsCreated > 0 ? `, ${visualsCreated} visual${visualsCreated === 1 ? '' : 's'}` : ''}` +
            `${voiceReady ? ', AI voiceover' : ''}, sound plan & metadata.`,
        );
        goToStep('scenes');
      }
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : 'Could not build video from your script.');
      setGenerationStatus(null);
    } finally {
      setGeneratingScript(false);
    }
  }

  async function handleRegenerateMetadata() {
    setRegeneratingMeta(true);
    try {
      const scriptText = project.beats.map((b) => b.narration).join(' ');
      const updated = await generatePublishMetadata(project.rawInput, scriptText, project.angle);
      if (updated) {
        setProject((prev) => ({ ...prev, metadata: updated }));
      }
    } finally {
      setRegeneratingMeta(false);
    }
  }

  function goToStep(nextStep: StudioStep) {
    setStep(nextStep);
    setMobilePreview(false);
    editorPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleApplyHook(hookText: string) {
    setProject((prev) => {
      const updated = prev.beats.map((b, idx) =>
        idx === 0 ? { ...b, narration: hookText } : b,
      );
      return { ...prev, beats: updated };
    });
    goToStep('scenes');
  }

  function focusBeatInPreview(beatId: string) {
    setFocusedBeat((prev) => ({ beatId, nonce: (prev?.nonce ?? 0) + 1 }));
  }

  function handleUpdateBeat(beatId: string, patch: Partial<Beat>) {
    setProject((prev) => ({
      ...prev,
      beats: prev.beats.map((b) => (b.id === beatId ? { ...b, ...patch } : b)),
    }));
    focusBeatInPreview(beatId);
  }

  async function handleRegenerateBeatImage(beat: Beat) {
    setRegeneratingBeatId(beat.id);
    try {
      const seed = Math.floor(Math.random() * 900000) + 100;
      const result = await generateSceneImage({
        prompt: beat.prompt,
        style: beat.imageStyle ?? 'freeform',
        negativePrompt: beat.negativePrompt ?? '',
        engine: imageEngine,
        seed,
      });
      if (result.imageUrl) {
        handleUpdateBeat(beat.id, { imageUrl: result.imageUrl, visualType: 'ai' });
      }
      setImageNotices((prev) => {
        const next = { ...prev };
        if (result.error) next[beat.id] = result.error;
        else if (result.notice) next[beat.id] = result.notice;
        else if (result.source === 'pollinations') next[beat.id] = 'Generated real image via Pollinations (free).';
        else if (result.source === 'cloudflare-flux') next[beat.id] = 'Generated via Cloudflare FLUX (free tier).';
        else delete next[beat.id];
        return next;
      });
    } finally {
      setRegeneratingBeatId(null);
    }
  }

  function handleUploadBeatImage(beatId: string, file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleUpdateBeat(beatId, { imageUrl: reader.result, visualType: 'ai' });
        setImageNotices((prev) => {
          const next = { ...prev };
          delete next[beatId];
          return next;
        });
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddBeat(visualType: VisualType = 'ai', insertAfterIndex?: number) {
    const newId = `beat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const starterPrompt =
      'Describe any scene, subject, lighting, mood, or art style for this frame';
    const newBeat: Beat = {
      id: newId,
      duration: 5,
      narration:
        visualType === 'code'
          ? 'Walk through the exact snippet powering this step.'
          : 'Describe what happens in this scene.',
      visualType,
      prompt: starterPrompt,
      imageStyle: 'freeform',
      codeSnippet:
        visualType === 'code' ? `// Add your snippet\nexport const step = "READY";` : '',
      sfx: 'whoosh',
      imageUrl:
        visualType === 'ai'
          ? buildFluxImageUrl(starterPrompt, Math.floor(Math.random() * 500) + 50)
          : undefined,
    };
    setProject((prev) => {
      const next = [...prev.beats];
      if (typeof insertAfterIndex === 'number' && insertAfterIndex >= 0 && insertAfterIndex < next.length) {
        next.splice(insertAfterIndex + 1, 0, newBeat);
      } else {
        next.push(newBeat);
      }
      return { ...prev, beats: next };
    });
    window.setTimeout(() => {
      document.getElementById(newId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function handleDuplicateBeat(index: number) {
    const source = project.beats[index];
    if (!source) return;
    const copyId = `beat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const duplicate: Beat = {
      ...source,
      id: copyId,
    };
    setProject((prev) => {
      const next = [...prev.beats];
      next.splice(index + 1, 0, duplicate);
      return { ...prev, beats: next };
    });
    window.setTimeout(() => {
      document.getElementById(copyId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function handleMoveBeat(index: number, direction: -1 | 1) {
    const target = index + direction;
    setProject((prev) => {
      if (target < 0 || target >= prev.beats.length) return prev;
      const next = [...prev.beats];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, beats: next };
    });
  }

  function handleDeleteBeat(beatId: string) {
    setProject((prev) => {
      if (prev.beats.length <= 1) return prev;
      return { ...prev, beats: prev.beats.filter((b) => b.id !== beatId) };
    });
  }

  function handleResetProject() {
    const fresh = createDefaultProject();
    setProject(fresh);
    handleVoiceoverChange(null, null);
    setExportedVideoUrl(null);
    setExportedVideoBlob(null);
    setExportedThumbUrl(null);
    setManualPostNotice(null);
    goToStep('idea');
  }

  async function handleConvertExistingToMp4() {
    if (!exportedVideoBlob || convertingToMp4) return;
    setConvertingToMp4(true);
    setManualPostNotice('Converting video to phone-ready MP4 (H.264 / AAC)...');
    try {
      const converted = await convertBlobToUniversalMp4(exportedVideoBlob, {
        quality: exportedQuality,
        fps: exportFps,
        onStatus: (msg) => setManualPostNotice(msg),
      });
      setExportedVideoBlob(converted.blob);
      setExportedVideoUrl(converted.url);
      setExportedExt('mp4');
      setManualPostNotice('Converted to universal MP4 — plays natively on phones and social apps (no VLC needed).');
    } catch (err) {
      setManualPostNotice(
        err instanceof Error ? err.message : 'Could not convert to MP4 right now.',
      );
    } finally {
      setConvertingToMp4(false);
    }
  }

  async function handleShareOrPostManually() {
    if (!exportedVideoUrl) return;
    const filename = `devcast-short-${exportedQuality}-${Date.now()}.${exportedExt}`;
    const captionBundle = [project.metadata.title, '', project.metadata.caption, '', project.metadata.tags]
      .filter((l) => l !== undefined)
      .join('\n')
      .trim();

    try {
      await navigator.clipboard.writeText(captionBundle);
    } catch {
      // Ignore clipboard failure
    }

    if (exportedVideoBlob && canNativeShareVideo(exportedVideoBlob, filename)) {
      const outcome = await shareVideoNatively(
        exportedVideoBlob,
        filename,
        project.metadata.title,
        captionBundle,
      );
      if (outcome === 'shared') {
        setManualPostNotice('Opened your device share sheet — caption & tags also copied.');
        return;
      }
      if (outcome === 'cancelled') {
        setManualPostNotice('Share cancelled. Your video is ready to save or share anytime.');
        return;
      }
    }

    // Desktop / non-share-sheet fallback: download file directly + copy caption for manual upload.
    const a = document.createElement('a');
    a.href = exportedVideoUrl;
    a.download = filename;
    a.click();
    setManualPostNotice(
      `Downloaded .${exportedExt.toUpperCase()} and copied your title, caption & hashtags — ready to upload manually to TikTok, Reels, Shorts, or any platform.`,
    );
  }

  async function handleCopyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleDownloadMetadataBundle() {
    const txt = [
      `TITLE: ${project.metadata.title}`,
      '',
      'CAPTION:',
      project.metadata.caption,
      '',
      `HASHTAGS: ${project.metadata.tags}`,
      '',
      'BEAT SCRIPT:',
      ...project.beats.map(
        (b, i) => `S${i + 1} (${b.duration}s | ${b.visualType} | SFX: ${b.sfx}): ${b.narration}`,
      ),
    ].join('\n');

    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devcast-metadata-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);

    if (exportedThumbUrl) {
      const thumbLink = document.createElement('a');
      thumbLink.href = exportedThumbUrl;
      thumbLink.download = `devcast-cover-${Date.now()}.png`;
      thumbLink.click();
    }

    if (exportedVideoUrl) {
      const vidLink = document.createElement('a');
      vidLink.href = exportedVideoUrl;
      vidLink.download = `devcast-short-${exportedQuality}-${Date.now()}.${exportedExt}`;
      vidLink.click();
    }
  }

  async function handleDispatchWebhook() {
    if (!webhookUrl.trim()) {
      setWebhookResult('Enter a public HTTPS webhook URL first.');
      return;
    }

    setWebhookSending(true);
    setWebhookResult(null);
    try {
      const res = await fetch('/api/webhook/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim(),
          payload: {
            source: 'DevCast Studio',
            angle: project.angle,
            metadata: project.metadata,
            totalDurationSec: project.beats.reduce((s, b) => s + b.duration, 0),
            beats: project.beats.map((b, i) => ({
              scene: i + 1,
              duration: b.duration,
              visualType: b.visualType,
              narration: b.narration,
              sfx: b.sfx,
            })),
          },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; status?: number; error?: string };
      if (res.ok && data.ok) {
        setWebhookResult(`Dispatched successfully (HTTP ${data.status ?? 200}).`);
      } else {
        setWebhookResult(data.error || `Webhook returned HTTP ${data.status ?? res.status}.`);
      }
    } catch {
      setWebhookResult('Failed to reach webhook relay.');
    } finally {
      setWebhookSending(false);
    }
  }

  function handleAddGrowthLog() {
    const views = Math.max(0, Number(logViews) || 0);
    const retention = Math.max(0, Math.min(100, Number(logRetention) || 0));
    const entry: GrowthLogEntry = {
      id: `log-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      platform: logPlatform,
      title: project.metadata.title,
      views,
      retentionPct: retention,
      notes: logNotes.trim() || 'Posted vertical short.',
    };
    setGrowthLogs((prev) => [entry, ...prev]);
    setLogViews('');
    setLogRetention('');
    setLogNotes('');
  }

  const totalSec = project.beats.reduce((sum, b) => sum + b.duration, 0);

  const cleanedScriptPreview = stripSubtitleTimestamps(uploadedScriptText);
  const scriptWordCount = cleanedScriptPreview
    ? cleanedScriptPreview.split(/\s+/).filter(Boolean).length
    : 0;
  const estScriptSec = scriptWordCount > 0 ? Math.max(3, Math.round(scriptWordCount / 2.6)) : 0;

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-[#09090b] text-[#f4f4f5] flex flex-col overflow-x-clip">
      <OfflineIndicator />
      {/* Strict 3-Zone Top Header (Compact on mobile; step tabs move to bottom thumb bar) */}
      <header className="border-b border-zinc-800/90 bg-[#09090b]/95 backdrop-blur sticky top-0 z-30 shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 md:h-16 flex items-center justify-between gap-3 md:gap-8">
          <button
            type="button"
            onClick={() => goToStep('idea')}
            className="font-display text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            DevCast Studio
          </button>

          <nav className="hidden md:flex items-center gap-6 overflow-x-auto no-scrollbar">
            {([
              { id: 'idea', label: '1. Idea & Script' },
              { id: 'scenes', label: '2. Scenes' },
              { id: 'sound', label: '3. Music & Voice' },
              { id: 'publish', label: '4. Post' },
              { id: 'schedule', label: '5. Schedule' },
            ] as const).map((tab) => {
              const active = step === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => goToStep(tab.id)}
                  className={`py-1.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-indigo-500 text-white'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleResetProject}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 md:px-3.5 py-1.5 md:py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Draft</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Split Layout (Independent left-pane scroll + static right preview on md+ screens) */}
      <main className="flex-1 min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-0 grid grid-cols-1 md:grid-cols-12 md:grid-rows-[minmax(0,1fr)] gap-6 lg:gap-8 md:overflow-hidden">
        <div
          ref={editorPaneRef}
          className={`md:col-span-7 lg:col-span-8 md:h-full md:min-h-0 md:overflow-y-auto md:overscroll-contain md:py-6 md:pr-2 md:pb-12 space-y-5 sm:space-y-6 min-w-0 ${mobilePreview ? 'hidden md:block' : 'block'}`}
        >
          {/* Unboxed Studio Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pb-3 sm:pb-4 border-b border-zinc-800/70">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 font-mono">
              <span>{project.beats.length} scenes</span>
              <span aria-hidden="true">·</span>
              <span>{Number(totalSec.toFixed(1))}s total</span>
              <span aria-hidden="true">·</span>
              <span>9:16 vertical</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">Local browser storage</span>
            </div>
            <div className="text-xs text-zinc-400 shrink-0">
              Angle: <span className="text-zinc-200 font-medium capitalize">{project.angle}</span>
            </div>
          </div>

          {generationStatus && !scriptError && step !== 'idea' && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
              <span className="min-w-0 leading-relaxed">{generationStatus}</span>
              <button
                type="button"
                onClick={() => setGenerationStatus(null)}
                aria-label="Dismiss status notice"
                className="text-emerald-300/70 hover:text-white cursor-pointer shrink-0 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Step 1: Idea & Hook Lab / Script-to-Video Automation */}
          {step === 'idea' && (
            <div className="space-y-5 sm:space-y-6">
              <section className="rounded-xl border border-zinc-800 bg-[#111116] p-4 sm:p-6 space-y-4 sm:space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold text-white">
                      {ideaMode === 'topic' ? 'Idea & Hook Lab' : 'Script → Video Automation'}
                    </h1>
                    <p className="text-sm text-zinc-400 mt-1">
                      {ideaMode === 'topic'
                        ? 'Paste raw code, a git commit note, or a topic to generate hooks and timed scenes.'
                        : 'Paste or upload your own script (.txt, .md, .srt, .vtt) and automatically build scenes, visuals, voiceover, and export.'}
                    </p>
                  </div>
                </div>

                {/* Mode Switcher: Topic vs Uploaded/Pasted Script */}
                <div className="grid grid-cols-2 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIdeaMode('topic');
                      setScriptError(null);
                    }}
                    className={`min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      ideaMode === 'topic'
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    Topic → Script
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIdeaMode('script');
                      setScriptError(null);
                    }}
                    className={`min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      ideaMode === 'script'
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    Your Script → Video
                  </button>
                </div>

                {/* Angle Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {([
                    {
                      id: 'build',
                      title: 'Builder Log',
                      desc: 'How I built or fixed this',
                    },
                    {
                      id: 'breakdown',
                      title: 'Tech Breakdown',
                      desc: 'How it works under the hood',
                    },
                    {
                      id: 'review',
                      title: 'Hot Take / Review',
                      desc: 'Sharp comparison or verdict',
                    },
                  ] as const).map((item) => {
                    const active = project.angle === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({ ...prev, angle: item.id as ContentAngle }))
                        }
                        className={`text-left min-h-[48px] rounded-lg border p-3 transition-colors cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-500/10'
                            : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-zinc-100">{item.title}</div>
                        <div className="text-xs text-zinc-400 mt-0.5">{item.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {ideaMode === 'topic' ? (
                  <div>
                    <label htmlFor="raw-input" className="block text-xs font-medium text-zinc-300 mb-2">
                      Source Input (Code, Commit Log, or Topic)
                    </label>
                    <textarea
                      id="raw-input"
                      rows={5}
                      value={project.rawInput}
                      onChange={(e) =>
                        setProject((prev) => ({ ...prev, rawInput: e.target.value }))
                      }
                      placeholder="Paste a TypeScript snippet, commit message, or explain what you shipped today..."
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 sm:p-3.5 text-base sm:text-sm text-zinc-100 font-mono placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="script-upload-text" className="text-xs font-medium text-zinc-300">
                        Paste or Upload Your Full Script
                      </label>
                      <label className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Script File
                        <input
                          type="file"
                          accept=".txt,.md,.srt,.vtt,text/plain,text/markdown"
                          onChange={(e) => handleUploadScriptFile(e.target.files?.[0])}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {uploadedFileName && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-300">
                        <span className="truncate">Loaded file: {uploadedFileName}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadedFileName(null);
                            setUploadedScriptText('');
                          }}
                          className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
                        >
                          Clear
                        </button>
                      </div>
                    )}

                    <textarea
                      id="script-upload-text"
                      rows={6}
                      value={uploadedScriptText}
                      onChange={(e) => setUploadedScriptText(e.target.value)}
                      placeholder="Paste your voiceover script or .srt/.vtt subtitles here. We keep your exact wording, split it into timed scenes, pick matching visuals & sound, and generate the video..."
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 sm:p-3.5 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                      <span>{scriptWordCount} words · ~{estScriptSec}s spoken duration</span>
                      <span>Supports .txt, .md, .srt, .vtt</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none min-h-[32px]">
                        <input
                          type="checkbox"
                          checked={autoGenImages}
                          onChange={(e) => setAutoGenImages(e.target.checked)}
                          className="w-4 h-4 accent-[#32b69f]"
                        />
                        Auto-generate visuals
                      </label>
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none min-h-[32px]">
                        <input
                          type="checkbox"
                          checked={autoGenVoice}
                          onChange={(e) => setAutoGenVoice(e.target.checked)}
                          className="w-4 h-4 accent-[#32b69f]"
                        />
                        Auto-generate AI voice
                      </label>
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none min-h-[32px]">
                        <input
                          type="checkbox"
                          checked={autoExportAfterBuild}
                          onChange={(e) => setAutoExportAfterBuild(e.target.checked)}
                          className="w-4 h-4 accent-[#32b69f]"
                        />
                        Auto-export {exportQuality.toUpperCase()} video
                      </label>
                    </div>
                  </div>
                )}

                {scriptError && <p className="text-xs text-rose-400">{scriptError}</p>}
                {generationStatus && !scriptError && (
                  <p className="text-xs text-emerald-400">{generationStatus}</p>
                )}

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3">
                  {ideaMode === 'topic' ? (
                    <button
                      type="button"
                      onClick={() => void handleGenerateProject()}
                      disabled={generatingScript}
                      className="min-h-[46px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#32b69f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors text-center leading-snug cursor-pointer disabled:opacity-50"
                    >
                      {generatingScript ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-4 h-4 shrink-0" />
                      )}
                      <span>{generatingScript ? 'Directing Full Video...' : 'Generate Deep Script, Visuals & Sound'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAutomateScriptToVideo()}
                      disabled={generatingScript}
                      className="min-h-[46px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#32b69f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors text-center leading-snug cursor-pointer disabled:opacity-50"
                    >
                      {generatingScript ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Film className="w-4 h-4 shrink-0" />
                      )}
                      <span>{generatingScript ? 'Building Video From Script...' : 'Turn Script Into Complete Video'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => goToStep('scenes')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                  >
                    Open Storyboard
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </section>

              {/* Generated 3 Hook Angles */}
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Opening Hooks (First 3 Seconds)
                </h2>
                <div className="grid grid-cols-1 gap-3">
                  {project.hooks.map((hook, idx) => (
                    <div
                      key={`${hook.tag}-${idx}`}
                      className="rounded-xl border border-zinc-800 bg-[#111116] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-xs font-medium text-indigo-400">
                          {hook.tag}
                        </div>
                        <p className="text-sm font-medium text-zinc-100">
                          &ldquo;{hook.text}&rdquo;
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyHook(hook.text)}
                        className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Use in Scene 1
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* Step 2: Beat-by-Beat Storyboard */}
          {step === 'scenes' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg sm:text-xl font-bold text-white">Beat-by-Beat Storyboard</h1>
                  <p className="text-sm text-zinc-400 mt-0.5">
                    Edit spoken narration, visual slide type, code snippets, and transition SFX per scene.
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleAddBeat('ai')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 sm:px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Image</span>
                    <span className="hidden sm:inline">AI Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('code')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 sm:px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Code</span>
                    <span className="hidden sm:inline">Code Card</span>
                  </button>
                </div>
              </div>

              {/* Consistent Transition & SFX Preset Bar */}
              <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-zinc-400">
                  Apply consistent transitions &amp; SFX across all scenes:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'editorial', label: 'Clean Editorial' },
                    { id: 'dynamic', label: 'Dynamic Creator' },
                    { id: 'tech', label: 'Tech / Code' },
                  ] as const).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          beats: autoPairTransitionsAndSfx(prev.beats, preset.id),
                        }))
                      }
                      className="min-h-[34px] sm:min-h-0 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-indigo-500 hover:text-white cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {project.beats.map((beat, idx) => (
                  <article
                    key={beat.id}
                    id={beat.id}
                    onClick={() => focusBeatInPreview(beat.id)}
                    onFocusCapture={() => focusBeatInPreview(beat.id)}
                    className="rounded-xl border border-zinc-800 bg-[#111116] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-3">
                      {/* Row 1: Scene number + Duration + Reorder/Duplicate/Delete */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 min-w-0">
                          <span className="font-semibold text-zinc-100 whitespace-nowrap">Scene {idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <label className="inline-flex items-center gap-1">
                            <span className="hidden sm:inline">Duration</span>
                            <input
                              type="number"
                              step={0.1}
                              min={1}
                              max={20}
                              value={beat.duration}
                              onChange={(e) =>
                                handleUpdateBeat(beat.id, {
                                  duration: Math.max(1, Math.min(20, Number(e.target.value) || 4)),
                                })
                              }
                              className="w-14 sm:w-16 min-h-[34px] sm:min-h-0 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 font-mono"
                            />
                            <span>s</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveBeat(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move scene up"
                            title="Move up"
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveBeat(idx, 1)}
                            disabled={idx === project.beats.length - 1}
                            aria-label="Move scene down"
                            title="Move down"
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateBeat(idx)}
                            aria-label="Duplicate scene"
                            title="Duplicate scene"
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {project.beats.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBeat(beat.id)}
                              aria-label="Delete scene"
                              title="Delete scene"
                              className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Visual Mode Toggle + Transition SFX */}
                      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                        <div className="grid grid-cols-2 sm:flex items-center rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 w-full sm:w-auto">
                          {([
                            { id: 'ai', label: 'AI Image', shortLabel: 'Image', icon: ImageIcon },
                            { id: 'code', label: 'Code Card', shortLabel: 'Code', icon: Code2 },
                          ] as const).map((mode) => {
                            const Icon = mode.icon;
                            const active = beat.visualType === mode.id;
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateBeat(beat.id, {
                                    visualType: mode.id as VisualType,
                                  })
                                }
                                className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  active
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span className="sm:hidden">{mode.shortLabel}</span>
                                <span className="hidden sm:inline">{mode.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                          <select
                            aria-label="Scene transition"
                            value={beat.transition ?? 'crossfade'}
                            onChange={(e) =>
                              handleUpdateBeat(beat.id, {
                                transition: e.target.value as TransitionType,
                              })
                            }
                            className="flex-1 sm:flex-initial min-w-0 min-h-[38px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                          >
                            {TRANSITION_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                In: {opt.label}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Scene sound effect"
                            value={beat.sfx}
                            onChange={(e) => {
                              const nextSfx = e.target.value as SfxType;
                              handleUpdateBeat(beat.id, { sfx: nextSfx });
                              audioEngine.playSfx(nextSfx);
                            }}
                            className="flex-1 sm:flex-initial min-w-0 min-h-[38px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                          >
                            <option value="none">SFX: None</option>
                            <option value="subdrop">SFX: Sub-Drop</option>
                            <option value="whoosh">SFX: Whoosh</option>
                            <option value="keystroke">SFX: Keystroke</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => audioEngine.playSfx(beat.sfx)}
                            aria-label="Test SFX"
                            title="Audition SFX"
                            className="w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                        Narration &amp; Captions
                      </label>
                      <textarea
                        rows={2}
                        value={beat.narration}
                        onChange={(e) =>
                          handleUpdateBeat(beat.id, { narration: e.target.value })
                        }
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-base sm:text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                      />
                      {beat.visualReason && (
                        <p className="text-[11px] text-indigo-300/80 mt-1.5">
                          Director note: {beat.visualReason}
                          {beat.visualKeywords ? ` · Focus: ${beat.visualKeywords}` : ''}
                        </p>
                      )}
                    </div>

                    {beat.visualType === 'ai' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                        <div className="sm:col-span-9 space-y-2.5 min-w-0">
                          <label className="block text-xs font-medium text-zinc-400">
                            AI Visual Prompt (describe any subject, mood, color, or scene)
                          </label>
                          <textarea
                            rows={2}
                            value={beat.prompt}
                            onChange={(e) =>
                              handleUpdateBeat(beat.id, { prompt: e.target.value })
                            }
                            placeholder="e.g. Sunlit cozy coffee shop table with sketchbook, warm golden morning light, shallow depth of field..."
                            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-base sm:text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                          />

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-zinc-500">
                                Style
                              </span>
                              <select
                                value={beat.imageStyle ?? 'freeform'}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, {
                                    imageStyle: e.target.value as ImageStyle,
                                  })
                                }
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm sm:text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                              >
                                {IMAGE_STYLE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-zinc-500">
                                Free Engine
                              </span>
                              <select
                                value={imageEngine}
                                onChange={(e) => setImageEngine(e.target.value as ImageEngine)}
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm sm:text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                              >
                                {IMAGE_ENGINE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-zinc-500">
                                Avoid (Optional)
                              </span>
                              <input
                                type="text"
                                value={beat.negativePrompt ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { negativePrompt: e.target.value })
                                }
                                placeholder="text, watermark, blurry"
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm sm:text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => void handleRegenerateBeatImage(beat)}
                              disabled={regeneratingBeatId === beat.id}
                              className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer disabled:opacity-50 text-center leading-tight sm:whitespace-nowrap"
                            >
                              {regeneratingBeatId === beat.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{regeneratingBeatId === beat.id ? 'Generating...' : 'Generate Visual'}</span>
                            </button>

                            <label className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 cursor-pointer text-center leading-tight sm:whitespace-nowrap">
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              <span>Upload Image</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleUploadBeatImage(beat.id, e.target.files?.[0])}
                                className="hidden"
                              />
                            </label>
                          </div>

                          {/* Studio B-Roll Quick Presets */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-xs text-zinc-500 mr-1">Studio B-Roll:</span>
                            {STUDIO_BROLL_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateBeat(beat.id, {
                                    imageUrl: preset.url,
                                    visualType: 'ai',
                                  })
                                }
                                className={`min-h-[36px] sm:min-h-0 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                                  beat.imageUrl === preset.url
                                    ? 'border-indigo-500 bg-indigo-500/15 text-indigo-300'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          {imageNotices[beat.id] && (
                            <p className="text-xs text-zinc-400">{imageNotices[beat.id]}</p>
                          )}
                        </div>
                        <div className="sm:col-span-3 aspect-9/16 max-w-24 rounded-lg border border-zinc-800 bg-zinc-950 overflow-hidden flex items-center justify-center mx-auto sm:ml-auto">
                          {beat.imageUrl ? (
                            <img
                              src={beat.imageUrl}
                              alt={`Scene ${idx + 1} visual`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Layers className="w-5 h-5 text-zinc-600" />
                          )}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                          Code Card Snippet (Rendered to 1080p Terminal Slide)
                        </label>
                        <textarea
                          rows={4}
                          value={beat.codeSnippet}
                          onChange={(e) =>
                            handleUpdateBeat(beat.id, { codeSnippet: e.target.value })
                          }
                          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm sm:text-xs text-emerald-300 font-mono focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-end gap-2 pt-2 border-t border-zinc-800/60">
                      <span className="text-[11px] text-zinc-500 sm:mr-auto">
                        Insert after Scene {idx + 1}:
                      </span>
                      <div className="grid grid-cols-2 sm:flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddBeat('ai', idx)}
                          className="min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Image
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddBeat('code', idx)}
                          className="min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:text-white hover:border-zinc-700 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Code
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950/40 p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                <span className="text-xs text-zinc-400">
                  Add a new scene to the end of your video:
                </span>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleAddBeat('ai')}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Add AI Image
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('code')}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    Add Code Card
                  </button>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => goToStep('sound')}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                >
                  Next: Music &amp; Voice
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Sound Studio */}
          {step === 'sound' && (
            <div className="space-y-6">
              <SoundStudio
                project={project}
                onUpdateProject={setProject}
                voiceoverUrl={voiceoverUrl}
                onVoiceoverChange={handleVoiceoverChange}
                useBrowserSpeech={useBrowserSpeech}
                onToggleBrowserSpeech={setUseBrowserSpeech}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => goToStep('publish')}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors cursor-pointer"
                >
                  Next: Publish Pack
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Publish Pack & Growth Tracker */}
          {step === 'publish' && (
            <div className="space-y-6">
              <section className="rounded-xl border border-zinc-800 bg-[#111116] p-4 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold text-white">Publish &amp; Growth Pack</h1>
                    <p className="text-sm text-zinc-400 mt-0.5">
                      Copy platform metadata, download your asset bundle, or dispatch to an automation webhook.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => void handleRegenerateMetadata()}
                      disabled={regeneratingMeta}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {regeneratingMeta ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      )}
                      <span>{regeneratingMeta ? 'Writing...' : 'Fresh Titles & Captions'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep('schedule')}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Schedule Ahead</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMetadataBundle}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Download Asset Bundle</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-300">Video Title</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('title', project.metadata.title)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        {copiedKey === 'title' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'title' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={project.metadata.title}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          metadata: { ...prev.metadata, title: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                    {project.metadata.titleOptions && project.metadata.titleOptions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {project.metadata.titleOptions.map((opt, idx) => (
                          <button
                            key={`title-opt-${idx}`}
                            type="button"
                            onClick={() =>
                              setProject((prev) => ({
                                ...prev,
                                metadata: { ...prev.metadata, title: opt },
                              }))
                            }
                            className={`text-left break-words max-w-full rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                              project.metadata.title === opt
                                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-300">Caption / Description</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('caption', project.metadata.caption)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        {copiedKey === 'caption' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'caption' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={project.metadata.caption}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          metadata: { ...prev.metadata, caption: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-base sm:text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                    />
                    {project.metadata.captionOptions && project.metadata.captionOptions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {project.metadata.captionOptions.map((opt, idx) => (
                          <button
                            key={`cap-opt-${idx}`}
                            type="button"
                            onClick={() =>
                              setProject((prev) => ({
                                ...prev,
                                metadata: { ...prev.metadata, caption: opt.text },
                              }))
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                              project.metadata.caption === opt.text
                                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            Use &ldquo;{opt.label}&rdquo;
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {project.metadata.pinnedComment !== undefined && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-zinc-300">Pinned Comment (Engagement Trigger)</label>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText('pinned', project.metadata.pinnedComment || '')
                          }
                          className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                        >
                          {copiedKey === 'pinned' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'pinned' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={project.metadata.pinnedComment}
                        onChange={(e) =>
                          setProject((prev) => ({
                            ...prev,
                            metadata: { ...prev.metadata, pinnedComment: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-zinc-300">Hashtags</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('tags', project.metadata.tags)}
                        className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        {copiedKey === 'tags' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'tags' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={project.metadata.tags}
                      onChange={(e) =>
                        setProject((prev) => ({
                          ...prev,
                          metadata: { ...prev.metadata, tags: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-sm text-zinc-100 font-mono focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                {exportedVideoUrl && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5 sm:p-4 space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                      <div className="flex items-start gap-2 text-xs text-emerald-300">
                        <Film className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-semibold text-white">
                            {exportedExt === 'mp4'
                              ? `Phone-Ready ${exportedQuality.toUpperCase()} MP4 (H.264 / AAC)`
                              : `${exportedQuality.toUpperCase()} .${exportedExt.toUpperCase()} Video`}
                          </strong>{' '}
                          {exportedExt === 'mp4'
                            ? '— plays natively in Phone Gallery, WhatsApp, Instagram, TikTok & Shorts (no VLC needed).'
                            : '— convert to phone-ready MP4 below for native gallery & social uploads.'}
                        </span>
                      </div>
                    </div>

                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={exportedVideoUrl}
                      className="w-full max-w-[240px] mx-auto rounded-lg border border-zinc-800 bg-black aspect-9/16 object-contain"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <a
                        href={exportedVideoUrl}
                        download={`devcast-short-${exportedQuality}-${Date.now()}.${exportedExt}`}
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#32b69f] px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors text-center"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Save .{exportedExt.toUpperCase()} to Device</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleShareOrPostManually()}
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer text-center"
                      >
                        <Share2 className="w-4 h-4 shrink-0 text-indigo-400" />
                        <span>Share / Post Manually</span>
                      </button>
                    </div>

                    {exportedExt === 'webm' && exportedVideoBlob && (
                      <button
                        type="button"
                        disabled={convertingToMp4}
                        onClick={() => void handleConvertExistingToMp4()}
                        className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {convertingToMp4 ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Film className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{convertingToMp4 ? 'Converting to Phone MP4...' : 'Convert to Universal Phone MP4 (No VLC)'}</span>
                      </button>
                    )}

                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Prefer posting yourself? Save the MP4 or tap Share above to upload directly to TikTok, Instagram Reels, YouTube Shorts, WhatsApp, Facebook, or X — automation webhooks below are completely optional.
                    </p>

                    {manualPostNotice && (
                      <p className="text-xs text-emerald-300">{manualPostNotice}</p>
                    )}
                  </div>
                )}
              </section>

              {/* Webhook Dispatch */}
              <section className="rounded-xl border border-zinc-800 bg-[#111116] p-4 sm:p-5 space-y-3">
                <h2 className="text-sm font-semibold text-zinc-100">
                  Scheduler Webhook Relay (n8n / Make / Zapier)
                </h2>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hook.us1.make.com/..."
                    className="w-full sm:flex-1 min-w-0 min-h-[42px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDispatchWebhook()}
                    disabled={webhookSending}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {webhookSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send Payload
                  </button>
                </div>
                {webhookResult && (
                  <p className="text-xs text-zinc-400">{webhookResult}</p>
                )}
              </section>

              {/* Post-Publish Retention Tracker */}
              <section className="rounded-xl border border-zinc-800 bg-[#111116] p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Retention Diagnostic Log
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Track post-publish views and 3-second retention locally across uploads.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={logPlatform}
                    onChange={(e) =>
                      setLogPlatform(
                        e.target.value as 'TikTok' | 'Instagram Reels' | 'YouTube Shorts',
                      )
                    }
                    className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm sm:text-xs text-zinc-200"
                  >
                    <option value="YouTube Shorts">YouTube Shorts</option>
                    <option value="TikTok">TikTok</option>
                    <option value="Instagram Reels">Instagram Reels</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={logViews}
                    onChange={(e) => setLogViews(e.target.value)}
                    placeholder="Views"
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm sm:text-xs text-zinc-100 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={logRetention}
                    onChange={(e) => setLogRetention(e.target.value)}
                    placeholder="Retention %"
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm sm:text-xs text-zinc-100 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddGrowthLog}
                    className="col-span-2 sm:col-span-1 min-h-[42px] sm:min-h-0 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-white cursor-pointer"
                  >
                    Log Result
                  </button>
                </div>

                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Diagnostic note (e.g. Hook held 74% past 3s, code card boosted saves)"
                  className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm sm:text-xs text-zinc-200 placeholder:text-zinc-600"
                />

                {growthLogs.length > 0 ? (
                  <div className="divide-y divide-zinc-800/80 border border-zinc-800/80 rounded-lg overflow-hidden">
                    {growthLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-3.5 py-2.5 bg-zinc-950/60 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-1 sm:gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-200 truncate">{entry.title}</div>
                          <div className="text-zinc-500 mt-0.5 break-words">
                            {entry.platform} · {entry.date} · {entry.notes}
                          </div>
                        </div>
                        <div className="font-mono text-zinc-300 shrink-0">
                          {entry.views.toLocaleString()} views · {entry.retentionPct}% ret
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    No post-publish metrics logged yet.
                  </p>
                )}
              </section>
            </div>
          )}
          {/* Step 5: Plan & Schedule */}
          {step === 'schedule' && (
            <SchedulePlanner
              project={project}
              defaultQuality={exportQuality}
              defaultWebhookUrl={webhookUrl}
              posts={scheduledPosts}
              onUpdatePosts={setScheduledPosts}
              onLoadSnapshot={(snapshot) => {
                const sanitizedBeats: Beat[] = snapshot.beats.map((b, idx) => {
                  const normalizedType: VisualType = b.visualType === 'code' ? 'code' : 'ai';
                  const needsImage =
                    normalizedType === 'ai' && (!b.imageUrl || isLegacyBrokenImageUrl(b.imageUrl));
                  return {
                    ...b,
                    visualType: normalizedType,
                    imageUrl: needsImage
                      ? buildFluxImageUrl(b.prompt || '', 101 + idx * 17)
                      : b.imageUrl,
                  };
                });
                setProject({ ...snapshot, beats: sanitizedBeats });
                goToStep('scenes');
              }}
            />
          )}
        </div>

        {/* Static Live 9:16 Viewport (Pinned on md+ screens while the left editor scrolls independently) */}
        <div className={`md:col-span-5 lg:col-span-4 md:h-full md:overflow-y-auto md:py-5 md:pr-0.5 min-w-0 ${mobilePreview ? 'block' : 'hidden md:block'}`}>
          <LiveViewport
            project={project}
            focusedBeat={focusedBeat}
            voiceoverUrl={voiceoverUrl}
            useBrowserSpeech={useBrowserSpeech}
            exportQuality={exportQuality}
            exportFps={exportFps}
            autoExportTrigger={autoExportTrigger}
            onUpdateExportQuality={setExportQuality}
            onUpdateExportFps={setExportFps}
            onUpdateCaptionStyle={(captionStyle) =>
              setProject((prev) => ({ ...prev, captionStyle }))
            }
            onUpdateMix={(patch) =>
              setProject((prev) => ({ ...prev, ...patch }))
            }
            onSyncScenesToDuration={(audioSec) =>
              setProject((prev) => ({
                ...prev,
                beats: syncBeatsToAudioDuration(prev.beats, audioSec),
              }))
            }
            onVideoExported={(videoUrl, thumbUrl, ext, quality, videoBlob) => {
              setExportedVideoUrl(videoUrl);
              setExportedVideoBlob(videoBlob);
              setExportedThumbUrl(thumbUrl);
              setExportedExt(ext);
              setExportedQuality(quality);
              setManualPostNotice(null);
              setGenerationStatus(
                ext === 'mp4'
                  ? `Exported phone-ready ${quality.toUpperCase()} .MP4 (H.264 / AAC) — play, save, share manually, or schedule below.`
                  : `Exported ${quality.toUpperCase()} .${ext.toUpperCase()} video — convert to MP4, download, or schedule below.`,
              );
              goToStep('publish');
            }}
          />
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (natural thumb zone, compact 56px height) */}
      <nav
        aria-label="Studio sections"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-zinc-800/90 bg-[#09090b]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 items-center h-14">
          {([
            { id: 'idea', label: 'Idea', icon: Lightbulb },
            { id: 'scenes', label: 'Scenes', icon: Layers },
            { id: 'sound', label: 'Sound', icon: Music2 },
            { id: 'publish', label: 'Post', icon: Share2 },
            { id: 'schedule', label: 'Plan', icon: Calendar },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = !mobilePreview && step === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => goToStep(tab.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-indigo-400' : 'text-zinc-500 active:text-zinc-200'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {tab.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobilePreview(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              mobilePreview ? 'text-[#32b69f]' : 'text-zinc-500 active:text-zinc-200'
            }`}
          >
            <Play className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium tracking-tight leading-none">
              Preview
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
