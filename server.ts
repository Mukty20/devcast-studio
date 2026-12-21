import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrBlockedIp(normalized.slice(7));
    }
    return false;
  }

  return true;
}

async function validatePublicWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid webhook URL format.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Webhook URL must use http or https.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname === "metadata.google.internal"
  ) {
    throw new Error("Local or internal hostnames are not permitted.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error("Private or loopback IP addresses are not permitted.");
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Could not resolve webhook hostname.");
  }
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error("Webhook hostname resolves to a restricted network address.");
    }
  }

  return parsed;
}

function getApiErrorStatus(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : "Upstream AI request failed.";
  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || msg.includes("API key")) {
    return { status: 403, message: "Gemini API key is missing or invalid. Configure GEMINI_API_KEY in Settings > Secrets." };
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
    return { status: 429, message: "Gemini API rate limit reached. Please wait a moment and try again." };
  }
  return { status: 500, message: msg };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      hfConfigured: Boolean(process.env.HF_TOKEN),
      cloudflareConfigured: Boolean(process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN),
      pollinationsKeyConfigured: Boolean(process.env.POLLINATIONS_API_KEY),
    });
  });

  app.post("/api/ai/generate", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const rawInput = typeof req.body?.rawInput === "string" ? req.body.rawInput.trim() : "";
      const angle = typeof req.body?.angle === "string" ? req.body.angle : "breakdown";

      if (!rawInput || rawInput.length < 3) {
        res.status(400).json({ error: "Please enter a topic, commit note, or code snippet." });
        return;
      }

      const angleDescription =
        angle === "build"
          ? "Builder Log ('How I built or fixed X without bloated tools')"
          : angle === "review"
            ? "Hot Take / Review ('Stop using X before you watch this')"
            : "Technical Breakdown ('How X actually works under the hood')";

      const prompt = `You are an elite short-form tech video director for TikTok, Instagram Reels, and YouTube Shorts.
Transform the following developer input into a high-retention 18 to 28 second vertical video blueprint.
Angle: ${angleDescription}
Developer Input:
"""
${rawInput.slice(0, 6000)}
"""

Requirements:
- Generate 3 distinct hook options with short category tags (e.g. "Builder Proof", "Curiosity Gap", "Fast Breakdown") and punchy spoken first lines under 14 words.
- Generate exactly 4 timed scenes ("beats") alternating visualType between "ai" and "code" (beat 1: "ai", beat 2: "code", beat 3: "ai", beat 4: "code" or "ai").
- Keep each beat's narration crisp (12-22 words), natural to speak aloud, and set duration between 4 and 7 seconds.
- For "ai" beats, write a vivid, varied vertical 9:16 image prompt tailored specifically to the subject (do NOT force every scene into dark cyberpunk or server rooms—match the best visual mood, palette, lighting, and artistic style for each beat, e.g. editorial photography, clean studio shot, isometric 3D, architectural illustration, bright lifestyle, cinematic still, etc.), and include a concise fallback codeSnippet anyway.
- For "code" beats, write a clean, readable 5-9 line TypeScript/JavaScript/shell codeSnippet relevant to the input (max 42 chars per line so it fits a vertical 9:16 terminal card cleanly).
- Choose sfx from: "none", "subdrop", "whoosh", "keystroke". Use "subdrop" on beat 1, and "whoosh" or "keystroke" on transitions.
- Choose musicVibe from: "phonk", "synthwave", "lofi".
- Provide SEO-friendly publish metadata (title, caption, tags).`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hooks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    tag: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ["tag", "text"],
                },
              },
              beats: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    duration: { type: Type.NUMBER },
                    narration: { type: Type.STRING },
                    visualType: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    codeSnippet: { type: Type.STRING },
                    sfx: { type: Type.STRING },
                  },
                  required: ["duration", "narration", "visualType", "prompt", "codeSnippet", "sfx"],
                },
              },
              musicVibe: { type: Type.STRING },
              metadata: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  caption: { type: Type.STRING },
                  tags: { type: Type.STRING },
                },
                required: ["title", "caption", "tags"],
              },
            },
            required: ["hooks", "beats", "musicVibe", "metadata"],
          },
        },
      });

      const text = (response.text ?? "{}").trim();
      const parsed = JSON.parse(text);
      res.json(parsed);
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/recommend-audio", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const scriptText = typeof req.body?.scriptText === "string" ? req.body.scriptText.trim() : "";
      const angle = typeof req.body?.angle === "string" ? req.body.angle : "breakdown";

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `You are an audio director for short-form developer videos (TikTok / Reels / Shorts).
Analyze this script and angle (${angle}) and recommend a background music search query, brief pacing reason, voice persona, and ideal speech rate (0.95 to 1.15).
Script:
"""
${scriptText.slice(0, 3000)}
"""`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedSearch: { type: Type.STRING },
              vibeReason: { type: Type.STRING },
              voicePersona: { type: Type.STRING },
              voiceRate: { type: Type.NUMBER },
            },
            required: ["recommendedSearch", "vibeReason", "voicePersona", "voiceRate"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/tts", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      const requestedVoice = typeof req.body?.voiceName === "string" ? req.body.voiceName : "Kore";
      const style = typeof req.body?.style === "string" ? req.body.style.trim() : "Crisp, energetic tech creator narration";

      if (!text) {
        res.status(400).json({ error: "Script text is required for speech synthesis." });
        return;
      }

      const allowedVoices = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
      const voiceName = allowedVoices.has(requestedVoice) ? requestedVoice : "Kore";

      const response = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: text.slice(0, 2500),
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: "No audio returned by speech model." });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/transcribe", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
      const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm";
      const mimeType = rawMime.split(";")[0].trim() || "audio/webm";

      if (!audioBase64) {
        res.status(400).json({ error: "Audio payload is required." });
        return;
      }

      const response = await ttsAi.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: "Transcribe this spoken voiceover clearly with natural punctuation and zero extra commentary.",
            },
          ],
        },
      });

      res.json({ transcript: (response.text ?? "").trim() });
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/hf-tts", async (req: Request, res: Response) => {
    try {
      const hfToken = process.env.HF_TOKEN?.trim();
      if (!hfToken) {
        res.status(503).json({
          error: "HF_TOKEN is not configured. Add HF_TOKEN in Settings > Secrets to enable Hugging Face TTS.",
        });
        return;
      }

      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      const requestedModel = typeof req.body?.modelId === "string" ? req.body.modelId.trim() : "facebook/mms-tts-eng";
      const allowedModels = new Set([
        "facebook/mms-tts-eng",
        "espnet/kan-bayashi_ljspeech_vits",
        "microsoft/speecht5_tts",
      ]);
      const modelId = allowedModels.has(requestedModel) ? requestedModel : "facebook/mms-tts-eng";

      if (!text) {
        res.status(400).json({ error: "Script text is required for speech synthesis." });
        return;
      }

      const upstream = await fetch(`https://router.huggingface.co/hf-inference/models/${modelId}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hfToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inputs: text.slice(0, 2000) }),
      });

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: "Hugging Face model is warming up or returned an error." });
        return;
      }

      const arrBuf = await upstream.arrayBuffer();
      if (arrBuf.byteLength <= 500) {
        res.status(502).json({ error: "Empty audio returned by Hugging Face." });
        return;
      }

      const mimeType = upstream.headers.get("content-type") || "audio/flac";
      const audioBase64 = Buffer.from(arrBuf).toString("base64");
      res.json({ audioBase64, mimeType });
    } catch {
      res.status(500).json({ error: "Failed to contact Hugging Face inference." });
    }
  });

  function sanitizeAndEncodeSvg(rawText: string): string | null {
    const stripped = rawText
      .replace(/```(?:svg|xml)?/gi, "")
      .replace(/```/g, "")
      .trim();
    const match = stripped.match(/<svg[\s\S]*?<\/svg>/i);
    if (!match) return null;

    let svg = match[0]
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
      .replace(/<object[\s\S]*?<\/object>/gi, "")
      .replace(/<embed[\s\S]*?>/gi, "")
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript:/gi, "")
      .replace(/(?:xlink:)?href\s*=\s*(?:"https?:\/\/[^"]*"|'https?:\/\/[^']*')/gi, "");

    svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
      let nextAttrs = attrs;
      if (!/xmlns\s*=/i.test(nextAttrs)) {
        nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
      }
      if (!/viewBox\s*=/i.test(nextAttrs)) {
        nextAttrs += ' viewBox="0 0 540 960"';
      }
      if (!/\bwidth\s*=/i.test(nextAttrs)) {
        nextAttrs += ' width="540"';
      }
      if (!/\bheight\s*=/i.test(nextAttrs)) {
        nextAttrs += ' height="960"';
      }
      return `<svg${nextAttrs}>`;
    });

    if (svg.length < 100) return null;
    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  }

  const IMAGE_STYLE_PROMPTS: Record<string, string> = {
    freeform: "",
    photorealistic: "photorealistic candid photography, natural lighting, crisp lens detail, 35mm film quality",
    cinematic: "cinematic film still, dramatic color grading, atmospheric depth of field, anamorphic composition",
    anime: "high-craft anime illustration, expressive linework, vibrant cel shading, Studio-grade painted background",
    "3d": "stylized 3D render, octane lighting, tactile materials, clean studio composition",
    illustration: "editorial digital illustration, expressive brushwork, curated cohesive color palette",
    watercolor: "hand-painted watercolor illustration, soft pigment washes, textured cold-press paper feel",
    minimal: "minimalist flat vector graphic design, bold geometric shapes, clean negative space, modern poster aesthetic",
    "oil-painting": "classic impasto oil painting, rich visible brushstrokes, museum lighting, painterly color harmony",
    comic: "bold graphic novel comic book art, crisp ink outlines, dynamic halftone shading, vivid colors",
    pixel: "detailed retro pixel art scene, crisp pixel grid, charming nostalgic palette, game backdrop quality",
    cyberpunk: "cyberpunk sci-fi aesthetic, moody rain-slick reflections, luminous neon accents, futuristic atmosphere",
  };

  async function generateGeminiSvgVisual(
    prompt: string,
    style: string,
    negativePrompt: string,
  ): Promise<string | null> {
    if (!process.env.GEMINI_API_KEY) return null;
    const styleDirective =
      style && style !== "freeform" && IMAGE_STYLE_PROMPTS[style]
        ? `Art Style: ${IMAGE_STYLE_PROMPTS[style]}.`
        : "Art Style: Follow the user's prompt faithfully—choose the exact color palette, brightness (light, warm, pastel, vivid, or dark), artistic medium, and mood that best fits the prompt.";
    const negativeDirective = negativePrompt
      ? `\nAvoid these elements: ${negativePrompt.slice(0, 200)}.`
      : "";

    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite",
      contents: `Create a high-craft, visually distinctive 9:16 vertical SVG artwork illustrating this scene:
"${prompt.slice(0, 700)}"
${styleDirective}${negativeDirective}

Important freedom rules:
- DO NOT default to dark neon, cyberpunk, server racks, or indigo/emerald palettes unless the prompt explicitly asks for them!
- Use the colors, lighting (sunny/warm/bright/pastel/muted/dark), shapes, and composition that authentically express the requested subject and style.
- Add rich layered gradients, silhouettes, depth planes, textures/patterns, and thoughtful composition with key focal artwork between y=90 and y=690 so captions remain easy to read near the bottom.

Technical requirements:
- Return ONLY raw valid <svg>...</svg> markup (no markdown fences, no commentary).
- Root tag MUST have: xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960" width="540" height="960".
- No <script>, no <foreignObject>, no external image URLs.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
    return sanitizeAndEncodeSvg(response.text ?? "");
  }

  function cleanEnvSecret(val: string | undefined): string {
    return (val ?? "").replace(/^["']|["']$/g, "").trim();
  }

  function composeStyledPrompt(rawPrompt: string, style: string, negativePrompt: string): string {
    const parts: string[] = [rawPrompt.slice(0, 600)];
    const styleSuffix = style && style !== "freeform" ? IMAGE_STYLE_PROMPTS[style] : "";
    if (styleSuffix) {
      parts.push(styleSuffix);
    }
    if (negativePrompt) {
      parts.push(`no ${negativePrompt.slice(0, 160)}`);
    }
    return parts.join(", ");
  }

  async function tryCloudflareFlux(
    fullPrompt: string,
    seed: number,
  ): Promise<{ imageUrl?: string; error?: string }> {
    const accountId = cleanEnvSecret(process.env.CF_ACCOUNT_ID);
    const apiToken = cleanEnvSecret(process.env.CF_API_TOKEN);
    if (!accountId || !apiToken) {
      return { error: "Cloudflare Workers AI keys not configured." };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const upstream = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: fullPrompt.slice(0, 1800),
            steps: 4,
            seed: Math.max(1, Math.min(2147483647, seed)),
          }),
          signal: controller.signal,
        },
      );

      if (!upstream.ok) {
        const errText = (await upstream.text()).slice(0, 180);
        return { error: `Cloudflare (${upstream.status}): ${errText}` };
      }

      const contentType = upstream.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const json = (await upstream.json()) as {
          result?: { image?: string };
          errors?: Array<{ message?: string }>;
        };
        const b64 = json.result?.image;
        if (b64) {
          return { imageUrl: b64.startsWith("data:") ? b64 : `data:image/jpeg;base64,${b64}` };
        }
        return { error: json.errors?.[0]?.message || "Cloudflare returned no image payload." };
      }

      const buf = await upstream.arrayBuffer();
      if (buf.byteLength > 500) {
        const mime = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/jpeg";
        return { imageUrl: `data:${mime};base64,${Buffer.from(buf).toString("base64")}` };
      }
      return { error: "Cloudflare returned an empty image." };
    } catch (err) {
      return { error: `Cloudflare: ${err instanceof Error ? err.message : "network error"}` };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function tryPollinationsImage(
    fullPrompt: string,
    seed: number,
    negativePrompt: string,
  ): Promise<{ imageUrl?: string; retryAfterSec?: number; error?: string }> {
    const apiKey = cleanEnvSecret(process.env.POLLINATIONS_API_KEY);
    const encodedPrompt = encodeURIComponent(fullPrompt.slice(0, 650));
    const negQuery = negativePrompt ? `&negative_prompt=${encodeURIComponent(negativePrompt.slice(0, 160))}` : "";
    const url = apiKey
      ? `https://gen.pollinations.ai/image/${encodedPrompt}?width=540&height=960&seed=${seed}&model=flux&nologo=true${negQuery}&key=${encodeURIComponent(apiKey)}`
      : `https://image.pollinations.ai/prompt/${encodedPrompt}?width=540&height=960&seed=${seed}&nologo=true${negQuery}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);
    try {
      const upstream = await fetch(url, { signal: controller.signal });
      const contentType = upstream.headers.get("content-type") || "";
      if (!upstream.ok) {
        const errText = await upstream.text();
        const retryMatch = errText.match(/Retry after\s+(\d+)s/i);
        const retryAfterSec = retryMatch ? Number(retryMatch[1]) : undefined;
        return {
          retryAfterSec,
          error:
            upstream.status === 402 && retryAfterSec
              ? `Pollinations free cooldown: wait ${retryAfterSec}s for another free real image.`
              : `Pollinations (${upstream.status}): ${errText.slice(0, 140)}`,
        };
      }

      if (!contentType.startsWith("image/")) {
        return { error: "Pollinations returned a non-image response." };
      }

      const buf = await upstream.arrayBuffer();
      if (buf.byteLength < 1000) {
        return { error: "Pollinations returned an empty image." };
      }
      const mime = contentType.split(";")[0] || "image/jpeg";
      return { imageUrl: `data:${mime};base64,${Buffer.from(buf).toString("base64")}` };
    } catch (err) {
      return { error: `Pollinations: ${err instanceof Error ? err.message : "timeout or network error"}` };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  app.post("/api/ai/image", async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
      if (!prompt) {
        res.status(400).json({ error: "Image prompt is required." });
        return;
      }

      const style = typeof req.body?.style === "string" ? req.body.style.trim().toLowerCase() : "freeform";
      const negativePrompt = typeof req.body?.negativePrompt === "string" ? req.body.negativePrompt.trim() : "";
      const engine = typeof req.body?.engine === "string" ? req.body.engine.trim().toLowerCase() : "auto";
      const rawSeed = Number(req.body?.seed);
      const seed = Number.isFinite(rawSeed) && rawSeed > 0 ? Math.floor(rawSeed) : Math.floor(Math.random() * 900000) + 100;

      const fullPrompt = composeStyledPrompt(prompt, style, negativePrompt);
      const errors: string[] = [];
      let retryAfterSec: number | undefined;

      // 1. Explicit Gemini Vector Art
      if (engine === "gemini-svg") {
        if (!process.env.GEMINI_API_KEY) {
          res.status(503).json({ error: "GEMINI_API_KEY is not configured in Settings > Secrets." });
          return;
        }
        const svgDataUrl = await generateGeminiSvgVisual(prompt, style, negativePrompt);
        if (svgDataUrl) {
          res.json({
            imageUrl: svgDataUrl,
            source: "gemini-svg",
            provider: "gemini-3.1-flash-lite",
            notice: "Generated custom vector artwork matching your prompt & style.",
          });
          return;
        }
        res.status(502).json({ error: "Vector artwork generation returned empty output. Please retry." });
        return;
      }

      // 2. Cloudflare Workers AI (Free tier: 10,000 neurons/day, no card required)
      if (engine === "cloudflare" || (engine === "auto" && process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN)) {
        const cfResult = await tryCloudflareFlux(fullPrompt, seed);
        if (cfResult.imageUrl) {
          res.json({
            imageUrl: cfResult.imageUrl,
            source: "cloudflare-flux",
            provider: "@cf/black-forest-labs/flux-1-schnell",
          });
          return;
        }
        if (cfResult.error) errors.push(cfResult.error);
        if (engine === "cloudflare") {
          res.status(502).json({ error: cfResult.error || "Cloudflare Workers AI image request failed." });
          return;
        }
      }

      // 3. Pollinations (Free real raster images, no key required; 1 image / 45s anonymous cooldown)
      if (engine === "pollinations" || engine === "auto") {
        const pollResult = await tryPollinationsImage(fullPrompt, seed, negativePrompt);
        if (pollResult.imageUrl) {
          res.json({
            imageUrl: pollResult.imageUrl,
            source: "pollinations",
            provider: cleanEnvSecret(process.env.POLLINATIONS_API_KEY) ? "pollinations-key" : "pollinations-free",
          });
          return;
        }
        retryAfterSec = pollResult.retryAfterSec;
        if (pollResult.error) errors.push(pollResult.error);
        if (engine === "pollinations") {
          res.status(pollResult.retryAfterSec ? 429 : 502).json({
            error: pollResult.error || "Pollinations image request failed.",
            retryAfterSec,
          });
          return;
        }
      }

      // 4. Optional funded Hugging Face token
      const hfToken = cleanEnvSecret(process.env.HF_TOKEN);
      if (engine === "auto" && hfToken) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);
        try {
          const upstream = await fetch("https://router.huggingface.co/fal-ai/fal-ai/flux/schnell", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${hfToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prompt: fullPrompt, image_size: "portrait_16_9" }),
            signal: controller.signal,
          });
          if (upstream.ok) {
            const contentType = upstream.headers.get("content-type") || "";
            if (contentType.includes("application/json")) {
              const json = (await upstream.json()) as { images?: Array<{ url?: string }>; image?: string };
              const hostedUrl = json.images?.[0]?.url || json.image;
              if (hostedUrl) {
                if (hostedUrl.startsWith("data:")) {
                  res.json({ imageUrl: hostedUrl, source: "hf-flux", provider: "fal-ai/flux/schnell" });
                  return;
                }
                const imgRes = await fetch(hostedUrl);
                if (imgRes.ok) {
                  const imgBuf = await imgRes.arrayBuffer();
                  const imgMime = imgRes.headers.get("content-type") || "image/jpeg";
                  res.json({
                    imageUrl: `data:${imgMime};base64,${Buffer.from(imgBuf).toString("base64")}`,
                    source: "hf-flux",
                    provider: "fal-ai/flux/schnell",
                  });
                  return;
                }
              }
            } else {
              const arrBuf = await upstream.arrayBuffer();
              if (arrBuf.byteLength > 500) {
                const mimeType = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/jpeg";
                res.json({
                  imageUrl: `data:${mimeType};base64,${Buffer.from(arrBuf).toString("base64")}`,
                  source: "hf-flux",
                  provider: "fal-ai/flux/schnell",
                });
                return;
              }
            }
          } else {
            errors.push(`HF (${upstream.status})`);
          }
        } catch (err) {
          errors.push(`HF: ${err instanceof Error ? err.message : "network error"}`);
        } finally {
          clearTimeout(timeoutId);
        }
      }

      // 5. Unconstrained creative Gemini SVG fallback (matches any requested style & palette)
      if (process.env.GEMINI_API_KEY) {
        try {
          const svgDataUrl = await generateGeminiSvgVisual(prompt, style, negativePrompt);
          if (svgDataUrl) {
            const notice = retryAfterSec
              ? `Free real-image API cooling down (${retryAfterSec}s left). Showing custom vector art for now—retry in ${retryAfterSec}s for a real image, or add free CF_ACCOUNT_ID + CF_API_TOKEN (Cloudflare Workers AI).`
              : "Showing custom vector artwork matching your prompt & style.";
            res.json({
              imageUrl: svgDataUrl,
              source: "gemini-svg",
              retryAfterSec,
              notice,
            });
            return;
          }
        } catch (err) {
          errors.push(`gemini-svg: ${err instanceof Error ? err.message : "generation failed"}`);
        }
      }

      res.status(502).json({
        error: errors.join(" | ") || "Image generation unavailable right now.",
        retryAfterSec,
      });
    } catch {
      res.status(500).json({ error: "Image generation request failed." });
    }
  });

  app.post("/api/webhook/dispatch", async (req: Request, res: Response) => {
    try {
      const webhookUrl = typeof req.body?.webhookUrl === "string" ? req.body.webhookUrl.trim() : "";
      const payload = req.body?.payload;

      if (!webhookUrl) {
        res.status(400).json({ error: "Webhook URL is required." });
        return;
      }

      const validatedUrl = await validatePublicWebhookUrl(webhookUrl);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      try {
        const upstream = await fetch(validatedUrl.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "DevCast-Studio-Webhook/1.0",
          },
          body: JSON.stringify(payload ?? {}),
          signal: controller.signal,
        });

        const responseText = (await upstream.text()).slice(0, 500);
        res.status(upstream.ok ? 200 : 502).json({
          ok: upstream.ok,
          status: upstream.status,
          bodyPreview: responseText,
        });
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Webhook dispatch failed.";
      res.status(400).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DevCast Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
