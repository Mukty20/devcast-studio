import type {
  AudioRecommendation,
  Beat,
  CaptionOption,
  ContentAngle,
  GeminiVoiceName,
  HookOption,
  ImageEngine,
  ImageStyle,
  MotionAccent,
  MotionPreset,
  MotionSceneSpec,
  MusicVibe,
  PublishMetadata,
  ReferenceStyleDNA,
  SfxType,
  StudioProject,
  TransitionType,
  VisualType,
  VisualWorld,
} from '../types/studio';
import { sanitizeMotionScene } from '../engine/motionSceneRenderer';

export interface StoryBrief {
  thesis: string;
  tension: string;
  takeaway: string;
  emotionalArc?: string;
  visualMetaphor?: string;
  visualWorld?: VisualWorld;
  directorModel?: string;
}

export const MOTION_PRESET_OPTIONS: Array<{ id: MotionPreset; label: string; desc: string }> = [
  { id: 'code-wall', label: 'Focus Stream', desc: 'Drifting topic words locking onto one line' },
  { id: 'type-flip', label: 'Contrast Statement', desc: 'Dark/light polarity flip for plot twists' },
  { id: 'split-compare', label: 'Before vs After', desc: 'Stacked comparison cards with shift cue' },
  { id: 'orbit-outro', label: 'Horizon Close', desc: 'Expanding light rings & closing takeaway' },
  { id: 'receipt-card', label: 'Proof Sheet', desc: 'Structured breakdown card with circled total' },
  { id: 'ui-popup', label: 'Action Card', desc: 'Interactive card click & confirmation pulse' },
  { id: 'chapter-card', label: 'Chapter & Loop', desc: 'Bold chapter marker or focus bracket' },
  { id: 'kinetic-title', label: 'Kinetic Title', desc: 'Expressive animated headline & eyebrow' },
  { id: 'stat-counter', label: 'Stat Counter', desc: 'Counting number, arc & momentum bar' },
  { id: 'step-flow', label: 'Step Flow', desc: 'Sequential numbered story progression' },
  { id: 'node-network', label: 'System Map', desc: 'Connected cause-and-effect diagram' },
  { id: 'audio-pulse', label: 'Rhythm Pulse', desc: 'Reactive audio-driven emphasis bars' },
];

export interface DirectorRecipe {
  id: string;
  label: string;
  styleFamily: 'editorial' | 'kinetic-dev' | 'hybrid';
  promptBlueprint: string;
  motionSequence: MotionPreset[];
  outroPreset: MotionPreset;
  accentPalette: MotionAccent[];
}

export const DIRECTOR_RECIPES: DirectorRecipe[] = [
  {
    id: 'myth-vs-reality',
    label: 'Myth vs Reality',
    styleFamily: 'hybrid',
    promptBlueprint:
      'Storytelling Lens: Myth vs Reality. Open by stating the common belief everyone gets wrong, isolate the turning point where that belief breaks down, contrast the old myth directly against what actually happens using "split-compare", prove why with concrete details specific to this idea, and close with the one mindset shift the viewer leaves with.',
    motionSequence: ['type-flip', 'split-compare', 'receipt-card', 'chapter-card', 'orbit-outro'],
    outroPreset: 'orbit-outro',
    accentPalette: ['indigo', 'rose'],
  },
  {
    id: 'reverse-reveal',
    label: 'Reverse Reveal',
    styleFamily: 'editorial',
    promptBlueprint:
      'Storytelling Lens: Reverse Reveal (In Medias Res). Drop the viewer straight into the dramatic end result or surprising outcome FIRST, immediately plant a sharp question ("how did this happen?"), rewind through the 2–3 real decisions that caused it, spotlight the single pivotal moment, and resolve the opening question with emotional clarity.',
    motionSequence: ['chapter-card', 'code-wall', 'step-flow', 'stat-counter', 'kinetic-title'],
    outroPreset: 'kinetic-title',
    accentPalette: ['rose', 'amber'],
  },
  {
    id: 'hidden-mechanism',
    label: 'Hidden Mechanism',
    styleFamily: 'kinetic-dev',
    promptBlueprint:
      'Storytelling Lens: Hidden Mechanism. Reveal the invisible rule, system, or chain reaction operating behind the scenes of the user’s idea. Use visual metaphors and connected steps ("node-network", "code-wall" focus stream, "type-flip" perspective shifts) ONLY where they make the actual concept click instantaneously.',
    motionSequence: ['code-wall', 'node-network', 'type-flip', 'ui-popup', 'orbit-outro'],
    outroPreset: 'orbit-outro',
    accentPalette: ['indigo', 'cyan'],
  },
  {
    id: 'turning-point',
    label: 'Turning Point',
    styleFamily: 'hybrid',
    promptBlueprint:
      'Storytelling Lens: Turning Point Arc. Frame the idea around tension → mistake or obstacle → pivotal realization → transformation. Keep visuals human, cinematic, and earned—use AI imagery for atmosphere and emotion, and crisp motion graphics only when punctuating a decision, contrast, or takeaway.',
    motionSequence: ['chapter-card', 'type-flip', 'split-compare', 'audio-pulse', 'orbit-outro'],
    outroPreset: 'orbit-outro',
    accentPalette: ['cyan', 'rose'],
  },
  {
    id: 'proof-breakdown',
    label: 'Proof Breakdown',
    styleFamily: 'editorial',
    promptBlueprint:
      'Storytelling Lens: Proof Breakdown. Treat the user’s idea like an investigative mini-documentary: open with the stakes, lay out the concrete evidence or tradeoff breakdown ("receipt-card" only if real facts/costs/steps apply), highlight the overlooked detail ("code-wall" focus line), and end with an honest, nuanced verdict.',
    motionSequence: ['chapter-card', 'receipt-card', 'code-wall', 'split-compare', 'kinetic-title'],
    outroPreset: 'kinetic-title',
    accentPalette: ['amber', 'indigo'],
  },
  {
    id: 'sharp-thesis',
    label: 'Sharp Thesis',
    styleFamily: 'kinetic-dev',
    promptBlueprint:
      'Storytelling Lens: Sharp Thesis. Lead with an unforgettable, opinionated insight rooted strictly in the user’s idea. Build momentum with short escalating sentences, crisp visual polarity shifts ("type-flip"), a real-world concrete example, and a clean resonant closing question.',
    motionSequence: ['type-flip', 'stat-counter', 'split-compare', 'step-flow', 'orbit-outro'],
    outroPreset: 'orbit-outro',
    accentPalette: ['indigo', 'emerald'],
  },
];

const DIRECTOR_HISTORY_KEY = 'devcast_director_history_v1';

export type DirectorStyleMode = 'auto' | 'kinetic-dev' | 'editorial' | 'hybrid';

export function readDirectorHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(DIRECTOR_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}

function recordDirectorHistory(recipeId: string): void {
  try {
    const prev = readDirectorHistory().filter((id) => id !== recipeId);
    window.localStorage.setItem(DIRECTOR_HISTORY_KEY, JSON.stringify([recipeId, ...prev].slice(0, 4)));
  } catch {
    // Ignore storage errors
  }
}

export function pickDynamicDirectorRecipe(
  topicText: string,
  styleMode: DirectorStyleMode = 'auto',
  preferredRecipeId?: string,
): { recipe: DirectorRecipe; seed: number; recentRecipes: string[] } {
  const recent = typeof window !== 'undefined' ? readDirectorHistory() : [];

  if (preferredRecipeId) {
    const explicit = DIRECTOR_RECIPES.find((r) => r.id === preferredRecipeId);
    if (explicit) {
      recordDirectorHistory(explicit.id);
      return { recipe: explicit, seed: Math.floor(Math.random() * 999999) + 1, recentRecipes: recent };
    }
  }

  let pool = DIRECTOR_RECIPES;
  if (styleMode !== 'auto') {
    pool = DIRECTOR_RECIPES.filter((r) => r.styleFamily === styleMode);
  }
  const notLast = pool.filter((r) => r.id !== recent[0]);
  const fresh = pool.filter((r) => !recent.slice(0, 2).includes(r.id));
  const candidates = fresh.length > 0 ? fresh : notLast.length > 0 ? notLast : pool;

  // Bias gently on very first run for topic fit, then always rotate freshly
  let chosen = candidates[Math.floor(Math.random() * candidates.length)];
  if (recent.length === 0 && styleMode === 'auto') {
    const look = classifyTopicLook(topicText);
    const matched = candidates.filter((r) =>
      look === 'kinetic-dev' ? r.styleFamily === 'kinetic-dev' || r.styleFamily === 'hybrid' : r.styleFamily === 'editorial' || r.styleFamily === 'hybrid',
    );
    if (matched.length > 0) {
      chosen = matched[Math.floor(Math.random() * matched.length)];
    }
  }

  if (typeof window !== 'undefined') {
    recordDirectorHistory(chosen.id);
  }
  return {
    recipe: chosen,
    seed: Math.floor(Math.random() * 999999) + 1,
    recentRecipes: recent,
  };
}

export function classifyTopicLook(text: string): 'editorial' | 'kinetic-dev' {
  const lower = text.toLowerCase();
  const devHits = (lower.match(/\b(code|typescript|javascript|python|api|sql|react|server|deploy|bug|database|git|algorithm|shader|terminal|json|framework|software|endpoint|cache|docker|cloud|app|ui|ux|css|html|node)\b/g) ?? []).length;
  const editorialHits = (lower.match(/\b(money|client|price|business|story|freelance|income|sell|brand|mistake|career|life|history|truth|secret|lesson|market|profit|revenue|charge|viral|creator|audience)\b/g) ?? []).length;
  return editorialHits >= devHits ? 'editorial' : 'kinetic-dev';
}

export function extractHighlightWord(text: string): string {
  const money = text.match(/\$[\d,]+(?:\.\d+)?[kKmM]?|\b\d+(?:\.\d+)?[%xX]\b|\b\d+\s+in\s+\d+\b/);
  if (money) return money[0].toUpperCase();
  const num = text.match(/\b\d{2,}\b/);
  if (num) return num[0];
  const punchy = text
    .replace(/[^\w\s?]/g, '')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(this|that|with|from|your|about|here|just|they|them|have|been|will|into|what|when|most|more|than)$/i.test(w));
  const pick = punchy[punchy.length - 1] || punchy[0] || 'WATCH';
  return pick.toUpperCase().slice(0, 12);
}

export function scoreHookCandidate(text: string, formula = 'Curiosity Gap'): { score: number; reason: string } {
  let score = 74;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const reasons: string[] = [];

  if (/\$\d|\d+%|\d+x\b|\b\d+\b/.test(text)) {
    score += 9;
    reasons.push('specific number');
  }
  if (/\?/.test(text) || /\b(why|secret|nobody|truth|never|stop|mistake|cooked|actually|instead)\b/i.test(text)) {
    score += 6;
    reasons.push('strong curiosity gap');
  }
  if (words.length >= 6 && words.length <= 14) {
    score += 5;
    reasons.push('fast 2–3s spoken length');
  } else if (words.length > 18) {
    score -= 4;
  }
  if (/\b(i |my |you |your )\b/i.test(text)) {
    score += 4;
    reasons.push('direct personal stakes');
  }
  if (formula.toLowerCase().includes('stat') || formula.toLowerCase().includes('contrarian')) {
    score += 2;
  }

  return {
    score: Math.max(68, Math.min(98, score)),
    reason: reasons.length > 0 ? `Wins with ${reasons.slice(0, 2).join(' + ')}.` : 'Clear, direct opening hook.',
  };
}

function tightenBeatPacing(beats: Beat[]): Beat[] {
  const result: Beat[] = [];
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    const words = b.narration.trim().split(/\s+/).filter(Boolean);
    const shouldSplit =
      i > 0 &&
      i < beats.length - 1 &&
      result.length < 16 &&
      b.visualType === 'ai' &&
      words.length >= 22 &&
      b.duration >= 5.5;

    if (!shouldSplit) {
      result.push(b);
      continue;
    }

    const sentences = b.narration.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
    if (sentences.length >= 2) {
      const mid = Math.ceil(sentences.length / 2);
      const partA = sentences.slice(0, mid).join(' ');
      const partB = sentences.slice(mid).join(' ');
      const durA = Math.max(2.6, Math.round((b.duration * 0.5) * 10) / 10);
      const durB = Math.max(2.6, Math.round((b.duration - durA) * 10) / 10);
      result.push({ ...b, narration: partA, duration: durA });
      result.push({
        ...b,
        id: `${b.id}-cut`,
        narration: partB,
        duration: durB,
        visualType: 'motion',
        motionPreset: i % 2 === 0 ? 'kinetic-title' : 'chapter-card',
        motionHeadline: partB.split(/\s+/).slice(0, 4).join(' ').replace(/[.!?]+$/, ''),
        motionMetric: `PART 0${(i % 4) + 1}`,
        chapterNumber: String((i % 5) + 1).padStart(2, '0'),
        transition: 'slide-up',
        sfx: 'whoosh',
      });
    } else {
      result.push(b);
    }
  }
  return result.slice(0, 18);
}

export const MOTION_ACCENT_OPTIONS: Array<{ id: MotionAccent; label: string; swatch: string }> = [
  { id: 'indigo', label: 'Indigo', swatch: 'bg-indigo-400' },
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-400' },
  { id: 'cyan', label: 'Cyan', swatch: 'bg-cyan-400' },
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-400' },
  { id: 'rose', label: 'Rose', swatch: 'bg-rose-400' },
];

export type TargetDurationSec = 35 | 60 | 85;
export type OutroStyle = 'follow-question' | 'save-part2' | 'bold-verdict' | 'custom';

export const TARGET_DURATION_OPTIONS: Array<{ id: TargetDurationSec; label: string; desc: string }> = [
  { id: 35, label: '35s Fast', desc: '6 punchy beats' },
  { id: 60, label: '60s Full', desc: '8 complete beats' },
  { id: 85, label: '85s Deep', desc: '11 story beats' },
];

export const OUTRO_STYLE_OPTIONS: Array<{ id: OutroStyle; label: string; sample: string }> = [
  {
    id: 'follow-question',
    label: 'Follow + Question',
    sample: "What's your take on this? Drop a comment below and follow for more honest breakdowns.",
  },
  {
    id: 'save-part2',
    label: 'Save + Part 2',
    sample: "Save this so you don't lose it, comment Part 2 if you want the next chapter, and follow for more.",
  },
  {
    id: 'bold-verdict',
    label: 'Bold Verdict',
    sample: "That's the real story most people miss. Agree or disagree? Tell me below and hit follow.",
  },
  {
    id: 'custom',
    label: 'Custom Outro',
    sample: 'Write your own signature closing line.',
  },
];

function ensureSentencePunctuation(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return '';
  if (/[.!?]$/.test(cleaned)) return cleaned;
  return `${cleaned}.`;
}

function buildUniqueOutroLine(style: OutroStyle, subject: string, customOutro?: string): string {
  if (style === 'custom' && customOutro?.trim()) {
    return ensureSentencePunctuation(customOutro.trim());
  }
  const topic = subject.trim().slice(0, 48) || 'this story';
  if (style === 'save-part2') {
    return `Save this breakdown of ${topic} before you scroll, comment Part 2 if you want the next layer, and follow for more.`;
  }
  if (style === 'bold-verdict') {
    return `That is the part of ${topic} almost nobody talks about. Agree or disagree? Tell me what you think in the comments and follow for more.`;
  }
  return `So what do you think about ${topic}? Drop your take in the comments, and don't forget to follow for more stories like this.`;
}

function hasOutroCta(text: string): boolean {
  return /\b(follow|subscribe|comment|save this|share this|what do you think|let me know|drop your|part 2|hit that|stay tuned)\b/i.test(
    text,
  );
}

function ensureClosingOutroBeat(
  beats: Beat[],
  subject: string,
  outroStyle: OutroStyle = 'follow-question',
  customOutro?: string,
  appendOutro = true,
  outroPreset: MotionPreset = 'orbit-outro',
): Beat[] {
  if (beats.length === 0) return beats;
  const fixedBeats = beats.map((b) => ({
    ...b,
    narration: ensureSentencePunctuation(b.narration),
  }));
  const lastBeat = fixedBeats[fixedBeats.length - 1];
  if (!appendOutro || hasOutroCta(lastBeat.narration) || fixedBeats.length >= 16) {
    return fixedBeats;
  }
  const outroText = buildUniqueOutroLine(outroStyle, subject, customOutro);
  const outroDuration = Math.max(5, Math.min(8, Math.round(outroText.split(/\s+/).length / 2.5)));
  return [
    ...fixedBeats,
    {
      id: `beat-${Date.now()}-outro`,
      duration: outroDuration,
      narration: outroText,
      visualType: 'motion',
      motionPreset: outroPreset,
      lookVariant: outroPreset === 'orbit-outro' ? 'kinetic-dev' : 'editorial',
      motionHeadline: outroPreset === 'orbit-outro' ? 'Follow for more.' : 'Follow for more',
      motionMetric: outroPreset === 'orbit-outro' ? 'Built for' : 'YOUR TAKE?',
      motionPoints: outroPreset === 'orbit-outro' ? ['every idea.', 'every build.', 'every story.'] : undefined,
      motionAccent: 'indigo',
      visualReason: 'Signature animated outro closes the story cleanly and invites viewer comments.',
      imageStyle: 'minimal',
      prompt: 'Clean minimal closing frame inviting viewers to comment and follow, dark slate background, crisp lighting, no embedded text',
      codeSnippet: '',
      transition: 'crossfade',
      sfx: 'whoosh',
    },
  ];
}

export const TRANSITION_OPTIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'zoom', label: 'Zoom Punch' },
  { id: 'crossfade', label: 'Crossfade' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'flash', label: 'Flash Reveal' },
  { id: 'glitch', label: 'Glitch Cut' },
  { id: 'cut', label: 'Hard Cut' },
];

export function autoPairTransitionsAndSfx(
  beats: Beat[],
  preset: 'editorial' | 'dynamic' | 'tech',
): Beat[] {
  return beats.map((beat, idx) => {
    let transition: TransitionType = 'crossfade';
    let sfx: SfxType = 'whoosh';

    if (idx === 0 || beat.isColdOpen) {
      transition = preset === 'tech' ? 'flash' : 'zoom';
      sfx = 'subdrop';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'code-wall') {
      transition = 'glitch';
      sfx = 'keystroke';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'type-flip') {
      transition = 'flash';
      sfx = 'subdrop';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'split-compare') {
      transition = 'slide-left';
      sfx = 'whoosh';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'orbit-outro') {
      transition = 'crossfade';
      sfx = 'subdrop';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'ui-popup') {
      transition = 'zoom';
      sfx = 'keystroke';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'receipt-card') {
      transition = 'slide-up';
      sfx = 'whoosh';
    } else if (beat.visualType === 'motion' && beat.motionPreset === 'chapter-card') {
      transition = 'flash';
      sfx = 'subdrop';
    } else if (beat.visualType === 'code') {
      transition = preset === 'editorial' ? 'crossfade' : 'glitch';
      sfx = 'keystroke';
    } else if (idx === beats.length - 1) {
      transition = preset === 'dynamic' ? 'flash' : 'crossfade';
      sfx = preset === 'dynamic' ? 'subdrop' : 'whoosh';
    } else if (preset === 'editorial') {
      transition = idx % 2 === 0 ? 'crossfade' : 'slide-up';
      sfx = 'whoosh';
    } else {
      transition = idx % 2 === 1 ? 'slide-left' : 'zoom';
      sfx = transition === 'zoom' ? 'subdrop' : 'whoosh';
    }

    return { ...beat, transition, sfx };
  });
}

export const IMAGE_STYLE_OPTIONS: Array<{ id: ImageStyle; label: string }> = [
  { id: 'freeform', label: 'Freeform (Your Prompt)' },
  { id: 'photorealistic', label: 'Photorealistic' },
  { id: 'cinematic', label: 'Cinematic Film' },
  { id: 'anime', label: 'Anime / Manga' },
  { id: '3d', label: '3D Render' },
  { id: 'illustration', label: 'Editorial Illustration' },
  { id: 'watercolor', label: 'Watercolor' },
  { id: 'minimal', label: 'Minimal Flat Vector' },
  { id: 'oil-painting', label: 'Oil Painting' },
  { id: 'comic', label: 'Comic Book' },
  { id: 'pixel', label: 'Pixel Art' },
  { id: 'cyberpunk', label: 'Cyberpunk Neon' },
];

export const IMAGE_ENGINE_OPTIONS: Array<{ id: ImageEngine; label: string }> = [
  { id: 'auto', label: 'Auto (Best Free)' },
  { id: 'pollinations', label: 'Pollinations (Free Photo)' },
  { id: 'cloudflare', label: 'Cloudflare FLUX (Free Key)' },
  { id: 'gemini-svg', label: 'Gemini Vector Art' },
];

export const STUDIO_BROLL_PRESETS = [
  {
    id: 'desk',
    label: 'Dev Workstation',
    url: '/src/assets/images/broll_dev_desk_1796770769639.jpg',
  },
  {
    id: 'server',
    label: 'Server Rack',
    url: '/src/assets/images/broll_server_rack_1796770768786.jpg',
  },
  {
    id: 'terminal',
    label: 'Terminal Coding',
    url: '/src/assets/images/broll_laptop_terminal_1796770768316.jpg',
  },
  {
    id: 'chip',
    label: 'Silicon Circuit',
    url: '/src/assets/images/broll_chip_circuit_1796770768711.jpg',
  },
] as const;

export function isLegacyBrokenImageUrl(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes('gen.pollinations.ai') ||
    url.includes('image.pollinations.ai')
  );
}

export function buildFluxImageUrl(
  prompt: string,
  seed = 42,
  pollinationsKey?: string,
): string {
  if (pollinationsKey && pollinationsKey.trim().length > 0) {
    return `https://gen.pollinations.ai/image/${encodeURIComponent(
      prompt,
    )}?width=1080&height=1920&seed=${seed}&model=flux&key=${encodeURIComponent(
      pollinationsKey.trim(),
    )}`;
  }

  const lower = prompt.toLowerCase();
  if (lower.includes('server') || lower.includes('rack') || lower.includes('network')) {
    return STUDIO_BROLL_PRESETS[1].url;
  }
  if (lower.includes('chip') || lower.includes('silicon') || lower.includes('pcb') || lower.includes('hardware')) {
    return STUDIO_BROLL_PRESETS[3].url;
  }
  if (lower.includes('keyboard') || lower.includes('laptop') || lower.includes('terminal')) {
    return STUDIO_BROLL_PRESETS[2].url;
  }
  const idx = Math.abs(seed) % STUDIO_BROLL_PRESETS.length;
  return STUDIO_BROLL_PRESETS[idx].url;
}

function renderLocalPromptVisualDataUrl(prompt: string, seed: number): string {
  if (typeof document === 'undefined') {
    return STUDIO_BROLL_PRESETS[Math.abs(seed) % STUDIO_BROLL_PRESETS.length].url;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return STUDIO_BROLL_PRESETS[Math.abs(seed) % STUDIO_BROLL_PRESETS.length].url;
  }

  const palettes = [
    ['#09090b', '#1e1b4b', '#312e81', '#6366f1', '#10b981'],
    ['#09090b', '#0f172a', '#1e293b', '#38bdf8', '#818cf8'],
    ['#09090b', '#18181b', '#27272a', '#f59e0b', '#3b82f6'],
    ['#09090b', '#042f2e', '#115e59', '#10b981', '#38bdf8'],
  ];
  const palette = palettes[Math.abs(seed + prompt.length) % palettes.length];

  const bg = ctx.createLinearGradient(0, 0, 540, 960);
  bg.addColorStop(0, palette[0]);
  bg.addColorStop(0.5, palette[1]);
  bg.addColorStop(1, palette[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 540, 960);

  // Subtle architectural grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 540; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 960);
    ctx.stroke();
  }
  for (let y = 0; y <= 960; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(540, y);
    ctx.stroke();
  }

  // Focal atmospheric glow shifted by seed
  const cx = 180 + (seed % 180);
  const cy = 310 + ((seed * 7) % 180);
  const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 320);
  glow.addColorStop(0, `${palette[3]}66`);
  glow.addColorStop(0.55, `${palette[4]}22`);
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 540, 960);

  // Geometric layered studio rings & signal lines
  ctx.strokeStyle = `${palette[3]}88`;
  ctx.lineWidth = 2;
  for (let r = 70; r <= 210; r += 45) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let w = 0; w < 4; w++) {
    ctx.beginPath();
    ctx.strokeStyle = w % 2 === 0 ? `${palette[3]}aa` : `${palette[4]}88`;
    ctx.lineWidth = 2.5;
    const baseY = 470 + w * 26;
    for (let x = 28; x <= 512; x += 8) {
      const y = baseY + Math.sin(x * 0.02 + seed * 0.1 + w) * (22 + w * 6);
      if (x === 28) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
}

export interface GenerateSceneImageOptions {
  prompt: string;
  style?: ImageStyle;
  negativePrompt?: string;
  engine?: ImageEngine;
  seed?: number;
}

export interface GenerateSceneImageResult {
  imageUrl: string;
  source: 'cloudflare-flux' | 'pollinations' | 'hf-flux' | 'gemini-svg' | 'local-studio';
  notice?: string;
  error?: string;
  retryAfterSec?: number;
}

export async function generateSceneImage(
  promptOrOptions: string | GenerateSceneImageOptions,
  fallbackSeed = Math.floor(Math.random() * 900000) + 100,
): Promise<GenerateSceneImageResult> {
  const opts: GenerateSceneImageOptions =
    typeof promptOrOptions === 'string'
      ? { prompt: promptOrOptions, seed: fallbackSeed }
      : promptOrOptions;
  const seed = opts.seed ?? fallbackSeed;

  let serverNotice =
    'Generated local studio visual. Pick a studio photo below or upload an image anytime.';

  try {
    const res = await fetch('/api/ai/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: opts.prompt,
        style: opts.style ?? 'freeform',
        negativePrompt: opts.negativePrompt ?? '',
        engine: opts.engine ?? 'auto',
        seed,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      imageUrl?: string;
      source?: 'cloudflare-flux' | 'pollinations' | 'hf-flux' | 'gemini-svg';
      notice?: string;
      error?: string;
      retryAfterSec?: number;
    };
    if (res.ok && data.imageUrl) {
      return {
        imageUrl: data.imageUrl,
        source: data.source || 'pollinations',
        notice: data.notice,
        retryAfterSec: data.retryAfterSec,
      };
    }
    if (data.error) {
      serverNotice = data.error;
    }
    if (opts.engine && opts.engine !== 'auto') {
      return {
        imageUrl: '',
        source: 'local-studio',
        error: data.error || 'Image generation failed for the selected engine.',
        retryAfterSec: data.retryAfterSec,
      };
    }
  } catch {
    // Fall back to local studio render when auto mode encounters a network failure
  }

  return {
    imageUrl: renderLocalPromptVisualDataUrl(opts.prompt, seed),
    source: 'local-studio',
    notice: serverNotice,
  };
}

interface RawAiBeat {
  duration?: number;
  narration?: string;
  visualType?: string;
  visualReason?: string;
  visualKeywords?: string;
  imageStyle?: string;
  prompt?: string;
  codeSnippet?: string;
  transition?: string;
  sfx?: string;
  motionPreset?: string;
  motionHeadline?: string;
  motionMetric?: string;
  motionPoints?: string[];
  motionAccent?: string;
  lookVariant?: string;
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
  motionScene?: unknown;
  storyRole?: string;
  shotFraming?: string;
  resonanceNote?: string;
  cameraMotion?: string;
}

export type GeneratedProjectResult = Partial<StudioProject> & {
  storyBrief?: StoryBrief;
  activeLens?: string;
};

interface RawAiPayload {
  storyBrief?: {
    thesis?: string;
    tension?: string;
    takeaway?: string;
    emotionalArc?: string;
    visualMetaphor?: string;
    visualWorld?: Partial<VisualWorld>;
    directorModel?: string;
  };
  hooks?: Array<{
    tag?: string;
    formula?: string;
    text?: string;
    score?: number;
    reason?: string;
    openLoop?: string;
  }>;
  beats?: RawAiBeat[];
  musicVibe?: string;
  audioRecommendation?: Partial<AudioRecommendation>;
  metadata?: {
    title?: string;
    titleOptions?: string[];
    caption?: string;
    captionOptions?: Array<{ label?: string; text?: string }>;
    pinnedComment?: string;
    tags?: string;
  };
}

const VALID_STYLES = new Set<ImageStyle>([
  'freeform',
  'photorealistic',
  'cinematic',
  'anime',
  '3d',
  'illustration',
  'watercolor',
  'minimal',
  'oil-painting',
  'comic',
  'pixel',
  'cyberpunk',
]);

const VALID_VOICES = new Set<GeminiVoiceName>(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

const VALID_MOTION_PRESETS = new Set<MotionPreset>([
  'kinetic-title',
  'stat-counter',
  'step-flow',
  'node-network',
  'audio-pulse',
  'receipt-card',
  'ui-popup',
  'chapter-card',
  'code-wall',
  'type-flip',
  'split-compare',
  'orbit-outro',
]);

const VALID_MOTION_ACCENTS = new Set<MotionAccent>(['indigo', 'emerald', 'amber', 'rose', 'cyan']);

function normalizeVisualType(val: string | undefined): VisualType {
  if (val === 'code') return 'code';
  if (val === 'motion') return 'motion';
  return 'ai';
}

function normalizeMotionPreset(val: string | undefined): MotionPreset {
  if (val && VALID_MOTION_PRESETS.has(val as MotionPreset)) {
    return val as MotionPreset;
  }
  return 'kinetic-title';
}

function normalizeMotionAccent(val: string | undefined): MotionAccent {
  if (val && VALID_MOTION_ACCENTS.has(val as MotionAccent)) {
    return val as MotionAccent;
  }
  return 'indigo';
}

function normalizeImageStyle(val: string | undefined): ImageStyle {
  if (val && VALID_STYLES.has(val as ImageStyle)) {
    return val as ImageStyle;
  }
  return 'freeform';
}

const VALID_TRANSITIONS = new Set<TransitionType>([
  'cut',
  'crossfade',
  'zoom',
  'slide-left',
  'slide-up',
  'flash',
  'glitch',
]);

function normalizeTransition(
  val: string | undefined,
  visualType: VisualType,
  idx: number,
): TransitionType {
  if (val && VALID_TRANSITIONS.has(val as TransitionType)) {
    return val as TransitionType;
  }
  if (idx === 0) return 'zoom';
  if (visualType === 'code') return 'glitch';
  if (visualType === 'motion') return 'slide-up';
  return idx % 2 === 1 ? 'slide-left' : 'crossfade';
}

function normalizeSfx(val: string | undefined, idx: number, transition?: TransitionType): SfxType {
  if (val === 'none' || val === 'subdrop' || val === 'whoosh' || val === 'keystroke') {
    return val;
  }
  if (idx === 0 || transition === 'zoom' || transition === 'flash') return 'subdrop';
  if (transition === 'glitch') return 'keystroke';
  if (transition === 'slide-left' || transition === 'slide-up' || transition === 'crossfade') return 'whoosh';
  return 'none';
}

function normalizeVibe(val: string | undefined, angle: ContentAngle): MusicVibe {
  if (val === 'phonk' || val === 'synthwave' || val === 'lofi') return val;
  if (angle === 'review') return 'phonk';
  if (angle === 'build') return 'lofi';
  return 'synthwave';
}

function normalizeRecommendation(
  raw: Partial<AudioRecommendation> | undefined,
  angle: ContentAngle,
): AudioRecommendation | undefined {
  if (!raw?.recommendedSearch || !raw?.vibeReason) return undefined;
  const voice = raw.recommendedVoice && VALID_VOICES.has(raw.recommendedVoice)
    ? raw.recommendedVoice
    : 'Kore';
  return {
    recommendedSearch: raw.recommendedSearch.trim(),
    genreLabel: raw.genreLabel?.trim() || undefined,
    targetBpm: Number.isFinite(Number(raw.targetBpm))
      ? Math.max(60, Math.min(180, Math.round(Number(raw.targetBpm))))
      : undefined,
    trendingQueries: Array.isArray(raw.trendingQueries)
      ? raw.trendingQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 4)
      : undefined,
    creatorStyles: Array.isArray(raw.creatorStyles)
      ? raw.creatorStyles.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
      : undefined,
    vibeReason: raw.vibeReason.trim(),
    recommendedVoice: voice,
    voicePersona: raw.voicePersona?.trim() || 'Clear, engaging creator narration',
    voiceRate: Math.max(0.85, Math.min(1.25, Number(raw.voiceRate) || 1.03)),
    recommendedMusicVibe: normalizeVibe(raw.recommendedMusicVibe, angle),
    suggestedDuckLevel: Math.max(10, Math.min(45, Math.round(Number(raw.suggestedDuckLevel) || 22))),
    sfxTip: raw.sfxTip?.trim() || 'Open with a subtle sub-drop on Scene 1 and light whooshes on visual cuts.',
  };
}

function normalizeMetadata(raw: RawAiPayload['metadata']): PublishMetadata {
  const titleOptions = Array.isArray(raw?.titleOptions)
    ? raw.titleOptions.map((t) => t.trim()).filter(Boolean).slice(0, 3)
    : [];
  const captionOptions: CaptionOption[] = Array.isArray(raw?.captionOptions)
    ? raw.captionOptions
        .filter((c) => typeof c?.text === 'string' && c.text.trim().length > 0)
        .map((c, idx) => ({
          label: c.label?.trim() || ['Short & Punchy', 'Story / Value', 'Comment Trigger'][idx] || 'Option',
          text: c.text!.trim(),
        }))
        .slice(0, 3)
    : [];

  return {
    title: raw?.title?.trim() || titleOptions[0] || 'How this idea actually works',
    titleOptions,
    caption:
      raw?.caption?.trim() ||
      captionOptions[0]?.text ||
      'Breaking down the exact mechanism, tradeoffs, and takeaway behind this topic.\n\nWhat would you try first?',
    captionOptions,
    pinnedComment: raw?.pinnedComment?.trim() || 'What part of this surprised you the most? Drop your take below.',
    tags: raw?.tags?.trim() || '#storytelling #explainer #learnontiktok #creators #shorts',
  };
}

function normalizeAiPayload(
  parsed: RawAiPayload,
  angle: ContentAngle,
  pollinationsKey?: string,
  exactQuestion?: string,
): GeneratedProjectResult {
  const defaultFormulas = ['Stat Shock', 'Contrarian', 'Stakes', 'Open Loop'];
  const hooks: HookOption[] = Array.isArray(parsed.hooks)
    ? parsed.hooks
        .slice(0, 4)
        .filter((h) => typeof h?.text === 'string' && h.text.trim().length > 0)
        .map((h, i) => {
          const text = h.text!.trim();
          const formula = h.formula?.trim() || h.tag?.trim() || defaultFormulas[i] || 'Hook';
          const fallbackScore = scoreHookCandidate(text, formula);
          const aiScore = Number(h.score);
          return {
            tag: h.tag?.trim() || formula,
            formula,
            text,
            score: Number.isFinite(aiScore) && aiScore >= 50 && aiScore <= 100
              ? Math.round(aiScore)
              : fallbackScore.score,
            reason: h.reason?.trim() || fallbackScore.reason,
            openLoop: h.openLoop?.trim() || 'Watch till the end for the real takeaway.',
          };
        })
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    : [];

  const combinedText = (parsed.beats ?? []).map((b) => b.narration || '').join(' ');
  const defaultLook = classifyTopicLook(combinedText);

  const rawBeats: Beat[] = Array.isArray(parsed.beats)
    ? parsed.beats.slice(0, 18).map((b, idx) => {
        const prompt =
          b.prompt?.trim() ||
          'Editorial vertical 9:16 visual capturing the core subject with natural lighting and crisp composition';
        const visualType = normalizeVisualType(b.visualType);
        const transition = normalizeTransition(b.transition, visualType, idx);
        const narration = ensureSentencePunctuation(b.narration?.trim() || 'Watch closely how this unfolds.');
        const lookVariant: 'editorial' | 'kinetic-dev' =
          b.lookVariant === 'editorial' || b.lookVariant === 'kinetic-dev'
            ? b.lookVariant
            : defaultLook;
        const isColdOpen = Boolean(b.isColdOpen) || idx === 0;
        const motionPreset = normalizeMotionPreset(b.motionPreset);
        const highlightWord = b.highlightWord?.trim() || (isColdOpen ? extractHighlightWord(narration) : undefined);

        return {
          id: `beat-${Date.now()}-${idx}`,
          duration: Math.max(2.2, Math.min(14, Number(b.duration) || (idx === 0 ? 3.5 : 4.2))),
          narration,
          visualType,
          visualReason:
            b.visualReason?.trim() ||
            (visualType === 'code'
              ? 'Code card highlights the exact implementation cleanly.'
              : visualType === 'motion'
                ? 'Animated motion graphic emphasizes the key idea dynamically.'
                : 'Generated scene image anchors attention on the subject.'),
          visualKeywords: b.visualKeywords?.trim() || undefined,
          imageStyle: normalizeImageStyle(b.imageStyle),
          prompt,
          codeSnippet:
            visualType === 'code'
              ? b.codeSnippet?.trim() || `// Core logic\nexport function run() {\n  return true;\n}`
              : b.codeSnippet?.trim() || '',
          transition,
          sfx: normalizeSfx(b.sfx, idx, transition),
          imageUrl:
            visualType === 'ai'
              ? buildFluxImageUrl(prompt, 100 + idx * 17, pollinationsKey)
              : undefined,
          lookVariant,
          isColdOpen,
          highlightWord,
          motionPreset,
          motionHeadline:
            b.motionHeadline?.trim() ||
            narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 5).join(' ') ||
            'Key Takeaway',
          motionMetric: b.motionMetric?.trim() || undefined,
          motionAccent: normalizeMotionAccent(b.motionAccent || (lookVariant === 'editorial' ? 'rose' : 'indigo')),
          motionPoints: Array.isArray(b.motionPoints)
            ? b.motionPoints
                .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
                .slice(0, 4)
            : undefined,
          paperTitle: b.paperTitle?.trim() || undefined,
          paperSubtitle: b.paperSubtitle?.trim() || undefined,
          paperTotal: b.paperTotal?.trim() || undefined,
          paperCircled: typeof b.paperCircled === 'boolean' ? b.paperCircled : motionPreset === 'receipt-card',
          uiTitle: b.uiTitle?.trim() || undefined,
          uiActionLabel: b.uiActionLabel?.trim() || undefined,
          uiDoneLabel: b.uiDoneLabel?.trim() || undefined,
          chapterNumber: b.chapterNumber?.trim() || undefined,
          focusSlot: Number.isFinite(Number(b.focusSlot)) && Number(b.focusSlot) > 0 ? Math.round(Number(b.focusSlot)) : undefined,
          focusTotal: Number.isFinite(Number(b.focusTotal)) && Number(b.focusTotal) > 0 ? Math.round(Number(b.focusTotal)) : undefined,
          motionScene: sanitizeMotionScene(b.motionScene) ?? undefined,
          storyRole: b.storyRole?.trim() || undefined,
          shotFraming: b.shotFraming?.trim() || undefined,
          resonanceNote: b.resonanceNote?.trim() || undefined,
          cameraMotion: b.cameraMotion?.trim() || undefined,
        };
      })
    : [];

  const cleanQuestion = exactQuestion?.trim();
  if (cleanQuestion) {
    if (hooks.length > 0) {
      hooks[0] = { ...hooks[0], text: cleanQuestion, tag: 'Your Question' };
    } else {
      hooks.push({
        tag: 'Your Question',
        formula: 'Question Open',
        text: cleanQuestion,
        score: 94,
        reason: 'Opens directly with the exact question the viewer wants answered.',
        openLoop: 'Stay for the direct answer and why it matters.',
      });
    }
    if (rawBeats.length > 0) {
      rawBeats[0] = {
        ...rawBeats[0],
        narration: cleanQuestion,
        isColdOpen: true,
      };
    }
  }

  const beats = tightenBeatPacing(rawBeats);
  const metadata = normalizeMetadata(parsed.metadata);
  const recommendation = normalizeRecommendation(parsed.audioRecommendation, angle);
  const rawBrief = parsed.storyBrief;
  const storyBrief: StoryBrief | undefined =
    rawBrief && (rawBrief.thesis?.trim() || rawBrief.tension?.trim() || rawBrief.takeaway?.trim())
      ? {
          thesis: rawBrief.thesis?.trim() || '',
          tension: rawBrief.tension?.trim() || '',
          takeaway: rawBrief.takeaway?.trim() || '',
          emotionalArc: rawBrief.emotionalArc?.trim() || undefined,
          visualMetaphor: rawBrief.visualMetaphor?.trim() || undefined,
          directorModel: rawBrief.directorModel?.trim() || undefined,
          visualWorld:
            rawBrief.visualWorld &&
            (rawBrief.visualWorld.colorMood || rawBrief.visualWorld.lighting || rawBrief.visualWorld.styleDirective)
              ? {
                  colorMood: rawBrief.visualWorld.colorMood?.trim() || '',
                  lighting: rawBrief.visualWorld.lighting?.trim() || '',
                  cameraLanguage: rawBrief.visualWorld.cameraLanguage?.trim() || '',
                  recurringMotif: rawBrief.visualWorld.recurringMotif?.trim() || '',
                  styleDirective: rawBrief.visualWorld.styleDirective?.trim() || '',
                  avoidCliches: rawBrief.visualWorld.avoidCliches?.trim() || undefined,
                }
              : undefined,
        }
      : undefined;

  return {
    hooks,
    beats,
    musicVibe: normalizeVibe(parsed.musicVibe, angle),
    recommendation,
    metadata,
    storyBrief,
  };
}

export async function generatePublishMetadata(
  rawInput: string,
  scriptText: string,
  angle: ContentAngle,
): Promise<PublishMetadata | null> {
  try {
    const res = await fetch('/api/ai/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawInput, scriptText, angle }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RawAiPayload['metadata'];
    return normalizeMetadata(data);
  } catch {
    return null;
  }
}

function extractSubject(rawInput: string): string {
  const cleaned = rawInput.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'this architecture pattern';
  const firstSentence = cleaned.split(/[.!?\n]/)[0]?.trim() || cleaned;
  if (firstSentence.length <= 44) return firstSentence;
  return `${firstSentence.slice(0, 41)}...`;
}

function extractCodeSnippet(rawInput: string): string {
  const lines = rawInput
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  if (lines.length >= 3 && /[{}();=<>]/.test(rawInput)) {
    return lines
      .slice(0, 8)
      .map((l) => (l.length > 42 ? `${l.slice(0, 39)}...` : l))
      .join('\n');
  }
  return `// Zero-cost local pipeline\nconst stream = canvas.captureStream(30);\nconst audio = engine.getExportStream();\n\nconst rec = new MediaRecorder(\n  new MediaStream([...stream.getTracks(),\n    ...(audio?.getTracks() ?? [])])\n);\nrec.start();`;
}

function buildDynamicBeatByPreset(
  preset: MotionPreset,
  id: string,
  subject: string,
  code: string,
  accent: MotionAccent,
  look: 'editorial' | 'kinetic-dev',
  prompt1: string,
  outroStyle: OutroStyle,
  customOutro?: string,
): Beat {
  const shortSub = subject.split(/\s+/).slice(0, 4).join(' ');
  if (preset === 'code-wall') {
    return {
      id,
      duration: 3.8,
      narration: `The single detail inside ${subject} that changes everything is easy to miss at first.`,
      visualType: 'motion',
      motionPreset: 'code-wall',
      lookVariant: look,
      motionHeadline: shortSub,
      motionMetric: 'KEY MOMENT',
      motionAccent: accent,
      visualKeywords: `Zooming in on ${shortSub}`,
      transition: 'zoom',
      sfx: 'subdrop',
      prompt: prompt1,
      codeSnippet: code,
    };
  }
  if (preset === 'type-flip') {
    return {
      id,
      duration: 4.2,
      narration: `Most people look at ${subject} backwards until one clear shift flips the picture.`,
      visualType: 'motion',
      motionPreset: 'type-flip',
      lookVariant: look,
      motionHeadline: `Re-thinking ${shortSub}`,
      motionMetric: 'THE SHIFT',
      motionPoints: [`Not just ${shortSub}.`, 'The real tension.'],
      motionAccent: accent,
      transition: 'flash',
      sfx: 'subdrop',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'split-compare') {
    return {
      id,
      duration: 4.4,
      narration: `Notice the difference between reacting to ${subject} and actually understanding why it works.`,
      visualType: 'motion',
      motionPreset: 'split-compare',
      lookVariant: look,
      motionHeadline: `${shortSub}: Two Perspectives`,
      uiTitle: 'SURFACE VIEW',
      uiActionLabel: `Guessing at ${shortSub}`,
      uiDoneLabel: 'Misses the root cause',
      paperTitle: 'REAL STORY',
      paperTotal: `Seeing how it actually works`,
      paperSubtitle: 'Clearer decisions every time',
      motionAccent: accent,
      transition: 'slide-up',
      sfx: 'whoosh',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'receipt-card') {
    return {
      id,
      duration: 4.5,
      narration: `When you lay ${subject} out honestly, the tradeoff becomes impossible to ignore.`,
      visualType: 'motion',
      motionPreset: 'receipt-card',
      lookVariant: 'editorial',
      motionHeadline: `${shortSub} Breakdown`,
      paperTitle: shortSub.toUpperCase().slice(0, 20),
      paperSubtitle: 'REALITY CHECK',
      paperTotal: 'ONE KEY SHIFT',
      paperCircled: true,
      motionPoints: ['Surface effort | High', 'Core bottleneck | Unseen', 'Clear strategy | Focused'],
      transition: 'slide-up',
      sfx: 'whoosh',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'ui-popup') {
    return {
      id,
      duration: 4.2,
      narration: `Once the insight clicks, turning ${subject} into action takes one deliberate move.`,
      visualType: 'motion',
      motionPreset: 'ui-popup',
      lookVariant: look,
      motionHeadline: `Put ${shortSub} into motion`,
      motionMetric: 'NEXT STEP',
      uiTitle: shortSub.toUpperCase().slice(0, 22),
      uiActionLabel: 'Try the shift',
      uiDoneLabel: 'In motion ✓',
      transition: 'zoom',
      sfx: 'keystroke',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'chapter-card') {
    return {
      id,
      duration: 3.6,
      narration: `Pay attention to the third part of ${subject}—that is where the real lesson lands.`,
      visualType: 'motion',
      motionPreset: 'chapter-card',
      lookVariant: look,
      motionHeadline: `What matters in ${shortSub}`,
      motionMetric: 'OPEN LOOP',
      focusTotal: 3,
      focusSlot: 3,
      transition: 'flash',
      sfx: 'subdrop',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'orbit-outro') {
    return {
      id,
      duration: 5.5,
      narration: buildUniqueOutroLine(outroStyle, subject, customOutro),
      visualType: 'motion',
      motionPreset: 'orbit-outro',
      lookVariant: look,
      motionHeadline: `What is your take?`,
      motionMetric: 'YOUR TURN',
      motionPoints: ['Drop your view below', 'Follow for more stories'],
      motionAccent: accent,
      transition: 'crossfade',
      sfx: 'whoosh',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'stat-counter') {
    return {
      id,
      duration: 4.0,
      narration: `That shift quietly compounds every single time you apply it to ${subject}.`,
      visualType: 'motion',
      motionPreset: 'stat-counter',
      lookVariant: look,
      motionHeadline: shortSub,
      motionMetric: '3X',
      motionAccent: accent,
      transition: 'zoom',
      sfx: 'subdrop',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'node-network') {
    return {
      id,
      duration: 4.6,
      narration: `Everything in ${subject} connects back to a single cause-and-effect loop.`,
      visualType: 'motion',
      motionPreset: 'node-network',
      lookVariant: look,
      motionHeadline: `How ${shortSub} Connects`,
      motionPoints: ['Starting assumption', 'The turning point', 'Lasting outcome'],
      motionAccent: accent,
      transition: 'slide-left',
      sfx: 'whoosh',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  if (preset === 'audio-pulse') {
    return {
      id,
      duration: 3.8,
      narration: `Once you notice this tension in ${subject}, you cannot unsee it.`,
      visualType: 'motion',
      motionPreset: 'audio-pulse',
      lookVariant: look,
      motionHeadline: shortSub,
      motionMetric: 'KEY MOMENT',
      motionAccent: accent,
      transition: 'flash',
      sfx: 'subdrop',
      prompt: prompt1,
      codeSnippet: '',
    };
  }
  return {
    id,
    duration: 4.6,
    narration: `The biggest misconception about ${subject} is treating it like a surface detail.`,
    visualType: 'motion',
    motionPreset: 'kinetic-title',
    lookVariant: look,
    motionHeadline: shortSub,
    motionMetric: 'CORE IDEA',
    motionAccent: accent,
    prompt: prompt1,
    codeSnippet: '',
    sfx: 'whoosh',
    transition: 'slide-up',
  };
}

function buildDeterministicFallback(
  rawInput: string,
  angle: ContentAngle,
  pollinationsKey?: string,
  recipe?: DirectorRecipe,
  outroStyle: OutroStyle = 'follow-question',
  customOutro?: string,
  exactQuestion?: string,
): Partial<StudioProject> {
  const subject = extractSubject(rawInput);
  const code = extractCodeSnippet(rawInput);
  const activeRecipe = recipe ?? pickDynamicDirectorRecipe(rawInput, 'auto').recipe;
  const look: 'editorial' | 'kinetic-dev' =
    activeRecipe.styleFamily === 'kinetic-dev'
      ? 'kinetic-dev'
      : activeRecipe.styleFamily === 'editorial'
        ? 'editorial'
        : classifyTopicLook(rawInput);

  const hooksByAngle: Record<ContentAngle, HookOption[]> = {
    build: [
      { tag: 'Builder Proof', formula: 'Confessional Stakes', text: `I replaced five paid tools for ${subject} in one local workspace.` },
      { tag: 'Contrarian', formula: 'Contrarian Claim', text: `Most devs overcomplicate ${subject}—here is the 20-line fix.` },
      { tag: 'Stat Shock', formula: 'Stat Shock', text: `How I cut ${subject} time by 70% with zero monthly cost.` },
      { tag: 'Open Loop', formula: 'Open Loop', text: `Watch till step 3 on ${subject}—that single shift changes everything.` },
    ],
    review: [
      { tag: 'Contrarian', formula: 'Contrarian Claim', text: `Stop paying subscriptions for ${subject} before seeing this setup.` },
      { tag: 'Stakes', formula: 'Confessional Stakes', text: `I benchmarked ${subject} on real work—the bottleneck surprised me.` },
      { tag: 'Stat Shock', formula: 'Stat Shock', text: `1 in 5 creators actually get ${subject} right on the first try.` },
      { tag: 'Open Loop', formula: 'Open Loop', text: `The honest tradeoff nobody mentions about ${subject} hits at step 3.` },
    ],
    breakdown: [
      { tag: 'Stat Shock', formula: 'Stat Shock', text: `Why ${subject} feels instant when 90% of setups lag here.` },
      { tag: 'Open Loop', formula: 'Open Loop', text: `Here is how ${subject} actually works—wait for the final twist.` },
      { tag: 'Contrarian', formula: 'Contrarian Claim', text: `Everyone teaches ${subject} backwards. Flip this one step.` },
      { tag: 'Stakes', formula: 'Confessional Stakes', text: `I broke ${subject} three times before discovering this mental model.` },
    ],
  };

  // Shuffle hooks dynamically so repeated generations feel distinct
  const rawHooks = [...hooksByAngle[angle]];
  for (let i = rawHooks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rawHooks[i], rawHooks[j]] = [rawHooks[j], rawHooks[i]];
  }
  const hooks = rawHooks.map((h) => {
    const formula = h.formula || h.tag;
    const graded = scoreHookCandidate(h.text, formula);
    return {
      ...h,
      formula,
      score: Math.min(98, graded.score + Math.floor(Math.random() * 4)),
      reason: graded.reason,
      openLoop: 'Pay close attention to #3—that is where everything flips.',
    };
  });
  hooks.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (exactQuestion && exactQuestion.trim()) {
    const q = exactQuestion.trim();
    hooks[0] = {
      tag: 'Your Question',
      formula: 'Question Open',
      text: q,
      score: 95,
      reason: 'Starts verbatim with your exact question to hook curious viewers immediately.',
      openLoop: 'Watch to get the direct answer.',
    };
  }

  const prompt1 =
    look === 'kinetic-dev'
      ? `Crisp dark minimalist developer studio with electric cobalt monitor glow, architectural shadows, 9:16 vertical`
      : `Moody cinematic editorial portrait and glowing display lighting, dramatic cobalt and amber rim light, shallow depth of field, 9:16 vertical`;

  const ts = Date.now();
  const palette = activeRecipe.accentPalette;
  const pickAccent = (i: number): MotionAccent => palette[i % palette.length] ?? 'indigo';

  const openerIsCodeWall = activeRecipe.id === 'hidden-mechanism';
  const openerIsTypeFlip = activeRecipe.id === 'myth-vs-reality' || activeRecipe.id === 'sharp-thesis';

  const firstBeat: Beat = openerIsCodeWall
    ? {
        id: `beat-${ts}-0`,
        duration: 3.4,
        narration: ensureSentencePunctuation(hooks[0].text),
        visualType: 'motion',
        motionPreset: 'code-wall',
        lookVariant: 'kinetic-dev',
        isColdOpen: true,
        highlightWord: extractHighlightWord(hooks[0].text),
        motionHeadline: extractHighlightWord(hooks[0].text),
        motionMetric: 'ts',
        motionAccent: pickAccent(0),
        visualKeywords: 'OPENING HOOK',
        transition: 'glitch',
        sfx: 'subdrop',
        prompt: prompt1,
        codeSnippet: code,
      }
    : openerIsTypeFlip
      ? {
          id: `beat-${ts}-0`,
          duration: 3.4,
          narration: ensureSentencePunctuation(hooks[0].text),
          visualType: 'motion',
          motionPreset: 'type-flip',
          lookVariant: 'kinetic-dev',
          isColdOpen: true,
          highlightWord: extractHighlightWord(hooks[0].text),
          motionHeadline: hooks[0].text.split(/\s+/).slice(0, 3).join(' '),
          motionMetric: 'HOOK',
          motionPoints: [hooks[0].text.split(/\s+/).slice(0, 3).join(' '), extractHighlightWord(hooks[0].text)],
          motionAccent: pickAccent(0),
          transition: 'flash',
          sfx: 'subdrop',
          prompt: prompt1,
          codeSnippet: '',
        }
      : {
          id: `beat-${ts}-0`,
          duration: 3.4,
          narration: ensureSentencePunctuation(hooks[0].text),
          visualType: 'ai',
          prompt: prompt1,
          codeSnippet: code,
          sfx: 'subdrop',
          transition: 'zoom',
          lookVariant: look,
          isColdOpen: true,
          highlightWord: extractHighlightWord(hooks[0].text),
          motionHeadline: 'BEFORE YOU SCROLL',
          imageUrl: buildFluxImageUrl(prompt1, Math.floor(Math.random() * 800) + 100, pollinationsKey),
        };

  const middlePresets = activeRecipe.motionSequence.slice(0, -1);
  const generatedMiddle: Beat[] = middlePresets.map((preset, i) =>
    buildDynamicBeatByPreset(
      preset,
      `beat-${ts}-${i + 1}`,
      subject,
      code,
      pickAccent(i + 1),
      look,
      prompt1,
      outroStyle,
      customOutro,
    ),
  );

  // Inject one visual breathing AI scene midway for rhythm
  const brollPrompt = `Clean minimalist architectural studio desk at blue hour with crisp geometric lighting, 9:16 vertical editorial composition`;
  generatedMiddle.splice(Math.min(3, generatedMiddle.length), 0, {
    id: `beat-${ts}-ai-mid`,
    duration: 4.0,
    narration: 'Every stage runs cleanly from start to finish with zero dropped momentum.',
    visualType: 'ai',
    lookVariant: look,
    prompt: brollPrompt,
    codeSnippet: code,
    sfx: 'whoosh',
    transition: 'crossfade',
    imageUrl: buildFluxImageUrl(brollPrompt, Math.floor(Math.random() * 800) + 200, pollinationsKey),
  });

  const outroBeat = buildDynamicBeatByPreset(
    activeRecipe.outroPreset,
    `beat-${ts}-end`,
    subject,
    code,
    pickAccent(0),
    look,
    prompt1,
    outroStyle,
    customOutro,
  );

  const beats: Beat[] = [firstBeat, ...generatedMiddle, outroBeat];
  const vibes: MusicVibe[] =
    activeRecipe.styleFamily === 'kinetic-dev' ? ['synthwave', 'phonk'] : ['lofi', 'synthwave'];
  const vibe = vibes[Math.floor(Math.random() * vibes.length)];

  return {
    hooks,
    beats,
    musicVibe: vibe,
    metadata: {
      title: `${subject} — ${activeRecipe.label}`,
      caption: `Breaking down ${subject} (${activeRecipe.label} cut).\n\nWhat do you think? Drop your take below and follow for more.`,
      tags: '#coding #storytelling #motiondesign #shorts #reels',
    },
  };
}

export async function generateProjectFromPrompt(
  rawInput: string,
  angle: ContentAngle,
  geminiKey: string,
  groqKey: string,
  pollinationsKey?: string,
  options?: {
    targetDurationSec?: TargetDurationSec;
    outroStyle?: OutroStyle;
    customOutro?: string;
    styleMode?: DirectorStyleMode;
    recipeId?: string;
    exactQuestion?: string;
    referenceDna?: ReferenceStyleDNA | null;
  },
): Promise<GeneratedProjectResult> {
  void geminiKey;
  const targetDurationSec = options?.targetDurationSec ?? 60;
  const outroStyle = options?.outroStyle ?? 'follow-question';
  const customOutro = options?.customOutro ?? '';
  const exactQuestion = options?.exactQuestion?.trim() || undefined;
  const referenceDna = options?.referenceDna ?? undefined;
  const { recipe, seed, recentRecipes } = pickDynamicDirectorRecipe(
    rawInput,
    options?.styleMode ?? 'auto',
    options?.recipeId,
  );

  try {
    const res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rawInput,
        angle,
        targetDurationSec,
        outroStyle,
        customOutro,
        generationSeed: seed,
        recipeId: recipe.id,
        recipeLabel: recipe.label,
        recipeBlueprint: recipe.promptBlueprint,
        recipeStyleFamily: recipe.styleFamily,
        recentRecipes,
        exactQuestion,
        referenceDna,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as RawAiPayload;
      const normalized = normalizeAiPayload(data, angle, pollinationsKey, exactQuestion);
      if (normalized.beats && normalized.beats.length > 0) {
        return {
          ...normalized,
          activeLens: recipe.label,
          beats: ensureClosingOutroBeat(
            normalized.beats,
            extractSubject(rawInput),
            outroStyle,
            customOutro,
            true,
            recipe.outroPreset,
          ),
        };
      }
    }
  } catch {
    // Proceed to secondary provider or deterministic local fallback
  }

  if (groqKey && groqKey.trim().length > 0) {
    try {
      const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey.trim()}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Return strict JSON with keys: hooks (array of 3 {tag, text}), beats (array of 4 {duration, narration, visualType: "ai"|"code", prompt, codeSnippet, sfx: "none"|"subdrop"|"whoosh"|"keystroke"}), musicVibe ("phonk"|"synthwave"|"lofi"), metadata ({title, caption, tags}).',
            },
            {
              role: 'user',
              content: `Angle: ${angle}\nInput: ${rawInput.slice(0, 4000)}`,
            },
          ],
        }),
      });

      if (groqRes.ok) {
        const groqJson = (await groqRes.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = groqJson.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as RawAiPayload;
          const normalized = normalizeAiPayload(parsed, angle, pollinationsKey);
          if (normalized.beats && normalized.beats.length > 0) {
            return normalized;
          }
        }
      }
    } catch {
      // Fall back to deterministic generator
    }
  }

  return buildDeterministicFallback(rawInput, angle, pollinationsKey, recipe, outroStyle, customOutro, exactQuestion);
}

export function stripSubtitleTimestamps(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/^WEBVTT.*$/gim, '')
    .replace(/^NOTE\s.*$/gim, '')
    .replace(/^\d+\s*$/gm, '')
    .replace(/\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}[^\n]*/g, '')
    .replace(/\d{1,2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}[,.]\d{3}[^\n]*/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildLocalScriptStoryboard(
  cleanedScript: string,
  angle: ContentAngle,
  pollinationsKey?: string,
): Partial<StudioProject> {
  const paragraphs = cleanedScript
    .split(/\n{2,}|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const chunks: string[] = [];
  let current = '';
  for (const seg of paragraphs) {
    const candidate = current ? `${current} ${seg}` : seg;
    const wordCount = candidate.split(/\s+/).filter(Boolean).length;
    if (current && wordCount > 24 && chunks.length < 15) {
      chunks.push(current);
      current = seg;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  const finalChunks = chunks.length > 0 ? chunks.slice(0, 16) : [cleanedScript];
  const beats: Beat[] = finalChunks.map((narration, idx) => {
    const words = narration.split(/\s+/).filter(Boolean).length;
    const duration = Math.max(4, Math.min(14, Math.round(words / 2.5) || 5));
    const hasCodeHint = /```|const |function |SELECT |npm |import |=>/i.test(narration);
    const visualType: VisualType = hasCodeHint ? 'code' : 'ai';
    const headline = narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 6).join(' ') || `Scene ${idx + 1}`;
    const prompt = `Editorial vertical 9:16 visual illustrating: ${headline}. Crisp lighting, expressive composition, no embedded text.`;
    return {
      id: `beat-${Date.now()}-${idx}`,
      duration,
      narration,
      visualType,
      visualReason:
        visualType === 'code'
          ? 'Code card highlights the technical snippet referenced in this line.'
          : 'Bespoke scene visual reinforces the spoken idea.',
      imageStyle: 'cinematic',
      prompt,
      codeSnippet: hasCodeHint ? narration.slice(0, 240) : '',
      sfx: idx === 0 ? 'subdrop' : idx % 2 === 1 ? 'whoosh' : 'none',
      imageUrl: visualType === 'ai' ? buildFluxImageUrl(prompt, 300 + idx * 19, pollinationsKey) : undefined,
    };
  });

  const openingHook = finalChunks[0]?.split(/[.!?]/)[0]?.trim() || extractSubject(cleanedScript);
  const vibe: MusicVibe =
    angle === 'review' ? 'phonk' : angle === 'build' ? 'lofi' : 'synthwave';

  return {
    hooks: [
      { tag: 'Your Opening Line', text: openingHook },
      { tag: 'Curiosity Angle', text: `Wait until you hear how this plays out: ${openingHook}` },
      { tag: 'Direct Takeaway', text: extractSubject(cleanedScript) },
    ],
    beats,
    musicVibe: vibe,
    metadata: {
      title: extractSubject(cleanedScript).slice(0, 60),
      caption: `${openingHook}\n\nWhat do you think about this take?`,
      tags: '#shorts #reels #tiktok #storytelling #creator',
    },
  };
}

export async function generateProjectFromScript(
  rawScript: string,
  angle: ContentAngle,
  pollinationsKey?: string,
  options?: {
    appendOutro?: boolean;
    outroStyle?: OutroStyle;
    customOutro?: string;
    styleMode?: DirectorStyleMode;
    recipeId?: string;
    exactQuestion?: string;
    referenceDna?: ReferenceStyleDNA | null;
  },
): Promise<GeneratedProjectResult> {
  const cleaned = stripSubtitleTimestamps(rawScript);
  if (!cleaned) {
    throw new Error('Please paste or upload a non-empty script.');
  }
  const appendOutro = options?.appendOutro !== false;
  const outroStyle = options?.outroStyle ?? 'follow-question';
  const customOutro = options?.customOutro ?? '';
  const exactQuestion = options?.exactQuestion?.trim() || undefined;
  const referenceDna = options?.referenceDna ?? undefined;
  const { recipe, seed, recentRecipes } = pickDynamicDirectorRecipe(
    cleaned,
    options?.styleMode ?? 'auto',
    options?.recipeId,
  );

  try {
    const res = await fetch('/api/ai/script-to-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scriptText: cleaned,
        angle,
        appendOutro,
        outroStyle,
        customOutro,
        generationSeed: seed,
        recipeId: recipe.id,
        recipeLabel: recipe.label,
        recipeBlueprint: recipe.promptBlueprint,
        recipeStyleFamily: recipe.styleFamily,
        recentRecipes,
        exactQuestion,
        referenceDna,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as RawAiPayload;
      const normalized = normalizeAiPayload(data, angle, pollinationsKey, exactQuestion);
      if (normalized.beats && normalized.beats.length > 0) {
        return {
          ...normalized,
          activeLens: recipe.label,
          beats: ensureClosingOutroBeat(
            normalized.beats,
            extractSubject(cleaned),
            outroStyle,
            customOutro,
            appendOutro,
            recipe.outroPreset,
          ),
        };
      }
    }
  } catch {
    // Fall back to local deterministic script splitter
  }

  const local = buildLocalScriptStoryboard(cleaned, angle, pollinationsKey);
  return {
    ...local,
    beats: ensureClosingOutroBeat(
      local.beats ?? [],
      extractSubject(cleaned),
      outroStyle,
      customOutro,
      appendOutro,
      recipe.outroPreset,
    ),
  };
}

export async function regenerateSceneMotion(
  beat: Beat,
  context: {
    prevNarration?: string;
    nextNarration?: string;
    storyBrief?: StoryBrief | null;
    referenceDna?: ReferenceStyleDNA | null;
  },
): Promise<MotionSceneSpec> {
  const res = await fetch('/api/ai/choreograph-scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      narration: beat.narration,
      visualReason: beat.visualReason,
      conceptHint: beat.motionHeadline,
      prevNarration: context.prevNarration,
      nextNarration: context.nextNarration,
      storyBrief: context.storyBrief ?? null,
      referenceDna: context.referenceDna ?? null,
      seed: Math.floor(Math.random() * 999999) + 1,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    let msg = `Motion regeneration failed (${res.status})`;
    try {
      const parsed = JSON.parse(txt);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (txt) msg = txt.slice(0, 140);
    }
    throw new Error(msg);
  }
  const data = (await res.json()) as { motionScene?: unknown };
  const clean = sanitizeMotionScene(data?.motionScene);
  if (!clean) {
    throw new Error('AI returned an empty motion blueprint. Please try again.');
  }
  return clean;
}

export interface StoryMatchBeatBlueprint {
  beatIndex: number;
  storyRole: string;
  recommendedVisualType: VisualType;
  imageStyle?: string;
  shotFraming: string;
  cameraMotion?: string;
  concreteVisualSubject: string;
  whyThisVisual: string;
  resonanceNote: string;
  imagePrompt: string;
  visualKeywords?: string;
}

export interface StoryMatchPlanResult {
  storyBrief: StoryBrief;
  beatBlueprints: StoryMatchBeatBlueprint[];
}

export async function rematchStoryVisuals(params: {
  sourceText: string;
  beats: Beat[];
  angle: ContentAngle;
  exactQuestion?: string;
  referenceDna?: ReferenceStyleDNA | null;
}): Promise<StoryMatchPlanResult> {
  const res = await fetch('/api/ai/story-match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceText: params.sourceText,
      angle: params.angle,
      exactQuestion: params.exactQuestion,
      referenceDna: params.referenceDna ?? null,
      beats: params.beats.map((b) => ({
        narration: b.narration,
        visualType: b.visualType,
      })),
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    let msg = `Visual matchmaking failed (${res.status})`;
    try {
      const parsed = JSON.parse(txt);
      if (parsed?.error) msg = parsed.error;
    } catch {
      if (txt) msg = txt.slice(0, 140);
    }
    throw new Error(msg);
  }

  const data = (await res.json()) as {
    plan?: {
      thesis?: string;
      tension?: string;
      takeaway?: string;
      emotionalArc?: string;
      visualMetaphor?: string;
      visualWorld?: VisualWorld;
      directorModel?: string;
      beatBlueprints?: StoryMatchBeatBlueprint[];
    };
  };
  const plan = data?.plan;
  if (!plan || !Array.isArray(plan.beatBlueprints) || plan.beatBlueprints.length === 0) {
    throw new Error('Story Director returned an empty visual plan. Please try again.');
  }

  return {
    storyBrief: {
      thesis: plan.thesis?.trim() || '',
      tension: plan.tension?.trim() || '',
      takeaway: plan.takeaway?.trim() || '',
      emotionalArc: plan.emotionalArc?.trim() || undefined,
      visualMetaphor: plan.visualMetaphor?.trim() || undefined,
      visualWorld: plan.visualWorld,
      directorModel: plan.directorModel?.trim() || undefined,
    },
    beatBlueprints: plan.beatBlueprints,
  };
}

