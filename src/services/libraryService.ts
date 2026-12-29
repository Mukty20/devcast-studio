import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { deleteMediaBlob, loadMediaBlob, saveMediaBlob } from './storageService';
import type {
  AudioRecommendation,
  Beat,
  ContentAngle,
  ExportQuality,
  HookOption,
  MotionAccent,
  MotionPreset,
  MusicTrack,
  MusicVibe,
  PublishMetadata,
  SavedVideoRecord,
  StudioProject,
  VideoProjectStatus,
  VisualType,
} from '../types/studio';

const LOCAL_LIBRARY_KEY = 'devcast_video_library_v1';
const LOCAL_EXPORT_META_KEY = 'devcast_local_export_meta_v1';

export interface LocalExportMeta {
  ext: 'mp4' | 'webm';
  quality: ExportQuality;
  savedAt: number;
  sizeBytes?: number;
}

export function generateSafeProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `vid_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : generateSafeProjectId();
}

function clampStr(val: unknown, max: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, max);
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function tsToMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    const secs = Number((val as { seconds?: unknown }).seconds);
    if (Number.isFinite(secs)) return secs * 1000;
  }
  return Date.now();
}

function sanitizeImageUrlForCloud(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  // Never store base64 image data URLs inside Firestore documents (1 MB cap).
  if (url.startsWith('data:')) return undefined;
  if (url.length > 1500) return undefined;
  return url;
}

function sanitizeBeatForCloud(beat: Beat, idx: number): Record<string, unknown> {
  const visualType: VisualType =
    beat.visualType === 'code' || beat.visualType === 'motion' ? beat.visualType : 'ai';

  const cleanBeat: Record<string, unknown> = {
    id: sanitizeId(beat.id || `beat_${idx}`),
    duration: clampNum(beat.duration, 1, 60, 5),
    narration: clampStr(beat.narration, 1200),
    visualType,
    prompt: clampStr(beat.prompt, 1000),
    codeSnippet: clampStr(beat.codeSnippet, 1200),
    sfx:
      beat.sfx === 'subdrop' || beat.sfx === 'whoosh' || beat.sfx === 'keystroke'
        ? beat.sfx
        : 'none',
  };

  if (beat.visualReason) cleanBeat.visualReason = clampStr(beat.visualReason, 300);
  if (beat.visualKeywords) cleanBeat.visualKeywords = clampStr(beat.visualKeywords, 200);
  if (beat.transition) cleanBeat.transition = clampStr(beat.transition, 32);
  if (beat.imageStyle) cleanBeat.imageStyle = clampStr(beat.imageStyle, 32);
  if (beat.negativePrompt) cleanBeat.negativePrompt = clampStr(beat.negativePrompt, 400);

  const cloudUrl = sanitizeImageUrlForCloud(beat.imageUrl);
  if (cloudUrl) cleanBeat.imageUrl = cloudUrl;

  if (beat.motionPreset) cleanBeat.motionPreset = clampStr(beat.motionPreset, 32);
  if (beat.motionHeadline) cleanBeat.motionHeadline = clampStr(beat.motionHeadline, 120);
  if (beat.motionMetric) cleanBeat.motionMetric = clampStr(beat.motionMetric, 48);
  if (beat.motionAccent) cleanBeat.motionAccent = clampStr(beat.motionAccent, 24);
  if (Array.isArray(beat.motionPoints) && beat.motionPoints.length > 0) {
    cleanBeat.motionPoints = beat.motionPoints
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .slice(0, 5)
      .map((p) => p.trim().slice(0, 90));
  }

  return cleanBeat;
}

function sanitizeMetadataForCloud(meta: PublishMetadata | undefined): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    title: clampStr(meta?.title, 200, 'Untitled Video'),
    caption: clampStr(meta?.caption, 4000, ''),
    tags: clampStr(meta?.tags, 1000, ''),
  };
  if (Array.isArray(meta?.titleOptions) && meta.titleOptions.length > 0) {
    clean.titleOptions = meta.titleOptions
      .filter((t): t is string => typeof t === 'string')
      .slice(0, 5)
      .map((t) => t.slice(0, 200));
  }
  if (Array.isArray(meta?.captionOptions) && meta.captionOptions.length > 0) {
    clean.captionOptions = meta.captionOptions
      .filter((c) => c && typeof c.text === 'string')
      .slice(0, 5)
      .map((c) => ({
        label: clampStr(c.label, 60, 'Option'),
        text: clampStr(c.text, 1200, ''),
      }));
  }
  if (meta?.pinnedComment) {
    clean.pinnedComment = clampStr(meta.pinnedComment, 400);
  }
  return clean;
}

function sanitizeRecommendationForCloud(
  rec: AudioRecommendation | undefined,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    recommendedSearch: clampStr(rec?.recommendedSearch, 200, 'synthwave tech beat'),
    vibeReason: clampStr(rec?.vibeReason, 1000, 'Balanced background energy for narration.'),
    voicePersona: clampStr(rec?.voicePersona, 400, 'Clear creator voice'),
    voiceRate: clampNum(rec?.voiceRate, 0.5, 2.0, 1.03),
  };
  if (rec?.genreLabel) clean.genreLabel = clampStr(rec.genreLabel, 100);
  if (typeof rec?.targetBpm === 'number' && Number.isFinite(rec.targetBpm)) {
    clean.targetBpm = Math.round(clampNum(rec.targetBpm, 50, 220, 100));
  }
  if (Array.isArray(rec?.trendingQueries) && rec.trendingQueries.length > 0) {
    clean.trendingQueries = rec.trendingQueries
      .filter((q): q is string => typeof q === 'string')
      .slice(0, 5)
      .map((q) => q.slice(0, 120));
  }
  if (Array.isArray(rec?.creatorStyles) && rec.creatorStyles.length > 0) {
    clean.creatorStyles = rec.creatorStyles
      .filter((s): s is string => typeof s === 'string')
      .slice(0, 5)
      .map((s) => s.slice(0, 120));
  }
  if (rec?.recommendedVoice) clean.recommendedVoice = clampStr(rec.recommendedVoice, 32);
  if (rec?.recommendedMusicVibe) {
    clean.recommendedMusicVibe = clampStr(rec.recommendedMusicVibe, 32);
  }
  if (typeof rec?.suggestedDuckLevel === 'number' && Number.isFinite(rec.suggestedDuckLevel)) {
    clean.suggestedDuckLevel = Math.round(clampNum(rec.suggestedDuckLevel, 0, 100, 22));
  }
  if (rec?.sfxTip) clean.sfxTip = clampStr(rec.sfxTip, 300);
  return clean;
}

function sanitizeTrackForCloud(track: MusicTrack | null): Record<string, unknown> | null {
  if (!track) return null;
  if (!track.id || !track.previewUrl || track.previewUrl.startsWith('data:')) return null;
  return {
    id: clampStr(track.id, 120),
    title: clampStr(track.title, 200),
    artist: clampStr(track.artist, 200),
    artwork: clampStr(track.artwork, 1000),
    previewUrl: clampStr(track.previewUrl, 1500),
    source: track.source === 'Jamendo Safe' ? 'Jamendo Safe' : 'Viral Chart',
    vibeTag: clampStr(track.vibeTag, 60),
  };
}

export function deriveProjectTitle(project: StudioProject): string {
  const metaTitle = project.metadata?.title?.trim();
  if (metaTitle) return metaTitle.slice(0, 140);
  const firstLine = project.beats[0]?.narration?.trim();
  if (firstLine) return firstLine.slice(0, 64);
  const raw = project.rawInput?.trim();
  if (raw) return raw.slice(0, 64);
  return 'Untitled Video';
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = user.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const email = clampStr(user.email, 200, 'creator@unknown.local');
    const displayName = clampStr(user.displayName, 120, email.split('@')[0] || 'Creator');
    const photoURL = user.photoURL ? clampStr(user.photoURL, 1000) : '';

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) updatePayload.photoURL = photoURL;
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function hydrateBeat(raw: Record<string, unknown>, idx: number): Beat {
  const rawType = raw.visualType;
  const visualType: VisualType =
    rawType === 'code' || rawType === 'motion' ? rawType : 'ai';

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `beat-${Date.now()}-${idx}`,
    duration: clampNum(raw.duration, 1, 60, 5),
    narration: typeof raw.narration === 'string' ? raw.narration : '',
    visualType,
    visualReason: typeof raw.visualReason === 'string' ? raw.visualReason : undefined,
    visualKeywords: typeof raw.visualKeywords === 'string' ? raw.visualKeywords : undefined,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    codeSnippet: typeof raw.codeSnippet === 'string' ? raw.codeSnippet : '',
    sfx:
      raw.sfx === 'subdrop' || raw.sfx === 'whoosh' || raw.sfx === 'keystroke'
        ? raw.sfx
        : 'none',
    transition:
      typeof raw.transition === 'string' ? (raw.transition as Beat['transition']) : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    imageStyle:
      typeof raw.imageStyle === 'string' ? (raw.imageStyle as Beat['imageStyle']) : undefined,
    negativePrompt: typeof raw.negativePrompt === 'string' ? raw.negativePrompt : undefined,
    motionPreset:
      typeof raw.motionPreset === 'string' ? (raw.motionPreset as MotionPreset) : undefined,
    motionHeadline: typeof raw.motionHeadline === 'string' ? raw.motionHeadline : undefined,
    motionMetric: typeof raw.motionMetric === 'string' ? raw.motionMetric : undefined,
    motionAccent:
      typeof raw.motionAccent === 'string' ? (raw.motionAccent as MotionAccent) : undefined,
    motionPoints: Array.isArray(raw.motionPoints)
      ? raw.motionPoints.filter((p): p is string => typeof p === 'string')
      : undefined,
  };
}

export async function listUserProjects(uid: string): Promise<SavedVideoRecord[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    const localMeta = getLocalExportMetaMap();

    const records: SavedVideoRecord[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawBeats = Array.isArray(data.beats)
        ? (data.beats as Array<Record<string, unknown>>)
        : [];
      const beats = rawBeats.map(hydrateBeat);
      const rawHooks = Array.isArray(data.hooks)
        ? (data.hooks as HookOption[])
        : [];

      const project: StudioProject = {
        angle:
          data.angle === 'build' || data.angle === 'review' ? data.angle : ('breakdown' as ContentAngle),
        rawInput: typeof data.rawInput === 'string' ? data.rawInput : '',
        hooks: rawHooks,
        beats:
          beats.length > 0
            ? beats
            : [
                {
                  id: `beat-${Date.now()}-0`,
                  duration: 5,
                  narration: 'Your draft is ready to edit.',
                  visualType: 'motion',
                  motionPreset: 'kinetic-title',
                  motionHeadline: 'New Video Draft',
                  prompt: '',
                  codeSnippet: '',
                  sfx: 'subdrop',
                },
              ],
        musicVibe:
          data.musicVibe === 'phonk' || data.musicVibe === 'lofi'
            ? data.musicVibe
            : ('synthwave' as MusicVibe),
        selectedTrack: (data.selectedTrack as MusicTrack | null) ?? null,
        recommendation: (data.recommendation as AudioRecommendation) ?? {
          recommendedSearch: 'synthwave tech beat',
          vibeReason: 'Clean creator energy.',
          voicePersona: 'Clear, engaging creator',
          voiceRate: 1.03,
        },
        captionStyle:
          data.captionStyle === 'box' || data.captionStyle === 'none' ? data.captionStyle : 'pop',
        autoDuck: Boolean(data.autoDuck),
        musicVolume: clampNum(data.musicVolume, 0, 100, 75),
        duckLevel: clampNum(data.duckLevel, 0, 100, 25),
        metadata: (data.metadata as PublishMetadata) ?? {
          title: typeof data.title === 'string' ? data.title : 'Untitled Video',
          caption: '',
          tags: '',
        },
      };

      const id = sanitizeId(typeof data.id === 'string' ? data.id : d.id);
      const hasLocal = Boolean(localMeta[id]);
      const status: VideoProjectStatus = data.status === 'completed' ? 'completed' : 'draft';
      const qVal =
        data.lastExportQuality === '720p' ||
        data.lastExportQuality === '1080p' ||
        data.lastExportQuality === '4k'
          ? data.lastExportQuality
          : localMeta[id]?.quality ?? '';
      const extVal =
        data.lastExportExt === 'mp4' || data.lastExportExt === 'webm'
          ? data.lastExportExt
          : localMeta[id]?.ext ?? '';

      return {
        id,
        title: clampStr(data.title, 140, deriveProjectTitle(project)),
        status,
        project,
        durationSec: clampNum(
          data.durationSec,
          0,
          600,
          project.beats.reduce((sum, b) => sum + b.duration, 0),
        ),
        sceneCount: project.beats.length,
        lastExportQuality: qVal,
        lastExportExt: extVal,
        hasLocalExport: hasLocal || Boolean(data.hasLocalExport),
        createdAt: tsToMillis(data.createdAt),
        updatedAt: tsToMillis(data.updatedAt),
        source: 'cloud',
      };
    });

    records.sort((a, b) => b.updatedAt - a.updatedAt);
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserProject(
  user: User,
  params: {
    id: string;
    title?: string;
    status: VideoProjectStatus;
    project: StudioProject;
    lastExportQuality?: ExportQuality | '';
    lastExportExt?: 'mp4' | 'webm' | '';
    hasLocalExport?: boolean;
  },
): Promise<SavedVideoRecord> {
  const uid = user.uid;
  const projectId = sanitizeId(params.id);
  const docPath = `users/${uid}/projects/${projectId}`;

  await ensureUserProfile(user);

  const rawBeats = params.project.beats.slice(0, 20);
  const safeBeats =
    rawBeats.length > 0
      ? rawBeats.map((b, i) => sanitizeBeatForCloud(b, i))
      : [
          {
            id: 'beat_0',
            duration: 5,
            narration: 'Draft scene',
            visualType: 'motion',
            motionPreset: 'kinetic-title',
            motionHeadline: 'New Video',
            prompt: '',
            codeSnippet: '',
            sfx: 'none',
          },
        ];

  const safeHooks = (params.project.hooks || []).slice(0, 10).map((h) => ({
    tag: clampStr(h.tag, 60, 'Hook'),
    text: clampStr(h.text, 300, ''),
  }));

  const durationSec = Number(
    Math.min(
      600,
      Math.max(
        0,
        safeBeats.reduce((sum, b) => sum + Number(b.duration || 0), 0),
      ),
    ).toFixed(1),
  );

  const safeTitle = clampStr(
    (params.title || deriveProjectTitle(params.project)).trim(),
    140,
    'Untitled Video',
  );

  const localMeta = getLocalExportMetaMap();
  const hasLocal = Boolean(params.hasLocalExport ?? localMeta[projectId]);

  const sharedFields: Record<string, unknown> = {
    title: safeTitle.length > 0 ? safeTitle : 'Untitled Video',
    status: params.status === 'completed' ? 'completed' : 'draft',
    angle:
      params.project.angle === 'build' || params.project.angle === 'review'
        ? params.project.angle
        : 'breakdown',
    rawInput: clampStr(params.project.rawInput, 12000, ''),
    captionStyle:
      params.project.captionStyle === 'box' || params.project.captionStyle === 'none'
        ? params.project.captionStyle
        : 'pop',
    musicVibe:
      params.project.musicVibe === 'phonk' || params.project.musicVibe === 'lofi'
        ? params.project.musicVibe
        : 'synthwave',
    autoDuck: Boolean(params.project.autoDuck),
    musicVolume: Math.round(clampNum(params.project.musicVolume, 0, 100, 75)),
    duckLevel: Math.round(clampNum(params.project.duckLevel, 0, 100, 25)),
    durationSec,
    sceneCount: safeBeats.length,
    beats: safeBeats,
    hooks: safeHooks,
    metadata: sanitizeMetadataForCloud(params.project.metadata),
    recommendation: sanitizeRecommendationForCloud(params.project.recommendation),
    selectedTrack: sanitizeTrackForCloud(params.project.selectedTrack),
    lastExportQuality: params.lastExportQuality ?? localMeta[projectId]?.quality ?? '',
    lastExportExt: params.lastExportExt ?? localMeta[projectId]?.ext ?? '',
    hasLocalExport: hasLocal,
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'users', uid, 'projects', projectId);
  let opType: OperationType = OperationType.GET;
  try {
    const existingSnap = await getDoc(ref);
    const nowMs = Date.now();
    let createdAtMs = nowMs;
    if (existingSnap.exists()) {
      opType = OperationType.UPDATE;
      createdAtMs = tsToMillis(existingSnap.data()?.createdAt);
      await updateDoc(ref, sharedFields);
    } else {
      opType = OperationType.CREATE;
      await setDoc(ref, {
        id: projectId,
        ownerId: uid,
        ...sharedFields,
        createdAt: serverTimestamp(),
      });
    }

    return {
      id: projectId,
      title: safeTitle,
      status: params.status,
      project: params.project,
      durationSec,
      sceneCount: safeBeats.length,
      lastExportQuality: (sharedFields.lastExportQuality as ExportQuality | '') || '',
      lastExportExt: (sharedFields.lastExportExt as 'mp4' | 'webm' | '') || '',
      hasLocalExport: hasLocal,
      createdAt: createdAtMs,
      updatedAt: nowMs,
      source: 'cloud',
    };
  } catch (error) {
    handleFirestoreError(error, opType, docPath);
  }
}

export async function deleteUserProject(uid: string, projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  const path = `users/${uid}/projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Local Device Library Fallback (Works instantly even before signing in) ---
export function loadLocalLibrary(): SavedVideoRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedVideoRecord[];
    if (!Array.isArray(parsed)) return [];
    const meta = getLocalExportMetaMap();
    return parsed
      .filter((r) => r && typeof r.id === 'string' && r.project)
      .map((r) => ({
        ...r,
        source: 'local' as const,
        hasLocalExport: Boolean(meta[r.id]) || r.hasLocalExport,
        lastExportExt: meta[r.id]?.ext ?? r.lastExportExt ?? '',
        lastExportQuality: meta[r.id]?.quality ?? r.lastExportQuality ?? '',
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveLocalLibraryRecord(record: Omit<SavedVideoRecord, 'source'>): SavedVideoRecord[] {
  const existing = loadLocalLibrary();
  const strippedBeats = record.project.beats.map((b) => ({
    ...b,
    imageUrl: b.imageUrl?.startsWith('data:') ? undefined : b.imageUrl,
  }));
  const cleanRecord: SavedVideoRecord = {
    ...record,
    source: 'local',
    project: { ...record.project, beats: strippedBeats },
  };
  const next = [cleanRecord, ...existing.filter((r) => r.id !== cleanRecord.id)].slice(0, 40);
  try {
    localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors on localStorage
  }
  return next;
}

export function deleteLocalLibraryRecord(projectId: string): SavedVideoRecord[] {
  const next = loadLocalLibrary().filter((r) => r.id !== projectId);
  try {
    localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

// --- IndexedDB Per-Project Binary Caches (MP4 video + voiceover audio) ---
export function getLocalExportMetaMap(): Record<string, LocalExportMeta> {
  try {
    const raw = localStorage.getItem(LOCAL_EXPORT_META_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalExportMeta>;
  } catch {
    return {};
  }
}

export function setLocalExportMeta(projectId: string, meta: LocalExportMeta): void {
  const all = getLocalExportMetaMap();
  all[sanitizeId(projectId)] = meta;
  try {
    localStorage.setItem(LOCAL_EXPORT_META_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

export function removeLocalExportMeta(projectId: string): void {
  const all = getLocalExportMetaMap();
  delete all[sanitizeId(projectId)];
  try {
    localStorage.setItem(LOCAL_EXPORT_META_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

export async function saveProjectVideoBlob(
  projectId: string,
  blob: Blob,
  ext: 'mp4' | 'webm',
  quality: ExportQuality,
): Promise<void> {
  const safeId = sanitizeId(projectId);
  await saveMediaBlob(`export_video_${safeId}`, blob);
  setLocalExportMeta(safeId, {
    ext,
    quality,
    savedAt: Date.now(),
    sizeBytes: blob.size,
  });
}

export async function loadProjectVideoBlob(projectId: string): Promise<Blob | null> {
  return loadMediaBlob(`export_video_${sanitizeId(projectId)}`);
}

export async function deleteProjectMedia(projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  removeLocalExportMeta(safeId);
  await Promise.all([
    deleteMediaBlob(`export_video_${safeId}`),
    deleteMediaBlob(`voiceover_${safeId}`),
  ]);
}

export async function saveProjectVoiceBlob(projectId: string, blob: Blob): Promise<void> {
  await saveMediaBlob(`voiceover_${sanitizeId(projectId)}`, blob);
}

export async function loadProjectVoiceBlob(projectId: string): Promise<Blob | null> {
  return loadMediaBlob(`voiceover_${sanitizeId(projectId)}`);
}
