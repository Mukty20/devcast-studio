import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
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

function toLowerJsonSchema(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object") return {};
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === "type" && typeof v === "string") {
      out.type = v.toLowerCase();
    } else if (k === "properties" && v && typeof v === "object") {
      const props: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] = toLowerJsonSchema(pv);
      }
      out.properties = props;
    } else if (k === "items" && v && typeof v === "object") {
      out.items = toLowerJsonSchema(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      const id = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      promise.finally(() => clearTimeout(id)).catch(() => undefined);
    }),
  ]);
}

function parseJsonResponse(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleaned) throw new Error("Empty JSON output from model.");
  return JSON.parse(cleaned);
}

async function generateStructuredJsonViaInteractions(
  input: string,
  systemInstruction: string,
  schema: Record<string, unknown>,
): Promise<unknown> {
  const normalizedSchema = toLowerJsonSchema(schema);
  const attempts: Array<{ model: string; thinkingLevel: "minimal" | "low"; timeoutMs: number }> = [
    { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal", timeoutMs: 22000 },
    { model: "gemini-helium", thinkingLevel: "minimal", timeoutMs: 35000 },
  ];
  let lastErr: unknown;
  for (const { model, thinkingLevel, timeoutMs } of attempts) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: normalizedSchema,
          },
        }),
        timeoutMs,
        model,
      );
      let rawText = (typeof interaction.output_text === "string" ? interaction.output_text : "").trim();
      if (!rawText && Array.isArray(interaction.steps)) {
        for (let i = interaction.steps.length - 1; i >= 0; i--) {
          const step = interaction.steps[i];
          if (step && "content" in step && Array.isArray(step.content)) {
            const textPart = step.content
              .slice()
              .reverse()
              .find((c) => c && typeof c === "object" && "type" in c && c.type === "text" && "text" in c && typeof c.text === "string");
            if (textPart && "text" in textPart && typeof textPart.text === "string") {
              rawText = textPart.text.trim();
              break;
            }
          }
        }
      }
      return parseJsonResponse(rawText);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";
      const retryable =
        msg.includes("timed out") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("overloaded") ||
        msg.includes("high demand") ||
        msg.includes("429") ||
        msg.includes("404") ||
        msg.includes("not found") ||
        msg.includes("Empty JSON");
      if (!retryable) break;
    }
  }
  throw lastErr;
}

async function generateMultimodalJsonViaInteractions(
  inputParts: Array<Record<string, unknown>>,
  systemInstruction: string,
  schema: Record<string, unknown>,
): Promise<unknown> {
  const normalizedSchema = toLowerJsonSchema(schema);
  const attempts: Array<{ model: string; thinkingLevel: "minimal" | "low"; timeoutMs: number }> = [
    { model: "gemini-helium", thinkingLevel: "low", timeoutMs: 42000 },
    { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal", timeoutMs: 28000 },
  ];
  let lastErr: unknown;
  for (const { model, thinkingLevel, timeoutMs } of attempts) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: inputParts as unknown as string,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: normalizedSchema,
          },
        }),
        timeoutMs,
        model,
      );
      let rawText = (typeof interaction.output_text === "string" ? interaction.output_text : "").trim();
      if (!rawText && Array.isArray(interaction.steps)) {
        for (let i = interaction.steps.length - 1; i >= 0; i--) {
          const step = interaction.steps[i];
          if (step && "content" in step && Array.isArray(step.content)) {
            const textPart = step.content
              .slice()
              .reverse()
              .find((c) => c && typeof c === "object" && "type" in c && c.type === "text" && "text" in c && typeof c.text === "string");
            if (textPart && "text" in textPart && typeof textPart.text === "string") {
              rawText = textPart.text.trim();
              break;
            }
          }
        }
      }
      return parseJsonResponse(rawText);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("Multimodal analysis failed.");
}

interface ServerReferenceDna {
  summary?: string;
  pacing?: { minCutSec?: number; maxCutSec?: number; rhythmLabel?: string };
  palette?: {
    background?: string;
    surface?: string;
    primaryText?: string;
    accent?: string;
    secondaryAccent?: string;
  };
  typographyFeel?: string;
  motionVocabulary?: string;
  hookMechanics?: string;
  energyLevel?: string;
}

function sanitizeServerReferenceDna(raw: unknown): ServerReferenceDna | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const pacing = (d.pacing && typeof d.pacing === "object" ? d.pacing : {}) as Record<string, unknown>;
  const palette = (d.palette && typeof d.palette === "object" ? d.palette : {}) as Record<string, unknown>;
  const summary = typeof d.summary === "string" ? d.summary.trim().slice(0, 320) : "";
  if (!summary && !d.motionVocabulary) return null;
  return {
    summary,
    pacing: {
      minCutSec: Math.max(1.4, Math.min(6, Number(pacing.minCutSec) || 2.2)),
      maxCutSec: Math.max(2.2, Math.min(8, Number(pacing.maxCutSec) || 4.0)),
      rhythmLabel: typeof pacing.rhythmLabel === "string" ? pacing.rhythmLabel.slice(0, 80) : "Dynamic cuts",
    },
    palette: {
      background: typeof palette.background === "string" ? palette.background.slice(0, 24) : "#0a0e14",
      surface: typeof palette.surface === "string" ? palette.surface.slice(0, 24) : "#141d2e",
      primaryText: typeof palette.primaryText === "string" ? palette.primaryText.slice(0, 24) : "#f8fafc",
      accent: typeof palette.accent === "string" ? palette.accent.slice(0, 24) : "#3b82f6",
      secondaryAccent: typeof palette.secondaryAccent === "string" ? palette.secondaryAccent.slice(0, 24) : "#38bdf8",
    },
    typographyFeel: typeof d.typographyFeel === "string" ? d.typographyFeel.slice(0, 140) : "",
    motionVocabulary: typeof d.motionVocabulary === "string" ? d.motionVocabulary.slice(0, 220) : "",
    hookMechanics: typeof d.hookMechanics === "string" ? d.hookMechanics.slice(0, 200) : "",
    energyLevel:
      d.energyLevel === "calm" || d.energyLevel === "balanced" || d.energyLevel === "punchy" || d.energyLevel === "kinetic"
        ? d.energyLevel
        : "punchy",
  };
}

function formatReferenceDnaPrompt(dna: ServerReferenceDna | null): string {
  if (!dna) return "";
  return `\nREFERENCE STYLE DNA (match STYLE, PACING, COLOR HARMONY, and MOTION ENERGY ONLY—NEVER copy any text, logo, brand, or subject from the reference!):
- Visual Energy Summary: ${dna.summary}
- Pacing Cadence: ${dna.pacing?.minCutSec ?? 2.2}s–${dna.pacing?.maxCutSec ?? 4.0}s per scene (${dna.pacing?.rhythmLabel ?? "dynamic"}) · Energy: ${dna.energyLevel ?? "punchy"}
- Color Harmony Tokens: bg ${dna.palette?.background}, surface ${dna.palette?.surface}, text ${dna.palette?.primaryText}, accent ${dna.palette?.accent}, alt ${dna.palette?.secondaryAccent}
- Typography Feel: ${dna.typographyFeel || "Bold crisp contrast"}
- Motion Vocabulary: ${dna.motionVocabulary || "Layered kinetic reveals with clean depth"}
- Hook Mechanics: ${dna.hookMechanics || "Sharp question or visual tension in the first 2 seconds"}\n`;
}

const REFERENCE_DNA_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    pacing: {
      type: Type.OBJECT,
      properties: {
        minCutSec: { type: Type.NUMBER },
        maxCutSec: { type: Type.NUMBER },
        rhythmLabel: { type: Type.STRING },
      },
      required: ["minCutSec", "maxCutSec", "rhythmLabel"],
    },
    palette: {
      type: Type.OBJECT,
      properties: {
        background: { type: Type.STRING },
        surface: { type: Type.STRING },
        primaryText: { type: Type.STRING },
        accent: { type: Type.STRING },
        secondaryAccent: { type: Type.STRING },
      },
      required: ["background", "surface", "primaryText", "accent", "secondaryAccent"],
    },
    typographyFeel: { type: Type.STRING },
    motionVocabulary: { type: Type.STRING },
    hookMechanics: { type: Type.STRING },
    energyLevel: { type: Type.STRING },
  },
  required: ["summary", "pacing", "palette", "typographyFeel", "motionVocabulary", "hookMechanics", "energyLevel"],
};

const MOTION_SCENE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    concept: { type: Type.STRING },
    backgroundStyle: { type: Type.STRING },
    palette: {
      type: Type.OBJECT,
      properties: {
        bg: { type: Type.STRING },
        bgEnd: { type: Type.STRING },
        surface: { type: Type.STRING },
        text: { type: Type.STRING },
        muted: { type: Type.STRING },
        accent: { type: Type.STRING },
        accentAlt: { type: Type.STRING },
      },
      required: ["bg", "surface", "text", "muted", "accent", "accentAlt"],
    },
    camera: {
      type: Type.OBJECT,
      properties: {
        zoomFrom: { type: Type.NUMBER },
        zoomTo: { type: Type.NUMBER },
        panX: { type: Type.NUMBER },
        panY: { type: Type.NUMBER },
        shakeOnEnter: { type: Type.BOOLEAN },
      },
    },
    layers: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING },
          start: { type: Type.NUMBER },
          end: { type: Type.NUMBER },
          easing: { type: Type.STRING },
          opacity: { type: Type.NUMBER },
          rotation: { type: Type.NUMBER },
          text: { type: Type.STRING },
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          w: { type: Type.NUMBER },
          h: { type: Type.NUMBER },
          size: { type: Type.NUMBER },
          weight: { type: Type.NUMBER },
          align: { type: Type.STRING },
          color: { type: Type.STRING },
          font: { type: Type.STRING },
          reveal: { type: Type.STRING },
          accentBg: { type: Type.STRING },
          maxLines: { type: Type.NUMBER },
          shape: { type: Type.STRING },
          radius: { type: Type.NUMBER },
          fill: { type: Type.STRING },
          stroke: { type: Type.STRING },
          strokeWidth: { type: Type.NUMBER },
          animate: { type: Type.STRING },
          x1: { type: Type.NUMBER },
          y1: { type: Type.NUMBER },
          x2: { type: Type.NUMBER },
          y2: { type: Type.NUMBER },
          cx: { type: Type.NUMBER },
          cy: { type: Type.NUMBER },
          arrow: { type: Type.BOOLEAN },
          dashed: { type: Type.BOOLEAN },
          pulse: { type: Type.BOOLEAN },
          from: { type: Type.NUMBER },
          to: { type: Type.NUMBER },
          prefix: { type: Type.STRING },
          suffix: { type: Type.STRING },
          label: { type: Type.STRING },
          decimals: { type: Type.NUMBER },
          value: { type: Type.NUMBER },
          valueLabel: { type: Type.STRING },
          trackColor: { type: Type.STRING },
          segments: { type: Type.NUMBER },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          eyebrow: { type: Type.STRING },
          accent: { type: Type.STRING },
          strikethrough: { type: Type.BOOLEAN },
          checkMark: { type: Type.BOOLEAN },
          enterFrom: { type: Type.STRING },
          style: { type: Type.STRING },
          count: { type: Type.NUMBER },
        },
        required: ["kind"],
      },
    },
  },
  required: ["concept", "backgroundStyle", "palette", "layers"],
};

async function choreographMotionSceneViaAI(params: {
  narration: string;
  visualReason?: string;
  conceptHint?: string;
  prevNarration?: string;
  nextNarration?: string;
  storyBrief?: Record<string, unknown> | null;
  referenceDna?: ServerReferenceDna | null;
  seed?: number;
}): Promise<Record<string, unknown> | null> {
  const seed = params.seed || Math.floor(Math.random() * 999999) + 1;
  const refBlock = formatReferenceDnaPrompt(params.referenceDna ?? null);
  const briefLine = params.storyBrief
    ? `Story context — thesis: "${String(params.storyBrief.thesis ?? "").slice(0, 140)}", tension: "${String(params.storyBrief.tension ?? "").slice(0, 140)}".`
    : "";

  const systemInstruction =
    "You are an elite motion graphics director authoring original, non-template declarative Canvas scene blueprints for 9:16 short-form video. Every coordinate is normalized 0..1 inside the safe stage (above bottom captions). Invent a fresh visual composition every single time tailored strictly to the spoken sentence—never reuse stock templates or boring centered title cards.";

  const prompt = `Choreograph ONE bespoke animated motion scene (creative seed #${seed}) for this spoken line:
Spoken Line: "${params.narration.slice(0, 220)}"
${params.visualReason ? `Editorial Intent: ${params.visualReason.slice(0, 180)}` : ""}
${params.conceptHint ? `Visual Concept Hint: ${params.conceptHint.slice(0, 140)}` : ""}
${params.prevNarration ? `Previous Line: "${params.prevNarration.slice(0, 140)}"` : ""}
${params.nextNarration ? `Next Line: "${params.nextNarration.slice(0, 140)}"` : ""}
${briefLine}
${refBlock}
CHOREOGRAPHY RULES:
1. Build 5 to 9 purposeful **layers** in draw order (background atmosphere FIRST, diagrams/cards/connectors in the middle, crisp kinetic typography ON TOP).
2. Coordinate space: x in 0.1..0.9, y in 0.1..0.88 (safe stage, centered horizontally around x=0.5). Avoid overlapping text layers—give generous vertical breathing room (at least 0.14 apart for text/cards).
3. Available layer kinds:
   - "particles": style ("motes"|"rings"|"bars"|"grid-dots"), count (8..26), color, opacity (0.25..0.65).
   - "shape": shape ("rect"|"rounded-rect"|"circle"|"ring"|"arc"|"line"|"diamond"), x, y, w, h, radius, fill, stroke, strokeWidth, animate ("scale-in"|"draw"|"pulse"|"orbit"|"sweep").
   - "connector": x1, y1, x2, y2, optional cx/cy for bezier curve, color, strokeWidth, arrow, dashed, pulse.
   - "card": x, y, w (0.38..0.86), h (0.14..0.28), optional eyebrow, title, body, accent, fill, stroke, strikethrough, checkMark, enterFrom ("bottom"|"left"|"right"|"scale").
   - "meter": x, y, w (0.65..0.84), h (0.025..0.045), value (0..1), label, valueLabel, color, segments (0 or 6..12).
   - "counter": from, to, prefix, suffix, label, decimals, x, y, size (42..72), color.
   - "text": text (short punchy phrase from the spoken line, 1-8 words), x, y, w, size (18..52), weight (500..900), align, color, font ("sans"|"mono"), reveal ("pop"|"fade"|"slide-up"|"slide-left"|"typewriter"|"word-stagger"|"highlight-sweep"), optional accentBg.
4. Stagger **start** (0.0..0.58) and **end** (0.45..1.0) so elements animate progressively across the beat—never dump everything at t=0.
5. Pick **backgroundStyle** ("solid"|"gradient"|"radial"|"grid"|"stripes"|"spotlight") and a crisp high-contrast **palette** matching the topic's mood (or the Reference Style DNA colors if provided). Ensure text color strongly contrasts with bg/surface!
6. Vary layout dynamically based on meaning (comparison stack, curved cause→effect flow, spotlight thesis, gauge reveal, orbital hub, dramatic strikethrough myth vs truth, etc.).`;

  try {
    const raw = await generateStructuredJsonViaInteractions(prompt, systemInstruction, MOTION_SCENE_SCHEMA);
    if (raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).layers)) {
      return raw as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

async function autoChoreographBeats(
  beats: Array<Record<string, unknown>>,
  storyBrief: Record<string, unknown> | null,
  referenceDna: ServerReferenceDna | null,
  baseSeed: number,
  maxScenes = 5,
): Promise<Array<Record<string, unknown>>> {
  const motionIndices = beats
    .map((b, i) => (b && b.visualType === "motion" ? i : -1))
    .filter((i) => i >= 0)
    .slice(0, maxScenes);

  if (motionIndices.length === 0) return beats;

  const updated = beats.map((b) => ({ ...b }));
  await Promise.allSettled(
    motionIndices.map(async (idx, pos) => {
      const b = updated[idx];
      const scene = await choreographMotionSceneViaAI({
        narration: typeof b.narration === "string" ? b.narration : "",
        visualReason: typeof b.visualReason === "string" ? b.visualReason : "",
        conceptHint: typeof b.motionHeadline === "string" ? b.motionHeadline : "",
        prevNarration: idx > 0 && typeof updated[idx - 1]?.narration === "string" ? String(updated[idx - 1].narration) : "",
        nextNarration:
          idx + 1 < updated.length && typeof updated[idx + 1]?.narration === "string"
            ? String(updated[idx + 1].narration)
            : "",
        storyBrief,
        referenceDna,
        seed: baseSeed + (pos + 1) * 7919,
      });
      if (scene) {
        updated[idx].motionScene = scene;
      }
    }),
  );
  return updated;
}

const STORY_MATCH_MODEL_PRIMARY = "gemini-4-hydrogen";
const STORY_MATCH_MODEL_FALLBACK = "gemini-helium";

const STORY_MATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    thesis: { type: Type.STRING },
    tension: { type: Type.STRING },
    takeaway: { type: Type.STRING },
    emotionalArc: { type: Type.STRING },
    visualMetaphor: { type: Type.STRING },
    visualWorld: {
      type: Type.OBJECT,
      properties: {
        colorMood: { type: Type.STRING },
        lighting: { type: Type.STRING },
        cameraLanguage: { type: Type.STRING },
        recurringMotif: { type: Type.STRING },
        styleDirective: { type: Type.STRING },
        avoidCliches: { type: Type.STRING },
      },
      required: ["colorMood", "lighting", "cameraLanguage", "recurringMotif", "styleDirective"],
    },
    beatBlueprints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          beatIndex: { type: Type.NUMBER },
          storyRole: { type: Type.STRING },
          narrationFocus: { type: Type.STRING },
          recommendedVisualType: { type: Type.STRING },
          imageStyle: { type: Type.STRING },
          shotFraming: { type: Type.STRING },
          cameraMotion: { type: Type.STRING },
          concreteVisualSubject: { type: Type.STRING },
          whyThisVisual: { type: Type.STRING },
          resonanceNote: { type: Type.STRING },
          imagePrompt: { type: Type.STRING },
          visualKeywords: { type: Type.STRING },
        },
        required: [
          "beatIndex",
          "storyRole",
          "recommendedVisualType",
          "shotFraming",
          "concreteVisualSubject",
          "whyThisVisual",
          "resonanceNote",
          "imagePrompt",
        ],
      },
    },
  },
  required: ["thesis", "tension", "takeaway", "emotionalArc", "visualMetaphor", "visualWorld", "beatBlueprints"],
};

interface StoryMatchBlueprint {
  beatIndex: number;
  storyRole: string;
  narrationFocus?: string;
  recommendedVisualType: "ai" | "motion" | "code";
  imageStyle?: string;
  shotFraming: string;
  cameraMotion?: string;
  concreteVisualSubject: string;
  whyThisVisual: string;
  resonanceNote: string;
  imagePrompt: string;
  visualKeywords?: string;
}

interface StoryMatchPlan {
  thesis: string;
  tension: string;
  takeaway: string;
  emotionalArc: string;
  visualMetaphor: string;
  visualWorld: {
    colorMood: string;
    lighting: string;
    cameraLanguage: string;
    recurringMotif: string;
    styleDirective: string;
    avoidCliches?: string;
  };
  beatBlueprints: StoryMatchBlueprint[];
  directorModel: string;
}

function sanitizeStoryMatchPlan(raw: unknown, directorModel: string): StoryMatchPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const vw = (obj.visualWorld && typeof obj.visualWorld === "object" ? obj.visualWorld : {}) as Record<string, unknown>;
  const rawBeats = Array.isArray(obj.beatBlueprints) ? obj.beatBlueprints : [];
  const beatBlueprints: StoryMatchBlueprint[] = rawBeats
    .map((item, idx): StoryMatchBlueprint | null => {
      if (!item || typeof item !== "object") return null;
      const b = item as Record<string, unknown>;
      const vtRaw = typeof b.recommendedVisualType === "string" ? b.recommendedVisualType.toLowerCase().trim() : "ai";
      const recommendedVisualType: "ai" | "motion" | "code" =
        vtRaw === "motion" || vtRaw === "code" ? vtRaw : "ai";
      const imagePrompt = typeof b.imagePrompt === "string" ? b.imagePrompt.trim().slice(0, 600) : "";
      if (!imagePrompt && !b.concreteVisualSubject) return null;
      return {
        beatIndex: Number.isFinite(Number(b.beatIndex)) ? Math.round(Number(b.beatIndex)) : idx,
        storyRole: typeof b.storyRole === "string" ? b.storyRole.trim().slice(0, 48) : "Beat",
        narrationFocus: typeof b.narrationFocus === "string" ? b.narrationFocus.trim().slice(0, 180) : undefined,
        recommendedVisualType,
        imageStyle: typeof b.imageStyle === "string" ? b.imageStyle.trim().slice(0, 32) : undefined,
        shotFraming: typeof b.shotFraming === "string" ? b.shotFraming.trim().slice(0, 60) : "Medium framing",
        cameraMotion: typeof b.cameraMotion === "string" ? b.cameraMotion.trim().slice(0, 60) : undefined,
        concreteVisualSubject:
          typeof b.concreteVisualSubject === "string" ? b.concreteVisualSubject.trim().slice(0, 220) : "",
        whyThisVisual: typeof b.whyThisVisual === "string" ? b.whyThisVisual.trim().slice(0, 220) : "",
        resonanceNote: typeof b.resonanceNote === "string" ? b.resonanceNote.trim().slice(0, 240) : "",
        imagePrompt,
        visualKeywords: typeof b.visualKeywords === "string" ? b.visualKeywords.trim().slice(0, 120) : undefined,
      };
    })
    .filter((x): x is StoryMatchBlueprint => x !== null);

  if (!obj.thesis && beatBlueprints.length === 0) return null;
  return {
    thesis: typeof obj.thesis === "string" ? obj.thesis.trim().slice(0, 280) : "",
    tension: typeof obj.tension === "string" ? obj.tension.trim().slice(0, 280) : "",
    takeaway: typeof obj.takeaway === "string" ? obj.takeaway.trim().slice(0, 280) : "",
    emotionalArc: typeof obj.emotionalArc === "string" ? obj.emotionalArc.trim().slice(0, 260) : "",
    visualMetaphor: typeof obj.visualMetaphor === "string" ? obj.visualMetaphor.trim().slice(0, 260) : "",
    visualWorld: {
      colorMood: typeof vw.colorMood === "string" ? vw.colorMood.trim().slice(0, 160) : "",
      lighting: typeof vw.lighting === "string" ? vw.lighting.trim().slice(0, 160) : "",
      cameraLanguage: typeof vw.cameraLanguage === "string" ? vw.cameraLanguage.trim().slice(0, 160) : "",
      recurringMotif: typeof vw.recurringMotif === "string" ? vw.recurringMotif.trim().slice(0, 180) : "",
      styleDirective: typeof vw.styleDirective === "string" ? vw.styleDirective.trim().slice(0, 220) : "",
      avoidCliches: typeof vw.avoidCliches === "string" ? vw.avoidCliches.trim().slice(0, 180) : undefined,
    },
    beatBlueprints,
    directorModel,
  };
}

async function runStoryMatchmakerViaHydrogen(params: {
  sourceText: string;
  mode: "topic" | "script" | "existing-beats";
  angle: string;
  sceneCount?: number;
  existingBeats?: Array<{ narration: string; visualType?: string }>;
  exactQuestion?: string;
  referenceDna?: ServerReferenceDna | null;
  recipeLabel?: string;
  recipeBlueprint?: string;
}): Promise<StoryMatchPlan | null> {
  const normalizedSchema = toLowerJsonSchema(STORY_MATCH_SCHEMA);
  const refBlock = formatReferenceDnaPrompt(params.referenceDna ?? null);
  const questionBlock = params.exactQuestion
    ? `MANDATORY OPENING QUESTION: Beat 0 MUST open verbatim with "${params.exactQuestion}", and the entire story arc must escalate toward a direct, unmistakable answer.`
    : "";

  const systemInstruction = `You are a dedicated Narrative Architect & Visual Matchmaking Director.
Your ONLY job is to deeply understand the user's topic or script and design the MOST emotionally resonant, cinematically cohesive visual story plan for a 9:16 vertical short-form video.
Rules:
1. NEVER write abstract filler image prompts like "glowing neon network", "futuristic AI brain", "abstract technology background", or generic stock clichés.
2. Every single **concreteVisualSubject** and **imagePrompt** must depict a SPECIFIC, FILMABLE, PHYSICAL scene, human gesture, real object, spatial contrast, or unmistakable visual metaphor that directly echoes what the narrator is saying at that exact second.
3. Invent ONE cohesive **visualWorld** shared across the entire film (colorMood, lighting, cameraLanguage, recurringMotif, styleDirective, avoidCliches) so every generated picture feels shot by the same cinematographer on the same day.
4. Vary **shotFraming** intentionally between adjacent shots (e.g., wide establishing -> intimate macro close-up -> over-the-shoulder -> stark overhead symmetry -> split tension) so cuts feel dynamic and alive.
5. In **resonanceNote**, explicitly describe how each shot emotionally echoes, escalates, or contrasts with the previous shot and the spoken line.
6. Choose **recommendedVisualType** honestly:
   - "ai" whenever a vivid real-world photograph/illustration/metaphor makes the viewer FEEL the line.
   - "motion" when kinetic typography, comparison, numbers, or structural flow makes the line click faster.
   - "code" ONLY when actual code, commands, or technical syntax belongs on screen.
7. Every **imagePrompt** MUST be rich, concrete, self-contained 9:16 vertical visual direction with subject, setting, lighting, shot framing, lens/texture feel, and "no embedded text, no watermarks".`;

  let bodyContext = "";
  if (params.mode === "existing-beats" && params.existingBeats && params.existingBeats.length > 0) {
    const listed = params.existingBeats
      .map((b, i) => `Beat ${i}: "${b.narration.slice(0, 260)}" (current: ${b.visualType || "ai"})`)
      .join("\n");
    bodyContext = `Re-match visuals for ALL ${params.existingBeats.length} existing narration beats below (return beatBlueprints with beatIndex 0..${params.existingBeats.length - 1} in exact order, keeping the story arc tight and every image deeply resonant with its spoken line):\n${listed}`;
  } else if (params.mode === "script") {
    bodyContext = `Analyze this user script (angle: ${params.angle}) and design a cohesive visual storytelling blueprint covering the script from beginning to end (${params.sceneCount ?? 10}–14 visual beats):\n"""\n${params.sourceText.slice(0, 9000)}\n"""`;
  } else {
    bodyContext = `Analyze this topic/idea (angle: ${params.angle}) and plan exactly ${params.sceneCount ?? 12} visual storytelling beats that turn this idea into an unforgettable mini-film:\n"""\n${params.sourceText.slice(0, 6000)}\n"""`;
  }

  const input = `${bodyContext}
${params.recipeLabel ? `\nStorytelling Lens: "${params.recipeLabel}" — ${params.recipeBlueprint ?? ""}` : ""}
${questionBlock}
${refBlock}
Return strictly valid JSON matching the schema.`;

  const attempts: Array<{ model: string; thinkingLevel: "medium" | "low"; timeoutMs: number }> = [
    { model: STORY_MATCH_MODEL_PRIMARY, thinkingLevel: "medium", timeoutMs: 42000 },
    { model: STORY_MATCH_MODEL_FALLBACK, thinkingLevel: "low", timeoutMs: 32000 },
  ];

  for (const { model, thinkingLevel, timeoutMs } of attempts) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: normalizedSchema,
          },
        }),
        timeoutMs,
        model,
      );
      let rawText = (typeof interaction.output_text === "string" ? interaction.output_text : "").trim();
      if (!rawText && Array.isArray(interaction.steps)) {
        for (let i = interaction.steps.length - 1; i >= 0; i--) {
          const step = interaction.steps[i];
          if (step && "content" in step && Array.isArray(step.content)) {
            const textPart = step.content
              .slice()
              .reverse()
              .find((c) => c && typeof c === "object" && "type" in c && c.type === "text" && "text" in c && typeof c.text === "string");
            if (textPart && "text" in textPart && typeof textPart.text === "string") {
              rawText = textPart.text.trim();
              break;
            }
          }
        }
      }
      const parsed = parseJsonResponse(rawText);
      const clean = sanitizeStoryMatchPlan(parsed, model);
      if (clean) return clean;
    } catch (err) {
      console.warn(`[StoryDirector] ${model} failed:`, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

function formatStoryMatchPlanPrompt(plan: StoryMatchPlan | null): string {
  if (!plan) return "";
  const beatLines = plan.beatBlueprints
    .map(
      (b) =>
        `  - Beat ${b.beatIndex + 1} [${b.storyRole}] -> visualType="${b.recommendedVisualType}" | framing="${b.shotFraming}" | subject="${b.concreteVisualSubject}" | why="${b.whyThisVisual}" | resonance="${b.resonanceNote}" | imagePrompt="${b.imagePrompt}"`,
    )
    .join("\n");
  return `\nAUTHORITATIVE STORY & VISUAL DIRECTOR BLUEPRINT (created by dedicated Stage-1 model ${plan.directorModel} — FOLLOW IT FAITHFULLY!):
- Thesis: ${plan.thesis}
- Tension: ${plan.tension}
- Emotional Arc: ${plan.emotionalArc}
- Takeaway: ${plan.takeaway}
- Visual Metaphor: ${plan.visualMetaphor}
- Shared Visual World: colorMood="${plan.visualWorld.colorMood}", lighting="${plan.visualWorld.lighting}", camera="${plan.visualWorld.cameraLanguage}", recurringMotif="${plan.visualWorld.recurringMotif}", style="${plan.visualWorld.styleDirective}", avoid="${plan.visualWorld.avoidCliches ?? "generic stock clichés"}"
- Beat-by-Beat Visual Matchmaking:
${beatLines}
CRITICAL: Preserve each beat's visualType, rich concrete imagePrompt (woven seamlessly with the Shared Visual World!), visualReason (from "why"), visualKeywords, and imageStyle so every picture genuinely resonates with the exact spoken line and looks shot for the SAME film.\n`;
}

function mergeStoryMatchIntoPayload(
  payload: Record<string, unknown>,
  plan: StoryMatchPlan | null,
): Record<string, unknown> {
  if (!plan) return payload;
  payload.storyBrief = {
    thesis: plan.thesis,
    tension: plan.tension,
    takeaway: plan.takeaway,
    emotionalArc: plan.emotionalArc,
    visualMetaphor: plan.visualMetaphor,
    visualWorld: plan.visualWorld,
    directorModel: plan.directorModel,
  };
  if (Array.isArray(payload.beats)) {
    payload.beats = (payload.beats as Array<Record<string, unknown>>).map((b, idx) => {
      const bp = plan.beatBlueprints.find((item) => item.beatIndex === idx) ?? plan.beatBlueprints[idx];
      if (!bp) return b;
      const merged: Record<string, unknown> = {
        ...b,
        storyRole: bp.storyRole || b.storyRole,
        shotFraming: bp.shotFraming || b.shotFraming,
        resonanceNote: bp.resonanceNote || b.resonanceNote,
        cameraMotion: bp.cameraMotion || b.cameraMotion,
      };
      if (b.visualType === "ai" && bp.imagePrompt) {
        merged.prompt = bp.imagePrompt;
      }
      if (!merged.visualReason && bp.whyThisVisual) {
        merged.visualReason = bp.whyThisVisual;
      }
      if (!merged.visualKeywords && bp.visualKeywords) {
        merged.visualKeywords = bp.visualKeywords;
      }
      return merged;
    });
  }
  return payload;
}

async function generateStructuredJson(
  contents: string,
  responseSchema: Record<string, unknown>,
): Promise<unknown> {
  return generateStructuredJsonViaInteractions(
    contents,
    "You are an expert short-form video director, scriptwriter, art director, and audio supervisor. Return strictly valid JSON matching the requested schema.",
    responseSchema,
  );
}

function stripSubtitleTimestampsServer(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/^WEBVTT.*$/gim, "")
    .replace(/^NOTE\s.*$/gim, "")
    .replace(/^\d+\s*$/gm, "")
    .replace(/\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}[^\n]*/g, "")
    .replace(/\d{1,2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}[,.]\d{3}[^\n]*/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function checkFfmpegAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("ffmpeg", ["-version"], { timeout: 5000 }, (err) => {
      resolve(!err);
    });
  });
}

async function startServer() {
  const app = express();
  const ffmpegAvailable = await checkFfmpegAvailable();
  const mp4JobsDir = path.join(os.tmpdir(), "devcast-mp4-jobs");
  fs.mkdirSync(mp4JobsDir, { recursive: true });

  interface Mp4Job {
    id: string;
    inputPath: string;
    outputPath: string;
    bytes: number;
    createdAt: number;
    converting: boolean;
  }
  const mp4Jobs = new Map<string, Mp4Job>();
  const MAX_MP4_UPLOAD_BYTES = 350 * 1024 * 1024;
  const MP4_JOB_TTL_MS = 15 * 60 * 1000;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const cleanupMp4Job = (jobId: string) => {
    const job = mp4Jobs.get(jobId);
    if (!job) return;
    mp4Jobs.delete(jobId);
    for (const filePath of [job.inputPath, job.outputPath]) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  setInterval(() => {
    const cutoff = Date.now() - MP4_JOB_TTL_MS;
    for (const [id, job] of mp4Jobs.entries()) {
      if (job.createdAt < cutoff && !job.converting) {
        cleanupMp4Job(id);
      }
    }
  }, 5 * 60 * 1000).unref();

  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      hfConfigured: Boolean(process.env.HF_TOKEN),
      cloudflareConfigured: Boolean(process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN),
      pollinationsKeyConfigured: Boolean(process.env.POLLINATIONS_API_KEY),
      ffmpegAvailable,
    });
  });

  app.post("/api/video/convert-mp4/init", (_req: Request, res: Response) => {
    if (!ffmpegAvailable) {
      res.status(503).json({
        error: "FFmpeg is not installed on this server. Install ffmpeg locally to enable universal phone MP4 conversion.",
      });
      return;
    }
    if (mp4Jobs.size >= 8) {
      res.status(429).json({ error: "Too many video conversions running. Please try again in a moment." });
      return;
    }
    const id = crypto.randomUUID();
    const inputPath = path.join(mp4JobsDir, `${id}.input`);
    const outputPath = path.join(mp4JobsDir, `${id}.mp4`);
    mp4Jobs.set(id, {
      id,
      inputPath,
      outputPath,
      bytes: 0,
      createdAt: Date.now(),
      converting: false,
    });
    res.json({ jobId: id });
  });

  app.post(
    "/api/video/convert-mp4/chunk/:jobId",
    express.raw({ type: ["application/octet-stream", "video/*", "*/*"], limit: "12mb" }),
    (req: Request, res: Response) => {
      const jobId = String(req.params.jobId || "");
      if (!UUID_RE.test(jobId)) {
        res.status(400).json({ error: "Invalid conversion job ID." });
        return;
      }
      const job = mp4Jobs.get(jobId);
      if (!job || job.converting) {
        res.status(404).json({ error: "Conversion session not found or already finishing." });
        return;
      }
      const chunk = req.body;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        res.status(400).json({ error: "Empty video chunk." });
        return;
      }
      if (job.bytes + chunk.length > MAX_MP4_UPLOAD_BYTES) {
        cleanupMp4Job(jobId);
        res.status(413).json({ error: "Video exceeds maximum 350 MB conversion limit." });
        return;
      }
      try {
        fs.appendFileSync(job.inputPath, chunk);
        job.bytes += chunk.length;
        res.json({ ok: true, bytes: job.bytes });
      } catch {
        cleanupMp4Job(jobId);
        res.status(500).json({ error: "Failed to buffer video data for conversion." });
      }
    },
  );

  app.post("/api/video/convert-mp4/finish/:jobId", (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || "");
    if (!UUID_RE.test(jobId)) {
      res.status(400).json({ error: "Invalid conversion job ID." });
      return;
    }
    const job = mp4Jobs.get(jobId);
    if (!job || job.converting) {
      res.status(404).json({ error: "Conversion session not found or already finishing." });
      return;
    }
    if (job.bytes === 0 || !fs.existsSync(job.inputPath)) {
      cleanupMp4Job(jobId);
      res.status(400).json({ error: "No video data received." });
      return;
    }

    const rawQuality = typeof req.body?.quality === "string" ? req.body.quality : "1080p";
    const quality = rawQuality === "4k" || rawQuality === "720p" ? rawQuality : "1080p";
    const rawFps = Number(req.body?.fps);
    const safeFps = rawFps === 60 ? 60 : 30;
    const h264Level = quality === "4k" ? (safeFps === 60 ? "5.2" : "5.1") : "4.2";
    const crf = quality === "4k" ? "23" : "21";

    job.converting = true;
    const args = [
      "-y",
      "-i", job.inputPath,
      "-map", "0:v:0",
      "-map", "0:a:0?",
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", crf,
      "-pix_fmt", "yuv420p",
      "-profile:v", "high",
      "-level:v", h264Level,
      "-vsync", "cfr",
      "-r", String(safeFps),
      "-af", "aresample=async=1:first_pts=0",
      "-c:a", "aac",
      "-b:a", "192k",
      "-ar", "48000",
      "-ac", "2",
      "-avoid_negative_ts", "make_zero",
      "-movflags", "+faststart",
      job.outputPath,
    ];

    execFile("ffmpeg", args, { timeout: 240_000, maxBuffer: 10 * 1024 * 1024 }, (err) => {
      if (err || !fs.existsSync(job.outputPath)) {
        console.error("FFmpeg MP4 conversion failed:", err?.message ?? "missing output");
        cleanupMp4Job(jobId);
        if (!res.headersSent) {
          res.status(500).json({ error: "Could not convert video to universal MP4." });
        }
        return;
      }

      res.setHeader("Content-Type", "video/mp4");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="devcast-${quality}-${safeFps}fps.mp4"`,
      );
      res.sendFile(job.outputPath, (sendErr) => {
        if (sendErr) {
          console.error("Error streaming MP4:", sendErr.message);
        }
        cleanupMp4Job(jobId);
      });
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
      const requestedDur = Number(req.body?.targetDurationSec);
      const targetDurationSec = requestedDur === 35 ? 35 : requestedDur === 85 ? 85 : 60;
      const outroStyle = typeof req.body?.outroStyle === "string" ? req.body.outroStyle : "follow-question";
      const customOutro = typeof req.body?.customOutro === "string" ? req.body.customOutro.trim().slice(0, 220) : "";

      if (!rawInput || rawInput.length < 3) {
        res.status(400).json({ error: "Please enter a topic, story, commit note, or code snippet." });
        return;
      }

      const generationSeed = Number(req.body?.generationSeed) || Math.floor(Math.random() * 999999) + 1;
      const recipeLabel = typeof req.body?.recipeLabel === "string" ? req.body.recipeLabel.trim().slice(0, 60) : "Sharp Thesis";
      const recipeBlueprint = typeof req.body?.recipeBlueprint === "string"
        ? req.body.recipeBlueprint.trim().slice(0, 600)
        : "Uncover the central tension in the user's idea, escalate through real stakes and concrete insight, and end on a memorable takeaway.";
      const recentRecipes = Array.isArray(req.body?.recentRecipes)
        ? req.body.recentRecipes.filter((x: unknown): x is string => typeof x === "string").slice(0, 4)
        : [];
      const exactQuestion = typeof req.body?.exactQuestion === "string" ? req.body.exactQuestion.trim().slice(0, 200) : "";
      const referenceDna = sanitizeServerReferenceDna(req.body?.referenceDna);

      const minCut = referenceDna?.pacing?.minCutSec ?? 2.5;
      const maxCut = referenceDna?.pacing?.maxCutSec ?? 5.5;
      const avgCut = Math.max(2.2, Math.min(5.2, (minCut + maxCut) / 2));
      const sceneCount = Math.max(
        7,
        Math.min(18, Math.round(targetDurationSec / avgCut) || (targetDurationSec === 35 ? 10 : targetDurationSec === 85 ? 16 : 13)),
      );
      const wordsPerBeat = targetDurationSec === 35 ? "8-13" : targetDurationSec === 85 ? "12-18" : "10-15";
      const outroGuidance =
        outroStyle === "custom" && customOutro
          ? `Use this exact closing spirit/CTA as the final spoken line: "${customOutro}".`
          : outroStyle === "save-part2"
            ? "End with a memorable closing line tied directly to THIS story that encourages saving and commenting 'Part 2', plus a natural follow prompt."
            : outroStyle === "bold-verdict"
              ? "End with a confident final verdict on THIS specific idea, a sharp debate question for the comments, and a memorable follow line."
              : "End with a unique closing reflection tailored strictly to THIS story, a thoughtful question inviting comments, and a natural 'follow for more' line.";

      const angleDescription =
        angle === "build"
          ? "First-Person Story / Process ('How this was actually figured out, built, or solved')"
          : angle === "review"
            ? "Honest Take / Verdict ('What everyone misses about this—and what actually matters')"
            : "Vivid Breakdown ('The real mechanism and human stakes behind how this works')";

      const questionRule = exactQuestion
        ? `\nMANDATORY QUESTION-FIRST STORYTELLING RULE:
- The user's topic is a question: "${exactQuestion}"
- Hook #1 ("text") AND Beat 1 ("narration") MUST START WITH THIS EXACT QUESTION VERBATIM: "${exactQuestion}"
- Do NOT paraphrase, shorten, or replace that opening question.
- Structure the entire storyboard as an escalating Question -> Answer narrative: Beat 1 asks the exact question verbatim, Beats 2..${sceneCount - 2} unfold tension, evidence, vivid contrast, and real stakes that build toward the answer, Beat ${sceneCount - 1} delivers the unmistakable direct answer, and Beat ${sceneCount} lands the signature closing reflection/CTA.\n`
        : "";
      const referenceBlock = formatReferenceDnaPrompt(referenceDna);

      // Stage 1: Dedicated Story & Visual Matchmaking Director (gemini-4-hydrogen)
      const storyPlan = await runStoryMatchmakerViaHydrogen({
        sourceText: rawInput,
        mode: "topic",
        angle,
        sceneCount,
        exactQuestion,
        referenceDna,
        recipeLabel,
        recipeBlueprint,
      });
      const storyDirectorBlock = formatStoryMatchPlanPrompt(storyPlan);

      const prompt = `You are a sharp documentary storyteller, creative director, and motion designer.
YOUR #1 JOB: Deeply understand the user's SPECIFIC idea and tell an original, unforgettable, non-generic story about IT.
NEVER use generic filler phrases ("the hidden shift", "game changer", "unlock your potential", "built for every idea", "in today's world"). NEVER copy cliché templates or force programming/business jargon onto unrelated topics!
${questionRule}${referenceBlock}${storyDirectorBlock}
STORYTELLING LENS (vary structure every run—seed #${generationSeed}):
- Active Lens: "${recipeLabel}"
- Narrative Approach: ${recipeBlueprint}
- Recently Used Lenses to Avoid Repeating: ${recentRecipes.length > 0 ? recentRecipes.join(", ") : "none yet"}

Angle: ${angleDescription}
User Idea / Input:
"""
${rawInput.slice(0, 6000)}
"""

Think step by step before choosing visuals:
A. First fill **storyBrief** proving you truly understood the idea:
   - **thesis**: One razor-sharp sentence capturing the real point of THIS specific idea (no fluff).
   - **tension**: The real conflict, surprise, myth, mistake, or stakes that makes a viewer care.
   - **takeaway**: The single lasting thought or feeling the viewer walks away with.
   - **visualMetaphor**: A fresh visual mood/world invented specifically for this topic (colors, textures, lighting).

B. Write **hooks** (exactly 4 genuinely distinct, human-sounding opening lines under 14 words each, sorted best-first):
   - Use 4 distinct angles: "Stat Shock" (ONLY if grounded in the topic), "Contrarian Claim", "Human Stakes", and "Open Loop".
   - For each: **tag**, **formula**, **text**, **score** (72-98), **reason** (why it stops someone scrolling), **openLoop** (a specific curiosity promise tied to THIS story).

C. Direct **beats** (exactly ${sceneCount} fast, emotionally resonant scenes totaling ~${targetDurationSec} seconds):
   - Every visual choice MUST be **earned by the exact sentence being spoken**:
     - Use **"ai"** for atmospheric, grounded storytelling scenes showing real places, faces, objects, or visual metaphors (invent vivid concrete prompts tied directly to the line!).
     - Use **"motion"** ONLY when motion typography clarifies or elevates the idea. Pick the preset that truly FITS that beat's dramatic purpose (NEVER paste random back-to-back templates):
       - **"split-compare"**: ONLY when contrasting two real sides of THIS idea (Before vs After, Myth vs Reality, Assumption vs Truth). Set uiTitle/uiActionLabel/uiDoneLabel (top card) and paperTitle/paperTotal/paperSubtitle (bottom winning card) using words from THIS topic.
       - **"type-flip"**: When hitting a sudden perspective flip, realization, or stark contrast (set motionPoints to 2–3 razor-sharp lines from the actual argument).
       - **"code-wall"**: Focus Stream — when isolating ONE unforgettable sentence, quote, rule, or real code line out of the story (background auto-pulls from that beat's narration/code!).
       - **"receipt-card"**: Proof Sheet — ONLY when laying out real tradeoffs, costs, steps, or evidence specific to this idea (3 "Label | Value" lines + circled conclusion).
       - **"chapter-card"**: To anchor a narrative turn ("01", "02") or open-loop payoff countdown (focusTotal/focusSlot).
       - **"ui-popup"**: ONLY when a concrete action, click, message, or trigger actually happens in the story.
       - **"stat-counter"**: ONLY when a real numeric figure or multiplier drives that line.
       - **"step-flow"**, **"node-network"**, **"audio-pulse"**, **"kinetic-title"**: For genuine progressions, cause-and-effect loops, or bold story punches.
       - **"orbit-outro"**: Calm expanding horizon outro holding the story's unique closing question/takeaway.
     - Use **"code"** ONLY if the user's idea actually involves code, commands, queries, or technical formulas!
   - Beat 1 (Hook, 2.5-3.8s): Use the #1 hook verbatim, **isColdOpen: true**, **highlightWord** = the punchiest real word/number in that hook, **motionHeadline** = short 2–4 word lead-in.
   - Beat ${sceneCount - 1} (Payoff / Resolution, 4-5.5s): Deliver the exact answer promised in the hook/open loop!
   - Beat ${sceneCount} (Signature Outro, 4-6s): ${outroGuidance}
   - Set **lookVariant** per beat ("editorial" for human, warm, dramatic, story-driven moments; "kinetic-dev" for crisp analytical, structural, or technical moments).
   - EVERY **visualReason** must explain specifically how that visual deepens the story on THAT sentence.
   - EVERY **narration** MUST be complete, vivid, spoken English ending with ., !, or ? — zero mid-sentence cutoffs!
   - Return for each beat: duration (2.5-5.5s, up to 6s on payoff/outro), narration (${wordsPerBeat} words), visualType, lookVariant, isColdOpen, highlightWord, motionPreset, motionHeadline, motionMetric, motionPoints (up to 4), motionAccent ("rose"|"indigo"|"cyan"|"amber"|"emerald"), paperTitle, paperSubtitle, paperTotal, paperCircled, uiTitle, uiActionLabel, uiDoneLabel, chapterNumber, focusSlot, focusTotal, visualReason, visualKeywords, imageStyle, prompt, codeSnippet, transition, sfx.

D. Return **musicVibe** ("phonk"|"synthwave"|"lofi"), **audioRecommendation** (genreLabel, targetBpm, recommendedSearch, trendingQueries [3], creatorStyles [2-3], vibeReason, recommendedVoice, voicePersona, voiceRate, recommendedMusicVibe, suggestedDuckLevel, sfxTip), and **metadata** (title <62 chars, titleOptions [3], caption, captionOptions [3], pinnedComment, tags [5-7]).`;

      const parsed = await generateStructuredJson(prompt, {
        type: Type.OBJECT,
        properties: {
          storyBrief: {
            type: Type.OBJECT,
            properties: {
              thesis: { type: Type.STRING },
              tension: { type: Type.STRING },
              takeaway: { type: Type.STRING },
              visualMetaphor: { type: Type.STRING },
            },
          },
          hooks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                tag: { type: Type.STRING },
                formula: { type: Type.STRING },
                text: { type: Type.STRING },
                score: { type: Type.NUMBER },
                reason: { type: Type.STRING },
                openLoop: { type: Type.STRING },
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
                visualReason: { type: Type.STRING },
                visualKeywords: { type: Type.STRING },
                imageStyle: { type: Type.STRING },
                prompt: { type: Type.STRING },
                codeSnippet: { type: Type.STRING },
                transition: { type: Type.STRING },
                sfx: { type: Type.STRING },
                lookVariant: { type: Type.STRING },
                isColdOpen: { type: Type.BOOLEAN },
                highlightWord: { type: Type.STRING },
                motionPreset: { type: Type.STRING },
                motionHeadline: { type: Type.STRING },
                motionMetric: { type: Type.STRING },
                motionPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                motionAccent: { type: Type.STRING },
                paperTitle: { type: Type.STRING },
                paperSubtitle: { type: Type.STRING },
                paperTotal: { type: Type.STRING },
                paperCircled: { type: Type.BOOLEAN },
                uiTitle: { type: Type.STRING },
                uiActionLabel: { type: Type.STRING },
                uiDoneLabel: { type: Type.STRING },
                chapterNumber: { type: Type.STRING },
                focusSlot: { type: Type.NUMBER },
                focusTotal: { type: Type.NUMBER },
              },
              required: [
                "duration",
                "narration",
                "visualType",
                "visualReason",
                "visualKeywords",
                "imageStyle",
                "prompt",
                "codeSnippet",
                "transition",
                "sfx",
              ],
            },
          },
          musicVibe: { type: Type.STRING },
          audioRecommendation: {
            type: Type.OBJECT,
            properties: {
              genreLabel: { type: Type.STRING },
              targetBpm: { type: Type.NUMBER },
              recommendedSearch: { type: Type.STRING },
              trendingQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              creatorStyles: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              vibeReason: { type: Type.STRING },
              recommendedVoice: { type: Type.STRING },
              voicePersona: { type: Type.STRING },
              voiceRate: { type: Type.NUMBER },
              recommendedMusicVibe: { type: Type.STRING },
              suggestedDuckLevel: { type: Type.NUMBER },
              sfxTip: { type: Type.STRING },
            },
            required: [
              "genreLabel",
              "targetBpm",
              "recommendedSearch",
              "trendingQueries",
              "creatorStyles",
              "vibeReason",
              "recommendedVoice",
              "voicePersona",
              "voiceRate",
              "recommendedMusicVibe",
              "suggestedDuckLevel",
              "sfxTip",
            ],
          },
          metadata: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              titleOptions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              caption: { type: Type.STRING },
              captionOptions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ["label", "text"],
                },
              },
              pinnedComment: { type: Type.STRING },
              tags: { type: Type.STRING },
            },
            required: [
              "title",
              "titleOptions",
              "caption",
              "captionOptions",
              "pinnedComment",
              "tags",
            ],
          },
        },
        required: ["hooks", "beats", "musicVibe", "audioRecommendation", "metadata"],
      });

      const payload = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
      if (exactQuestion) {
        if (Array.isArray(payload.hooks) && payload.hooks.length > 0 && payload.hooks[0] && typeof payload.hooks[0] === "object") {
          (payload.hooks[0] as Record<string, unknown>).text = exactQuestion;
        }
        if (Array.isArray(payload.beats) && payload.beats.length > 0 && payload.beats[0] && typeof payload.beats[0] === "object") {
          (payload.beats[0] as Record<string, unknown>).narration = exactQuestion;
          (payload.beats[0] as Record<string, unknown>).isColdOpen = true;
        }
      }
      mergeStoryMatchIntoPayload(payload, storyPlan);
      if (Array.isArray(payload.beats)) {
        payload.beats = await autoChoreographBeats(
          payload.beats as Array<Record<string, unknown>>,
          payload.storyBrief && typeof payload.storyBrief === "object"
            ? (payload.storyBrief as Record<string, unknown>)
            : null,
          referenceDna,
          generationSeed,
          6,
        );
      }

      res.json(payload);
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/analyze-reference", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
      const videoMeta = req.body?.videoMeta && typeof req.body.videoMeta === "object"
        ? (req.body.videoMeta as Record<string, unknown>)
        : null;

      const validImages = rawImages
        .filter(
          (img: unknown): img is { mimeType?: string; data: string } =>
            Boolean(img && typeof img === "object" && typeof (img as Record<string, unknown>).data === "string"),
        )
        .slice(0, 10)
        .map((img: { mimeType?: string; data: string }) => ({
          mimeType: typeof img.mimeType === "string" && img.mimeType.startsWith("image/") ? img.mimeType : "image/jpeg",
          data: img.data.replace(/^data:[^;]+;base64,/, ""),
        }))
        .filter((img: { mimeType: string; data: string }) => img.data.length > 32 && img.data.length < 4_500_000);

      if (validImages.length === 0) {
        res.status(400).json({ error: "Please provide at least one valid reference image or video keyframe." });
        return;
      }

      const durationSec = Number(videoMeta?.durationSec) || 0;
      const estimatedCuts = Number(videoMeta?.estimatedCuts) || 0;
      const avgCutNote =
        durationSec > 0 && estimatedCuts > 0
          ? `Reference video metadata: duration ~${durationSec.toFixed(1)}s, detected ~${estimatedCuts} hard visual changes (~${(durationSec / Math.max(1, estimatedCuts + 1)).toFixed(1)}s avg per shot).`
          : durationSec > 0
            ? `Reference video metadata: duration ~${durationSec.toFixed(1)}s.`
            : "Reference consists of static visual style inspiration images.";

      const systemInstruction =
        "You are a senior creative director extracting abstract STYLE DNA from reference video keyframes or images. Describe ONLY style, pacing, color harmony, typography feel, motion energy, and hook mechanics. NEVER transcribe or copy literal text, logos, brands, usernames, or exact subjects shown in the reference.";

      const inputParts: Array<Record<string, unknown>> = [
        {
          type: "text",
          text: `Study these ${validImages.length} reference frames and extract reusable Style DNA for creating ORIGINAL videos with similar polish, pacing, and motion energy.\n${avgCutNote}\nReturn hex colors (e.g. #0b1020) for palette background, surface, primaryText, accent, secondaryAccent. Pick energyLevel from: "calm", "balanced", "punchy", "kinetic".`,
        },
        ...validImages.map((img: { mimeType: string; data: string }) => ({
          type: "image",
          mime_type: img.mimeType,
          data: img.data,
        })),
      ];

      const raw = await generateMultimodalJsonViaInteractions(inputParts, systemInstruction, REFERENCE_DNA_SCHEMA);
      const dna = sanitizeServerReferenceDna(raw);
      if (!dna) {
        res.status(502).json({ error: "Could not extract style DNA from reference media." });
        return;
      }
      res.json({ dna });
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/choreograph-scene", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const narration = typeof req.body?.narration === "string" ? req.body.narration.trim() : "";
      if (!narration) {
        res.status(400).json({ error: "Scene narration is required to choreograph motion." });
        return;
      }

      const referenceDna = sanitizeServerReferenceDna(req.body?.referenceDna);
      const scene = await choreographMotionSceneViaAI({
        narration,
        visualReason: typeof req.body?.visualReason === "string" ? req.body.visualReason : "",
        conceptHint: typeof req.body?.conceptHint === "string" ? req.body.conceptHint : "",
        prevNarration: typeof req.body?.prevNarration === "string" ? req.body.prevNarration : "",
        nextNarration: typeof req.body?.nextNarration === "string" ? req.body.nextNarration : "",
        storyBrief: req.body?.storyBrief && typeof req.body.storyBrief === "object"
          ? (req.body.storyBrief as Record<string, unknown>)
          : null,
        referenceDna,
        seed: Number(req.body?.seed) || Math.floor(Math.random() * 999999) + 1,
      });

      if (!scene) {
        res.status(502).json({ error: "Could not generate a fresh motion scene. Please try again." });
        return;
      }

      res.json({ motionScene: scene });
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/story-match", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const rawBeats = Array.isArray(req.body?.beats) ? req.body.beats : [];
      const existingBeats = rawBeats
        .filter((b: unknown): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
        .map((b: Record<string, unknown>) => ({
          narration: typeof b.narration === "string" ? b.narration.trim() : "",
          visualType: typeof b.visualType === "string" ? b.visualType : "ai",
        }))
        .filter((b: { narration: string; visualType: string }) => b.narration.length > 0)
        .slice(0, 18);

      const sourceText =
        typeof req.body?.sourceText === "string" && req.body.sourceText.trim().length > 0
          ? req.body.sourceText.trim()
          : existingBeats.map((b: { narration: string }) => b.narration).join(" ");

      if (!sourceText || sourceText.length < 5) {
        res.status(400).json({ error: "Provide a topic, script, or storyboard scenes to match visuals." });
        return;
      }

      const angle = typeof req.body?.angle === "string" ? req.body.angle : "breakdown";
      const exactQuestion = typeof req.body?.exactQuestion === "string" ? req.body.exactQuestion.trim().slice(0, 200) : "";
      const referenceDna = sanitizeServerReferenceDna(req.body?.referenceDna);

      const plan = await runStoryMatchmakerViaHydrogen({
        sourceText,
        mode: existingBeats.length > 0 ? "existing-beats" : "topic",
        angle,
        sceneCount: existingBeats.length || 12,
        existingBeats,
        exactQuestion,
        referenceDna,
      });

      if (!plan) {
        res.status(502).json({ error: "Story & Visual Director could not complete matchmaking. Please try again." });
        return;
      }

      res.json({ plan });
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/script-to-video", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const rawScript = typeof req.body?.scriptText === "string" ? req.body.scriptText : "";
      const angle = typeof req.body?.angle === "string" ? req.body.angle : "breakdown";
      const appendOutro = req.body?.appendOutro !== false;
      const outroStyle = typeof req.body?.outroStyle === "string" ? req.body.outroStyle : "follow-question";
      const customOutro = typeof req.body?.customOutro === "string" ? req.body.customOutro.trim().slice(0, 220) : "";
      const cleanedScript = stripSubtitleTimestampsServer(rawScript);

      if (!cleanedScript || cleanedScript.length < 10) {
        res.status(400).json({ error: "Please paste or upload a script with at least a sentence." });
        return;
      }

      const systemInstruction =
        "You are an expert short-form video director and editor. Your job is to transform the user's OWN provided script into a complete, high-retention 9:16 vertical storyboard while strictly preserving every sentence from beginning to end—never dropping the ending.";

      const outroRule = appendOutro
        ? customOutro
          ? `If the user's script does not already end with a sign-off or CTA, add ONE final Outro beat using this closing CTA: "${customOutro}".`
          : `If the user's script does not already end with a sign-off/CTA (like follow/comment/save/subscribe), add ONE final unique Outro beat tailored directly to the story (style: ${outroStyle})—a crisp closing thought, an engaging comment question, and a natural follow prompt.`
        : "Keep the final beat strictly faithful to the end of the user's script.";

      const generationSeed = Number(req.body?.generationSeed) || Math.floor(Math.random() * 999999) + 1;
      const recipeLabel = typeof req.body?.recipeLabel === "string" ? req.body.recipeLabel.trim().slice(0, 60) : "Sharp Thesis";
      const recipeBlueprint = typeof req.body?.recipeBlueprint === "string"
        ? req.body.recipeBlueprint.trim().slice(0, 600)
        : "Uncover the central tension in the script and pick earned, topic-native motion graphics.";
      const exactQuestion = typeof req.body?.exactQuestion === "string" ? req.body.exactQuestion.trim().slice(0, 200) : "";
      const referenceDna = sanitizeServerReferenceDna(req.body?.referenceDna);
      const refBlock = formatReferenceDnaPrompt(referenceDna);
      const qBlock = exactQuestion
        ? `\n- If the script opens with a question, keep Beat 1 verbatim as: "${exactQuestion}".\n`
        : "";

      // Stage 1: Dedicated Story & Visual Matchmaking Director (gemini-4-hydrogen)
      const storyPlan = await runStoryMatchmakerViaHydrogen({
        sourceText: cleanedScript,
        mode: "script",
        angle,
        exactQuestion,
        referenceDna,
        recipeLabel,
        recipeBlueprint,
      });
      const storyDirectorBlock = formatStoryMatchPlanPrompt(storyPlan);

      const input = `Transform this user-provided script (angle: ${angle}) into a ready-to-render 9:16 vertical storyboard.
${refBlock}${qBlock}${storyDirectorBlock}
STORYTELLING LENS (seed #${generationSeed} · "${recipeLabel}"):
- ${recipeBlueprint}
- Never repeat generic filler or force copied visual tropes—every single visual choice must be earned by THAT exact line of the user's script!

CRITICAL SCRIPT FIDELITY RULES:
- Preserve ALL of the user's actual spoken words and order from the very first word to the very last sentence! Split into fast 2.5–5s visual cuts (6 to 18 scenes max) at sentence or idea boundaries.
- Every beat's narration MUST end as a complete sentence with proper punctuation (., !, or ?).
- ${outroRule}
- First fill **storyBrief** (thesis, tension, takeaway, visualMetaphor) proving you understood the heart of this script.
- Mark Beat 1 with isColdOpen: true, highlightWord (1-2 punchy real words/numbers from the opening line), and motionHeadline (short 2-4 word setup line).
- Auto-pick lookVariant per beat ("editorial" for human/story/warm lines, "kinetic-dev" for analytical/structural/technical lines).
- Pick **motionPreset** ONLY when it genuinely clarifies that exact sentence:
  - "split-compare" (Before vs After / Myth vs Reality — top card via uiTitle/uiActionLabel/uiDoneLabel, bottom card via paperTitle/paperTotal/paperSubtitle),
  - "type-flip" (dark/light contrast shift for a plot twist or sharp realization via motionPoints),
  - "code-wall" (Focus Stream isolating one pivotal quote/rule/line from that beat),
  - "receipt-card" (structured proof/tradeoff breakdown with "Label | Value" rows),
  - "ui-popup" (concrete action/click/trigger moment),
  - "chapter-card" (section turn or open-loop bracket countdown),
  - "orbit-outro" (calm expanding-rings horizon close for the final beat),
  - "stat-counter" (only when a real number is spoken), "step-flow", "node-network", "audio-pulse", "kinetic-title".
- Explain in **visualReason** specifically how each visual elevates the story on that line.
- hooks: provide 4 distinct scored opening hooks tailored to THIS script (tag, formula, text, score 72-98, reason, openLoop).
- musicVibe, audioRecommendation, metadata: fully matched to the script's real voice and niche.

User Script:
"""
${cleanedScript.slice(0, 10000)}
"""`;

      const schema: Record<string, unknown> = {
        type: "object",
        properties: {
          storyBrief: {
            type: "object",
            properties: {
              thesis: { type: "string" },
              tension: { type: "string" },
              takeaway: { type: "string" },
              visualMetaphor: { type: "string" },
            },
          },
          hooks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                tag: { type: "string" },
                formula: { type: "string" },
                text: { type: "string" },
                score: { type: "number" },
                reason: { type: "string" },
                openLoop: { type: "string" },
              },
              required: ["tag", "text"],
            },
          },
          beats: {
            type: "array",
            items: {
              type: "object",
              properties: {
                duration: { type: "number" },
                narration: { type: "string" },
                visualType: { type: "string" },
                visualReason: { type: "string" },
                visualKeywords: { type: "string" },
                imageStyle: { type: "string" },
                prompt: { type: "string" },
                codeSnippet: { type: "string" },
                transition: { type: "string" },
                sfx: { type: "string" },
                lookVariant: { type: "string" },
                isColdOpen: { type: "boolean" },
                highlightWord: { type: "string" },
                motionPreset: { type: "string" },
                motionHeadline: { type: "string" },
                motionMetric: { type: "string" },
                motionPoints: {
                  type: "array",
                  items: { type: "string" },
                },
                motionAccent: { type: "string" },
                paperTitle: { type: "string" },
                paperSubtitle: { type: "string" },
                paperTotal: { type: "string" },
                paperCircled: { type: "boolean" },
                uiTitle: { type: "string" },
                uiActionLabel: { type: "string" },
                uiDoneLabel: { type: "string" },
                chapterNumber: { type: "string" },
                focusSlot: { type: "number" },
                focusTotal: { type: "number" },
              },
              required: [
                "duration",
                "narration",
                "visualType",
                "visualReason",
                "visualKeywords",
                "imageStyle",
                "prompt",
                "codeSnippet",
                "transition",
                "sfx",
              ],
            },
          },
          musicVibe: { type: "string" },
          audioRecommendation: {
            type: "object",
            properties: {
              genreLabel: { type: "string" },
              targetBpm: { type: "number" },
              recommendedSearch: { type: "string" },
              trendingQueries: {
                type: "array",
                items: { type: "string" },
              },
              creatorStyles: {
                type: "array",
                items: { type: "string" },
              },
              vibeReason: { type: "string" },
              recommendedVoice: { type: "string" },
              voicePersona: { type: "string" },
              voiceRate: { type: "number" },
              recommendedMusicVibe: { type: "string" },
              suggestedDuckLevel: { type: "number" },
              sfxTip: { type: "string" },
            },
            required: [
              "genreLabel",
              "targetBpm",
              "recommendedSearch",
              "trendingQueries",
              "creatorStyles",
              "vibeReason",
              "recommendedVoice",
              "voicePersona",
              "voiceRate",
              "recommendedMusicVibe",
              "suggestedDuckLevel",
              "sfxTip",
            ],
          },
          metadata: {
            type: "object",
            properties: {
              title: { type: "string" },
              titleOptions: {
                type: "array",
                items: { type: "string" },
              },
              caption: { type: "string" },
              captionOptions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    text: { type: "string" },
                  },
                  required: ["label", "text"],
                },
              },
              pinnedComment: { type: "string" },
              tags: { type: "string" },
            },
            required: [
              "title",
              "titleOptions",
              "caption",
              "captionOptions",
              "pinnedComment",
              "tags",
            ],
          },
        },
        required: ["hooks", "beats", "musicVibe", "audioRecommendation", "metadata"],
      };

      const parsed = await generateStructuredJsonViaInteractions(input, systemInstruction, schema);
      const payload = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
      if (exactQuestion && Array.isArray(payload.beats) && payload.beats.length > 0 && payload.beats[0] && typeof payload.beats[0] === "object") {
        (payload.beats[0] as Record<string, unknown>).narration = exactQuestion;
        (payload.beats[0] as Record<string, unknown>).isColdOpen = true;
      }
      mergeStoryMatchIntoPayload(payload, storyPlan);
      if (Array.isArray(payload.beats)) {
        payload.beats = await autoChoreographBeats(
          payload.beats as Array<Record<string, unknown>>,
          payload.storyBrief && typeof payload.storyBrief === "object"
            ? (payload.storyBrief as Record<string, unknown>)
            : null,
          referenceDna,
          generationSeed,
          6,
        );
      }
      res.json(payload);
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

      const parsed = await generateStructuredJson(
        `You are an elite sound designer and audio director for short-form videos (TikTok / Reels / Shorts).
Analyze the actual topic, emotional tone, and pacing of this script (angle: ${angle})—it can be ANY niche (tech, storytelling, business, design, science, lifestyle, etc.).
Recommend:
- genreLabel: concise genre/mood label (e.g. "Warm Lo-Fi Chillhop", "Driving Phonk", "Clean Tech Synth", "Ambient Piano").
- targetBpm: ideal BPM number between 72 and 145.
- recommendedSearch: specific 2-4 word instrumental track search query matching the mood.
- trendingQueries: exactly 3 distinct trending/creator-friendly instrumental search queries tailored to the video.
- creatorStyles: 2-3 recognizable editing/music vibe references (e.g. "MKBHD clean tech synth", "Calm documentary piano").
- vibeReason: 1-2 crisp sentences explaining why this sound fits the story arc.
- recommendedVoice: one of "Kore", "Puck", "Charon", "Fenrir", "Zephyr".
- voicePersona: expressive narration delivery style.
- voiceRate: ideal speed between 0.92 and 1.15.
- recommendedMusicVibe: best synth fallback ("phonk", "synthwave", or "lofi").
- suggestedDuckLevel: ideal background music % under voice (14 to 32).
- sfxTip: one concise tip for transition hits & breathing room.

Script:
"""
${scriptText.slice(0, 4000)}
"""`,
        {
          type: Type.OBJECT,
          properties: {
            genreLabel: { type: Type.STRING },
            targetBpm: { type: Type.NUMBER },
            recommendedSearch: { type: Type.STRING },
            trendingQueries: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            creatorStyles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            vibeReason: { type: Type.STRING },
            recommendedVoice: { type: Type.STRING },
            voicePersona: { type: Type.STRING },
            voiceRate: { type: Type.NUMBER },
            recommendedMusicVibe: { type: Type.STRING },
            suggestedDuckLevel: { type: Type.NUMBER },
            sfxTip: { type: Type.STRING },
          },
          required: [
            "genreLabel",
            "targetBpm",
            "recommendedSearch",
            "trendingQueries",
            "creatorStyles",
            "vibeReason",
            "recommendedVoice",
            "voicePersona",
            "voiceRate",
            "recommendedMusicVibe",
            "suggestedDuckLevel",
            "sfxTip",
          ],
        },
      );

      res.json(parsed);
    } catch (err) {
      const { status, message } = getApiErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/metadata", async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
        return;
      }

      const rawInput = typeof req.body?.rawInput === "string" ? req.body.rawInput.trim() : "";
      const scriptText = typeof req.body?.scriptText === "string" ? req.body.scriptText.trim() : "";
      const angle = typeof req.body?.angle === "string" ? req.body.angle : "breakdown";

      if (!rawInput && !scriptText) {
        res.status(400).json({ error: "Topic or script is required to generate titles and captions." });
        return;
      }

      const parsed = await generateStructuredJson(
        `You are a top growth strategist for TikTok, Instagram Reels, and YouTube Shorts.
Write sharper, higher-converting titles, captions, a pinned comment, and targeted hashtags for this short-form video (angle: ${angle}).
Avoid generic hype, clickbait clichés, or ALL CAPS spam. Be concrete, curious, and human.

Topic:
"""
${rawInput.slice(0, 2000)}
"""
Script:
"""
${scriptText.slice(0, 4000)}
"""

Return:
- title: strongest primary title (under 62 chars).
- titleOptions: exactly 3 distinct title angles (curiosity, outcome/proof, bold take).
- caption: strongest primary caption (2-4 punchy lines with line breaks and question CTA).
- captionOptions: exactly 3 distinct caption styles with { label, text } ("Short & Punchy", "Deep Value", "Debate Starter").
- pinnedComment: one smart comment to pin right after posting to boost replies.
- tags: 5-7 relevant niche hashtags.`,
        {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            titleOptions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            caption: { type: Type.STRING },
            captionOptions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  text: { type: Type.STRING },
                },
                required: ["label", "text"],
              },
            },
            pinnedComment: { type: Type.STRING },
            tags: { type: Type.STRING },
          },
          required: ["title", "titleOptions", "caption", "captionOptions", "pinnedComment", "tags"],
        },
      );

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
                text: (() => {
                  if (text.length <= 5000) return text;
                  const sliced = text.slice(0, 5000);
                  const lastEnd = Math.max(sliced.lastIndexOf('.'), sliced.lastIndexOf('!'), sliced.lastIndexOf('?'));
                  return lastEnd > 2500 ? sliced.slice(0, lastEnd + 1) : sliced;
                })(),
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
        body: JSON.stringify({
          inputs: (() => {
            if (text.length <= 3500) return text;
            const sliced = text.slice(0, 3500);
            const lastEnd = Math.max(sliced.lastIndexOf('.'), sliced.lastIndexOf('!'), sliced.lastIndexOf('?'));
            return lastEnd > 1800 ? sliced.slice(0, lastEnd + 1) : sliced;
          })(),
        }),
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
  ): Promise<{ imageUrl?: string; error?: string }> {
    const rawAccountId = cleanEnvSecret(process.env.CF_ACCOUNT_ID);
    const hexMatch = rawAccountId.match(/\b([a-f0-9]{32})\b/i);
    const accountId = hexMatch ? hexMatch[1] : rawAccountId;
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
      ? `https://gen.pollinations.ai/image/${encodedPrompt}?width=1080&height=1920&seed=${seed}&model=flux&nologo=true${negQuery}&key=${encodeURIComponent(apiKey)}`
      : `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1080&height=1920&seed=${seed}&nologo=true${negQuery}`;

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
        const cfResult = await tryCloudflareFlux(fullPrompt);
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
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: "spa",
    });
    app.get("/@vite/client", async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest("/@vite/client");
        if (!transformed?.code) {
          next();
          return;
        }
        const safeCode = transformed.code
          .replace(
            'console.debug("[vite] connecting...");',
            '/* [vite] HMR WebSocket disabled in preview proxy */',
          )
          .replace(
            "transport.connect(createHMRHandler(handleMessage));",
            "/* HMR disabled: skip WebSocket connect */",
          )
          .replace(
            'throw new SendBeforeConnectError("send was called before connect");',
            "return;",
          )
          .replace(
            'throw new SendBeforeConnectError("invoke was called before connect");',
            "return;",
          );
        res.setHeader("Content-Type", "application/javascript");
        res.setHeader("Cache-Control", "no-store");
        res.send(safeCode);
      } catch {
        next();
      }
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
