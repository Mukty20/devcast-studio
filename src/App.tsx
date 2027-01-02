import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  Cloud,
  Code2,
  Copy,
  Download,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Loader2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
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
  MotionAccent,
  MotionPreset,
  OpenVideoSession,
  ReferenceAsset,
  ReferenceStyleDNA,
  SavedVideoRecord,
  ScheduledPost,
  SfxType,
  StudioProject,
  StudioStep,
  TransitionType,
  VideoProjectStatus,
  VisualType,
} from './types/studio';
import {
  IMAGE_ENGINE_OPTIONS,
  IMAGE_STYLE_OPTIONS,
  MOTION_ACCENT_OPTIONS,
  MOTION_PRESET_OPTIONS,
  OUTRO_STYLE_OPTIONS,
  STUDIO_BROLL_PRESETS,
  TARGET_DURATION_OPTIONS,
  TRANSITION_OPTIONS,
  autoPairTransitionsAndSfx,
  buildFluxImageUrl,
  extractHighlightWord,
  generateProjectFromPrompt,
  generateProjectFromScript,
  generatePublishMetadata,
  generateSceneImage,
  isLegacyBrokenImageUrl,
  regenerateSceneMotion,
  rematchStoryVisuals,
  stripSubtitleTimestamps,
  type DirectorStyleMode,
  type OutroStyle,
  type StoryBrief,
  type TargetDurationSec,
} from './services/aiService';
import { ReferenceStudio } from './components/ReferenceStudio';
import {
  detectQuestionTopic,
  loadProjectReferences,
  saveProjectReferenceAssets,
  saveProjectReferenceDna,
} from './services/referenceService';
import {
  alignBeatsToAudio,
  generateGeminiVoiceover,
  recommendAudioDirection,
  syncBeatsToAudioDuration,
} from './services/ttsService';
import { deleteMediaBlob, loadMediaBlob, saveMediaBlob } from './services/storageService';
import {
  deleteLocalLibraryRecord,
  deleteProjectMedia,
  deleteUserProject,
  deriveProjectTitle,
  generateSafeProjectId,
  listUserProjects,
  loadLocalLibrary,
  loadProjectVideoBlob,
  loadProjectVoiceBlob,
  saveLocalLibraryRecord,
  saveProjectVideoBlob,
  saveProjectVoiceBlob,
  saveUserProject,
} from './services/libraryService';
import {
  auth,
  parseFriendlyFirestoreError,
  signInWithGoogle,
  signOutUser,
} from './firebase';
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
import { VideoLibrary } from './components/VideoLibrary';
import { LandingPage } from './components/LandingPage';

const STORAGE_KEY = 'devcast_studio_project_v2';
const OPEN_SESSIONS_KEY = 'devcast_open_sessions_v1';
const GROWTH_LOG_KEY = 'devcast_studio_growth_logs_v1';
const SCHEDULE_KEY = 'devcast_studio_schedule_v1';
const VOICEOVER_BLOB_KEY = 'active_voiceover_blob';

function createDefaultProject(): StudioProject {
  return {
    angle: 'breakdown',
    rawInput: '',
    hooks: [],
    beats: [],
    musicVibe: 'synthwave',
    selectedTrack: null,
    recommendation: {
      recommendedSearch: '',
      vibeReason: '',
      voicePersona: '',
      voiceRate: 1.0,
    },
    captionStyle: 'pop',
    autoDuck: true,
    musicVolume: 75,
    duckLevel: 25,
    metadata: {
      title: '',
      caption: '',
      tags: '',
    },
  };
}

function isUntouchedLegacySeed(proj?: Partial<StudioProject> | null): boolean {
  if (!proj) return false;
  const firstBeatId = proj.beats?.[0]?.id;
  const raw = proj.rawInput?.trim() || '';
  return (
    firstBeatId === 'beat-default-1' &&
    raw.startsWith('Built a zero-cost short-form tech video studio inside the browser')
  );
}

function loadSavedProject(): StudioProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProject();
    const parsed = JSON.parse(raw) as Partial<StudioProject>;
    if (isUntouchedLegacySeed(parsed)) {
      return createDefaultProject();
    }
    const beatsArray = Array.isArray(parsed.beats) ? parsed.beats : [];
    const sanitizedBeats: Beat[] = beatsArray.map((b, idx) => {
      const normalizedType: VisualType =
        b.visualType === 'code' || b.visualType === 'motion' ? b.visualType : 'ai';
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
      hooks: Array.isArray(parsed.hooks) ? parsed.hooks : [],
      musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 75,
      duckLevel: typeof parsed.duckLevel === 'number' ? parsed.duckLevel : 25,
    };
  } catch {
    return createDefaultProject();
  }
}

function loadInitialSessions(): OpenVideoSession[] {
  try {
    const raw = localStorage.getItem(OPEN_SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as OpenVideoSession[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.project) {
        const cleaned = parsed.slice(0, 6).map((session) =>
          isUntouchedLegacySeed(session.project)
            ? { ...session, title: 'Untitled Video', project: createDefaultProject() }
            : session,
        );
        return cleaned;
      }
    }
  } catch {
    // Fallback to active localStorage project
  }
  const initialProject = loadSavedProject();
  const now = Date.now();
  return [
    {
      id: generateSafeProjectId(),
      title: deriveProjectTitle(initialProject),
      status: 'draft',
      project: initialProject,
      exportQuality: '1080p',
      exportFps: 30,
      createdAt: now,
      updatedAt: now,
      savedInCloud: false,
    },
  ];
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
  const initialSessionsRef = useRef<OpenVideoSession[] | null>(null);
  if (!initialSessionsRef.current) {
    initialSessionsRef.current = loadInitialSessions();
  }

  const [showLanding, setShowLanding] = useState<boolean>(() => {
    try {
      return localStorage.getItem('devcast_skip_landing') !== '1';
    } catch {
      return true;
    }
  });
  const [watermark, setWatermark] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('devcast_creator_watermark');
      return saved !== null ? saved : 'mukty_codes';
    } catch {
      return 'mukty_codes';
    }
  });
  const [showSaveAuthModal, setShowSaveAuthModal] = useState(false);
  const [step, setStep] = useState<StudioStep>('idea');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [openSessions, setOpenSessions] = useState<OpenVideoSession[]>(() => initialSessionsRef.current!);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => initialSessionsRef.current![0].id);
  const [project, setProject] = useState<StudioProject>(() => initialSessionsRef.current![0].project);
  const [selectedBeatIdx, setSelectedBeatIdx] = useState<number>(0);
  const [focusedBeat, setFocusedBeat] = useState<{ beatId: string; nonce: number } | null>(null);
  const editorPaneRef = useRef<HTMLDivElement | null>(null);
  const [voiceoverUrl, setVoiceoverUrl] = useState<string | null>(null);
  const [useBrowserSpeech, setUseBrowserSpeech] = useState(true);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudRecords, setCloudRecords] = useState<SavedVideoRecord[]>([]);
  const [localRecords, setLocalRecords] = useState<SavedVideoRecord[]>(loadLocalLibrary);
  const [librarySyncing, setLibrarySyncing] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  const [ideaMode, setIdeaMode] = useState<'topic' | 'script'>('topic');
  const [uploadedScriptText, setUploadedScriptText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [autoGenImages, setAutoGenImages] = useState(true);
  const [autoGenVoice, setAutoGenVoice] = useState(true);
  const [autoExportAfterBuild, setAutoExportAfterBuild] = useState(false);
  const [targetDurationSec, setTargetDurationSec] = useState<TargetDurationSec>(60);
  const [outroStyle, setOutroStyle] = useState<OutroStyle>('follow-question');
  const [customOutro, setCustomOutro] = useState('');
  const [appendOutroToScript, setAppendOutroToScript] = useState(true);
  const [directorStyleMode, setDirectorStyleMode] = useState<DirectorStyleMode>('auto');
  const [storyBrief, setStoryBrief] = useState<StoryBrief | null>(null);
  const [activeLens, setActiveLens] = useState<string | null>(null);
  const [referenceAssets, setReferenceAssets] = useState<ReferenceAsset[]>([]);
  const [referenceDna, setReferenceDna] = useState<ReferenceStyleDNA | null>(null);
  const [applyReferenceDna, setApplyReferenceDna] = useState(true);
  const [regeneratingMotionBeatId, setRegeneratingMotionBeatId] = useState<string | null>(null);
  const [motionErrors, setMotionErrors] = useState<Record<string, string>>({});
  const [rematchingStory, setRematchingStory] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);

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

  const openSessionsRef = useRef<OpenVideoSession[]>(openSessions);
  openSessionsRef.current = openSessions;

  const latestPersistRef = useRef<{
    project: StudioProject;
    activeProjectId: string;
    exportQuality: ExportQuality;
    exportFps: ExportFps;
  }>({ project, activeProjectId, exportQuality, exportFps });
  latestPersistRef.current = { project, activeProjectId, exportQuality, exportFps };

  const activeProjectTitle = deriveProjectTitle(project);

  const buildSyncedSessions = (
    sessions: OpenVideoSession[],
    targetId = activeProjectId,
    proj = project,
    quality = exportQuality,
    fps = exportFps,
  ): OpenVideoSession[] => {
    const title = deriveProjectTitle(proj);
    const now = Date.now();
    return sessions.map((s) =>
      s.id === targetId
        ? {
            ...s,
            title,
            project: proj,
            exportQuality: quality,
            exportFps: fps,
            updatedAt: now,
          }
        : s,
    );
  };

  // Debounced localStorage mirror — never calls setState inside useEffect,
  // avoiding nested passive update loops and double-rendering on every keystroke.
  useEffect(() => {
    const flush = () => {
      const snap = latestPersistRef.current;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snap.project));
      } catch {
        // Ignore quota errors
      }
      try {
        const synced = buildSyncedSessions(
          openSessionsRef.current,
          snap.activeProjectId,
          snap.project,
          snap.exportQuality,
          snap.exportFps,
        );
        localStorage.setItem(OPEN_SESSIONS_KEY, JSON.stringify(synced.slice(0, 6)));
      } catch {
        // Ignore quota errors
      }
    };

    const timer = window.setTimeout(flush, 300);
    return () => {
      window.clearTimeout(timer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, activeProjectId, exportQuality, exportFps, openSessions]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      const snap = latestPersistRef.current;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snap.project));
        const synced = buildSyncedSessions(
          openSessionsRef.current,
          snap.activeProjectId,
          snap.project,
          snap.exportQuality,
          snap.exportFps,
        );
        localStorage.setItem(OPEN_SESSIONS_KEY, JSON.stringify(synced.slice(0, 6)));
      } catch {
        // Ignore quota errors
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // Firebase Auth readiness & initial cloud library load
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setLibrarySyncing(true);
        setLibraryError(null);
        void listUserProjects(nextUser.uid)
          .then((list) => setCloudRecords(list))
          .catch((err) => setLibraryError(parseFriendlyFirestoreError(err)))
          .finally(() => setLibrarySyncing(false));
      } else {
        setCloudRecords([]);
      }
    });
    return unsubscribe;
  }, []);

  // Load cached voiceover & exported MP4 whenever active project switches
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const voBlob =
        (await loadProjectVoiceBlob(activeProjectId)) ??
        (openSessionsRef.current.length <= 1 ? await loadMediaBlob(VOICEOVER_BLOB_KEY) : null);
      if (!cancelled) {
        setVoiceoverUrl(voBlob ? URL.createObjectURL(voBlob) : null);
      }

      const vidBlob = await loadProjectVideoBlob(activeProjectId);
      if (!cancelled) {
        if (vidBlob) {
          setExportedVideoBlob(vidBlob);
          setExportedVideoUrl(URL.createObjectURL(vidBlob));
          setExportedExt(vidBlob.type.includes('webm') ? 'webm' : 'mp4');
        } else {
          setExportedVideoBlob(null);
          setExportedVideoUrl(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  function handleVoiceoverChange(url: string | null, blob?: Blob | null) {
    setVoiceoverUrl(url);
    if (blob) {
      void saveMediaBlob(VOICEOVER_BLOB_KEY, blob);
      void saveProjectVoiceBlob(activeProjectId, blob);
    } else if (url === null) {
      void deleteMediaBlob(VOICEOVER_BLOB_KEY);
    }
  }

  async function handleRefreshLibrary() {
    setLocalRecords(loadLocalLibrary());
    if (!user) return;
    setLibrarySyncing(true);
    setLibraryError(null);
    try {
      const list = await listUserProjects(user.uid);
      setCloudRecords(list);
    } catch (err) {
      setLibraryError(parseFriendlyFirestoreError(err));
    } finally {
      setLibrarySyncing(false);
    }
  }

  async function handleGoogleSignIn() {
    setLibraryError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLibraryError(parseFriendlyFirestoreError(err));
    }
  }

  async function handleGoogleSignOut() {
    setLibraryError(null);
    try {
      await signOutUser();
    } catch (err) {
      setLibraryError(parseFriendlyFirestoreError(err));
    }
  }

  async function persistProjectToLibrary(params: {
    id: string;
    status: VideoProjectStatus;
    proj: StudioProject;
    ext?: 'mp4' | 'webm' | '';
    quality?: ExportQuality | '';
    hasLocalExport?: boolean;
    quiet?: boolean;
  }) {
    const now = Date.now();
    const title = deriveProjectTitle(params.proj);
    const durationSec = Number(params.proj.beats.reduce((s, b) => s + b.duration, 0).toFixed(1));
    const localUpdated = saveLocalLibraryRecord({
      id: params.id,
      title,
      status: params.status,
      project: params.proj,
      durationSec,
      sceneCount: params.proj.beats.length,
      lastExportQuality: params.quality ?? '',
      lastExportExt: params.ext ?? '',
      hasLocalExport: Boolean(params.hasLocalExport),
      createdAt: now,
      updatedAt: now,
    });
    setLocalRecords(localUpdated);

    if (user) {
      setLibrarySyncing(true);
      setLibraryError(null);
      try {
        const saved = await saveUserProject(user, {
          id: params.id,
          title,
          status: params.status,
          project: params.proj,
          lastExportQuality: params.quality,
          lastExportExt: params.ext,
          hasLocalExport: params.hasLocalExport,
        });
        setCloudRecords((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
        setOpenSessions((prev) =>
          prev.map((s) =>
            s.id === params.id ? { ...s, status: params.status, savedInCloud: true, title } : s,
          ),
        );
        if (!params.quiet) {
          setGenerationStatus(`Saved "${title}" to your cloud library (${params.status}).`);
        }
      } catch (err) {
        const friendly = parseFriendlyFirestoreError(err);
        setLibraryError(friendly);
        if (!params.quiet) {
          setGenerationStatus(`Saved locally on device (cloud sync error: ${friendly})`);
        }
      } finally {
        setLibrarySyncing(false);
      }
    } else if (!params.quiet) {
      setGenerationStatus(`Saved "${title}" as ${params.status} on this device. Sign in to sync to cloud.`);
    }
  }

  useEffect(() => {
    const loaded = loadProjectReferences(activeProjectId);
    setReferenceAssets(loaded.assets);
    setReferenceDna(loaded.dna);
    setApplyReferenceDna(loaded.applyDna);
    setMotionErrors({});
    setRematchError(null);
    try {
      const savedBrief = localStorage.getItem(`devcast_story_brief_${activeProjectId}`);
      setStoryBrief(savedBrief ? (JSON.parse(savedBrief) as StoryBrief) : null);
    } catch {
      setStoryBrief(null);
    }
  }, [activeProjectId]);

  useEffect(() => {
    try {
      const key = `devcast_story_brief_${activeProjectId}`;
      if (storyBrief) {
        localStorage.setItem(key, JSON.stringify(storyBrief));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // Non-fatal
    }
  }, [activeProjectId, storyBrief]);

  function handleReferenceAssetsChange(next: ReferenceAsset[]) {
    setReferenceAssets(next);
    saveProjectReferenceAssets(activeProjectId, next);
  }

  function handleReferenceDnaChange(next: ReferenceStyleDNA | null) {
    setReferenceDna(next);
    saveProjectReferenceDna(activeProjectId, next, applyReferenceDna);
  }

  function handleApplyReferenceDnaChange(next: boolean) {
    setApplyReferenceDna(next);
    saveProjectReferenceDna(activeProjectId, referenceDna, next);
  }

  function handleSwitchSession(targetId: string) {
    if (targetId === activeProjectId) return;
    const synced = buildSyncedSessions(openSessions);
    const target = synced.find((s) => s.id === targetId);
    if (!target) return;
    setOpenSessions(synced);
    setActiveProjectId(target.id);
    setProject(target.project);
    setExportQuality(target.exportQuality);
    setExportFps(target.exportFps);
    setExportedThumbUrl(null);
    setManualPostNotice(null);
    setScriptError(null);
  }

  function handleCreateNewSession(initialProject?: StudioProject, jumpTo: StudioStep = 'idea') {
    const fresh = initialProject ?? createDefaultProject();
    const id = generateSafeProjectId();
    const now = Date.now();
    const session: OpenVideoSession = {
      id,
      title: deriveProjectTitle(fresh),
      status: 'draft',
      project: fresh,
      exportQuality,
      exportFps,
      createdAt: now,
      updatedAt: now,
      savedInCloud: false,
    };
    setOpenSessions((prev) => [...buildSyncedSessions(prev).slice(-5), session]);
    setActiveProjectId(id);
    setProject(fresh);
    setSelectedBeatIdx(0);
    setStoryBrief(null);
    setActiveLens(null);
    setReferenceAssets([]);
    setReferenceDna(null);
    setApplyReferenceDna(true);
    setMotionErrors({});
    setImageNotices({});
    setGenerationStatus(null);
    setScriptError(null);
    setUploadedScriptText('');
    setUploadedFileName(null);
    setExportedVideoUrl(null);
    setExportedVideoBlob(null);
    setExportedThumbUrl(null);
    setVoiceoverUrl(null);
    setManualPostNotice(null);
    goToStep(jumpTo);
  }

  function handleCloseSessionTab(sessionId: string) {
    if (openSessions.length <= 1) return;
    const synced = buildSyncedSessions(openSessions);
    const remaining = synced.filter((s) => s.id !== sessionId);
    setOpenSessions(remaining);
    if (activeProjectId === sessionId) {
      const next = remaining[remaining.length - 1];
      setActiveProjectId(next.id);
      setProject(next.project);
      setExportQuality(next.exportQuality);
      setExportFps(next.exportFps);
    }
  }

  function handleOpenLibraryRecord(record: SavedVideoRecord) {
    const existingTab = openSessions.find((s) => s.id === record.id);
    if (existingTab) {
      handleSwitchSession(existingTab.id);
      goToStep('scenes');
      return;
    }
    const newTab: OpenVideoSession = {
      id: record.id,
      title: record.title,
      status: record.status,
      project: record.project,
      exportQuality: record.lastExportQuality || '1080p',
      exportFps: 30,
      lastExportExt: record.lastExportExt,
      lastExportQuality: record.lastExportQuality,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      savedInCloud: record.source === 'cloud',
    };
    setOpenSessions((prev) => [...buildSyncedSessions(prev).slice(-5), newTab]);
    setActiveProjectId(record.id);
    setProject(record.project);
    if (record.lastExportQuality) setExportQuality(record.lastExportQuality);
    setManualPostNotice(null);
    goToStep('scenes');
  }

  function handleDuplicateLibraryRecord(record: SavedVideoRecord) {
    const cloned: StudioProject = {
      ...record.project,
      metadata: {
        ...record.project.metadata,
        title: `${record.title} (Copy)`.slice(0, 120),
      },
      beats: record.project.beats.map((b, i) => ({ ...b, id: `beat-${Date.now()}-${i}` })),
    };
    handleCreateNewSession(cloned, 'scenes');
  }

  async function handleDeleteLibraryRecord(record: SavedVideoRecord) {
    setLocalRecords(deleteLocalLibraryRecord(record.id));
    await deleteProjectMedia(record.id);
    if (user && record.source === 'cloud') {
      setLibrarySyncing(true);
      try {
        await deleteUserProject(user.uid, record.id);
        setCloudRecords((prev) => prev.filter((r) => r.id !== record.id));
      } catch (err) {
        setLibraryError(parseFriendlyFirestoreError(err));
      } finally {
        setLibrarySyncing(false);
      }
    }
    if (openSessions.length > 1 && openSessions.some((s) => s.id === record.id)) {
      handleCloseSessionTab(record.id);
    }
  }

  async function handleGenerateProject() {
    if (!project.rawInput.trim()) {
      setScriptError('Enter a topic, story, commit diff, or code snippet first.');
      return;
    }

    setGeneratingScript(true);
    setGenerationStatus(`Stage 1/2 · Story Director matching narrative & pictures for ${targetDurationSec}s arc...`);
    setScriptError(null);
    try {
      const groqKey = localStorage.getItem('dc_groq') || '';
      const pollinationsKey = localStorage.getItem('dc_pollinations') || '';
      const detectedQuestion = detectQuestionTopic(project.rawInput);
      const activeRefDna = applyReferenceDna ? referenceDna : null;
      const generated = await generateProjectFromPrompt(
        project.rawInput,
        project.angle,
        '',
        groqKey,
        pollinationsKey,
        {
          targetDurationSec,
          outroStyle,
          customOutro,
          styleMode: directorStyleMode,
          exactQuestion: detectedQuestion.isQuestion ? detectedQuestion.exactQuestion : undefined,
          referenceDna: activeRefDna,
        },
      );

      const nextBeats = generated.beats && generated.beats.length > 0 ? generated.beats : project.beats;
      if (generated.storyBrief) setStoryBrief(generated.storyBrief);
      if (generated.activeLens) setActiveLens(generated.activeLens);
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
      setSelectedBeatIdx(0);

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

      let voiceReady = false;
      if (autoGenVoice) {
        setGenerationStatus('Synthesizing full AI voiceover & syncing scene timings...');
        const voiceResult = await generateGeminiVoiceover(
          scriptText,
          audioRec.recommendedVoice ?? 'Kore',
          audioRec.voicePersona,
        );
        if (voiceResult) {
          handleVoiceoverChange(voiceResult.url, voiceResult.blob);
          setUseBrowserSpeech(false);
          voiceReady = true;
          const aligned = await alignBeatsToAudio(nextBeats, voiceResult.blob);
          if (aligned.duration) {
            const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
            setProject((prev) => ({
              ...prev,
              beats: aligned.beats.length === prev.beats.length
                ? prev.beats.map((b, idx) => ({
                    ...b,
                    duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                  }))
                : syncBeatsToAudioDuration(prev.beats, aligned.duration!),
            }));
          }
        }
      }

      setGenerationStatus(
        `Ready — generated ${nextBeats.length} scenes with outro` +
          `${maxAuto > 0 ? `, ${maxAuto} bespoke visual${maxAuto === 1 ? '' : 's'}` : ''}` +
          `${voiceReady ? ', synced AI voiceover' : ''}, sound plan & titles.`,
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
    setGenerationStatus('Stage 1/2 · Story Director analyzing script & matching resonant visuals...');
    setScriptError(null);
    try {
      const groqKey = localStorage.getItem('dc_groq') || '';
      const pollinationsKey = localStorage.getItem('dc_pollinations') || '';
      const detectedQuestion = detectQuestionTopic(cleaned);
      const activeRefDna = applyReferenceDna ? referenceDna : null;
      const generated = await generateProjectFromScript(cleaned, project.angle, pollinationsKey, {
        appendOutro: appendOutroToScript,
        outroStyle,
        customOutro,
        styleMode: directorStyleMode,
        exactQuestion: detectedQuestion.isQuestion ? detectedQuestion.exactQuestion : undefined,
        referenceDna: activeRefDna,
      });

      const nextBeats = generated.beats && generated.beats.length > 0 ? generated.beats : project.beats;
      if (generated.storyBrief) setStoryBrief(generated.storyBrief);
      if (generated.activeLens) setActiveLens(generated.activeLens);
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
          const aligned = await alignBeatsToAudio(nextBeats, voiceResult.blob);
          if (aligned.duration) {
            const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
            setProject((prev) => ({
              ...prev,
              beats: aligned.beats.length === prev.beats.length
                ? prev.beats.map((b, idx) => ({
                    ...b,
                    duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                  }))
                : syncBeatsToAudioDuration(prev.beats, aligned.duration!),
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

  function handleApplyHook(hookText: string, openScenes = true) {
    const firstBeatId = project.beats[0]?.id;
    const highlight = extractHighlightWord(hookText);
    setProject((prev) => {
      const updated = prev.beats.map((b, idx) =>
        idx === 0
          ? {
              ...b,
              narration: hookText,
              isColdOpen: true,
              highlightWord: highlight,
              motionHeadline: b.motionHeadline || 'BEFORE YOU SCROLL',
            }
          : b,
      );
      return { ...prev, beats: updated };
    });
    if (firstBeatId) {
      focusBeatInPreview(firstBeatId);
    }
    if (openScenes) {
      goToStep('scenes');
    }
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

  async function handleRematchStoryVisuals() {
    if (project.beats.length === 0 || rematchingStory) return;
    setRematchingStory(true);
    setRematchError(null);
    setGenerationStatus('Story Director re-reading scenes & matching cohesive visuals...');
    try {
      const detectedQuestion = detectQuestionTopic(project.rawInput);
      const sourceText =
        project.rawInput.trim() || project.beats.map((b) => b.narration).join(' ');
      const result = await rematchStoryVisuals({
        sourceText,
        beats: project.beats,
        angle: project.angle,
        exactQuestion: detectedQuestion.isQuestion ? detectedQuestion.exactQuestion : undefined,
        referenceDna: applyReferenceDna ? referenceDna : null,
      });

      setStoryBrief(result.storyBrief);
      const updatedPrompts: Array<{ id: string; prompt: string; style: ImageStyle; idx: number }> = [];

      setProject((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) => {
          const bp =
            result.beatBlueprints.find((item) => item.beatIndex === idx) ??
            result.beatBlueprints[idx];
          if (!bp) return b;
          const nextType: VisualType =
            bp.recommendedVisualType === 'ai' ||
            bp.recommendedVisualType === 'motion' ||
            bp.recommendedVisualType === 'code'
              ? bp.recommendedVisualType
              : b.visualType;
          const nextStyle = (bp.imageStyle as ImageStyle | undefined) || b.imageStyle || 'cinematic';
          const nextPrompt = nextType === 'ai' && bp.imagePrompt ? bp.imagePrompt : b.prompt;
          if (nextType === 'ai' && nextPrompt) {
            updatedPrompts.push({ id: b.id, prompt: nextPrompt, style: nextStyle, idx });
          }
          return {
            ...b,
            visualType: nextType,
            storyRole: bp.storyRole || b.storyRole,
            shotFraming: bp.shotFraming || b.shotFraming,
            resonanceNote: bp.resonanceNote || b.resonanceNote,
            cameraMotion: bp.cameraMotion || b.cameraMotion,
            visualReason: bp.whyThisVisual || b.visualReason,
            visualKeywords: bp.visualKeywords || b.visualKeywords,
            prompt: nextPrompt,
            imageStyle: nextStyle,
            ...(nextType === 'motion' && !b.motionPreset ? { motionPreset: 'kinetic-title' as MotionPreset } : {}),
          };
        }),
      }));

      if (autoGenImages && updatedPrompts.length > 0) {
        for (let i = 0; i < Math.min(updatedPrompts.length, 6); i += 1) {
          const item = updatedPrompts[i];
          setGenerationStatus(`Refreshing resonant image ${i + 1}/${Math.min(updatedPrompts.length, 6)}...`);
          const res = await generateSceneImage({
            prompt: item.prompt,
            style: item.style,
            engine: imageEngine,
            seed: Math.floor(Math.random() * 90000) + item.idx * 31,
          });
          setProject((prev) => ({
            ...prev,
            beats: prev.beats.map((b) => (b.id === item.id ? { ...b, imageUrl: res.imageUrl } : b)),
          }));
        }
      }
      setGenerationStatus('Story Director finished matching visuals to every spoken line.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Visual matchmaking failed.';
      setRematchError(msg);
      setGenerationStatus(null);
    } finally {
      setRematchingStory(false);
    }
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
    const newBeat: Beat = {
      id: newId,
      duration: 4,
      narration: '',
      visualType,
      prompt: '',
      imageStyle: 'freeform',
      codeSnippet: '',
      sfx: visualType === 'motion' ? 'subdrop' : 'whoosh',
      transition: visualType === 'motion' ? 'slide-up' : 'crossfade',
      imageUrl: undefined,
      motionPreset: visualType === 'motion' ? 'kinetic-title' : undefined,
      motionHeadline: visualType === 'motion' ? '' : undefined,
      motionMetric: visualType === 'motion' ? '' : undefined,
      motionAccent: visualType === 'motion' ? 'indigo' : undefined,
      motionPoints: visualType === 'motion' ? [] : undefined,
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
    handleCreateNewSession(createDefaultProject(), 'idea');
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
      void (async () => {
        await saveProjectVideoBlob(activeProjectId, converted.blob, 'mp4', exportedQuality);
        await persistProjectToLibrary({
          id: activeProjectId,
          status: 'completed',
          proj: project,
          ext: 'mp4',
          quality: exportedQuality,
          hasLocalExport: true,
          quiet: true,
        });
      })();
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
  const safeSelectedBeatIdx = Math.max(0, Math.min(selectedBeatIdx, Math.max(0, project.beats.length - 1)));

  const enterStudio = (targetStep?: StudioStep, startFresh = false) => {
    try {
      localStorage.setItem('devcast_skip_landing', '1');
    } catch {
      // Ignore storage restrictions
    }
    if (startFresh) {
      handleCreateNewSession();
    }
    if (targetStep) {
      goToStep(targetStep);
    }
    setShowLanding(false);
  };

  const selectBeatByIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(idx, Math.max(0, project.beats.length - 1)));
    setSelectedBeatIdx(clamped);
    const beat = project.beats[clamped];
    if (beat) {
      focusBeatInPreview(beat.id);
    }
  };

  const cleanedScriptPreview = stripSubtitleTimestamps(uploadedScriptText);
  const scriptWordCount = cleanedScriptPreview
    ? cleanedScriptPreview.split(/\s+/).filter(Boolean).length
    : 0;
  const estScriptSec = scriptWordCount > 0 ? Math.max(3, Math.round(scriptWordCount / 2.6)) : 0;

  const updateCreatorWatermark = (value: string) => {
    const trimmed = value.slice(0, 28);
    setWatermark(trimmed);
    try {
      localStorage.setItem('devcast_creator_watermark', trimmed);
    } catch {
      // Ignore storage quota issues
    }
  };

  const handleSaveDraftClick = () => {
    if (!user) {
      setShowSaveAuthModal(true);
      return;
    }
    void persistProjectToLibrary({ id: activeProjectId, status: 'draft', proj: project });
  };

  if (showLanding) {
    return (
      <LandingPage
        savedCount={user ? cloudRecords.length : localRecords.length}
        isSignedIn={Boolean(user)}
        userEmail={user?.email}
        watermark={watermark}
        onUpdateWatermark={updateCreatorWatermark}
        onSignIn={async () => {
          await handleGoogleSignIn();
          enterStudio();
        }}
        onOpenStudio={() => enterStudio()}
        onOpenLibrary={() => enterStudio('library')}
        onTryAsGuest={() => enterStudio('idea')}
      />
    );
  }

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-[#0a0e14] text-[#f1f5f9] flex flex-col overflow-x-clip">
      <OfflineIndicator />
      {/* Unified Single-Row Top Bar: Wordmark + Open Draft Tabs + Save / Export */}
      <header className="border-b border-[#232c3b] bg-[#0a0e14] sticky top-0 z-30 shrink-0">
        <div className="w-full px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
          {/* Left: Brand (returns to Landing Showcase) + Inline Open Video Tabs */}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setShowLanding(true)}
              title="Back to showcase home"
              className="font-display text-base font-bold tracking-tight text-[#f1f5f9] hover:text-[#3b82f6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              DevCast
            </button>

            <span className="hidden md:block h-5 w-px bg-[#232c3b] shrink-0" aria-hidden="true" />

            <div className="hidden md:flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {openSessions.map((session) => {
                const isActive = session.id === activeProjectId;
                return (
                  <div
                    key={session.id}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs shrink-0 max-w-[180px] transition-colors ${
                      isActive
                        ? 'border-[#3b82f6]/70 bg-[#3b82f6]/15 text-[#eff6ff]'
                        : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#f1f5f9]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSwitchSession(session.id)}
                      className="truncate max-w-[125px] cursor-pointer text-left font-medium"
                    >
                      {(isActive ? activeProjectTitle : session.title) || 'Untitled'}
                    </button>
                    {openSessions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleCloseSessionTab(session.id)}
                        aria-label={`Close ${isActive ? activeProjectTitle : session.title}`}
                        className="text-[#64748b] hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => handleCreateNewSession()}
                title="Open another video draft in parallel"
                className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#313d50] px-2 py-1 text-xs text-[#94a3b8] hover:border-[#3b82f6] hover:text-[#f1f5f9] cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Right: Quiet Save + Primary Export MP4 + New */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleSaveDraftClick}
              disabled={librarySyncing}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-[#232c3b] bg-[#11161f] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:border-[#313d50] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {user ? <Cloud className="w-3.5 h-3.5 text-[#1fb074]" /> : <Save className="w-3.5 h-3.5 text-[#94a3b8]" />}
              <span>{librarySyncing ? 'Saving...' : 'Save Draft'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAutoExportTrigger((n) => n + 1);
                if (window.innerWidth < 768) {
                  setMobilePreview(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#3b82f6] hover:bg-[#60a5fa] px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export MP4</span>
              <span className="sm:hidden">Export</span>
            </button>
            <button
              type="button"
              onClick={handleResetProject}
              title="Start a fresh video"
              aria-label="Start a fresh video"
              className="hidden sm:inline-flex items-center justify-center rounded-md border border-[#232c3b] bg-[#11161f] p-1.5 text-[#94a3b8] hover:text-white hover:border-[#313d50] transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Pro 3-Column Studio Body: Slim Left Rail | Focused Center Inspector | Pinned 9:16 Stage */}
      <div className="flex-1 min-h-0 flex md:overflow-hidden">
        {/* Left Slim Navigation Rail (md+) */}
        <aside
          aria-label="Studio workspace navigation"
          className="hidden md:flex flex-col justify-between w-[72px] shrink-0 border-r border-[#232c3b] bg-[#11161f] py-3 px-1.5"
        >
          <div className="flex flex-col gap-1">
            {([
              { id: 'idea', label: 'Idea', icon: Lightbulb },
              { id: 'scenes', label: 'Scenes', icon: Layers },
              { id: 'sound', label: 'Sound', icon: Music2 },
              { id: 'publish', label: 'Post', icon: Share2 },
              { id: 'schedule', label: 'Plan', icon: Calendar },
            ] as const).map((tab) => {
              const Icon = tab.icon;
              const active = step === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => goToStep(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3b82f6]/15 text-[#dbeafe]'
                      : 'text-[#8492a6] hover:text-[#f1f5f9] hover:bg-[#171e2a]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#3b82f6]' : ''}`} />
                  <span className="text-[11px] font-medium leading-none">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-1 pt-2 border-t border-[#232c3b]">
            <button
              type="button"
              onClick={() => goToStep('library')}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-lg transition-colors cursor-pointer ${
                step === 'library'
                  ? 'bg-[#3b82f6]/15 text-[#dbeafe]'
                  : 'text-[#8492a6] hover:text-[#f1f5f9] hover:bg-[#171e2a]'
              }`}
            >
              <FolderOpen className={`w-4 h-4 ${step === 'library' ? 'text-[#3b82f6]' : ''}`} />
              <span className="text-[11px] font-medium leading-none">Library</span>
            </button>
          </div>
        </aside>

        {/* Center Workspace + Right Pinned 9:16 Stage */}
        <main className="flex-1 min-w-0 min-h-0 px-4 sm:px-6 pt-4 sm:pt-5 pb-[calc(5rem+env(safe-area-inset-bottom))] md:py-0 grid grid-cols-1 md:grid-cols-12 md:grid-rows-[minmax(0,1fr)] gap-5 lg:gap-6 md:overflow-hidden">
          <div
            ref={editorPaneRef}
            className={`md:col-span-7 lg:col-span-8 md:h-full md:min-h-0 md:overflow-y-auto md:overscroll-contain md:py-5 md:pr-2 md:pb-8 space-y-5 min-w-0 ${mobilePreview ? 'hidden md:block' : 'block'}`}
          >
          {/* Mobile-only Open Draft Tabs + Quick Post/Plan Links (keeps mobile nav cleanly at 5 slots) */}
          <div className="flex md:hidden items-center justify-between gap-2 overflow-x-auto no-scrollbar pb-1">
            <div className="flex items-center gap-1.5 shrink-0">
              {openSessions.map((session) => {
                const isActive = session.id === activeProjectId;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => handleSwitchSession(session.id)}
                    className={`rounded-md border px-2 py-1 text-xs font-medium truncate max-w-[120px] cursor-pointer ${
                      isActive
                        ? 'border-[#3b82f6]/70 bg-[#3b82f6]/15 text-[#eff6ff]'
                        : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8]'
                    }`}
                  >
                    {(isActive ? activeProjectTitle : session.title) || 'Untitled'}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleCreateNewSession()}
                aria-label="New draft tab"
                className="rounded-md border border-dashed border-[#313d50] px-2 py-1 text-xs text-[#94a3b8] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => goToStep('publish')}
                className={`text-xs font-medium cursor-pointer ${step === 'publish' ? 'text-[#3b82f6]' : 'text-[#94a3b8]'}`}
              >
                Post
              </button>
              <button
                type="button"
                onClick={() => goToStep('schedule')}
                className={`text-xs font-medium cursor-pointer ${step === 'schedule' ? 'text-[#3b82f6]' : 'text-[#94a3b8]'}`}
              >
                Plan
              </button>
            </div>
          </div>

          {/* Unboxed Studio Context Strip */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pb-3 sm:pb-4 border-b border-[#232c3b]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#94a3b8] font-mono">
              <span>{project.beats.length} scenes</span>
              <span aria-hidden="true">·</span>
              <span>{Number(totalSec.toFixed(1))}s total</span>
              <span aria-hidden="true">·</span>
              <span>9:16 vertical</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <button
                type="button"
                onClick={() => goToStep('library')}
                className="hidden sm:inline text-[#93c5fd] hover:text-[#dbeafe] cursor-pointer"
              >
                {user ? 'Cloud Library' : 'Device Drafts'}
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveDraftClick}
                disabled={librarySyncing}
                className="sm:hidden inline-flex items-center gap-1 rounded border border-[#3b82f6]/45 bg-[#3b82f6]/15 px-2 py-0.5 text-[11px] font-medium text-[#dbeafe] cursor-pointer"
              >
                <Save className="w-3 h-3" /> Save
              </button>
              <div className="text-xs text-[#94a3b8]">
                Angle: <span className="text-[#e2e8f0] font-medium capitalize">{project.angle}</span>
              </div>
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
              <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-6 space-y-4 sm:space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold text-white">
                      {ideaMode === 'topic' ? 'Idea & Hook Lab' : 'Script → Video Automation'}
                    </h1>
                    <p className="text-sm text-[#94a3b8] mt-1">
                      {ideaMode === 'topic'
                        ? 'Paste raw code, a git commit note, or a topic to generate hooks and timed scenes.'
                        : 'Paste or upload your own script (.txt, .md, .srt, .vtt) and automatically build scenes, visuals, voiceover, and export.'}
                    </p>
                  </div>
                </div>

                {/* Mode Switcher: Topic vs Uploaded/Pasted Script */}
                <div className="grid grid-cols-2 rounded-lg border border-[#232c3b] bg-[#0a0e14] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIdeaMode('topic');
                      setScriptError(null);
                    }}
                    className={`min-h-[42px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      ideaMode === 'topic'
                        ? 'bg-[#3b82f6] text-white'
                        : 'text-[#94a3b8] hover:text-[#e2e8f0]'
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
                        ? 'bg-[#3b82f6] text-white'
                        : 'text-[#94a3b8] hover:text-[#e2e8f0]'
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
                            ? 'border-[#3b82f6] bg-[#3b82f6]/10'
                            : 'border-[#232c3b] bg-[#0a0e14]/70 hover:border-[#313d50]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#f1f5f9]">{item.title}</div>
                        <div className="text-xs text-[#94a3b8] mt-0.5">{item.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {ideaMode === 'topic' ? (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="raw-input" className="block text-xs font-medium text-[#cbd5e1] mb-2">
                        Source Input (Code, Commit Log, or Topic)
                      </label>
                      <textarea
                        id="raw-input"
                        rows={5}
                        value={project.rawInput}
                        onChange={(e) =>
                          setProject((prev) => ({ ...prev, rawInput: e.target.value }))
                        }
                        placeholder="Ask a question (e.g. Why are agents better than bots?), paste a story, or share a technical idea..."
                        className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 sm:p-3.5 text-base sm:text-sm text-[#f1f5f9] font-mono placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                      />
                      {(() => {
                        const q = detectQuestionTopic(project.rawInput);
                        if (!q.isQuestion) return null;
                        return (
                          <p className="mt-1.5 text-[11px] text-[#60a5fa]">
                            Question detected — video will open verbatim with: &ldquo;{q.exactQuestion}&rdquo;
                          </p>
                        );
                      })()}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 p-3">
                      <div className="space-y-2">
                        <span className="block text-[11px] font-medium uppercase tracking-wider text-[#94a3b8]">
                          Video Length
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {TARGET_DURATION_OPTIONS.map((opt) => {
                            const active = targetDurationSec === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setTargetDurationSec(opt.id)}
                                className={`rounded-md border px-2 py-2 text-center transition-colors cursor-pointer ${
                                  active
                                    ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-white'
                                    : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#e2e8f0] hover:border-[#313d50]'
                                }`}
                              >
                                <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                                <div className="text-[10px] text-[#64748b] mt-0.5 leading-tight">{opt.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-[11px] font-medium uppercase tracking-wider text-[#94a3b8]">
                          Signature Outro
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {OUTRO_STYLE_OPTIONS.map((opt) => {
                            const active = outroStyle === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setOutroStyle(opt.id)}
                                className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer truncate ${
                                  active
                                    ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-white'
                                    : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#e2e8f0] hover:border-[#313d50]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {outroStyle === 'custom' ? (
                        <div className="md:col-span-2 pt-1">
                          <label htmlFor="custom-outro-topic" className="block text-[11px] font-medium text-[#cbd5e1] mb-1">
                            Custom Closing Line
                          </label>
                          <input
                            id="custom-outro-topic"
                            type="text"
                            value={customOutro}
                            onChange={(e) => setCustomOutro(e.target.value)}
                            placeholder="e.g., What would you build next? Tell me below and follow for Part 2."
                            className="w-full rounded-md border border-[#232c3b] bg-[#11161f] px-3 py-2 text-xs text-[#f1f5f9] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                          />
                        </div>
                      ) : (
                        <div className="md:col-span-2 text-[11px] text-[#64748b] pt-0.5">
                          Closing beat: <span className="text-[#94a3b8]">&ldquo;{OUTRO_STYLE_OPTIONS.find((o) => o.id === outroStyle)?.sample}&rdquo;</span>
                        </div>
                      )}

                      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1e2633] pt-2.5">
                        <span className="text-[11px] font-medium text-[#cbd5e1]">
                          Storytelling Lens
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {([
                            { id: 'auto', label: 'Auto-Rotate' },
                            { id: 'editorial', label: 'Narrative' },
                            { id: 'kinetic-dev', label: 'Analytical' },
                            { id: 'hybrid', label: 'Balanced' },
                          ] as const).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setDirectorStyleMode(mode.id)}
                              className={`min-h-[30px] rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                directorStyleMode === mode.id
                                  ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-white'
                                  : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#e2e8f0] hover:border-[#313d50]'
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>
                        <span className="w-full text-[11px] text-[#64748b]">
                          {directorStyleMode === 'auto'
                            ? 'Rotates across 6 narrative structures (Myth vs Reality, Reverse Reveal, Hidden Mechanism, Turning Point, Proof Breakdown, Sharp Thesis) so every generation tells a fresh story.'
                            : directorStyleMode === 'editorial'
                              ? 'Focuses on human tension, reverse reveals, and investigative proof breakdowns.'
                              : directorStyleMode === 'kinetic-dev'
                                ? 'Focuses on how systems work, sharp thesis arguments, and clear structural contrasts.'
                                : 'Balances emotional storytelling with crisp analytical contrast.'}
                        </span>
                      </div>

                      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1e2633] pt-2.5">
                        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoGenVoice}
                            onChange={(e) => setAutoGenVoice(e.target.checked)}
                            className="w-4 h-4 accent-[#3b82f6]"
                          />
                          Auto-generate &amp; sync full AI voiceover (prevents early cutoffs)
                        </label>
                        <span className="text-[10px] font-mono text-[#64748b]">
                          Ends cleanly with full sentence + CTA
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="script-upload-text" className="text-xs font-medium text-[#cbd5e1]">
                        Paste or Upload Your Full Script
                      </label>
                      <label className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] cursor-pointer whitespace-nowrap">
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
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/10 px-3 py-2 text-xs text-[#93c5fd]">
                        <span className="truncate">Loaded file: {uploadedFileName}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadedFileName(null);
                            setUploadedScriptText('');
                          }}
                          className="text-[#94a3b8] hover:text-white cursor-pointer shrink-0"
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
                      placeholder="Paste your voiceover script or .srt/.vtt subtitles here. We keep your exact wording, split it into up to 16 timed scenes, pick matching visuals & sound, and close cleanly with an outro..."
                      className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 sm:p-3.5 text-base sm:text-sm text-[#f1f5f9] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#94a3b8]">
                      <span>{scriptWordCount} words · ~{estScriptSec}s spoken duration</span>
                      <span>Supports .txt, .md, .srt, .vtt</span>
                    </div>

                    <div className="space-y-3 rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 p-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none min-h-[30px]">
                          <input
                            type="checkbox"
                            checked={autoGenImages}
                            onChange={(e) => setAutoGenImages(e.target.checked)}
                            className="w-4 h-4 accent-[#3b82f6]"
                          />
                          Auto-generate visuals
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none min-h-[30px]">
                          <input
                            type="checkbox"
                            checked={autoGenVoice}
                            onChange={(e) => setAutoGenVoice(e.target.checked)}
                            className="w-4 h-4 accent-[#3b82f6]"
                          />
                          Auto-generate AI voice
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none min-h-[30px]">
                          <input
                            type="checkbox"
                            checked={appendOutroToScript}
                            onChange={(e) => setAppendOutroToScript(e.target.checked)}
                            className="w-4 h-4 accent-[#3b82f6]"
                          />
                          Add unique outro if missing
                        </label>
                        <label className="flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none min-h-[30px]">
                          <input
                            type="checkbox"
                            checked={autoExportAfterBuild}
                            onChange={(e) => setAutoExportAfterBuild(e.target.checked)}
                            className="w-4 h-4 accent-[#3b82f6]"
                          />
                          Auto-export {exportQuality.toUpperCase()} video
                        </label>
                      </div>

                      {appendOutroToScript && (
                        <div className="space-y-2 border-t border-[#1e2633] pt-2.5">
                          <span className="block text-[11px] font-medium uppercase tracking-wider text-[#94a3b8]">
                            Outro Style
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {OUTRO_STYLE_OPTIONS.map((opt) => {
                              const active = outroStyle === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setOutroStyle(opt.id)}
                                  className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer truncate ${
                                    active
                                      ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-white'
                                      : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#e2e8f0] hover:border-[#313d50]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          {outroStyle === 'custom' && (
                            <input
                              type="text"
                              value={customOutro}
                              onChange={(e) => setCustomOutro(e.target.value)}
                              placeholder="Write your custom closing line..."
                              className="w-full rounded-md border border-[#232c3b] bg-[#11161f] px-3 py-2 text-xs text-[#f1f5f9] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {scriptError && <p className="text-xs text-rose-400">{scriptError}</p>}
                {generationStatus && !scriptError && (
                  <p className="text-xs text-[#60a5fa]">{generationStatus}</p>
                )}

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3">
                  {ideaMode === 'topic' ? (
                    <button
                      type="button"
                      onClick={() => void handleGenerateProject()}
                      disabled={generatingScript}
                      className="min-h-[46px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center leading-snug cursor-pointer disabled:opacity-50"
                    >
                      {generatingScript ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {generatingScript
                          ? `Directing ${targetDurationSec}s Video...`
                          : `Generate ${targetDurationSec}s Story, Visuals & Sound`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAutomateScriptToVideo()}
                      disabled={generatingScript}
                      className="min-h-[46px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center leading-snug cursor-pointer disabled:opacity-50"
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
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#cbd5e1] hover:text-white cursor-pointer"
                  >
                    Open Storyboard
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </section>

              <ReferenceStudio
                projectId={activeProjectId}
                assets={referenceAssets}
                dna={referenceDna}
                applyDna={applyReferenceDna}
                onAssetsChange={handleReferenceAssetsChange}
                onDnaChange={handleReferenceDnaChange}
                onApplyDnaChange={handleApplyReferenceDnaChange}
              />

              {/* Story Read — confirms the dedicated Story & Visual Director understood the idea */}
              {storyBrief && (
                <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#e2e8f0]">Story Read &amp; Visual World</span>
                    <span className="text-[#93c5fd] font-medium font-mono text-[11px]">
                      {activeLens ? `Lens: ${activeLens}` : ''}
                      {activeLens && storyBrief.directorModel ? ' · ' : ''}
                      {storyBrief.directorModel ? `Director: ${storyBrief.directorModel}` : ''}
                    </span>
                  </div>
                  {storyBrief.thesis && (
                    <p className="text-sm text-[#f1f5f9] leading-snug">{storyBrief.thesis}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#94a3b8]">
                    {storyBrief.tension && (
                      <p><span className="text-[#cbd5e1] font-medium">Tension:</span> {storyBrief.tension}</p>
                    )}
                    {storyBrief.takeaway && (
                      <p><span className="text-[#cbd5e1] font-medium">Takeaway:</span> {storyBrief.takeaway}</p>
                    )}
                    {storyBrief.emotionalArc && (
                      <p className="sm:col-span-2"><span className="text-[#cbd5e1] font-medium">Arc:</span> {storyBrief.emotionalArc}</p>
                    )}
                  </div>
                  {storyBrief.visualWorld && (
                    <div className="border-t border-[#232c3b] pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#94a3b8]">
                      {storyBrief.visualWorld.colorMood && (
                        <p><span className="text-[#cbd5e1] font-medium">Color mood:</span> {storyBrief.visualWorld.colorMood}</p>
                      )}
                      {storyBrief.visualWorld.lighting && (
                        <p><span className="text-[#cbd5e1] font-medium">Lighting:</span> {storyBrief.visualWorld.lighting}</p>
                      )}
                      {storyBrief.visualWorld.recurringMotif && (
                        <p><span className="text-[#cbd5e1] font-medium">Recurring motif:</span> {storyBrief.visualWorld.recurringMotif}</p>
                      )}
                      {storyBrief.visualWorld.cameraLanguage && (
                        <p><span className="text-[#cbd5e1] font-medium">Camera:</span> {storyBrief.visualWorld.cameraLanguage}</p>
                      )}
                      {storyBrief.visualWorld.styleDirective && (
                        <p className="sm:col-span-2"><span className="text-[#cbd5e1] font-medium">Film direction:</span> {storyBrief.visualWorld.styleDirective}</p>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Scored Opening Hook Switcher */}
              {project.hooks.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#e2e8f0]">
                    Opening Hooks (First 3 Seconds)
                  </h2>
                  <span className="text-xs text-[#64748b]">
                    Click any hook to swap Scene 1 live
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  {project.hooks.map((hook, idx) => {
                    const isActive =
                      project.beats[0]?.narration.trim() === hook.text.trim();
                    const formulaLabel = hook.formula || hook.tag;
                    return (
                      <div
                        key={`${hook.tag}-${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleApplyHook(hook.text, false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleApplyHook(hook.text, false);
                          }
                        }}
                        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#3b82f6] bg-[#171e2a]'
                            : 'border-[#232c3b] bg-[#11161f] hover:border-[#313d50]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            {typeof hook.score === 'number' && (
                              <span
                                className={`font-mono font-semibold ${
                                  isActive ? 'text-[#60a5fa]' : 'text-[#e2e8f0]'
                                }`}
                              >
                                {hook.score}
                              </span>
                            )}
                            {typeof hook.score === 'number' && (
                              <span className="text-[#475569]">·</span>
                            )}
                            <span className="font-medium text-[#3b82f6]">
                              {formulaLabel}
                            </span>
                            {isActive && (
                              <>
                                <span className="text-[#475569]">·</span>
                                <span className="text-[#93c5fd] font-medium">
                                  Active in Scene 1
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-medium text-[#f1f5f9]">
                            &ldquo;{hook.text}&rdquo;
                          </p>
                          {(hook.reason || hook.openLoop) && (
                            <p className="text-xs text-[#94a3b8]">
                              {hook.reason}
                              {hook.reason && hook.openLoop ? ' · ' : ''}
                              {hook.openLoop ? `Loop: ${hook.openLoop}` : ''}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleApplyHook(hook.text, true);
                          }}
                          className={`w-full sm:w-auto min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive
                              ? 'border-[#3b82f6] bg-[#3b82f6] text-white hover:bg-[#2563eb]'
                              : 'border-[#313d50] bg-[#171e2a] text-[#e2e8f0] hover:bg-[#1e2736]'
                          }`}
                        >
                          {isActive ? 'Edit Scene 1' : 'Use in Scene 1'}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
              )}
            </div>
          )}

          {/* Step 2: Beat-by-Beat Storyboard */}
          {step === 'scenes' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg sm:text-xl font-bold text-white">Beat-by-Beat Storyboard</h1>
                  <p className="text-sm text-[#94a3b8] mt-0.5">
                    Edit spoken narration, visual slide type, code snippets, and transition SFX per scene.
                  </p>
                </div>
                <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleAddBeat('ai')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#f1f5f9] hover:bg-[#1e2736] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Image</span>
                    <span className="hidden sm:inline">AI Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('motion')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/15 px-2.5 sm:px-3 py-2 text-xs font-medium text-[#dbeafe] hover:bg-[#60a5fa]/25 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Motion</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('code')}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#f1f5f9] hover:bg-[#1e2736] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Code</span>
                    <span className="hidden sm:inline">Code Card</span>
                  </button>
                </div>
              </div>

              {project.beats.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#313d50] bg-[#11161f]/70 p-6 sm:p-8 text-center space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-[#f1f5f9]">No scenes yet</h2>
                    <p className="text-xs text-[#94a3b8] max-w-md mx-auto">
                      Enter your topic or script in Idea &amp; Hook to generate scenes automatically, or add a blank scene manually using the buttons above.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep('idea')}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors cursor-pointer"
                  >
                    Go to Idea &amp; Hook
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
              <>
              {/* Consistent Transition & SFX Preset Bar */}
              <div className="rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#94a3b8]">
                  Apply consistent transitions &amp; SFX across all scenes:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={rematchingStory}
                    onClick={() => void handleRematchStoryVisuals()}
                    className="min-h-[34px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-md border border-[#3b82f6]/50 bg-[#3b82f6]/15 hover:bg-[#3b82f6]/25 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold text-[#dbeafe] cursor-pointer transition-colors"
                  >
                    {rematchingStory ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    {rematchingStory ? 'Matching Visuals...' : 'Re-match Visuals'}
                  </button>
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
                      className="min-h-[34px] sm:min-h-0 rounded-md border border-[#313d50] bg-[#171e2a] px-2.5 py-1 text-[11px] font-medium text-[#e2e8f0] hover:border-[#3b82f6] hover:text-white cursor-pointer transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              {rematchError && (
                <p className="text-xs text-rose-400">{rematchError}</p>
              )}

              {/* Focused Single-Scene Switcher (prev/next + compact mobile strip) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                  {project.beats.map((b, i) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => selectBeatByIndex(i)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-mono whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        i === safeSelectedBeatIdx
                          ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#eff6ff]'
                          : 'border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      S{i + 1} · {b.duration}s
                    </button>
                  ))}
                </div>
                <div className="hidden sm:flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={safeSelectedBeatIdx <= 0}
                    onClick={() => selectBeatByIndex(safeSelectedBeatIdx - 1)}
                    aria-label="Previous scene"
                    className="p-1.5 rounded-md border border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeSelectedBeatIdx >= project.beats.length - 1}
                    onClick={() => selectBeatByIndex(safeSelectedBeatIdx + 1)}
                    aria-label="Next scene"
                    className="p-1.5 rounded-md border border-[#232c3b] bg-[#11161f] text-[#94a3b8] hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {project.beats.map((beat, idx) =>
                  idx !== safeSelectedBeatIdx ? null : (
                  <article
                    key={beat.id}
                    id={beat.id}
                    onClick={() => focusBeatInPreview(beat.id)}
                    onFocusCapture={() => focusBeatInPreview(beat.id)}
                    className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-3">
                      {/* Row 1: Scene number + Duration + Reorder/Duplicate/Delete */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono text-[#94a3b8] min-w-0">
                          <span className="font-semibold text-[#f1f5f9] whitespace-nowrap">Scene {idx + 1}</span>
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
                              className="w-14 sm:w-16 min-h-[34px] sm:min-h-0 rounded border border-[#232c3b] bg-[#0a0e14] px-2 py-1 text-xs text-[#f1f5f9] font-mono"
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
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveBeat(idx, 1)}
                            disabled={idx === project.beats.length - 1}
                            aria-label="Move scene down"
                            title="Move down"
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateBeat(idx)}
                            aria-label="Duplicate scene"
                            title="Duplicate scene"
                            className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          {project.beats.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBeat(beat.id)}
                              aria-label="Delete scene"
                              title="Delete scene"
                              className="w-9 h-9 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#64748b] hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Visual Mode Toggle + Transition SFX */}
                      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                        <div className="grid grid-cols-3 sm:flex items-center rounded-lg border border-[#232c3b] bg-[#0a0e14] p-0.5 w-full sm:w-auto">
                          {([
                            { id: 'ai', label: 'AI Image', shortLabel: 'Image', icon: ImageIcon },
                            { id: 'motion', label: 'Motion', shortLabel: 'Motion', icon: Sparkles },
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
                                    ...(mode.id === 'motion' && !beat.motionPreset
                                      ? {
                                          motionPreset: 'kinetic-title' as MotionPreset,
                                          motionHeadline:
                                            beat.narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 5).join(' ') ||
                                            'Key Insight',
                                          motionMetric: 'KEY POINT',
                                          motionAccent: 'indigo' as MotionAccent,
                                          motionPoints: [
                                            'Animated storytelling',
                                            'Crisp kinetic motion',
                                            'Built for 9:16 video',
                                          ],
                                        }
                                      : {}),
                                  })
                                }
                                className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  active
                                    ? 'bg-[#3b82f6] text-white'
                                    : 'text-[#94a3b8] hover:text-[#e2e8f0]'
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
                            className="flex-1 sm:flex-initial min-w-0 min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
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
                            className="flex-1 sm:flex-initial min-w-0 min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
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
                            className="w-10 h-10 sm:w-auto sm:h-auto sm:p-1.5 flex items-center justify-center rounded-lg border border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#f1f5f9] cursor-pointer shrink-0"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#94a3b8] mb-1.5">
                        Narration &amp; Captions
                      </label>
                      <textarea
                        rows={2}
                        value={beat.narration}
                        onChange={(e) =>
                          handleUpdateBeat(beat.id, { narration: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                      />
                      {(beat.visualReason || beat.resonanceNote || beat.shotFraming) && (
                        <div className="mt-1.5 space-y-0.5 text-[11px] text-[#93c5fd]/85">
                          {beat.visualReason && (
                            <p>
                              {beat.storyRole ? `${beat.storyRole} · ` : ''}
                              Director note: {beat.visualReason}
                              {beat.shotFraming ? ` · ${beat.shotFraming}` : ''}
                              {beat.visualKeywords ? ` · Focus: ${beat.visualKeywords}` : ''}
                            </p>
                          )}
                          {beat.resonanceNote && (
                            <p className="text-[#94a3b8]">Resonance: {beat.resonanceNote}</p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Visual Look & Cold Open Controls */}
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#232c3b] bg-[#0a0e14]/70 px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-[#64748b]">Look</span>
                        <div className="flex items-center rounded-md border border-[#232c3b] bg-[#11161f] p-0.5">
                          {([
                            { id: 'editorial', label: 'Editorial' },
                            { id: 'kinetic-dev', label: 'Kinetic Dev' },
                          ] as const).map((lk) => {
                            const activeLook = (beat.lookVariant ?? 'kinetic-dev') === lk.id;
                            return (
                              <button
                                key={lk.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateBeat(beat.id, { lookVariant: lk.id })
                                }
                                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                  activeLook
                                    ? 'bg-[#3b82f6] text-white'
                                    : 'text-[#94a3b8] hover:text-[#e2e8f0]'
                                }`}
                              >
                                {lk.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {beat.visualType !== 'motion' && (
                        <>
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#cbd5e1] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(beat.isColdOpen)}
                              onChange={(e) =>
                                handleUpdateBeat(beat.id, {
                                  isColdOpen: e.target.checked,
                                  highlightWord:
                                    e.target.checked && !beat.highlightWord
                                      ? extractHighlightWord(beat.narration)
                                      : beat.highlightWord,
                                })
                              }
                              className="accent-[#3b82f6] rounded cursor-pointer"
                            />
                            Cold open hook overlay
                          </label>

                          {beat.isColdOpen && (
                            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                              <input
                                type="text"
                                value={beat.motionHeadline ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { motionHeadline: e.target.value })
                                }
                                placeholder="Setup line (e.g. BEFORE YOU SCROLL)"
                                className="flex-1 min-w-[140px] rounded-md border border-[#232c3b] bg-[#11161f] px-2 py-1 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                              <input
                                type="text"
                                value={beat.highlightWord ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { highlightWord: e.target.value })
                                }
                                placeholder="Hero stat/word"
                                className="w-32 rounded-md border border-[#232c3b] bg-[#11161f] px-2 py-1 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {beat.visualType === 'ai' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                        <div className="sm:col-span-9 space-y-2.5 min-w-0">
                          <label className="block text-xs font-medium text-[#94a3b8]">
                            AI Visual Prompt (describe any subject, mood, color, or scene)
                          </label>
                          <textarea
                            rows={2}
                            value={beat.prompt}
                            onChange={(e) =>
                              handleUpdateBeat(beat.id, { prompt: e.target.value })
                            }
                            placeholder="e.g. Sunlit cozy coffee shop table with sketchbook, warm golden morning light, shallow depth of field..."
                            className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-2.5 text-base sm:text-xs text-[#e2e8f0] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                          />

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-[#64748b]">
                                Style
                              </span>
                              <select
                                value={beat.imageStyle ?? 'freeform'}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, {
                                    imageStyle: e.target.value as ImageStyle,
                                  })
                                }
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-sm sm:text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
                              >
                                {IMAGE_STYLE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-[#64748b]">
                                Free Engine
                              </span>
                              <select
                                value={imageEngine}
                                onChange={(e) => setImageEngine(e.target.value as ImageEngine)}
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-sm sm:text-xs text-[#e2e8f0] focus:outline-none focus:border-[#3b82f6]"
                              >
                                {IMAGE_ENGINE_OPTIONS.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1">
                              <span className="block text-[11px] font-medium text-[#64748b]">
                                Avoid (Optional)
                              </span>
                              <input
                                type="text"
                                value={beat.negativePrompt ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { negativePrompt: e.target.value })
                                }
                                placeholder="text, watermark, blurry"
                                className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 py-1.5 text-sm sm:text-xs text-[#e2e8f0] placeholder:text-[#475569] focus:outline-none focus:border-[#3b82f6]"
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => void handleRegenerateBeatImage(beat)}
                              disabled={regeneratingBeatId === beat.id}
                              className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:bg-[#1e2736] cursor-pointer disabled:opacity-50 text-center leading-tight sm:whitespace-nowrap"
                            >
                              {regeneratingBeatId === beat.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{regeneratingBeatId === beat.id ? 'Generating...' : 'Generate Visual'}</span>
                            </button>

                            <label className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#cbd5e1] hover:bg-[#171e2a] cursor-pointer text-center leading-tight sm:whitespace-nowrap">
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
                            <span className="text-xs text-[#64748b] mr-1">Studio B-Roll:</span>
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
                                    ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#93c5fd]'
                                    : 'border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#e2e8f0]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          {imageNotices[beat.id] && (
                            <p className="text-xs text-[#94a3b8]">{imageNotices[beat.id]}</p>
                          )}
                        </div>
                        <div className="sm:col-span-3 aspect-9/16 max-w-24 rounded-lg border border-[#232c3b] bg-[#0a0e14] overflow-hidden flex items-center justify-center mx-auto sm:ml-auto">
                          {beat.imageUrl ? (
                            <img
                              src={beat.imageUrl}
                              alt={`Scene ${idx + 1} visual`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Layers className="w-5 h-5 text-[#475569]" />
                          )}
                        </div>
                      </div>
                    ) : beat.visualType === 'motion' ? (
                      <div className="rounded-lg border border-[#3b82f6]/35 bg-[#0a0e14]/70 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-[#dbeafe] flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              {beat.motionScene ? 'AI-Authored Motion Scene' : 'Motion Graphic'}
                            </span>
                            {beat.motionScene?.concept && (
                              <p className="text-[11px] text-[#94a3b8] truncate mt-0.5">
                                {beat.motionScene.concept}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={regeneratingMotionBeatId === beat.id}
                              onClick={() => {
                                const beatIdx = project.beats.findIndex((b) => b.id === beat.id);
                                setRegeneratingMotionBeatId(beat.id);
                                setMotionErrors((prev) => {
                                  const copy = { ...prev };
                                  delete copy[beat.id];
                                  return copy;
                                });
                                void regenerateSceneMotion(beat, {
                                  prevNarration: beatIdx > 0 ? project.beats[beatIdx - 1]?.narration : undefined,
                                  nextNarration:
                                    beatIdx >= 0 && beatIdx + 1 < project.beats.length
                                      ? project.beats[beatIdx + 1]?.narration
                                      : undefined,
                                  storyBrief,
                                  referenceDna: applyReferenceDna ? referenceDna : null,
                                })
                                  .then((motionScene) => {
                                    handleUpdateBeat(beat.id, { motionScene });
                                  })
                                  .catch((err) => {
                                    setMotionErrors((prev) => ({
                                      ...prev,
                                      [beat.id]: err instanceof Error ? err.message : 'Motion regeneration failed.',
                                    }));
                                  })
                                  .finally(() => {
                                    setRegeneratingMotionBeatId((cur) => (cur === beat.id ? null : cur));
                                  });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#3b82f6]/50 bg-[#3b82f6]/15 hover:bg-[#3b82f6]/25 disabled:opacity-50 px-2.5 py-1 text-[11px] font-medium text-[#dbeafe] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {regeneratingMotionBeatId === beat.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              {regeneratingMotionBeatId === beat.id ? 'Choreographing...' : 'Regenerate Motion'}
                            </button>
                            <div className="flex items-center gap-1">
                              {MOTION_ACCENT_OPTIONS.map((opt) => {
                                const selected = (beat.motionAccent ?? 'indigo') === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    title={`${opt.label} accent`}
                                    onClick={() =>
                                      handleUpdateBeat(beat.id, { motionAccent: opt.id })
                                    }
                                    className={`w-4 h-4 rounded-full ${opt.swatch} cursor-pointer transition-transform ${
                                      selected ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {motionErrors[beat.id] && (
                          <p className="text-[11px] text-rose-400">{motionErrors[beat.id]}</p>
                        )}

                        {beat.motionScene && (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                            <span className="font-mono tabular-nums">
                              {beat.motionScene.layers.length} layers · {beat.motionScene.backgroundStyle}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateBeat(beat.id, { motionScene: undefined })}
                              className="text-[#64748b] hover:text-[#cbd5e1] cursor-pointer"
                            >
                              Switch to preset fallback
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {MOTION_PRESET_OPTIONS.map((preset) => {
                            const active = !beat.motionScene && (beat.motionPreset ?? 'kinetic-title') === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateBeat(beat.id, {
                                    motionPreset: preset.id,
                                    motionScene: undefined,
                                    ...(preset.id === 'code-wall'
                                      ? {
                                          motionHeadline:
                                            beat.motionHeadline ||
                                            beat.narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 4).join(' ') ||
                                            'Focus line',
                                          motionMetric: beat.motionMetric || 'KEY LINE',
                                        }
                                      : {}),
                                    ...(preset.id === 'type-flip'
                                      ? {
                                          motionMetric: beat.motionMetric || 'THE SHIFT',
                                          motionPoints:
                                            beat.motionPoints && beat.motionPoints.length > 0
                                              ? beat.motionPoints
                                              : undefined,
                                        }
                                      : {}),
                                    ...(preset.id === 'split-compare'
                                      ? {
                                          motionHeadline: beat.motionHeadline || 'Before vs After',
                                          uiTitle: beat.uiTitle || 'BEFORE',
                                          uiActionLabel: beat.uiActionLabel || 'What most people assume',
                                          uiDoneLabel: beat.uiDoneLabel || '',
                                          paperTitle: beat.paperTitle || 'AFTER',
                                          paperTotal: beat.paperTotal || 'What actually happens',
                                          paperSubtitle: beat.paperSubtitle || '',
                                        }
                                      : {}),
                                    ...(preset.id === 'orbit-outro'
                                      ? {
                                          motionHeadline: beat.motionHeadline || 'What is your take?',
                                          motionMetric: beat.motionMetric || 'YOUR TURN',
                                          motionPoints:
                                            beat.motionPoints && beat.motionPoints.length > 0
                                              ? beat.motionPoints
                                              : ['Drop your view below', 'Follow for more stories'],
                                        }
                                      : {}),
                                    ...(preset.id === 'receipt-card'
                                      ? {
                                          lookVariant: 'editorial',
                                          paperCircled: beat.paperCircled ?? true,
                                          paperTitle: beat.paperTitle || 'WORKFLOW PROOF',
                                          paperSubtitle: beat.paperSubtitle || 'COMPARE',
                                          paperTotal: beat.paperTotal || '3X FASTER',
                                          motionPoints:
                                            beat.motionPoints && beat.motionPoints.length > 0
                                              ? beat.motionPoints
                                              : ['Old way | 3 hrs', 'New system | 40 min', 'Revisions | Zero'],
                                        }
                                      : {}),
                                    ...(preset.id === 'ui-popup'
                                      ? {
                                          uiTitle: beat.uiTitle || 'EXPORT_READY.MP4',
                                          uiActionLabel: beat.uiActionLabel || 'Send sample',
                                          uiDoneLabel: beat.uiDoneLabel || 'Sent ✓',
                                        }
                                      : {}),
                                    ...(preset.id === 'chapter-card'
                                      ? {
                                          chapterNumber: beat.chapterNumber || '01',
                                          focusTotal: beat.focusTotal ?? 3,
                                          focusSlot: beat.focusSlot ?? 3,
                                        }
                                      : {}),
                                  })
                                }
                                title={preset.desc}
                                className={`min-h-[36px] rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                  active
                                    ? 'border-[#3b82f6] bg-[#3b82f6]/18 text-white'
                                    : 'border-[#232c3b] bg-[#171e2a] text-[#94a3b8] hover:text-[#e2e8f0]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <label className="sm:col-span-2 space-y-1">
                            <span className="block text-[11px] text-[#94a3b8]">Headline</span>
                            <input
                              type="text"
                              value={beat.motionHeadline ?? ''}
                              onChange={(e) =>
                                handleUpdateBeat(beat.id, { motionHeadline: e.target.value })
                              }
                              placeholder="e.g. Same hours."
                              className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-sm sm:text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block text-[11px] text-[#94a3b8]">
                              {(beat.motionPreset ?? 'kinetic-title') === 'stat-counter'
                                ? 'Animated Stat'
                                : 'Label'}
                            </span>
                            <input
                              type="text"
                              value={beat.motionMetric ?? ''}
                              onChange={(e) =>
                                handleUpdateBeat(beat.id, { motionMetric: e.target.value })
                              }
                              placeholder={
                                (beat.motionPreset ?? 'kinetic-title') === 'stat-counter'
                                  ? '3.2x or 94%'
                                  : 'KEY IDEA'
                              }
                              className="w-full min-h-[38px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-sm sm:text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                            />
                          </label>
                        </div>

                        {(beat.motionPreset ?? 'kinetic-title') === 'receipt-card' && (
                          <div className="space-y-2.5 pt-1 border-t border-[#232c3b]/70">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Sheet Title</span>
                                <input
                                  type="text"
                                  value={beat.paperTitle ?? ''}
                                  onChange={(e) =>
                                    handleUpdateBeat(beat.id, { paperTitle: e.target.value })
                                  }
                                  placeholder="WORKFLOW PROOF"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Sheet Tag</span>
                                <input
                                  type="text"
                                  value={beat.paperSubtitle ?? ''}
                                  onChange={(e) =>
                                    handleUpdateBeat(beat.id, { paperSubtitle: e.target.value })
                                  }
                                  placeholder="COMPARE"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Bold Total</span>
                                <input
                                  type="text"
                                  value={beat.paperTotal ?? ''}
                                  onChange={(e) =>
                                    handleUpdateBeat(beat.id, { paperTotal: e.target.value })
                                  }
                                  placeholder="$1,420 or 3X FASTER"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                            </div>
                            <label className="inline-flex items-center gap-2 text-xs text-[#cbd5e1] cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={beat.paperCircled !== false}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { paperCircled: e.target.checked })
                                }
                                className="accent-[#3b82f6] cursor-pointer"
                              />
                              Animate hand-drawn red circle around total
                            </label>
                          </div>
                        )}

                        {(beat.motionPreset ?? 'kinetic-title') === 'ui-popup' && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-[#232c3b]/70">
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">Popup Title</span>
                              <input
                                type="text"
                                value={beat.uiTitle ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { uiTitle: e.target.value })
                                }
                                placeholder="PROPOSAL_DRAFT.PDF"
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">Button Label</span>
                              <input
                                type="text"
                                value={beat.uiActionLabel ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { uiActionLabel: e.target.value })
                                }
                                placeholder="Send sample"
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">Clicked State</span>
                              <input
                                type="text"
                                value={beat.uiDoneLabel ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { uiDoneLabel: e.target.value })
                                }
                                placeholder="Sent ✓"
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                          </div>
                        )}

                        {(beat.motionPreset ?? 'kinetic-title') === 'chapter-card' && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-[#232c3b]/70">
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">Chapter Number</span>
                              <input
                                type="text"
                                value={beat.chapterNumber ?? ''}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, { chapterNumber: e.target.value })
                                }
                                placeholder="01"
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">
                                Bracket Count (0 = Chapter Card)
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={6}
                                value={beat.focusTotal ?? 0}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, {
                                    focusTotal: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                                  })
                                }
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="block text-[11px] text-[#94a3b8]">Focused Slot</span>
                              <input
                                type="number"
                                min={1}
                                max={6}
                                value={beat.focusSlot ?? 1}
                                onChange={(e) =>
                                  handleUpdateBeat(beat.id, {
                                    focusSlot: Math.max(1, Math.min(6, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                              />
                            </label>
                          </div>
                        )}

                        {(beat.motionPreset ?? 'kinetic-title') === 'split-compare' && (
                          <div className="space-y-2.5 pt-1 border-t border-[#232c3b]/70">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Top Card Label</span>
                                <input
                                  type="text"
                                  value={beat.uiTitle ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { uiTitle: e.target.value })}
                                  placeholder="BEFORE / MYTH"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Top Statement</span>
                                <input
                                  type="text"
                                  value={beat.uiActionLabel ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { uiActionLabel: e.target.value })}
                                  placeholder="Old assumption"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Top Note</span>
                                <input
                                  type="text"
                                  value={beat.uiDoneLabel ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { uiDoneLabel: e.target.value })}
                                  placeholder="Why it fails"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Bottom Card Label</span>
                                <input
                                  type="text"
                                  value={beat.paperTitle ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { paperTitle: e.target.value })}
                                  placeholder="AFTER / REALITY"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs font-mono text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Bottom Statement</span>
                                <input
                                  type="text"
                                  value={beat.paperTotal ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { paperTotal: e.target.value })}
                                  placeholder="What actually works"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] text-[#94a3b8]">Bottom Note</span>
                                <input
                                  type="text"
                                  value={beat.paperSubtitle ?? ''}
                                  onChange={(e) => handleUpdateBeat(beat.id, { paperSubtitle: e.target.value })}
                                  placeholder="The real payoff"
                                  className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
                                />
                              </label>
                            </div>
                          </div>
                        )}

                        {((beat.motionPreset ?? 'kinetic-title') === 'step-flow' ||
                          (beat.motionPreset ?? 'kinetic-title') === 'node-network' ||
                          (beat.motionPreset ?? 'kinetic-title') === 'kinetic-title' ||
                          (beat.motionPreset ?? 'kinetic-title') === 'receipt-card' ||
                          (beat.motionPreset ?? 'kinetic-title') === 'type-flip' ||
                          (beat.motionPreset ?? 'kinetic-title') === 'orbit-outro') && (
                          <label className="block space-y-1">
                            <span className="block text-[11px] text-[#94a3b8]">
                              {(beat.motionPreset ?? 'kinetic-title') === 'receipt-card'
                                ? 'Line Items (use "Label | Value", up to 4)'
                                : (beat.motionPreset ?? 'kinetic-title') === 'type-flip'
                                  ? 'Polarity Flip Phrases (one per line, flips light/dark)'
                                  : (beat.motionPreset ?? 'kinetic-title') === 'orbit-outro'
                                    ? 'Cycling Ending Words (one per line, up to 4)'
                                    : 'Animated Points (one per line, up to 4)'}
                            </span>
                            <textarea
                              rows={3}
                              value={(beat.motionPoints ?? []).join('\n')}
                              onChange={(e) =>
                                handleUpdateBeat(beat.id, {
                                  motionPoints: e.target.value
                                    .split('\n')
                                    .slice(0, 4),
                                })
                              }
                              placeholder={
                                (beat.motionPreset ?? 'kinetic-title') === 'receipt-card'
                                  ? 'Old process | 3 hrs\nNew system | 40 min\nRevisions | Zero'
                                  : (beat.motionPreset ?? 'kinetic-title') === 'type-flip'
                                    ? 'Build fast.\nFlip context.\nShip bold.'
                                    : (beat.motionPreset ?? 'kinetic-title') === 'orbit-outro'
                                      ? 'every idea.\nevery build.\nevery story.'
                                      : 'Capture attention\nShow the mechanism\nFinish with a payoff'
                              }
                              className="w-full rounded-lg border border-[#232c3b] bg-[#171e2a] p-2.5 text-sm sm:text-xs text-[#e2e8f0] focus:border-[#3b82f6] focus:outline-none"
                            />
                          </label>
                        )}
                        <p className="text-[11px] text-[#64748b]">
                          Tap the preview on the right to see the animation live — renders crisply into 720p, 1080p, or 4K MP4.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-[#94a3b8] mb-1.5">
                          Code Card Snippet (Rendered to 1080p Terminal Slide)
                        </label>
                        <textarea
                          rows={4}
                          value={beat.codeSnippet}
                          onChange={(e) =>
                            handleUpdateBeat(beat.id, { codeSnippet: e.target.value })
                          }
                          className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 text-sm sm:text-xs text-emerald-300 font-mono focus:border-[#3b82f6] focus:outline-none"
                        />
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-end gap-2 pt-2 border-t border-[#232c3b]/60">
                      <span className="text-[11px] text-[#64748b] sm:mr-auto">
                        Insert after Scene {idx + 1}:
                      </span>
                      <div className="grid grid-cols-3 sm:flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddBeat('ai', idx)}
                          className="min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-[#232c3b] bg-[#0a0e14] px-2 py-1 text-[11px] text-[#cbd5e1] hover:text-white hover:border-[#313d50] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Image
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddBeat('motion', idx)}
                          className="min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-[#3b82f6]/35 bg-[#3b82f6]/10 px-2 py-1 text-[11px] text-[#dbeafe] hover:border-[#60a5fa] cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          Motion
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddBeat('code', idx)}
                          className="min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1 rounded-md border border-[#232c3b] bg-[#0a0e14] px-2 py-1 text-[11px] text-[#cbd5e1] hover:text-white hover:border-[#313d50] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Code
                        </button>
                      </div>
                    </div>
                  </article>
                  )
                )}
              </div>

              <div className="rounded-xl border border-dashed border-[#313d50] bg-[#0a0e14]/40 p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                <span className="text-xs text-[#94a3b8]">
                  Add a new scene to the end of your video:
                </span>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleAddBeat('ai')}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#f1f5f9] hover:bg-[#1e2736] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Add AI Image
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('motion')}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/15 px-3 py-1.5 text-xs font-medium text-[#dbeafe] hover:bg-[#60a5fa]/25 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Add Motion Graphic
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddBeat('code')}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3 py-1.5 text-xs font-medium text-[#f1f5f9] hover:bg-[#1e2736] cursor-pointer"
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
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors cursor-pointer"
                >
                  Next: Music &amp; Voice
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              </>
              )}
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
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors cursor-pointer"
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
              <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-lg sm:text-xl font-bold text-white">Publish &amp; Growth Pack</h1>
                    <p className="text-sm text-[#94a3b8] mt-0.5">
                      Copy platform metadata, download your asset bundle, or dispatch to an automation webhook.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => void handleRegenerateMetadata()}
                      disabled={regeneratingMeta}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-3.5 py-2.5 text-xs font-semibold text-[#f1f5f9] hover:bg-[#1e2736] transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {regeneratingMeta ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#3b82f6] shrink-0" />
                      )}
                      <span>{regeneratingMeta ? 'Writing...' : 'Fresh Titles & Captions'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goToStep('schedule')}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/12 px-3.5 py-2.5 text-xs font-semibold text-[#dbeafe] hover:bg-[#3b82f6]/20 transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>Schedule Ahead</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMetadataBundle}
                      className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center leading-tight sm:whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Download Asset Bundle</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#cbd5e1]">Video Title</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('title', project.metadata.title)}
                        className="inline-flex items-center gap-1 text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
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
                      className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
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
                                ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#dbeafe]'
                                : 'border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#e2e8f0]'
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
                      <label className="text-xs font-medium text-[#cbd5e1]">Caption / Description</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('caption', project.metadata.caption)}
                        className="inline-flex items-center gap-1 text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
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
                      className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] p-3 text-base sm:text-sm text-[#f1f5f9] focus:border-[#3b82f6] focus:outline-none"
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
                                ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#dbeafe]'
                                : 'border-[#232c3b] bg-[#0a0e14] text-[#94a3b8] hover:text-[#e2e8f0]'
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
                        <label className="text-xs font-medium text-[#cbd5e1]">Pinned Comment (Engagement Trigger)</label>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText('pinned', project.metadata.pinnedComment || '')
                          }
                          className="inline-flex items-center gap-1 text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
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
                        className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-xs text-[#e2e8f0] focus:border-[#3b82f6] focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#cbd5e1]">Hashtags</label>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('tags', project.metadata.tags)}
                        className="inline-flex items-center gap-1 text-xs text-[#94a3b8] hover:text-[#e2e8f0] cursor-pointer"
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
                      className="w-full rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] font-mono focus:border-[#3b82f6] focus:outline-none"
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
                      className="w-full max-w-[240px] mx-auto rounded-lg border border-[#232c3b] bg-black aspect-9/16 object-contain"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <a
                        href={exportedVideoUrl}
                        download={`devcast-short-${exportedQuality}-${Date.now()}.${exportedExt}`}
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#60a5fa] transition-colors text-center"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>Save .{exportedExt.toUpperCase()} to Device</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => void handleShareOrPostManually()}
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#313d50] bg-[#171e2a] px-4 py-2 text-xs font-semibold text-[#f1f5f9] hover:bg-[#1e2736] transition-colors cursor-pointer text-center"
                      >
                        <Share2 className="w-4 h-4 shrink-0 text-[#3b82f6]" />
                        <span>Share / Post Manually</span>
                      </button>
                    </div>

                    {exportedExt === 'webm' && exportedVideoBlob && (
                      <button
                        type="button"
                        disabled={convertingToMp4}
                        onClick={() => void handleConvertExistingToMp4()}
                        className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/12 px-4 py-2 text-xs font-semibold text-[#dbeafe] hover:bg-[#3b82f6]/20 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {convertingToMp4 ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Film className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{convertingToMp4 ? 'Converting to Phone MP4...' : 'Convert to Universal Phone MP4 (No VLC)'}</span>
                      </button>
                    )}

                    <p className="text-[11px] text-[#94a3b8] leading-relaxed">
                      Prefer posting yourself? Save the MP4 or tap Share above to upload directly to TikTok, Instagram Reels, YouTube Shorts, WhatsApp, Facebook, or X — automation webhooks below are completely optional.
                    </p>

                    {manualPostNotice && (
                      <p className="text-xs text-emerald-300">{manualPostNotice}</p>
                    )}
                  </div>
                )}
              </section>

              {/* Webhook Dispatch */}
              <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#f1f5f9]">
                  Scheduler Webhook Relay (n8n / Make / Zapier)
                </h2>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hook.us1.make.com/..."
                    className="w-full sm:flex-1 min-w-0 min-h-[42px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-base sm:text-sm text-[#f1f5f9] placeholder:text-[#475569] focus:border-[#3b82f6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDispatchWebhook()}
                    disabled={webhookSending}
                    className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#313d50] bg-[#171e2a] px-4 py-2 text-xs font-semibold text-[#f1f5f9] hover:bg-[#1e2736] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {webhookSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send Payload
                  </button>
                </div>
                {webhookResult && (
                  <p className="text-xs text-[#94a3b8]">{webhookResult}</p>
                )}
              </section>

              {/* Post-Publish Retention Tracker */}
              <section className="rounded-xl border border-[#232c3b] bg-[#11161f] p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#f1f5f9]">
                    Retention Diagnostic Log
                  </h2>
                  <p className="text-xs text-[#94a3b8] mt-0.5">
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
                    className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#e2e8f0]"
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
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#f1f5f9] font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={logRetention}
                    onChange={(e) => setLogRetention(e.target.value)}
                    placeholder="Retention %"
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#f1f5f9] font-mono"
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
                  className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-sm sm:text-xs text-[#e2e8f0] placeholder:text-[#475569]"
                />

                {growthLogs.length > 0 ? (
                  <div className="divide-y divide-zinc-800/80 border border-[#232c3b] rounded-lg overflow-hidden">
                    {growthLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-3.5 py-2.5 bg-[#0a0e14]/60 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-1 sm:gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#e2e8f0] truncate">{entry.title}</div>
                          <div className="text-[#64748b] mt-0.5 break-words">
                            {entry.platform} · {entry.date} · {entry.notes}
                          </div>
                        </div>
                        <div className="font-mono text-[#cbd5e1] shrink-0">
                          {entry.views.toLocaleString()} views · {entry.retentionPct}% ret
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#64748b]">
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
                  const normalizedType: VisualType =
                    b.visualType === 'code' || b.visualType === 'motion' ? b.visualType : 'ai';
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

          {/* Step 6: Cloud & Local Video Library */}
          {step === 'library' && (
            <VideoLibrary
              user={user}
              authReady={authReady}
              isSyncing={librarySyncing}
              syncError={libraryError}
              records={user ? cloudRecords : localRecords}
              activeProjectId={activeProjectId}
              openProjectIds={openSessions.map((s) => s.id)}
              onSignIn={() => void handleGoogleSignIn()}
              onSignOut={() => void handleGoogleSignOut()}
              onRefresh={() => void handleRefreshLibrary()}
              onNewVideo={() => handleCreateNewSession()}
              onSaveCurrentDraft={handleSaveDraftClick}
              onOpenRecord={handleOpenLibraryRecord}
              onDuplicateRecord={handleDuplicateLibraryRecord}
              onDeleteRecord={(rec) => void handleDeleteLibraryRecord(rec)}
              onExportRecord={handleOpenLibraryRecord}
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
            watermark={watermark}
            onUpdateWatermark={updateCreatorWatermark}
            onUpdateMix={(patch) =>
              setProject((prev) => ({ ...prev, ...patch }))
            }
            onSyncScenesToDuration={(audioSec) => {
              if (voiceoverUrl) {
                void alignBeatsToAudio(project.beats, voiceoverUrl, audioSec).then((aligned) => {
                  const dur = aligned.duration ?? audioSec;
                  const durById = new Map(aligned.beats.map((b) => [b.id, b.duration]));
                  setProject((prev) => ({
                    ...prev,
                    beats:
                      aligned.beats.length === prev.beats.length
                        ? prev.beats.map((b, idx) => ({
                            ...b,
                            duration: durById.get(b.id) ?? aligned.beats[idx]?.duration ?? b.duration,
                          }))
                        : syncBeatsToAudioDuration(prev.beats, dur),
                  }));
                });
              } else {
                setProject((prev) => ({
                  ...prev,
                  beats: syncBeatsToAudioDuration(prev.beats, audioSec),
                }));
              }
            }}
            onVideoExported={(videoUrl, thumbUrl, ext, quality, videoBlob) => {
              setExportedVideoUrl(videoUrl);
              setExportedVideoBlob(videoBlob);
              setExportedThumbUrl(thumbUrl);
              setExportedExt(ext);
              setExportedQuality(quality);
              setManualPostNotice(null);
              void (async () => {
                await saveProjectVideoBlob(activeProjectId, videoBlob, ext, quality);
                await persistProjectToLibrary({
                  id: activeProjectId,
                  status: 'completed',
                  proj: project,
                  ext,
                  quality,
                  hasLocalExport: true,
                  quiet: true,
                });
              })();
              setGenerationStatus(
                ext === 'mp4'
                  ? `Exported phone-ready ${quality.toUpperCase()} .MP4 (H.264 / AAC) and archived to Library.`
                  : `Exported ${quality.toUpperCase()} .${ext.toUpperCase()} video and archived to Library.`,
              );
              goToStep('publish');
            }}
          />
        </div>
        </main>
      </div>

      {/* Docked CapCut-Style Bottom Scene Timeline Strip (md+) */}
      <footer
        aria-label="Scene timeline"
        className="hidden md:flex items-center gap-3 h-[68px] shrink-0 border-t border-[#232c3b] bg-[#11161f] px-4"
      >
        <div className="shrink-0 pr-3 border-r border-[#232c3b] text-xs font-mono text-[#94a3b8] whitespace-nowrap tabular-nums">
          <span className="text-[#f1f5f9] font-semibold">{project.beats.length}</span> scenes ·{' '}
          <span className="text-[#f1f5f9] font-semibold">{Number(totalSec.toFixed(1))}s</span>
        </div>

        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 min-w-0">
          {project.beats.map((b, i) => {
            const active = i === safeSelectedBeatIdx;
            const kind = b.visualType === 'motion' ? 'Motion' : b.visualType === 'code' ? 'Code' : 'Image';
            const minWidth = Math.max(88, Math.min(200, Math.round(b.duration * 22)));
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  selectBeatByIndex(i);
                  if (step !== 'scenes') goToStep('scenes');
                }}
                style={{ minWidth: `${minWidth}px` }}
                className={`h-11 rounded-md border px-2.5 flex flex-col justify-center text-left transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#3b82f6] bg-[#3b82f6]/18 text-[#eff6ff]'
                    : 'border-[#232c3b] bg-[#171e2a] text-[#94a3b8] hover:border-[#313d50] hover:text-[#f1f5f9]'
                }`}
              >
                <span className="text-[11px] font-semibold leading-tight truncate">
                  S{i + 1} · {kind}
                </span>
                <span className="text-[10px] font-mono text-[#64748b] leading-tight tabular-nums">
                  {b.duration}s
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[#232c3b]">
          <button
            type="button"
            onClick={() => {
              handleAddBeat('motion');
              setSelectedBeatIdx(project.beats.length);
              goToStep('scenes');
            }}
            className="h-9 px-2.5 rounded-md border border-[#3b82f6]/45 bg-[#3b82f6]/12 text-xs font-medium text-[#dbeafe] hover:bg-[#3b82f6]/22 whitespace-nowrap cursor-pointer"
          >
            + Motion
          </button>
          <button
            type="button"
            onClick={() => {
              handleAddBeat('ai');
              setSelectedBeatIdx(project.beats.length);
              goToStep('scenes');
            }}
            className="h-9 px-2.5 rounded-md border border-[#232c3b] bg-[#171e2a] text-xs font-medium text-[#e2e8f0] hover:border-[#313d50] whitespace-nowrap cursor-pointer"
          >
            + Scene
          </button>
        </div>
      </footer>

      {/* Decluttered 5-Slot Mobile Bottom Nav (Thumb Zone, 56px) */}
      <nav
        aria-label="Studio sections"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-[#232c3b] bg-[#0a0e14]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 items-center h-14">
          {([
            { id: 'idea', label: 'Idea', icon: Lightbulb },
            { id: 'scenes', label: 'Scenes', icon: Layers },
            { id: 'sound', label: 'Sound', icon: Music2 },
            { id: 'library', label: 'Library', icon: FolderOpen },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = !mobilePreview && step === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => goToStep(tab.id)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#3b82f6]' : 'text-[#64748b] active:text-[#f1f5f9]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium leading-none">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobilePreview(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              mobilePreview ? 'text-[#3b82f6]' : 'text-[#64748b] active:text-[#f1f5f9]'
            }`}
          >
            <Play className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-medium leading-none">Preview</span>
          </button>
        </div>
      </nav>

      {/* Sign-In Prompt Modal when a guest tries to save drafts to the cloud */}
      {showSaveAuthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-auth-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#232c3b] bg-[#11161f] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="save-auth-title" className="font-display text-lg font-bold text-[#f1f5f9]">
                  Sign in to save your draft
                </h2>
                <p className="text-sm text-[#94a3b8] mt-1 leading-relaxed">
                  Create an account or sign in with Google to store drafts in your cloud library and access your videos across devices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSaveAuthModal(false)}
                aria-label="Close sign in prompt"
                className="text-[#64748b] hover:text-[#f1f5f9] cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    await handleGoogleSignIn();
                    setShowSaveAuthModal(false);
                    if (auth.currentUser) {
                      await persistProjectToLibrary({
                        id: activeProjectId,
                        status: 'draft',
                        proj: project,
                      });
                    }
                  })();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#3b82f6] hover:bg-[#60a5fa] px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                Sign in with Google &amp; Save
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSaveAuthModal(false);
                  void persistProjectToLibrary({
                    id: activeProjectId,
                    status: 'draft',
                    proj: project,
                  });
                }}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#232c3b] bg-[#0a0e14] hover:border-[#3b82f6]/50 px-4 py-2 text-xs font-medium text-[#cbd5e1] transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save temporarily on this device
              </button>

              <button
                type="button"
                onClick={() => setShowSaveAuthModal(false)}
                className="w-full py-2 text-xs text-[#64748b] hover:text-[#f1f5f9] cursor-pointer"
              >
                Keep testing without saving
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
