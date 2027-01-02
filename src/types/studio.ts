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
  /** AI-authored non-template declarative Canvas choreography blueprint. */
  motionScene?: MotionSceneSpec;
  /** Narrative role assigned by the dedicated Story & Visual Director model. */
  storyRole?: string;
  /** Shot framing/composition direction so AI images feel cinematically varied. */
  shotFraming?: string;
  /** Explanation of how this visual resonates with the spoken line and previous shot. */
  resonanceNote?: string;
  /** Suggested camera movement feel for this shot. */
  cameraMotion?: string;
}

export interface VisualWorld {
  colorMood: string;
  lighting: string;
  cameraLanguage: string;
  recurringMotif: string;
  styleDirective: string;
  avoidCliches?: string;
}

export interface MotionScenePalette {
  bg: string;
  bgEnd?: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentAlt: string;
}

export interface MotionSceneCamera {
  zoomFrom?: number;
  zoomTo?: number;
  panX?: number;
  panY?: number;
  shakeOnEnter?: boolean;
}

export type MotionEasingName = 'linear' | 'easeOut' | 'easeInOut' | 'spring' | 'snappy';

export interface MotionLayerBase {
  id?: string;
  start?: number; // 0..1 normalized beat progress
  end?: number; // 0..1 normalized beat progress
  easing?: MotionEasingName;
  opacity?: number;
  rotation?: number; // degrees
}

export interface MotionTextLayer extends MotionLayerBase {
  kind: 'text';
  text: string;
  x: number; // 0..1 safe stage
  y: number; // 0..1 safe stage
  w?: number; // 0..1 max width
  size?: number; // logical px (12..96)
  weight?: number; // 400..900
  align?: 'left' | 'center' | 'right';
  color?: string;
  font?: 'sans' | 'mono';
  reveal?: 'pop' | 'fade' | 'slide-up' | 'slide-left' | 'typewriter' | 'word-stagger' | 'highlight-sweep';
  accentBg?: string;
  maxLines?: number;
}

export interface MotionShapeLayer extends MotionLayerBase {
  kind: 'shape';
  shape: 'rect' | 'rounded-rect' | 'circle' | 'ring' | 'arc' | 'line' | 'diamond';
  x: number;
  y: number;
  w?: number;
  h?: number;
  radius?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  animate?: 'scale-in' | 'draw' | 'pulse' | 'orbit' | 'sweep';
}

export interface MotionConnectorLayer extends MotionLayerBase {
  kind: 'connector';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx?: number; // optional quadratic bezier control point x
  cy?: number; // optional quadratic bezier control point y
  color?: string;
  strokeWidth?: number;
  arrow?: boolean;
  dashed?: boolean;
  pulse?: boolean;
}

export interface MotionCounterLayer extends MotionLayerBase {
  kind: 'counter';
  from: number;
  to: number;
  prefix?: string;
  suffix?: string;
  label?: string;
  decimals?: number;
  x: number;
  y: number;
  size?: number;
  color?: string;
}

export interface MotionMeterLayer extends MotionLayerBase {
  kind: 'meter';
  x: number;
  y: number;
  w: number;
  h?: number;
  value: number; // 0..1
  label?: string;
  valueLabel?: string;
  color?: string;
  trackColor?: string;
  segments?: number;
}

export interface MotionCardLayer extends MotionLayerBase {
  kind: 'card';
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
  body?: string;
  eyebrow?: string;
  accent?: string;
  fill?: string;
  stroke?: string;
  strikethrough?: boolean;
  checkMark?: boolean;
  enterFrom?: 'bottom' | 'left' | 'right' | 'scale';
}

export interface MotionParticlesLayer extends MotionLayerBase {
  kind: 'particles';
  style: 'motes' | 'rings' | 'bars' | 'grid-dots';
  count?: number;
  color?: string;
}

export type MotionSceneLayer =
  | MotionTextLayer
  | MotionShapeLayer
  | MotionConnectorLayer
  | MotionCounterLayer
  | MotionMeterLayer
  | MotionCardLayer
  | MotionParticlesLayer;

export interface MotionSceneSpec {
  concept?: string;
  backgroundStyle: 'solid' | 'gradient' | 'radial' | 'grid' | 'stripes' | 'spotlight';
  palette: MotionScenePalette;
  camera?: MotionSceneCamera;
  layers: MotionSceneLayer[];
}

export interface ReferenceAsset {
  id: string;
  kind: 'video' | 'image';
  name: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  thumbnailUrl?: string;
  /** Key used inside IndexedDB to retrieve raw uploaded media blob per project. */
  blobKey: string;
}

export interface ReferenceStyleDNA {
  summary: string;
  pacing: {
    minCutSec: number;
    maxCutSec: number;
    rhythmLabel: string;
  };
  palette: {
    background: string;
    surface: string;
    primaryText: string;
    accent: string;
    secondaryAccent: string;
  };
  typographyFeel: string;
  motionVocabulary: string;
  hookMechanics: string;
  energyLevel: 'calm' | 'balanced' | 'punchy' | 'kinetic';
  sourceCount: number;
  analyzedAt: number;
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
