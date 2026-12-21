export type VisualType = 'ai' | 'code';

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

export type MusicVibe = 'phonk' | 'synthwave' | 'lofi';

export type CaptionStyle = 'pop' | 'box' | 'none';

export type ContentAngle = 'build' | 'breakdown' | 'review';

export type StudioStep = 'idea' | 'scenes' | 'sound' | 'publish';

export interface HookOption {
  tag: string;
  text: string;
}

export interface Beat {
  id: string;
  duration: number;
  narration: string;
  visualType: VisualType;
  prompt: string;
  codeSnippet: string;
  sfx: SfxType;
  imageUrl?: string;
  imageStyle?: ImageStyle;
  negativePrompt?: string;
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
}

export interface PublishMetadata {
  title: string;
  caption: string;
  tags: string;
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
