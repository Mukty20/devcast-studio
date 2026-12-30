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

export interface AudioSpeechEnvelope {
  duration: number;
  frameSec: number;
  rms: Float32Array;
  noiseFloor: number;
  speechPeak: number;
  speechThreshold: number;
  /** Real acoustic pause centers (seconds) ordered ascending. */
  pauses: Array<{ time: number; strength: number; duration: number }>;
}

/**
 * Estimate how long a word/phrase takes to speak naturally.
 * Combines syllable-group count, a short-word floor, and punctuation pauses.
 */
function countSyllableProxy(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) return Math.max(1, clean.length * 0.9);
  if (clean.length <= 3) return 1;
  const groups = clean.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 1;
  if (clean.endsWith('e') && count > 1 && !clean.endsWith('le')) count -= 1;
  return Math.max(1, count);
}

export function getSpeechWeight(text: string): number {
  const clean = text.trim();
  if (!clean) return 1.5;
  const words = clean.split(/\s+/).filter(Boolean);
  let weight = 0;
  for (const w of words) {
    const syl = countSyllableProxy(w);
    // Floor of 0.85 prevents short words ("I", "a", "to") from vanishing instantly.
    weight += Math.max(0.85, syl * 0.72 + 0.35);
    if (/[.!?]["'”’)\]]*$/.test(w)) weight += 1.45;
    else if (/[,;:—–-]["'”’)\]]*$/.test(w)) weight += 0.65;
  }
  return Math.max(1.5, weight);
}

export function syncBeatsToAudioDuration(beats: Beat[], totalAudioSec: number): Beat[] {
  if (beats.length === 0 || !Number.isFinite(totalAudioSec) || totalAudioSec <= 0.5) {
    return beats;
  }
  const weights = beats.map((b) => getSpeechWeight(b.narration));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;
  const rawDurations = weights.map((w) => (w / totalWeight) * totalAudioSec);
  const minDur = Math.min(1.1, totalAudioSec / beats.length);

  const clamped = rawDurations.map((d) => Math.max(minDur, d));
  const clampedSum = clamped.reduce((sum, d) => sum + d, 0) || 1;
  // Use 0.01s precision to prevent cumulative rounding drift across 12–16 scenes.
  const normalized = clamped.map((d) => Math.round(((d / clampedSum) * totalAudioSec) * 100) / 100);

  const sumExceptLast = normalized.slice(0, -1).reduce((sum, d) => sum + d, 0);
  normalized[normalized.length - 1] = Math.max(
    0.5,
    Math.round((totalAudioSec - sumExceptLast) * 100) / 100,
  );

  return beats.map((beat, idx) => ({
    ...beat,
    duration: normalized[idx],
  }));
}

/**
 * Decode an audio source into a lightweight 50fps RMS energy envelope with
 * detected silence/pause valleys for true acoustic alignment.
 */
export async function extractSpeechEnvelope(
  source: Blob | string,
  frameSec = 0.02,
): Promise<AudioSpeechEnvelope | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const arrBuf =
      source instanceof Blob
        ? await source.arrayBuffer()
        : await fetch(source).then((r) => {
            if (!r.ok) throw new Error('Audio fetch failed');
            return r.arrayBuffer();
          });

    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const duration = decoded.duration;
    if (!Number.isFinite(duration) || duration < 0.25) return null;

    const sampleRate = decoded.sampleRate;
    const numChannels = decoded.numberOfChannels;
    const totalSamples = decoded.length;
    const frameSamples = Math.max(1, Math.round(sampleRate * frameSec));
    const frameCount = Math.ceil(totalSamples / frameSamples);
    const rms = new Float32Array(frameCount);

    // Mix down channels in-place into RMS per frame.
    const channels: Float32Array[] = [];
    for (let c = 0; c < numChannels; c++) {
      channels.push(decoded.getChannelData(c));
    }

    for (let f = 0; f < frameCount; f++) {
      const start = f * frameSamples;
      const end = Math.min(totalSamples, start + frameSamples);
      let sumSq = 0;
      const len = Math.max(1, end - start);
      for (let i = start; i < end; i++) {
        let s = 0;
        for (let c = 0; c < numChannels; c++) s += channels[c][i];
        s /= numChannels;
        sumSq += s * s;
      }
      rms[f] = Math.sqrt(sumSq / len);
    }

    // Light 3-frame smoothing removes single-frame plosive dropouts.
    const smooth = new Float32Array(frameCount);
    for (let f = 0; f < frameCount; f++) {
      const prev = rms[Math.max(0, f - 1)];
      const curr = rms[f];
      const next = rms[Math.min(frameCount - 1, f + 1)];
      smooth[f] = prev * 0.25 + curr * 0.5 + next * 0.25;
    }

    const sorted = Array.from(smooth).sort((a, b) => a - b);
    const noiseFloor = sorted[Math.floor(sorted.length * 0.12)] ?? 0.002;
    const speechPeak = sorted[Math.floor(sorted.length * 0.90)] ?? 0.12;
    const dynamicRange = Math.max(0.005, speechPeak - noiseFloor);
    const speechThreshold = noiseFloor + dynamicRange * 0.18;
    const pauseThreshold = noiseFloor + dynamicRange * 0.22;

    // Detect contiguous quiet regions (>= 80ms) as candidate sentence/clause pauses.
    const pauses: Array<{ time: number; strength: number; duration: number }> = [];
    let pStart = -1;
    let pMin = 1;
    for (let f = 0; f < frameCount; f++) {
      if (smooth[f] <= pauseThreshold) {
        if (pStart === -1) {
          pStart = f;
          pMin = smooth[f];
        } else if (smooth[f] < pMin) {
          pMin = smooth[f];
        }
      } else if (pStart !== -1) {
        const lenFrames = f - pStart;
        const pDur = lenFrames * frameSec;
        // Skip leading/trailing margins; keep internal pauses >= 80ms.
        if (pDur >= 0.08 && pStart > 2 && f < frameCount - 2) {
          const centerFrame = pStart + lenFrames * 0.5;
          const depth = Math.max(0, Math.min(1, (pauseThreshold - pMin) / Math.max(0.002, pauseThreshold)));
          const strength = Math.min(2.5, (pDur / 0.28) * 0.7 + depth * 0.9);
          pauses.push({ time: centerFrame * frameSec, strength, duration: pDur });
        }
        pStart = -1;
      }
    }

    return {
      duration,
      frameSec,
      rms: smooth,
      noiseFloor,
      speechPeak,
      speechThreshold,
      pauses,
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => undefined);
    }
  }
}

/**
 * Snap beat boundaries monotonically to real acoustic pauses in the voiceover
 * using weighted local alignment, preventing cumulative scene/caption drift.
 */
export function alignBeatsToEnvelope(
  beats: Beat[],
  envelope: AudioSpeechEnvelope,
): Beat[] {
  const n = beats.length;
  if (n === 0 || envelope.duration <= 0.5) return beats;
  if (n === 1) {
    return [{ ...beats[0], duration: Math.round(envelope.duration * 100) / 100 }];
  }

  const weights = beats.map((b) => getSpeechWeight(b.narration));
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const totalDur = envelope.duration;

  // Compute expected boundary times [0, t1, t2, ..., t_{n-1}, totalDur]
  const expected: number[] = [0];
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    acc += (weights[i] / totalWeight) * totalDur;
    expected.push(acc);
  }
  expected.push(totalDur);

  const minSegDur = Math.min(0.9, (totalDur / n) * 0.45);
  const chosen: number[] = [0];

  for (let i = 1; i < n; i++) {
    const expTime = expected[i];
    const prevBound = chosen[i - 1];
    const segExp = expected[i] - expected[i - 1];
    const nextExp = expected[i + 1] - expected[i];
    const searchWindow = Math.max(0.55, Math.min(1.65, Math.min(segExp, nextExp) * 0.65));

    const minAllowed = prevBound + minSegDur;
    const maxAllowed = totalDur - minSegDur * (n - i);

    let bestTime = Math.max(minAllowed, Math.min(maxAllowed, expTime));
    let bestScore = -Infinity;

    for (const p of envelope.pauses) {
      if (p.time < minAllowed || p.time > maxAllowed) continue;
      const dist = Math.abs(p.time - expTime);
      if (dist > searchWindow) continue;
      // Favor strong pauses close to the expected speech-weight boundary.
      const distPenalty = (dist / searchWindow) * 1.15;
      const score = p.strength - distPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestTime = p.time;
      }
    }

    // Only accept pause snap if it's genuinely better than staying at expected.
    if (bestScore < 0.05) {
      bestTime = Math.max(minAllowed, Math.min(maxAllowed, expTime));
    }
    chosen.push(bestTime);
  }
  chosen.push(totalDur);

  const rounded: number[] = [];
  let used = 0;
  for (let i = 0; i < n - 1; i++) {
    const d = Math.max(0.5, Math.round((chosen[i + 1] - chosen[i]) * 100) / 100);
    rounded.push(d);
    used += d;
  }
  rounded.push(Math.max(0.5, Math.round((totalDur - used) * 100) / 100));

  return beats.map((beat, idx) => ({
    ...beat,
    duration: rounded[idx],
  }));
}

/**
 * Align beats directly to an audio Blob/URL using real acoustic pause detection,
 * falling back cleanly to improved syllable-weighted timing if decoding fails.
 */
export async function alignBeatsToAudio(
  beats: Beat[],
  source: Blob | string,
  fallbackDurationSec?: number | null,
): Promise<{ beats: Beat[]; duration: number | null; envelope: AudioSpeechEnvelope | null }> {
  const envelope = await extractSpeechEnvelope(source);
  if (envelope) {
    return {
      beats: alignBeatsToEnvelope(beats, envelope),
      duration: envelope.duration,
      envelope,
    };
  }
  const dur = fallbackDurationSec ?? (await measureAudioDuration(source));
  if (dur) {
    return {
      beats: syncBeatsToAudioDuration(beats, dur),
      duration: dur,
      envelope: null,
    };
  }
  return { beats, duration: null, envelope: null };
}

/**
 * Build a cumulative active-speech curve (0..1) inside [startSec, endSec].
 * Silences advance slowly while spoken frames advance proportionally so
 * captions hold naturally during real pauses and pop exactly when speech resumes.
 */
export function buildBeatSpeechCurve(
  envelope: AudioSpeechEnvelope,
  startSec: number,
  endSec: number,
): Float32Array | null {
  const fStart = Math.max(0, Math.floor(startSec / envelope.frameSec));
  const fEnd = Math.min(envelope.rms.length, Math.ceil(endSec / envelope.frameSec));
  const count = fEnd - fStart;
  if (count < 4) return null;

  const curve = new Float32Array(count);
  const threshold = envelope.speechThreshold;
  const peak = Math.max(threshold + 0.01, envelope.speechPeak);
  let total = 0;

  for (let i = 0; i < count; i++) {
    const val = envelope.rms[fStart + i];
    // Silences get tiny weight (0.04) so captions pause naturally instead of racing ahead.
    const activity = val <= threshold
      ? 0.04
      : Math.min(1.0, 0.35 + ((val - threshold) / (peak - threshold)) * 0.65);
    total += activity;
    curve[i] = total;
  }

  if (total <= 0.1) return null;
  for (let i = 0; i < count; i++) {
    curve[i] /= total;
  }
  return curve;
}

export function sampleSpeechCurve(curve: Float32Array | null | undefined, linearProgress: number): number {
  const p = Math.max(0, Math.min(1, linearProgress));
  if (!curve || curve.length < 2) return p;
  const fIdx = p * (curve.length - 1);
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(curve.length - 1, i0 + 1);
  const frac = fIdx - i0;
  return curve[i0] * (1 - frac) + curve[i1] * frac;
}

/**
 * Distribute a full spoken transcript across all storyboard beats proportionally
 * without dropping trailing sentences or leaving stale narration on later beats.
 */
export function distributeTranscriptAcrossBeats(beats: Beat[], transcript: string): Beat[] {
  const clean = transcript.replace(/\s+/g, ' ').trim();
  if (beats.length === 0 || !clean) return beats;
  if (beats.length === 1) {
    return [{ ...beats[0], narration: clean }];
  }

  // Split by sentences first; if fewer sentences than beats, split cleanly by words.
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === beats.length) {
    return beats.map((beat, idx) => ({ ...beat, narration: sentences[idx] }));
  }

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= beats.length) {
    return beats.map((beat, idx) => ({
      ...beat,
      narration: words[idx] || beat.narration,
    }));
  }

  const targetWeights = beats.map((b) => Math.max(1, getSpeechWeight(b.narration)));
  const totalTarget = targetWeights.reduce((s, w) => s + w, 0) || beats.length;

  const chunks: string[] = [];
  let cursor = 0;

  if (sentences.length >= beats.length) {
    // Group all sentences proportionally across beats (zero dropped sentences).
    const sentWeights = sentences.map((s) => Math.max(1, s.split(/\s+/).length));
    const totalSentW = sentWeights.reduce((s, w) => s + w, 0) || sentences.length;
    let runningSentW = 0;
    let runningBeatW = 0;

    for (let i = 0; i < beats.length; i++) {
      runningBeatW += targetWeights[i];
      const targetRatio = runningBeatW / totalTarget;
      const start = cursor;
      if (i === beats.length - 1) {
        cursor = sentences.length;
      } else {
        const remainingBeats = beats.length - i - 1;
        while (cursor < sentences.length - remainingBeats) {
          const nextRatio = (runningSentW + sentWeights[cursor]) / totalSentW;
          if (cursor > start && Math.abs(nextRatio - targetRatio) > Math.abs(runningSentW / totalSentW - targetRatio)) {
            break;
          }
          runningSentW += sentWeights[cursor];
          cursor += 1;
        }
      }
      chunks.push(sentences.slice(start, cursor).join(' '));
    }
  } else {
    // Fewer sentences than beats: distribute by word count respecting punctuation hints.
    let runningBeatW = 0;
    for (let i = 0; i < beats.length; i++) {
      runningBeatW += targetWeights[i];
      const start = cursor;
      if (i === beats.length - 1) {
        cursor = words.length;
      } else {
        const idealEnd = Math.round((runningBeatW / totalTarget) * words.length);
        const remainingBeats = beats.length - i - 1;
        let end = Math.max(start + 1, Math.min(words.length - remainingBeats, idealEnd));
        // Nudge up to ±2 words onto a natural sentence/comma boundary.
        for (const delta of [0, 1, -1, 2, -2]) {
          const cand = end + delta;
          if (cand > start && cand <= words.length - remainingBeats && /[.,!?;:—–-]$/.test(words[cand - 1] ?? '')) {
            end = cand;
            break;
          }
        }
        cursor = end;
      }
      chunks.push(words.slice(start, cursor).join(' '));
    }
  }

  return beats.map((beat, idx) => ({
    ...beat,
    narration: chunks[idx]?.trim() || beat.narration,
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
