import type {
  Beat,
  ContentAngle,
  HookOption,
  ImageEngine,
  ImageStyle,
  MusicVibe,
  PublishMetadata,
  SfxType,
  StudioProject,
  VisualType,
} from '../types/studio';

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
    )}?width=540&height=960&seed=${seed}&model=flux&key=${encodeURIComponent(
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
  prompt?: string;
  codeSnippet?: string;
  sfx?: string;
}

interface RawAiPayload {
  hooks?: Array<{ tag?: string; text?: string }>;
  beats?: RawAiBeat[];
  musicVibe?: string;
  metadata?: {
    title?: string;
    caption?: string;
    tags?: string;
  };
}

function normalizeVisualType(val: string | undefined, idx: number): VisualType {
  if (val === 'ai' || val === 'code') return val;
  return idx % 2 === 0 ? 'ai' : 'code';
}

function normalizeSfx(val: string | undefined, idx: number): SfxType {
  if (val === 'none' || val === 'subdrop' || val === 'whoosh' || val === 'keystroke') {
    return val;
  }
  if (idx === 0) return 'subdrop';
  if (idx % 2 === 1) return 'keystroke';
  return 'whoosh';
}

function normalizeVibe(val: string | undefined, angle: ContentAngle): MusicVibe {
  if (val === 'phonk' || val === 'synthwave' || val === 'lofi') return val;
  if (angle === 'review') return 'phonk';
  if (angle === 'build') return 'lofi';
  return 'synthwave';
}

function normalizeAiPayload(
  parsed: RawAiPayload,
  angle: ContentAngle,
  pollinationsKey?: string,
): Partial<StudioProject> {
  const hooks: HookOption[] = Array.isArray(parsed.hooks)
    ? parsed.hooks
        .slice(0, 3)
        .filter((h) => typeof h?.text === 'string' && h.text.trim().length > 0)
        .map((h, i) => ({
          tag: h.tag?.trim() || ['Builder Proof', 'Curiosity Gap', 'Fast Breakdown'][i] || 'Hook',
          text: h.text!.trim(),
        }))
    : [];

  const beats: Beat[] = Array.isArray(parsed.beats)
    ? parsed.beats.slice(0, 6).map((b, idx) => {
        const prompt =
          b.prompt?.trim() ||
          'Dark minimalist software engineering desk with glowing terminal monitor, volumetric moody lighting, vertical 9:16';
        const visualType = normalizeVisualType(b.visualType, idx);
        return {
          id: `beat-${Date.now()}-${idx}`,
          duration: Math.max(3, Math.min(10, Number(b.duration) || 4)),
          narration: b.narration?.trim() || 'Watch how clean this architecture becomes.',
          visualType,
          prompt,
          codeSnippet:
            b.codeSnippet?.trim() ||
            `export async function runStep() {\n  const ok = await processStream();\n  return { ok, latencyMs: 12 };\n}`,
          sfx: normalizeSfx(b.sfx, idx),
          imageUrl:
            visualType === 'ai'
              ? buildFluxImageUrl(prompt, 100 + idx * 17, pollinationsKey)
              : undefined,
        };
      })
    : [];

  const metadata: PublishMetadata = {
    title: parsed.metadata?.title?.trim() || 'How modern dev pipelines ship faster',
    caption:
      parsed.metadata?.caption?.trim() ||
      'Breaking down the exact code and workflow shift that cut build friction in half.',
    tags: parsed.metadata?.tags?.trim() || '#coding #webdev #softwareengineer #buildinpublic #tech',
  };

  return {
    hooks,
    beats,
    musicVibe: normalizeVibe(parsed.musicVibe, angle),
    metadata,
  };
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

function buildDeterministicFallback(
  rawInput: string,
  angle: ContentAngle,
  pollinationsKey?: string,
): Partial<StudioProject> {
  const subject = extractSubject(rawInput);
  const code = extractCodeSnippet(rawInput);

  const hooksByAngle: Record<ContentAngle, HookOption[]> = {
    build: [
      {
        tag: 'Builder Proof',
        text: `I replaced five paid tools for ${subject} in one local workspace.`,
      },
      {
        tag: 'Curiosity Gap',
        text: `Most devs overcomplicate ${subject}—here is the 20-line fix.`,
      },
      {
        tag: 'Fast Breakdown',
        text: `How I shipped ${subject} today with zero monthly server cost.`,
      },
    ],
    review: [
      {
        tag: 'Curiosity Gap',
        text: `Stop paying subscriptions for ${subject} before seeing this setup.`,
      },
      {
        tag: 'Builder Proof',
        text: `I benchmarked ${subject} on real code—the bottleneck surprised me.`,
      },
      {
        tag: 'Fast Breakdown',
        text: `The honest tradeoff nobody mentions about ${subject}.`,
      },
    ],
    breakdown: [
      {
        tag: 'Fast Breakdown',
        text: `Here is how ${subject} actually works under the hood in 20 seconds.`,
      },
      {
        tag: 'Curiosity Gap',
        text: `Why ${subject} feels instant when 90% of apps lag here.`,
      },
      {
        tag: 'Builder Proof',
        text: `The exact mental model behind ${subject}, shown in real code.`,
      },
    ],
  };

  const hooks = hooksByAngle[angle];
  const prompt1 = `Moody cinematic software developer desk with dark ultrawide monitor showing glowing code architecture, dramatic cobalt rim lighting, shallow depth of field, 9:16 vertical`;
  const prompt2 = `Futuristic server rack fiber optic pulses in dark slate studio, crisp volumetric light beams, minimalist technical photography, 9:16 vertical`;

  const beats: Beat[] = [
    {
      id: `beat-${Date.now()}-0`,
      duration: 4,
      narration: hooks[0].text,
      visualType: 'ai',
      prompt: prompt1,
      codeSnippet: code,
      sfx: 'subdrop',
      imageUrl: buildFluxImageUrl(prompt1, 101, pollinationsKey),
    },
    {
      id: `beat-${Date.now()}-1`,
      duration: 5,
      narration: 'Instead of juggling fragmented tabs, look closely at the core logic doing the heavy lifting.',
      visualType: 'code',
      prompt: prompt1,
      codeSnippet: code,
      sfx: 'keystroke',
    },
    {
      id: `beat-${Date.now()}-2`,
      duration: 5,
      narration: 'Every stage runs deterministically with clean data flow, keeping latency near zero.',
      visualType: 'ai',
      prompt: prompt2,
      codeSnippet: code,
      sfx: 'whoosh',
      imageUrl: buildFluxImageUrl(prompt2, 202, pollinationsKey),
    },
    {
      id: `beat-${Date.now()}-3`,
      duration: 4,
      narration: 'Save this pattern for your next build and drop your stack in the comments.',
      visualType: 'code',
      prompt: prompt2,
      codeSnippet: `// Ship clean, ship local\nexport const status = "READY";\nconsole.log({ latency: "12ms", cost: "$0" });`,
      sfx: 'keystroke',
    },
  ];

  const vibe: MusicVibe =
    angle === 'review' ? 'phonk' : angle === 'build' ? 'lofi' : 'synthwave';

  return {
    hooks,
    beats,
    musicVibe: vibe,
    metadata: {
      title: `${subject} — Explained in 18s`,
      caption: `Breaking down ${subject} with clean code and zero bloat. Would you ship this in production?`,
      tags: '#coding #softwareengineering #typescript #webdev #buildinpublic',
    },
  };
}

export async function generateProjectFromPrompt(
  rawInput: string,
  angle: ContentAngle,
  geminiKey: string,
  groqKey: string,
  pollinationsKey?: string,
): Promise<Partial<StudioProject>> {
  void geminiKey;

  try {
    const res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawInput, angle }),
    });

    if (res.ok) {
      const data = (await res.json()) as RawAiPayload;
      const normalized = normalizeAiPayload(data, angle, pollinationsKey);
      if (normalized.beats && normalized.beats.length > 0) {
        return normalized;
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

  return buildDeterministicFallback(rawInput, angle, pollinationsKey);
}
