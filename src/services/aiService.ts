import type {
  Beat,
  ContentAngle,
  HookOption,
  MusicVibe,
  PublishMetadata,
  SfxType,
  StudioProject,
  VisualType,
} from '../types/studio';

export function buildFluxImageUrl(
  prompt: string,
  seed = 42,
  pollinationsKey?: string,
): string {
  const base = `https://gen.pollinations.ai/image/${encodeURIComponent(
    prompt,
  )}?width=540&height=960&seed=${seed}&model=flux`;
  if (pollinationsKey && pollinationsKey.trim().length > 0) {
    return `${base}&key=${encodeURIComponent(pollinationsKey.trim())}`;
  }
  return base;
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
