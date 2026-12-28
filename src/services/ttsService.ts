import type { AudioRecommendation, Beat, ContentAngle } from '../types/studio';

export async function measureAudioDuration(source: Blob | string): Promise<number | null> {
  if (typeof window === 'undefined') return null;

  if (source instanceof Blob) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const arrBuf = await source.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
        await ctx.close().catch(() => undefined);
        if (Number.isFinite(decoded.duration) && decoded.duration > 0.2) {
          return decoded.duration;
        }
      }
    } catch {
      // Fallback to HTMLAudioElement below
    }
  }

  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = source instanceof Blob ? URL.createObjectURL(source) : source;
    let settled = false;
    const finish = (dur: number | null) => {
      if (settled) return;
      settled = true;
      if (source instanceof Blob) {
        URL.revokeObjectURL(url);
      }
      audio.src = '';
      resolve(dur);
    };
    const timer = window.setTimeout(() => finish(null), 5000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const d = audio.duration;
      finish(Number.isFinite(d) && d > 0.2 && d < 600 ? d : null);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    audio.src = url;
  });
}

function getSpeechWeight(text: string): number {
  const clean = text.trim();
  if (!clean) return 2;
  const words = clean.split(/\s+/).filter(Boolean);
  const charWeight = clean.replace(/\s+/g, '').length * 0.14;
  const pauseBonus =
    (clean.match(/[.!?]/g)?.length ?? 0) * 1.1 +
    (clean.match(/[,;:—–-]/g)?.length ?? 0) * 0.45;
  return Math.max(1.5, words.length + charWeight * 0.35 + pauseBonus);
}

export function syncBeatsToAudioDuration(beats: Beat[], totalAudioSec: number): Beat[] {
  if (beats.length === 0 || !Number.isFinite(totalAudioSec) || totalAudioSec <= 0.5) {
    return beats;
  }
  const weights = beats.map((b) => getSpeechWeight(b.narration));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
  const rawDurations = weights.map((w) => (w / totalWeight) * totalAudioSec);
  const minDur = Math.min(1.4, totalAudioSec / beats.length);

  const clamped = rawDurations.map((d) => Math.max(minDur, d));
  const clampedSum = clamped.reduce((sum, d) => sum + d, 0) || 1;
  const normalized = clamped.map((d) => Number(((d / clampedSum) * totalAudioSec).toFixed(1)));

  // Adjust final scene so total matches exact voiceover duration cleanly
  const sumExceptLast = normalized
    .slice(0, -1)
    .reduce((sum, d) => sum + d, 0);
  normalized[normalized.length - 1] = Math.max(
    0.8,
    Number((totalAudioSec - sumExceptLast).toFixed(1)),
  );

  return beats.map((beat, idx) => ({
    ...beat,
    duration: normalized[idx],
  }));
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function generateGeminiVoiceover(
  fullScript: string,
  voiceName = 'Kore',
  style = 'Crisp, articulate tech creator narration',
): Promise<{ url: string; blob: Blob } | null> {
  const cleanScript = fullScript.trim();
  if (!cleanScript) return null;

  try {
    const res = await fetch('/api/ai/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanScript, voiceName, style }),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
    if (!data.audioBase64) return null;

    const bytes = base64ToUint8Array(data.audioBase64);
    const bufferCopy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(bufferCopy).set(bytes);
    const blob = new Blob([bufferCopy], { type: data.mimeType || 'audio/wav' });
    if (blob.size < 200) return null;

    return {
      url: URL.createObjectURL(blob),
      blob,
    };
  } catch {
    return null;
  }
}

export async function transcribeAudioDetailed(
  blob: Blob,
): Promise<{ transcript: string | null; error?: string }> {
  try {
    const audioBase64 = await blobToBase64(blob);
    const cleanMime = (blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const res = await fetch('/api/ai/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType: cleanMime,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      transcript?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        transcript: null,
        error: data.error || `Transcription failed (HTTP ${res.status}).`,
      };
    }
    const transcript = data.transcript?.trim() || '';
    if (!transcript) {
      return {
        transcript: null,
        error: 'No speech detected in the recording. Try recording again closer to the mic.',
      };
    }
    return { transcript };
  } catch {
    return {
      transcript: null,
      error: 'Could not reach the transcription service.',
    };
  }
}

export async function transcribeAudioBlob(blob: Blob): Promise<string | null> {
  const result = await transcribeAudioDetailed(blob);
  return result.transcript;
}

export async function generateHuggingFaceVoiceover(
  fullScript: string,
  hfToken: string,
  modelId = 'facebook/mms-tts-eng',
): Promise<string | null> {
  const cleanScript = fullScript.trim();
  if (!cleanScript) return null;

  if (!hfToken.trim()) {
    try {
      const res = await fetch('/api/ai/hf-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanScript, modelId }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) return null;
      const bytes = base64ToUint8Array(data.audioBase64);
      const bufferCopy = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(bufferCopy).set(bytes);
      const blob = new Blob([bufferCopy], { type: data.mimeType || 'audio/flac' });
      if (blob.size <= 500) return null;
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }

  try {
    const response = await fetch(
      `https://router.huggingface.co/hf-inference/models/${modelId}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ inputs: cleanScript }),
      },
    );

    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size <= 500) return null;

    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

function getLocalAudioRecommendation(
  scriptText: string,
  angle: ContentAngle,
): AudioRecommendation {
  const lower = scriptText.toLowerCase();
  if (angle === 'review' || lower.includes('stop') || lower.includes('mistake')) {
    return {
      recommendedSearch: 'drift phonk instrumental',
      genreLabel: 'Punchy Drift Phonk',
      targetBpm: 128,
      trendingQueries: ['drift phonk instrumental', 'fast electronic beat', 'dark trap instrumental'],
      creatorStyles: ['Fireship snappy verdict cuts', 'Bold tech comparison hook'],
      vibeReason: 'High-momentum 128 BPM drive keeps sharp takes and rapid visual cuts punchy.',
      recommendedVoice: 'Fenrir',
      voicePersona: 'Confident, fast-paced reviewer with crisp emphasis',
      voiceRate: 1.08,
      recommendedMusicVibe: 'phonk',
      suggestedDuckLevel: 26,
      sfxTip: 'Hit a sub-drop on the opening hook and quick whooshes on verdict shifts.',
    };
  }
  if (angle === 'build' || lower.includes('built') || lower.includes('ship') || lower.includes('coffee') || lower.includes('calm')) {
    return {
      recommendedSearch: 'lofi chill storytelling beats',
      genreLabel: 'Warm Lo-Fi Chillhop',
      targetBpm: 88,
      trendingQueries: ['lofi chill beats', 'soft ambient piano', 'chillhop coding music'],
      creatorStyles: ['Calm dev-vlog pocket', 'Storytelling lo-fi underscore'],
      vibeReason: 'Warm 88 BPM pocket gives creator logs clarity and flow without competing with narration.',
      recommendedVoice: 'Puck',
      voicePersona: 'Warm, practical creator sharing hands-on lessons',
      voiceRate: 1.02,
      recommendedMusicVibe: 'lofi',
      suggestedDuckLevel: 20,
      sfxTip: 'Use soft whooshes between scenes and leave a brief pause before the payoff.',
    };
  }
  return {
    recommendedSearch: 'cinematic ambient explainer',
    genreLabel: 'Modern Tech Synth',
    targetBpm: 114,
    trendingQueries: ['cinematic ambient explainer', 'dark synthwave cyberpunk', 'minimal electronic pulse'],
    creatorStyles: ['MKBHD clean tech synth', 'Veritasium curiosity pulse'],
    vibeReason: 'Measured pulse builds curiosity and keeps complex explanations easy to follow.',
    recommendedVoice: 'Zephyr',
    voicePersona: 'Clear, curious documentary explainer',
    voiceRate: 1.03,
    recommendedMusicVibe: 'synthwave',
    suggestedDuckLevel: 22,
    sfxTip: 'Place a sub-drop on Scene 1 and crisp transitions right before the twist.',
  };
}

export async function recommendAudioDirection(
  scriptText: string,
  angle: ContentAngle,
  geminiKey: string,
  groqKey: string,
): Promise<AudioRecommendation> {
  void geminiKey;

  try {
    const res = await fetch('/api/ai/recommend-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scriptText, angle }),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<AudioRecommendation>;
      if (data.recommendedSearch && data.vibeReason) {
        const validVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
        const recommendedVoice =
          data.recommendedVoice && validVoices.has(data.recommendedVoice)
            ? data.recommendedVoice
            : 'Kore';
        const validVibes = new Set(['phonk', 'synthwave', 'lofi']);
        const recommendedMusicVibe =
          data.recommendedMusicVibe && validVibes.has(data.recommendedMusicVibe)
            ? data.recommendedMusicVibe
            : 'synthwave';
        return {
          recommendedSearch: data.recommendedSearch,
          genreLabel: data.genreLabel?.trim() || undefined,
          targetBpm: Number.isFinite(Number(data.targetBpm)) ? Math.max(60, Math.min(180, Math.round(Number(data.targetBpm)))) : undefined,
          trendingQueries: Array.isArray(data.trendingQueries)
            ? data.trendingQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 4)
            : undefined,
          creatorStyles: Array.isArray(data.creatorStyles)
            ? data.creatorStyles.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 3)
            : undefined,
          vibeReason: data.vibeReason,
          recommendedVoice,
          voicePersona: data.voicePersona || 'Clear creator narration',
          voiceRate: Math.max(0.85, Math.min(1.25, Number(data.voiceRate) || 1.03)),
          recommendedMusicVibe,
          suggestedDuckLevel: Math.max(10, Math.min(45, Math.round(Number(data.suggestedDuckLevel) || 22))),
          sfxTip: data.sfxTip || 'Open with a sub-drop and cut cleanly into each scene.',
        };
      }
    }
  } catch {
    // Try Groq or local rules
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
                'Return JSON with keys: recommendedSearch, vibeReason, voicePersona, voiceRate (number 0.95-1.15).',
            },
            {
              role: 'user',
              content: `Angle: ${angle}\nScript: ${scriptText.slice(0, 2000)}`,
            },
          ],
        }),
      });

      if (groqRes.ok) {
        const json = (await groqRes.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as Partial<AudioRecommendation>;
          if (parsed.recommendedSearch && parsed.vibeReason) {
            return {
              recommendedSearch: parsed.recommendedSearch,
              vibeReason: parsed.vibeReason,
              recommendedVoice: 'Kore',
              voicePersona: parsed.voicePersona || 'Clear creator narration',
              voiceRate: Math.max(0.85, Math.min(1.25, Number(parsed.voiceRate) || 1.03)),
              recommendedMusicVibe: 'synthwave',
              suggestedDuckLevel: 22,
            };
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  return getLocalAudioRecommendation(scriptText, angle);
}
