export type VisualType = 'ai' | 'code' | 'motion';

export type MotionPreset =
  | 'kinetic-title'
  | 'stat-counter'
  | 'step-flow'
  | 'node-network'
  | 'audio-pulse'
  | 'receipt-card'
  | 'ui-popup'
  | 'chapter-card'
  | 'code-wall'
  | 'type-flip'
  | 'split-compare'
  | 'orbit-outro';

export type MotionAccent = 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan';

export type ImageStyle =
  | 'freeform'
  | 'photorealistic'
  | 'cinematic'
  | 'anime'
  | '3d'
  | 'illustration'
  | 'watercolor'
  | 'minimal'
  | 'oil-painting'
  | 'comic'
  | 'pixel'
  | 'cyberpunk';

export type ImageEngine = 'auto' | 'pollinations' | 'cloudflare' | 'gemini-svg';

export type SfxType = 'none' | 'subdrop' | 'whoosh' | 'keystroke';

export type TransitionType =
  | 'cut'
  | 'crossfade'
  | 'zoom'
  | 'slide-left'
  | 'slide-up'
  | 'flash'
  | 'glitch';

export type MusicVibe = 'phonk' | 'synthwave' | 'lofi';

export type CaptionStyle = 'pop' | 'box' | 'none';

export type ContentAngle = 'build' | 'breakdown' | 'review';

export type StudioStep = 'idea' | 'scenes' | 'sound' | 'publish' | 'schedule' | 'library';

export type ExportQuality = '720p' | '1080p' | '4k';

export type ExportFps = 30 | 60;

export type SchedulePlatform = 'YouTube Shorts' | 'TikTok' | 'Instagram Reels' | 'All Platforms';

export type ScheduleStatus = 'scheduled' | 'posted' | 'draft';

export type GeminiVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface HookOption {
  tag: string;
  text: string;
  score?: number;
  formula?: string;
  reason?: string;
  openLoop?: string;
}

export interface Beat {
  id: string;
  duration: number;
  narration: string;
  visualType: VisualType;
  visualReason?: string;
  visualKeywords?: string;
  prompt: string;
  codeSnippet: string;
  sfx: SfxType;
  transition?: TransitionType;
  imageUrl?: string;
  imageStyle?: ImageStyle;
  negativePrompt?: string;
  motionPreset?: MotionPreset;
  motionHeadline?: string;
  motionMetric?: string;
  motionPoints?: string[];
  motionAccent?: MotionAccent;
  lookVariant?: 'editorial' | 'kinetic-dev';
  isColdOpen?: boolean;
  highlightWord?: string;
  paperTitle?: string;
  paperSubtitle?: string;
  paperTotal?: string;
  paperCircled?: boolean;
  uiTitle?: string;
  uiActionLabel?: string;
  uiDoneLabel?: string;
  chapterNumber?: string;
  focusSlot?: number;
  focusTotal?: number;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  previewUrl: string;
  source: 'Viral Chart' | 'Jamendo Safe';
  vibeTag: string;
}

export interface AudioRecommendation {
  recommendedSearch: string;
  vibeReason: string;
  voicePersona: string;
  voiceRate: number;
  genreLabel?: string;
  targetBpm?: number;
  trendingQueries?: string[];
  creatorStyles?: string[];
  recommendedVoice?: GeminiVoiceName;
  recommendedMusicVibe?: MusicVibe;
  suggestedDuckLevel?: number;
  sfxTip?: string;
}

export interface CaptionOption {
  label: string;
  text: string;
}

export interface PublishMetadata {
  title: string;
  caption: string;
  tags: string;
  titleOptions?: string[];
  captionOptions?: CaptionOption[];
  pinnedComment?: string;
}

export interface StudioProject {
  angle: ContentAngle;
  rawInput: string;
  hooks: HookOption[];
  beats: Beat[];
  musicVibe: MusicVibe;
  selectedTrack: MusicTrack | null;
  recommendation: AudioRecommendation;
  captionStyle: CaptionStyle;
  autoDuck: boolean;
  musicVolume?: number;
  duckLevel?: number;
  metadata: PublishMetadata;
}

export interface GrowthLogEntry {
  id: string;
  date: string;
  platform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts';
  title: string;
  views: number;
  retentionPct: number;
  notes: string;
}

export interface ScheduledPost {
  id: string;
  title: string;
  caption: string;
  tags: string;
  platform: SchedulePlatform;
  scheduledAt: string;
  status: ScheduleStatus;
  quality: ExportQuality;
  durationSec: number;
  webhookUrl?: string;
  notes?: string;
  projectSnapshot?: StudioProject;
}

export type VideoProjectStatus = 'draft' | 'completed';

export interface SavedVideoRecord {
  id: string;
  title: string;
  status: VideoProjectStatus;
  project: StudioProject;
  durationSec: number;
  sceneCount: number;
  lastExportQuality?: ExportQuality | '';
  lastExportExt?: 'mp4' | 'webm' | '';
  hasLocalExport: boolean;
  createdAt: number;
  updatedAt: number;
  source: 'cloud' | 'local';
}

export interface OpenVideoSession {
  id: string;
  title: string;
  status: VideoProjectStatus;
  project: StudioProject;
  exportQuality: ExportQuality;
  exportFps: ExportFps;
  lastExportExt?: 'mp4' | 'webm' | '';
  lastExportQuality?: ExportQuality | '';
  updatedAt: number;
  createdAt: number;
  savedInCloud: boolean;
}
