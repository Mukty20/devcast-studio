import type { AudioRecommendation, ContentAngle } from '../types/studio';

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
      vibeReason: 'High-momentum 128 BPM drive keeps sharp takes and rapid visual cuts punchy.',
      recommendedVoice: 'Fenrir',
      voicePersona: 'Confident, fast-paced reviewer with crisp emphasis',
      voiceRate: 1.08,
      recommendedMusicVibe: 'phonk',
      suggestedDuckLevel: 26,
      sfxTip: 'Hit a sub-drop on the opening hook and quick whooshes on verdict shifts.',
    };
  }
  if (angle === 'build' || lower.includes('built') || lower.includes('ship')) {
    return {
      recommendedSearch: 'lofi chill storytelling beats',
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
