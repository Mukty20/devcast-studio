import type { Beat, CaptionStyle } from '../types/studio';
import { renderMotionScene } from './motionSceneRenderer';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSubtleGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokeStyle: string,
): void {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1;
  const step = 36;
  for (let x = 0; x <= width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawProceduralFallbackVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
): void {
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#09090b');
  bg.addColorStop(0.55, '#111827');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  drawSubtleGrid(ctx, width, height, 'rgba(99, 102, 241, 0.14)');

  const glow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    20,
    width * 0.5,
    height * 0.42,
    260,
  );
  glow.addColorStop(0, 'rgba(99, 102, 241, 0.34)');
  glow.addColorStop(0.55, 'rgba(16, 185, 129, 0.14)');
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  for (let wave = 0; wave < 3; wave++) {
    ctx.beginPath();
    ctx.strokeStyle =
      wave === 0
        ? 'rgba(99, 102, 241, 0.78)'
        : wave === 1
          ? 'rgba(16, 185, 129, 0.55)'
          : 'rgba(244, 244, 245, 0.25)';
    ctx.lineWidth = wave === 0 ? 3 : 2;
    const baseY = height * 0.44 + (wave - 1) * 28;
    for (let x = 24; x <= width - 24; x += 8) {
      const phase = progress * Math.PI * 4 + x * 0.025 + wave * 1.1;
      const amp = 26 + wave * 10;
      const y = baseY + Math.sin(phase) * amp * Math.cos(x * 0.008);
      if (x === 24) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function tokenizeLine(line: string): Array<{ text: string; color: string }> {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
    return [{ text: line, color: '#6b7280' }];
  }

  const parts = line.split(/(\s+|[(){}[\].,:;="`'<>])/g).filter(Boolean);
  const keywords = new Set([
    'const',
    'let',
    'var',
    'function',
    'async',
    'await',
    'return',
    'export',
    'import',
    'from',
    'if',
    'else',
    'new',
    'type',
    'interface',
    'try',
    'catch',
  ]);

  let inString = false;
  let stringChar = '';

  return parts.map((part) => {
    if (!inString && (part === '"' || part === "'" || part === '`')) {
      inString = true;
      stringChar = part;
      return { text: part, color: '#34d399' };
    }
    if (inString) {
      if (part === stringChar) {
        inString = false;
      }
      return { text: part, color: '#34d399' };
    }
    if (keywords.has(part)) {
      return { text: part, color: '#818cf8' };
    }
    if (/^\d+(\.\d+)?$/.test(part)) {
      return { text: part, color: '#fbbf24' };
    }
    if (/^[(){}[\].,:;=<>/+-]+$/.test(part)) {
      return { text: part, color: '#94a3b8' };
    }
    return { text: part, color: '#f4f4f5' };
  });
}

function drawCodeCardVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  codeSnippet: string,
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#09090b');
  bg.addColorStop(0.5, '#0f172a');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  drawSubtleGrid(ctx, width, height, 'rgba(148, 163, 184, 0.08)');

  const cardX = 28;
  const cardY = 175;
  const cardW = width - 56;
  const cardH = 440;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.fillStyle = '#111116';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header bar & traffic-light dots
  ctx.fillStyle = '#18181f';
  drawRoundedRect(ctx, cardX, cardY, cardW, 44, 18);
  ctx.fill();
  ctx.fillRect(cardX, cardY + 24, cardW, 20);

  const dots = ['#ef4444', '#f59e0b', '#10b981'];
  dots.forEach((dotColor, idx) => {
    ctx.beginPath();
    ctx.arc(cardX + 22 + idx * 18, cardY + 22, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
  });

  ctx.fillStyle = '#71717a';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('index.ts', cardX + cardW - 18, cardY + 27);

  // Code lines
  const lines = (codeSnippet || '// Code snippet').split('\n').slice(0, 12);
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';

  lines.forEach((line, rowIdx) => {
    const lineY = cardY + 82 + rowIdx * 28;
    ctx.fillStyle = '#52525b';
    ctx.fillText(String(rowIdx + 1).padStart(2, ' '), cardX + 16, lineY);

    let cursorX = cardX + 48;
    const clipped = line.length > 42 ? `${line.slice(0, 41)}…` : line;
    const tokens = tokenizeLine(clipped);
    for (const token of tokens) {
      ctx.fillStyle = token.color;
      ctx.fillText(token.text, cursorX, lineY);
      cursorX += ctx.measureText(token.text).width;
      if (cursorX > cardX + cardW - 16) break;
    }
  });

  ctx.restore();
}

interface CaptionChunkInfo {
  words: string[];
  activeWordIdx: number;
  chunkProgress: number;
}

function wordSpeakWeight(word: string): { speak: number; pauseAfter: number } {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  let syl = 1;
  if (clean) {
    if (/^\d+$/.test(clean)) {
      syl = Math.max(1, clean.length * 0.9);
    } else if (clean.length > 3) {
      const groups = clean.match(/[aeiouy]+/g);
      syl = groups ? groups.length : 1;
      if (clean.endsWith('e') && syl > 1 && !clean.endsWith('le')) syl -= 1;
      syl = Math.max(1, syl);
    }
  }
  const speak = Math.max(0.85, syl * 0.72 + 0.35);
  let pauseAfter = 0;
  if (/[.!?]["'”’)\]]*$/.test(word)) pauseAfter = 1.45;
  else if (/[,;:—–-]["'”’)\]]*$/.test(word)) pauseAfter = 0.65;
  return { speak, pauseAfter };
}

function getCaptionChunkInfo(narration: string, progress: number, wordsPerChunk = 3): CaptionChunkInfo | null {
  const words = narration.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  // Smart 2–3 word chunking: prefer 2 words when words are long or end on punctuation.
  const chunks: string[][] = [];
  let cursor = 0;
  while (cursor < words.length) {
    const remaining = words.length - cursor;
    let take = Math.min(wordsPerChunk, remaining);
    if (wordsPerChunk === 3 && remaining > 3) {
      const twoLen = (words[cursor]?.length ?? 0) + (words[cursor + 1]?.length ?? 0);
      const threeLen = twoLen + (words[cursor + 2]?.length ?? 0);
      if (threeLen > 18 || /[.,!?—–-]$/.test(words[cursor + 1] ?? '')) {
        take = 2;
      }
    }
    if (remaining === 4 && take === 3) {
      take = 2;
    }
    chunks.push(words.slice(cursor, cursor + take));
    cursor += take;
  }

  // Separate spoken duration from trailing pause so punctuation pauses AFTER its word.
  const chunkTimings = chunks.map((chunkWords) => {
    const wordMeta = chunkWords.map((w) => wordSpeakWeight(w));
    const total = wordMeta.reduce((s, m) => s + m.speak + m.pauseAfter, 0);
    return { wordMeta, total: Math.max(0.85, total) };
  });

  const totalWeight = chunkTimings.reduce((s, ct) => s + ct.total, 0) || 1;
  const target = Math.max(0, Math.min(0.9999, progress)) * totalWeight;

  let acc = 0;
  for (let i = 0; i < chunks.length; i++) {
    const ct = chunkTimings[i];
    if (target <= acc + ct.total || i === chunks.length - 1) {
      const localTarget = Math.max(0, target - acc);
      const chunkProgress = Math.max(0, Math.min(1, localTarget / ct.total));
      const chunkWords = chunks[i];

      let wAcc = 0;
      let activeWordIdx = chunkWords.length - 1;
      for (let w = 0; w < chunkWords.length; w++) {
        const wm = ct.wordMeta[w];
        if (localTarget <= wAcc + wm.speak + wm.pauseAfter || w === chunkWords.length - 1) {
          activeWordIdx = w;
          break;
        }
        wAcc += wm.speak + wm.pauseAfter;
      }

      return { words: chunkWords, activeWordIdx, chunkProgress };
    }
    acc += ct.total;
  }
  const last = chunks[chunks.length - 1];
  return { words: last, activeWordIdx: last.length - 1, chunkProgress: 1 };
}

function drawWrappedTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

const LOGICAL_WIDTH = 540;
const LOGICAL_HEIGHT = 960;
const TRANSITION_DURATION_SEC = 0.42;

let prevLayerCanvas: HTMLCanvasElement | null = null;
let currLayerCanvas: HTMLCanvasElement | null = null;

function getLayerCanvas(which: 'prev' | 'curr', width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  let canvas = which === 'prev' ? prevLayerCanvas : currLayerCanvas;
  if (!canvas) {
    canvas = document.createElement('canvas');
    if (which === 'prev') prevLayerCanvas = canvas;
    else currLayerCanvas = canvas;
  }
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

function easeOutBack(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (clamped - 1) ** 3 + c1 * (clamped - 1) ** 2;
}

const MOTION_ACCENT_HEX: Record<string, { primary: string; secondary: string; soft: string; glow: string }> = {
  indigo: { primary: '#818cf8', secondary: '#38bdf8', soft: 'rgba(99, 102, 241, 0.22)', glow: 'rgba(99, 102, 241, 0.36)' },
  emerald: { primary: '#34d399', secondary: '#2dd4bf', soft: 'rgba(16, 185, 129, 0.22)', glow: 'rgba(16, 185, 129, 0.34)' },
  amber: { primary: '#fbbf24', secondary: '#fb923c', soft: 'rgba(245, 158, 11, 0.22)', glow: 'rgba(245, 158, 11, 0.34)' },
  rose: { primary: '#fb7185', secondary: '#f472b6', soft: 'rgba(244, 63, 94, 0.22)', glow: 'rgba(244, 63, 94, 0.34)' },
  cyan: { primary: '#22d3ee', secondary: '#60a5fa', soft: 'rgba(6, 182, 212, 0.22)', glow: 'rgba(6, 182, 212, 0.34)' },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

let grainPatternCanvas: HTMLCanvasElement | null = null;
function getGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (grainPatternCanvas) return grainPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const img = gctx.createImageData(128, 128);
  let seed = 1337;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = (seed & 255);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 18;
  }
  gctx.putImageData(img, 0, 0);
  grainPatternCanvas = c;
  return c;
}

function drawSubtleGrain(ctx: CanvasRenderingContext2D, width: number, height: number, alpha = 0.25): void {
  const grain = getGrainCanvas();
  if (!grain) return;
  const pattern = ctx.createPattern(grain, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawHandDrawnEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  drawProgress: number,
  strokeColor = '#dc2626',
  lineWidth = 4.5,
): void {
  const t = Math.max(0, Math.min(1, drawProgress));
  if (t <= 0.01) return;
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const totalAngle = Math.PI * 2.18 * t;
  const steps = Math.max(12, Math.floor(54 * t));
  for (let i = 0; i <= steps; i++) {
    const a = -0.35 + (totalAngle * i) / steps;
    const wobble = 1 + Math.sin(a * 3.1) * 0.035 + Math.cos(a * 2.2) * 0.025;
    const x = cx + Math.cos(a) * rx * wobble;
    const y = cy + Math.sin(a) * ry * (wobble * 0.98) - (i / steps) * 2.5;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCursorPointer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 30);
  ctx.lineTo(8, 23);
  ctx.lineTo(14, 34);
  ctx.lineTo(19, 31);
  ctx.lineTo(13, 20);
  ctx.lineTo(23, 20);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  len: number,
  color: string,
  lineWidth = 4,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'square';
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-right
  ctx.moveTo(x + w, y + h - len);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - len, y + h);
  // Bottom-left
  ctx.moveTo(x + len, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function drawReceiptCardVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  // Warm dark wooden/espresso editorial desk backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#1e1611');
  bg.addColorStop(0.28, '#14100d');
  bg.addColorStop(1, '#09090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const warmGlow = ctx.createRadialGradient(width * 0.5, 90, 20, width * 0.5, 160, 340);
  warmGlow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
  warmGlow.addColorStop(1, 'rgba(20, 16, 13, 0)');
  ctx.fillStyle = warmGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper stack behind the main sheet
  const cardIn = easeOutCubic(Math.min(1, progress / 0.2));
  const cardW = width - 64;
  const cardH = 510;
  const cardX = (width - cardW) / 2;
  const cardY = 148 + (1 - cardIn) * 42;

  ctx.save();
  ctx.translate(width / 2, cardY + cardH / 2);
  ctx.rotate(-0.028);
  ctx.fillStyle = '#ddd7ca';
  drawRoundedRect(ctx, -cardW / 2 - 4, -cardH / 2 + 8, cardW, cardH, 6);
  ctx.fill();
  ctx.restore();

  // Main cream editorial paper sheet
  ctx.save();
  ctx.translate(width / 2, cardY + cardH / 2);
  ctx.rotate(-0.006 * (1 - cardIn));
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#f4f0e6';
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 6);
  ctx.fill();
  ctx.restore();

  const sx = cardX;
  const sy = cardY;
  drawSubtleGrain(ctx, width, height, 0.16);

  // Header metadata row
  const headerTop = (beat.paperTitle || 'SUMMARY SHEET').toUpperCase().slice(0, 22);
  const headerSub = (beat.paperSubtitle || 'BREAKDOWN').toUpperCase().slice(0, 18);
  ctx.save();
  ctx.fillStyle = '#57534e';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(headerTop, sx + 28, sy + 42);
  ctx.textAlign = 'right';
  ctx.fillText(headerSub, sx + cardW - 28, sy + 42);

  // Hairline rule
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx + 28, sy + 56);
  ctx.lineTo(sx + cardW - 28, sy + 56);
  ctx.stroke();

  // Bold editorial headline
  const mainTitle = (beat.motionHeadline || 'Same hours.').slice(0, 28);
  ctx.fillStyle = '#18181b';
  ctx.font = '800 40px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(mainTitle, sx + 28, sy + 112);

  // Column kicker
  ctx.fillStyle = '#78716c';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('ITEM / PROOF', sx + 28, sy + 144);
  ctx.textAlign = 'right';
  ctx.fillText('VALUE', sx + cardW - 28, sy + 144);
  ctx.strokeStyle = '#cfc8ba';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sx + 28, sy + 154);
  ctx.lineTo(sx + cardW - 28, sy + 154);
  ctx.stroke();

  // Line items (parse "Label | Value" or auto-tag)
  const rawItems = (beat.motionPoints && beat.motionPoints.length > 0
    ? beat.motionPoints
    : ['Step 01 | Fast Draft', 'Step 02 | Smart Hook', 'Step 03 | Final Cut']
  ).slice(0, 3);

  rawItems.forEach((raw, idx) => {
    const rowStart = 0.14 + idx * 0.13;
    const rowT = easeOutCubic(Math.max(0, Math.min(1, (progress - rowStart) / 0.2)));
    const rowY = sy + 196 + idx * 62;
    const parts = raw.split('|').map((s) => s.trim());
    const label = parts[0] || `Item ${idx + 1}`;
    const val = parts[1] || `0${idx + 1}`;

    ctx.save();
    ctx.globalAlpha = rowT;
    ctx.translate(0, (1 - rowT) * 14);
    ctx.fillStyle = '#78716c';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(idx + 1).padStart(2, '0'), sx + 28, rowY);

    ctx.fillStyle = '#27272a';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label.slice(0, 26), sx + 62, rowY);

    ctx.fillStyle = '#18181b';
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val.slice(0, 12), sx + cardW - 28, rowY + 2);

    ctx.strokeStyle = '#d6d0c4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx + 28, rowY + 22);
    ctx.lineTo(sx + cardW - 28, rowY + 22);
    ctx.stroke();
    ctx.restore();
  });

  // Total / hero metric row
  const totalT = easeOutBack(Math.max(0, Math.min(1, (progress - 0.46) / 0.22)));
  const totalStr = (beat.paperTotal || beat.motionMetric || '$450').slice(0, 12);
  const totalY = sy + 432;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, (progress - 0.44) / 0.16));
  ctx.fillStyle = '#57534e';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL IMPACT', sx + 28, totalY - 8);

  const tx = sx + cardW - 36;
  ctx.translate(tx, totalY);
  const sc = 0.86 + totalT * 0.14;
  ctx.scale(sc, sc);
  ctx.fillStyle = '#dc2626';
  ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(totalStr, 0, -4);
  ctx.restore();

  // Animated hand-drawn crimson marker ellipse around the total
  if (beat.paperCircled !== false) {
    const circleT = Math.max(0, Math.min(1, (progress - 0.56) / 0.34));
    ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
    const measuredW = Math.min(260, ctx.measureText(totalStr).width);
    const circleCx = sx + cardW - 36 - measuredW / 2;
    const circleCy = totalY - 4;
    drawHandDrawnEllipse(ctx, circleCx, circleCy, measuredW / 2 + 28, 42, easeOutCubic(circleT), '#dc2626', 4.5);
  }

  // Bottom small print line
  ctx.fillStyle = '#78716c';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('REAL PROOF  ·  SINGLE WORKFLOW', sx + cardW / 2, sy + cardH - 22);
  ctx.restore();
}

function drawUiPopupVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const isEditorial = beat.lookVariant === 'editorial';
  const accentColor = isEditorial ? '#dc2626' : '#3b82f6';
  const accentSoft = isEditorial ? 'rgba(220, 38, 38, 0.2)' : 'rgba(59, 130, 246, 0.22)';

  // Clean high-contrast backdrop with blueprint grid
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#070a10');
  bg.addColorStop(0.55, '#0e1624');
  bg.addColorStop(1, '#070a10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const shift = (progress * 30) % 36;
  ctx.translate(-shift, -shift * 0.5);
  drawSubtleGrid(ctx, width + 72, height + 72, 'rgba(148, 163, 184, 0.09)');
  ctx.restore();

  const glow = ctx.createRadialGradient(width / 2, 390, 20, width / 2, 390, 300);
  glow.addColorStop(0, accentSoft);
  glow.addColorStop(1, 'rgba(7, 10, 16, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Top context headline above card
  const headIn = easeOutCubic(Math.min(1, progress / 0.22));
  ctx.save();
  ctx.globalAlpha = headIn;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const topHead = wrapCanvasText(ctx, beat.motionHeadline || 'One click changes everything', width - 72, 2);
  topHead.forEach((ln, idx) => {
    ctx.fillText(ln, width / 2, 210 + idx * 38 - (1 - headIn) * 16);
  });
  ctx.restore();

  // Floating UI popup card
  const cardIn = easeOutBack(Math.max(0, Math.min(1, (progress - 0.06) / 0.24)));
  const cardW = width - 72;
  const cardH = 228;
  const cardY = 330;

  ctx.save();
  ctx.translate(width / 2, cardY + cardH / 2);
  const scale = 0.88 + cardIn * 0.12;
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 20);
  ctx.fillStyle = '#111827';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Card top row
  const uiTag = (beat.motionMetric || 'ACTION').toUpperCase().slice(0, 18);
  const uiTitle = (beat.uiTitle || 'SAMPLE_EDIT.MP4').slice(0, 28);
  const clicked = progress >= 0.56;
  const pressScale = progress >= 0.50 && progress < 0.60 ? 0.94 : 1;

  // Mini thumbnail square on left
  drawRoundedRect(ctx, -cardW / 2 + 24, -cardH / 2 + 28, 72, 72, 12);
  const thumbGrad = ctx.createLinearGradient(-cardW / 2 + 24, -cardH / 2 + 28, -cardW / 2 + 96, -cardH / 2 + 100);
  thumbGrad.addColorStop(0, accentColor);
  thumbGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = thumbGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-cardW / 2 + 53, -cardH / 2 + 52);
  ctx.lineTo(-cardW / 2 + 53, -cardH / 2 + 76);
  ctx.lineTo(-cardW / 2 + 73, -cardH / 2 + 64);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = clicked ? '#34d399' : '#94a3b8';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(clicked ? 'STATUS · COMPLETE' : uiTag, -cardW / 2 + 112, -cardH / 2 + 46);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(uiTitle, -cardW / 2 + 112, -cardH / 2 + 78);

  // Action button inside card
  const btnX = -cardW / 2 + 24;
  const btnY = cardH / 2 - 84;
  const btnW = cardW - 48;
  const btnH = 58;
  const btnCx = btnX + btnW / 2;
  const btnCy = btnY + btnH / 2;

  ctx.save();
  ctx.translate(btnCx, btnCy);
  ctx.scale(pressScale, pressScale);
  drawRoundedRect(ctx, -btnW / 2, -btnH / 2, btnW, btnH, 12);
  ctx.fillStyle = clicked ? '#10b981' : accentColor;
  ctx.fill();

  const btnText = clicked
    ? (beat.uiDoneLabel || 'Sent ✓').slice(0, 22)
    : (beat.uiActionLabel || 'Send sample').slice(0, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(btnText, 0, 0);
  ctx.restore();

  // Click ripple ring
  if (progress >= 0.52 && progress <= 0.80) {
    const ripT = (progress - 0.52) / 0.28;
    ctx.save();
    ctx.strokeStyle = clicked ? '#34d399' : '#60a5fa';
    ctx.globalAlpha = Math.max(0, 1 - ripT);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(btnCx + 28, btnCy + 4, 14 + ripT * 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Animated cursor arrow gliding toward button center-right
  const moveT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.20) / 0.30)));
  const startCurX = cardW / 2 - 20;
  const startCurY = cardH / 2 + 54;
  const targetCurX = btnCx + 26;
  const targetCurY = btnCy + 4;
  const curX = startCurX + (targetCurX - startCurX) * moveT;
  const curY = startCurY + (targetCurY - startCurY) * moveT;
  if (progress >= 0.16) {
    drawCursorPointer(ctx, curX, curY, pressScale);
  }
  ctx.restore();

  // Small sub-label below card
  if (clicked) {
    const toastT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.60) / 0.2)));
    ctx.save();
    ctx.globalAlpha = toastT;
    ctx.fillStyle = '#34d399';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ACTION CONFIRMED', width / 2, 608 + (1 - toastT) * 12);
    ctx.restore();
  }
}

function drawChapterCardVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const isKinetic = beat.lookVariant === 'kinetic-dev';
  const heroColor = isKinetic ? '#3b82f6' : '#ef4444';

  // Stark film-grain editorial dark backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0d0e11');
  bg.addColorStop(0.5, '#13151a');
  bg.addColorStop(1, '#08090b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  if (isKinetic) {
    drawSubtleGrid(ctx, width, height, 'rgba(148, 163, 184, 0.09)');
  }
  drawSubtleGrain(ctx, width, height, 0.34);

  const glow = ctx.createRadialGradient(width * 0.35, 340, 20, width * 0.35, 340, 310);
  glow.addColorStop(0, isKinetic ? 'rgba(59, 130, 246, 0.22)' : 'rgba(239, 68, 68, 0.20)');
  glow.addColorStop(1, 'rgba(8, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const focusTotal = Math.max(0, Math.min(7, Number(beat.focusTotal) || 0));
  const focusSlot = Math.max(1, Math.min(focusTotal || 5, Number(beat.focusSlot) || 5));

  // Mode A: Open-loop sequence row with animated corner bracket lock (e.g. "1 2 3 4 [5]")
  if (focusTotal >= 3) {
    const labelIn = easeOutCubic(Math.min(1, progress / 0.22));
    ctx.save();
    ctx.globalAlpha = labelIn;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText((beat.motionMetric || 'PAY ATTENTION TO THIS').toUpperCase().slice(0, 28), width / 2, 260);
    ctx.restore();

    const spacing = Math.min(78, (width - 110) / focusTotal);
    const startX = width / 2 - ((focusTotal - 1) * spacing) / 2;
    const rowY = 392;

    for (let i = 1; i <= focusTotal; i++) {
      const itemT = easeOutBack(Math.max(0, Math.min(1, (progress - i * 0.05) / 0.22)));
      const x = startX + (i - 1) * spacing;
      const isTarget = i === focusSlot;
      ctx.save();
      ctx.globalAlpha = itemT;
      ctx.translate(x, rowY);
      const bump = isTarget ? 1 + 0.14 * easeOutCubic(Math.max(0, Math.min(1, (progress - 0.36) / 0.25))) : 1;
      ctx.scale(bump, bump);
      ctx.fillStyle = isTarget ? heroColor : 'rgba(255, 255, 255, 0.78)';
      ctx.font = isTarget ? '800 66px "Plus Jakarta Sans", sans-serif' : '700 50px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i), 0, 0);
      ctx.restore();
    }

    // Animated snapping focus bracket around the target slot
    const lockT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.34) / 0.26)));
    if (lockT > 0.01) {
      const targetX = startX + (focusSlot - 1) * spacing;
      const pad = 26 * (1 - lockT);
      const bw = 72 + pad * 2;
      const bh = 90 + pad * 2;
      ctx.save();
      ctx.globalAlpha = lockT;
      drawCornerBrackets(ctx, targetX - bw / 2, rowY - bh / 2, bw, bh, 18, heroColor, 4.5);
      ctx.restore();
    }

    const subIn = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.42) / 0.25)));
    ctx.save();
    ctx.globalAlpha = subIn;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    const subLines = wrapCanvasText(ctx, beat.motionHeadline || 'The last one changes everything', width - 80, 2);
    subLines.forEach((ln, idx) => {
      ctx.fillText(ln, width / 2, 520 + idx * 30 + (1 - subIn) * 14);
    });
    ctx.restore();
    return;
  }

  // Mode B: Bold numbered chapter card (e.g. "01 / MOTION GRAPHICS")
  const numIn = easeOutBack(Math.min(1, progress / 0.24));
  const titleIn = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.14) / 0.28)));
  const chapterNum = (beat.chapterNumber || beat.motionMetric?.replace(/\D/g, '') || '01').padStart(2, '0').slice(0, 2);

  ctx.save();
  ctx.globalAlpha = Math.min(1, progress / 0.16);
  ctx.translate(64, 300);
  const numScale = 0.86 + numIn * 0.14;
  ctx.scale(numScale, numScale);
  ctx.fillStyle = heroColor;
  ctx.font = '800 92px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(chapterNum, 0, 0);
  ctx.restore();

  // Horizontal dividing rule animating out
  const ruleW = (width - 128) * easeOutCubic(Math.max(0, Math.min(1, (progress - 0.10) / 0.28)));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(64, 326, ruleW, 2);

  // Oversized uppercase chapter headline
  ctx.save();
  ctx.globalAlpha = titleIn;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 50px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const chLines = wrapCanvasText(
    ctx,
    (beat.motionHeadline || 'THE BIG SHIFT').toUpperCase(),
    width - 128,
    3,
  );
  chLines.forEach((ln, idx) => {
    ctx.fillText(ln, 64, 396 + idx * 58 + (1 - titleIn) * 20);
  });
  ctx.restore();

  if (beat.motionPoints && beat.motionPoints.length > 0) {
    const noteT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.34) / 0.26)));
    ctx.save();
    ctx.globalAlpha = noteT;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(beat.motionPoints[0].slice(0, 40), 64, 586 + (1 - noteT) * 12);
    ctx.restore();
  }
}

function drawColdOpenOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  beat: Beat,
  progress: number,
): void {
  const hero = (beat.highlightWord || beat.motionMetric || '').trim();
  const setup = (beat.motionHeadline || '').trim();
  if (!hero && !setup) return;

  const isKinetic = beat.lookVariant === 'kinetic-dev';
  const accentColor = isKinetic ? '#3b82f6' : '#ef4444';
  const glowColor = isKinetic ? 'rgba(59, 130, 246, 0.72)' : 'rgba(239, 68, 68, 0.78)';
  const inT = easeOutBack(Math.min(1, progress / 0.26));

  ctx.save();
  ctx.translate(width / 2, 236);
  const sc = 0.90 + inT * 0.10;
  ctx.scale(sc, sc);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (setup) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(setup.toUpperCase().slice(0, 28), 0, -48);
  }

  if (hero) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 32;
    ctx.fillStyle = accentColor;
    ctx.font = hero.length <= 6 ? '900 84px "Plus Jakarta Sans", sans-serif' : '900 60px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(hero.toUpperCase().slice(0, 14), 0, 18);
    // Crisp solid pass on top for maximum punch
    ctx.shadowBlur = 0;
    ctx.fillStyle = isKinetic ? '#60a5fa' : '#ff4d4d';
    ctx.fillText(hero.toUpperCase().slice(0, 14), 0, 18);
  }
  ctx.restore();
}

function drawCodeWallVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const focusColor = beat.lookVariant === 'editorial' ? '#fb7185' : accent.primary;

  // Topic-native background stream: pull real phrases from the user's own beat narration or snippet!
  const sourceText = [beat.codeSnippet, beat.narration, beat.motionHeadline, beat.visualKeywords]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .join(' ');
  const tokens = sourceText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[,.;:!?])\s+|\s+/)
    .filter((t) => t.length > 2);

  const streamLines: string[] = [];
  if (beat.codeSnippet && beat.codeSnippet.trim().length > 6) {
    streamLines.push(...beat.codeSnippet.split('\n').map((l) => l.trim()).filter(Boolean));
  }
  for (let i = 0; i < Math.max(8, tokens.length); i += 3) {
    const slice = tokens.slice(i, i + 3).join(' ');
    if (slice) streamLines.push(slice);
  }
  const safeStream = streamLines.length > 0 ? streamLines : [beat.motionHeadline || 'Focus here'];

  // Hero phrase isolated from the stream
  const focusPhrase = (
    beat.motionHeadline?.trim() ||
    beat.highlightWord?.trim() ||
    beat.narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 4).join(' ') ||
    'The key moment'
  ).slice(0, 28);

  const tagLabel = (beat.motionMetric?.trim() || 'KEY LINE').toUpperCase().slice(0, 12);
  const isMono = beat.visualType === 'code' || /[{}();=<>]/.test(focusPhrase);

  // Rich atmospheric dark backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#07090f');
  bg.addColorStop(0.5, '#0b101b');
  bg.addColorStop(1, '#06080d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Drifting low-opacity narrative stream (depth of field background)
  ctx.save();
  ctx.font = isMono ? '500 15px "JetBrains Mono", monospace' : '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const rowH = 38;
  const drift = progress * 54;
  const rows = Math.ceil(height / rowH) + 3;
  for (let r = -1; r < rows; r++) {
    const y = r * rowH + (drift % rowH) - rowH * 0.5;
    const dist = Math.abs(y - height * 0.43);
    const alpha = Math.max(0.03, Math.min(0.18, 0.22 - dist / (height * 0.52)));
    const txt = safeStream[Math.abs(r) % safeStream.length];
    const xShift = r % 2 === 0 ? -12 + (r * 19) % 40 : 18 + (r * 13) % 34;
    ctx.fillStyle = `rgba(203, 213, 225, ${alpha.toFixed(3)})`;
    ctx.fillText(txt, xShift, y);
  }
  ctx.restore();

  // Radial optical spotlight drawing the eye to the exact story beat
  const bandY = height * 0.43;
  const spot = ctx.createRadialGradient(width / 2, bandY, 36, width / 2, bandY, 340);
  spot.addColorStop(0, `${focusColor}24`);
  spot.addColorStop(0.55, 'rgba(7, 9, 15, 0.78)');
  spot.addColorStop(1, 'rgba(6, 8, 13, 0.96)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, width, height);

  // Sleek hairline shutter rails framing the locked-on phrase
  const openT = easeOutCubic(Math.min(1, progress / 0.28));
  const halfGap = 62 * openT + 14;
  ctx.save();
  ctx.strokeStyle = `${focusColor}99`;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(42, bandY - halfGap);
  ctx.lineTo(width - 42, bandY - halfGap);
  ctx.moveTo(42, bandY + halfGap);
  ctx.lineTo(width - 42, bandY + halfGap);
  ctx.stroke();

  // Tag eyebrow above top rail
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = focusColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.globalAlpha = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.08) / 0.24)));
  ctx.fillText(tagLabel, 44, bandY - halfGap - 10);

  // Right-side reading progress tick
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.fillText(`${Math.round(progress * 100)}%`, width - 44, bandY - halfGap - 10);
  ctx.restore();

  // Hero locked-on phrase with crisp spring arrival
  const pop = easeOutBack(Math.min(1, progress / 0.3));
  ctx.save();
  ctx.translate(width / 2, bandY);
  ctx.scale(0.92 + 0.08 * pop, 0.92 + 0.08 * pop);
  ctx.globalAlpha = Math.min(1, progress / 0.18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const heroFont = isMono
    ? focusPhrase.length <= 16 ? '700 38px "JetBrains Mono", monospace' : '700 26px "JetBrains Mono", monospace'
    : focusPhrase.length <= 14 ? '800 50px "Plus Jakarta Sans", sans-serif' : '800 38px "Plus Jakarta Sans", sans-serif';
  ctx.font = heroFont;

  const lines = wrapCanvasText(ctx, focusPhrase, width - 96, 2);
  const lh = isMono ? 44 : 54;
  lines.forEach((ln, i) => {
    const ly = (i - (lines.length - 1) / 2) * lh;
    // Soft underline highlight sweep on the active word
    if (i === lines.length - 1) {
      const lw = ctx.measureText(ln).width;
      const sweep = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.18) / 0.36)));
      ctx.fillStyle = `${focusColor}44`;
      drawRoundedRect(ctx, -lw / 2 - 6, ly + 10, (lw + 12) * sweep, 10, 4);
      ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(ln, 0, ly, width - 92);
  });
  ctx.restore();

  // Subtle supporting takeaway below lower rail
  const sub = beat.visualKeywords?.trim() || beat.visualReason?.split('.')[0]?.trim() || '';
  if (sub) {
    ctx.save();
    ctx.globalAlpha = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.25) / 0.3)));
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(sub.slice(0, 44), width / 2, bandY + halfGap + 18, width - 90);
    ctx.restore();
  }

  drawSubtleGrain(ctx, width, height, 0.14);
}

function drawTypeFlipVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const accentHex = beat.lookVariant === 'editorial' ? '#e11d48' : accent.primary;

  // Build crisp sequential beats from the actual narration/points (zero canned filler)
  const rawSlides = (beat.motionPoints && beat.motionPoints.length > 0
    ? beat.motionPoints
    : beat.narration
        .split(/(?<=[.!?—])\s+/)
        .map((s) => s.trim().replace(/[.!?]+$/, ''))
        .filter((s) => s.length > 0)
        .slice(0, 3)
  )
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  if (rawSlides.length === 1 && beat.motionHeadline && beat.motionHeadline.trim() !== rawSlides[0]) {
    rawSlides.unshift(beat.motionHeadline.trim());
  }
  const slides = rawSlides.length > 0 ? rawSlides : [beat.motionHeadline?.trim() || 'Key shift'];
  const segCount = slides.length;
  const rawSeg = progress * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(rawSeg));
  const localT = rawSeg - segIdx;
  const isLight = segIdx % 2 === 0;

  const bg = isLight ? '#f4f3ef' : '#080c14';
  const fg = isLight ? '#0f172a' : '#f8fafc';
  const hairline = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(226, 232, 240, 0.12)';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural framing border + corner registration ticks (clean editorial craft)
  ctx.save();
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1;
  ctx.strokeRect(28, 92, width - 56, height - 290);

  const tick = 14;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2;
  // Top-left & bottom-right minimal registration corners
  ctx.beginPath();
  ctx.moveTo(28, 92 + tick); ctx.lineTo(28, 92); ctx.lineTo(28 + tick, 92);
  ctx.moveTo(width - 28 - tick, height - 198); ctx.lineTo(width - 28, height - 198); ctx.lineTo(width - 28, height - 198 - tick);
  ctx.stroke();
  ctx.restore();

  // Soft curtain reveal between polarity shifts
  if (localT < 0.18 && segIdx > 0) {
    const wipe = easeOutCubic(localT / 0.18);
    ctx.save();
    ctx.fillStyle = isLight ? '#080c14' : '#f4f3ef';
    ctx.fillRect(0, 0, width, height * (1 - wipe));
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, height * (1 - wipe) - 3, width, 3);
    ctx.restore();
  }

  // Quiet chapter/label eyebrow
  const eyebrow = (beat.motionMetric?.trim() || `SHIFT 0${segIdx + 1}`).toUpperCase().slice(0, 18);
  ctx.save();
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = accentHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(eyebrow, width / 2, 134);
  ctx.restore();

  // Staggered kinetic word-by-word typography
  const phrase = slides[segIdx];
  const words = phrase.split(/\s+/).filter(Boolean);
  const wordSize = phrase.length <= 16 ? 58 : phrase.length <= 28 ? 44 : 34;
  ctx.save();
  ctx.font = `800 ${wordSize}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapCanvasText(ctx, phrase, width - 104, 3);
  const lineH = wordSize * 1.12;
  const centerY = height * 0.43;

  lines.forEach((ln, li) => {
    const stagger = Math.max(0, Math.min(1, (localT - li * 0.08) / 0.28));
    const eased = easeOutCubic(stagger);
    const ly = centerY + (li - (lines.length - 1) / 2) * lineH + (1 - eased) * 26;
    ctx.globalAlpha = eased;
    ctx.fillStyle = li === lines.length - 1 && words.length >= 2 ? accentHex : fg;
    ctx.fillText(ln, width / 2, ly, width - 100);
  });
  ctx.restore();

  // Thin proportional timeline bar at base of stage
  ctx.save();
  const barW = 140;
  const bx = (width - barW) / 2;
  const by = height * 0.63;
  ctx.fillStyle = hairline;
  drawRoundedRect(ctx, bx, by, barW, 3, 2);
  ctx.fill();
  const segW = barW / segCount;
  ctx.fillStyle = accentHex;
  drawRoundedRect(ctx, bx + segIdx * segW, by, segW * Math.min(1, localT * 1.15), 3, 2);
  ctx.fill();
  ctx.restore();

  if (isLight) {
    drawSubtleGrain(ctx, width, height, 0.07);
  }
}

function drawSplitCompareVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const winColor = beat.lookVariant === 'editorial' ? '#e11d48' : accent.primary;

  // Original architectural contrast stage (Before vs After / Myth vs Reality)
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#090d14');
  bg.addColorStop(1, '#06080d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  drawSubtleGrid(ctx, width, height, 'rgba(148, 163, 184, 0.055)');

  const headIn = easeOutCubic(Math.min(1, progress / 0.24));
  ctx.save();
  ctx.globalAlpha = headIn;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
  const headLines = wrapCanvasText(ctx, beat.motionHeadline || 'Two Ways to See It', width - 72, 2);
  headLines.forEach((ln, i) => {
    ctx.fillText(ln, width / 2, 168 + i * 34 - (1 - headIn) * 14);
  });
  ctx.restore();

  // Pull genuine story contrast terms directly from the beat data
  const p0 = (beat.motionPoints?.[0] || '').split('|').map((s) => s.trim());
  const p1 = (beat.motionPoints?.[1] || '').split('|').map((s) => s.trim());

  const leftTag = (beat.uiTitle?.trim() || p0[0] || 'BEFORE').toUpperCase().slice(0, 14);
  const leftMain = beat.uiActionLabel?.trim() || p0[1] || 'Old approach';
  const leftSub = beat.uiDoneLabel?.trim() || p0[2] || '';

  const rightTag = (beat.paperTitle?.trim() || p1[0] || 'AFTER').toUpperCase().slice(0, 14);
  const rightMain = beat.paperTotal?.trim() || p1[1] || 'New approach';
  const rightSub = beat.paperSubtitle?.trim() || p1[2] || '';

  // Top & Bottom stacked architectural cards — WAY more readable than cramped columns on 9:16 mobile!
  const cardW = width - 72;
  const cardX = 36;
  const cardH = 152;
  const topY = 260;
  const botY = 468;

  const topEnter = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.06) / 0.28)));
  const botEnter = easeOutBack(Math.max(0, Math.min(1, (progress - 0.28) / 0.3)));
  const dimTop = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.34) / 0.28)));

  // Top card (muted "Before / Myth / Slow Way")
  ctx.save();
  ctx.translate(0, (1 - topEnter) * 20);
  ctx.globalAlpha = topEnter * (1 - dimTop * 0.42);
  drawRoundedRect(ctx, cardX, topY, cardW, cardH, 16);
  ctx.fillStyle = '#11161f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(leftTag, cardX + 24, topY + 22);

  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#cbd5e1';
  const topLines = wrapCanvasText(ctx, leftMain, cardW - 48, 2);
  topLines.forEach((ln, i) => ctx.fillText(ln, cardX + 24, topY + 52 + i * 33));

  // Animated muted strikethrough cue once the winning card enters
  if (dimTop > 0.1 && topLines.length > 0) {
    const sw = Math.min(cardW - 48, ctx.measureText(topLines[0]).width);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 24, topY + 66);
    ctx.lineTo(cardX + 24 + sw * dimTop, topY + 66);
    ctx.stroke();
  }
  if (leftSub) {
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(leftSub.slice(0, 44), cardX + 24, topY + 116);
  }
  ctx.restore();

  // Animated transition chevron connector between the two story states
  const arrowT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.22) / 0.2)));
  ctx.save();
  ctx.globalAlpha = arrowT;
  ctx.strokeStyle = winColor;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ay = topY + cardH + 28;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 10, ay - 6);
  ctx.lineTo(width / 2, ay + 5);
  ctx.lineTo(width / 2 + 10, ay - 6);
  ctx.stroke();
  ctx.restore();

  // Bottom card (illuminated winning insight / "After / Reality")
  ctx.save();
  ctx.translate(width / 2, botY + cardH / 2);
  const s = 0.94 + botEnter * 0.06;
  ctx.scale(s, s);
  ctx.globalAlpha = Math.min(1, botEnter * 1.1);

  ctx.shadowColor = `${winColor}55`;
  ctx.shadowBlur = 34;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 16);
  ctx.fillStyle = '#141c2b';
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = winColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Subtle top highlight stripe inside winning card
  ctx.fillStyle = winColor;
  drawRoundedRect(ctx, -cardW / 2 + 24, -cardH / 2 + 20, 32, 3, 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = winColor;
  ctx.fillText(rightTag, -cardW / 2 + 66, -cardH / 2 + 15);

  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#ffffff';
  const botLines = wrapCanvasText(ctx, rightMain, cardW - 48, 2);
  botLines.forEach((ln, i) => ctx.fillText(ln, -cardW / 2 + 24, -cardH / 2 + 48 + i * 35));

  if (rightSub) {
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(rightSub.slice(0, 44), -cardW / 2 + 24, -cardH / 2 + 114);
  }
  ctx.restore();

  drawSubtleGrain(ctx, width, height, 0.14);
}

function drawOrbitOutroVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const glowHex = beat.lookVariant === 'editorial' ? '#fb7185' : accent.primary;

  // Original cinematic aperture close (no copied wireframe globe logo)
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#070a10');
  bg.addColorStop(0.55, '#0c1220');
  bg.addColorStop(1, '#05070b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height * 0.42;

  // Smooth breathing horizon rings radiating from the closing takeaway
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const wave = ((progress * 0.85 + i * 0.25) % 1);
    const radius = 56 + wave * 250;
    ctx.strokeStyle = glowHex;
    ctx.globalAlpha = (1 - wave) * 0.26;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Soft center radiance
  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
  rad.addColorStop(0, `${glowHex}33`);
  rad.addColorStop(0.6, `${glowHex}0d`);
  rad.addColorStop(1, 'rgba(7, 10, 16, 0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Eyebrow cue (e.g. YOUR TAKE? / PART 2?)
  const eyebrow = (beat.motionMetric?.trim() || 'YOUR TAKE').toUpperCase().slice(0, 22);
  const headIn = easeOutCubic(Math.min(1, progress / 0.26));
  ctx.save();
  ctx.globalAlpha = headIn;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillStyle = glowHex;
  ctx.fillText(eyebrow, cx, cy - 82 - (1 - headIn) * 10);

  // Story-specific closing statement
  const mainLine = (beat.motionHeadline?.trim() || beat.narration.split(/[.!?]/)[0] || 'Keep building.').slice(0, 38);
  ctx.font = '800 40px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#ffffff';
  const lines = wrapCanvasText(ctx, mainLine, width - 82, 2);
  lines.forEach((ln, i) => {
    const ly = cy - 18 + i * 48 - (1 - headIn) * 14;
    ctx.fillText(ln, cx, ly, width - 78);
  });

  // Clean horizontal divider growing from center
  const divW = 84 * easeOutCubic(Math.max(0, Math.min(1, (progress - 0.22) / 0.28)));
  ctx.fillStyle = glowHex;
  drawRoundedRect(ctx, cx - divW / 2, cy + 56, divW, 3, 2);
  ctx.fill();

  // Subtle closing rotating prompt (only from beat.motionPoints if provided, else crisp prompt)
  const prompts = (beat.motionPoints && beat.motionPoints.length > 0
    ? beat.motionPoints
    : ['Drop your take below']
  )
    .map((p) => p.trim())
    .filter(Boolean);
  const pIdx = Math.min(prompts.length - 1, Math.floor(progress * prompts.length));
  const pLocal = (progress * prompts.length) % 1;
  ctx.globalAlpha = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.28) / 0.25))) * (0.65 + 0.35 * Math.sin(pLocal * Math.PI));
  ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(prompts[pIdx].slice(0, 32), cx, cy + 92, width - 82);
  ctx.restore();

  drawSubtleGrain(ctx, width, height, 0.14);
}

function drawMotionGraphicsVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  if (beat.motionScene && Array.isArray(beat.motionScene.layers) && beat.motionScene.layers.length > 0) {
    renderMotionScene(ctx, width, height, beat.motionScene, progress);
    return;
  }

  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const preset = beat.motionPreset ?? 'kinetic-title';

  if (preset === 'receipt-card') {
    drawReceiptCardVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'ui-popup') {
    drawUiPopupVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'chapter-card') {
    drawChapterCardVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'code-wall') {
    drawCodeWallVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'type-flip') {
    drawTypeFlipVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'split-compare') {
    drawSplitCompareVisual(ctx, width, height, beat, progress);
    return;
  }
  if (preset === 'orbit-outro') {
    drawOrbitOutroVisual(ctx, width, height, beat, progress);
    return;
  }

  const headline =
    beat.motionHeadline?.trim() ||
    beat.narration.split(/[.!?]/)[0]?.split(/\s+/).slice(0, 6).join(' ') ||
    'Key Insight';
  const metricRaw = beat.motionMetric?.trim() || '3.2x';
  const points = (beat.motionPoints && beat.motionPoints.length > 0
    ? beat.motionPoints
    : [
        'Capture attention early',
        'Animate core story beats',
        'Keep every frame moving',
      ]
  )
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 4);

  // Clean layered studio backdrop with slow breathing parallax
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#07070b');
  bg.addColorStop(0.5, '#0f1320');
  bg.addColorStop(1, '#07070b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Drifting geometric grid
  ctx.save();
  const gridShift = (progress * 36) % 36;
  ctx.translate(-gridShift * 0.5, -gridShift);
  drawSubtleGrid(ctx, width + 72, height + 72, 'rgba(148, 163, 184, 0.085)');
  ctx.restore();
  drawSubtleGrain(ctx, width, height, 0.16);

  // Ambient moving radial spotlight
  const spotX = width * (0.5 + Math.sin(progress * Math.PI * 2) * 0.14);
  const spotY = height * (0.37 + Math.cos(progress * Math.PI * 1.5) * 0.06);
  const glow = ctx.createRadialGradient(spotX, spotY, 24, spotX, spotY, 320);
  glow.addColorStop(0, accent.glow);
  glow.addColorStop(0.55, accent.soft);
  glow.addColorStop(1, 'rgba(7, 7, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle floating dust particles for continuous life
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const px = ((i * 89 + progress * (35 + (i % 4) * 16)) % (width + 40)) - 20;
    const py = ((i * 137 + 90 - progress * (50 + (i % 3) * 20)) % (height * 0.72) + height * 0.72) % (height * 0.72);
    const radius = 1.5 + (i % 3);
    ctx.fillStyle = i % 2 === 0 ? accent.primary : '#ffffff';
    ctx.globalAlpha = 0.16 + 0.12 * Math.sin(progress * Math.PI * 4 + i);
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Safe visual stage: y = 115 .. 640 (clear of top watermark & bottom captions)
  const centerX = width / 2;

  if (preset === 'stat-counter') {
    const numMatch = metricRaw.match(/([\d.,]+)/);
    const targetVal = numMatch ? Number(numMatch[1].replace(/,/g, '')) : NaN;
    const countT = easeOutCubic(Math.min(1, progress / 0.58));
    let displayMetric = metricRaw;
    if (Number.isFinite(targetVal) && numMatch) {
      const hasDecimal = numMatch[1].includes('.');
      const decimals = hasDecimal ? (numMatch[1].split('.')[1]?.length ?? 1) : 0;
      const current = targetVal * countT;
      const formatted = hasDecimal
        ? current.toFixed(decimals)
        : Math.round(current).toLocaleString();
      displayMetric = metricRaw.replace(numMatch[1], formatted);
    }

    const cardW = width - 76;
    const cardH = 380;
    const cardX = 38;
    const cardY = 185;
    const popScale = 0.92 + easeOutBack(Math.min(1, progress / 0.28)) * 0.08;

    ctx.save();
    ctx.translate(centerX, cardY + cardH / 2);
    ctx.scale(popScale, popScale);
    ctx.translate(-centerX, -(cardY + cardH / 2));

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = 'rgba(15, 17, 26, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Animated ring arc around hero stat
    const arcCenterY = cardY + 135;
    ctx.beginPath();
    ctx.arc(centerX, arcCenterY, 82, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerX, arcCenterY, 82, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, countT * 0.88));
    ctx.strokeStyle = accent.primary;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Animated counter number
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayMetric, centerX, arcCenterY);

    // Animated bar chart underneath
    const bars = [0.35, 0.56, 0.44, 0.72, 0.62, 0.92];
    const barGap = 14;
    const barW = 36;
    const totalBarsW = bars.length * barW + (bars.length - 1) * barGap;
    const startBarX = centerX - totalBarsW / 2;
    const baseBarY = cardY + cardH - 42;
    bars.forEach((hFrac, idx) => {
      const localT = easeOutCubic(Math.max(0, Math.min(1, (progress - idx * 0.05) / 0.35)));
      const bh = Math.max(8, hFrac * 92 * localT);
      drawRoundedRect(ctx, startBarX + idx * (barW + barGap), baseBarY - bh, barW, bh, 8);
      ctx.fillStyle = idx === bars.length - 1 ? accent.primary : 'rgba(255,255,255,0.18)';
      ctx.fill();
    });

    ctx.restore();

    // Headline label above card
    const hAlpha = easeOutCubic(Math.min(1, progress / 0.25));
    ctx.save();
    ctx.globalAlpha = hAlpha;
    ctx.fillStyle = accent.primary;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('KEY METRIC', centerX, 118);

    ctx.fillStyle = '#f4f4f5';
    ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
    const lines = wrapCanvasText(ctx, headline, width - 72, 2);
    lines.forEach((ln, i) => ctx.fillText(ln, centerX, 152 + i * 32));
    ctx.restore();
    return;
  }

  if (preset === 'step-flow') {
    const hIn = easeOutCubic(Math.min(1, progress / 0.22));
    ctx.save();
    ctx.globalAlpha = hIn;
    ctx.fillStyle = accent.primary;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('STEP BY STEP', 44, 128);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
    const titleLines = wrapCanvasText(ctx, headline, width - 88, 2);
    titleLines.forEach((ln, i) => ctx.fillText(ln, 44, 166 + i * 34));
    ctx.restore();

    const startY = 250;
    const gapY = 98;
    const cardW = width - 88;
    const cardH = 74;

    // Animated vertical connector line
    const lineHeightMax = Math.max(0, (points.length - 1) * gapY);
    const drawnLine = lineHeightMax * easeOutCubic(Math.min(1, progress / 0.65));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(76, startY + 37);
    ctx.lineTo(76, startY + 37 + lineHeightMax);
    ctx.stroke();

    ctx.strokeStyle = accent.primary;
    ctx.beginPath();
    ctx.moveTo(76, startY + 37);
    ctx.lineTo(76, startY + 37 + drawnLine);
    ctx.stroke();
    ctx.restore();

    points.forEach((pt, idx) => {
      const revealStart = 0.08 + idx * 0.16;
      const localT = easeOutBack(Math.max(0, Math.min(1, (progress - revealStart) / 0.26)));
      const alpha = easeOutCubic(Math.max(0, Math.min(1, (progress - revealStart) / 0.22)));
      const slideX = (1 - alpha) * 44;
      const y = startY + idx * gapY;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(slideX, 0);
      drawRoundedRect(ctx, 44, y, cardW, cardH, 16);
      ctx.fillStyle = 'rgba(17, 19, 28, 0.9)';
      ctx.fill();
      ctx.strokeStyle = alpha > 0.85 ? accent.soft : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Number circle
      ctx.beginPath();
      ctx.arc(76, y + cardH / 2, 18 * Math.min(1, localT), 0, Math.PI * 2);
      ctx.fillStyle = accent.primary;
      ctx.fill();

      ctx.fillStyle = '#09090b';
      ctx.font = '800 16px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), 76, y + cardH / 2 + 1);

      // Step text
      ctx.fillStyle = '#f4f4f5';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      const clipped = pt.length > 34 ? `${pt.slice(0, 33)}…` : pt;
      ctx.fillText(clipped, 108, y + cardH / 2 + 1);
      ctx.restore();
    });
    return;
  }

  if (preset === 'node-network') {
    const hAlpha = easeOutCubic(Math.min(1, progress / 0.22));
    ctx.save();
    ctx.globalAlpha = hAlpha;
    ctx.fillStyle = accent.primary;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SYSTEM ARCHITECTURE', centerX, 124);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
    wrapCanvasText(ctx, headline, width - 72, 2).forEach((ln, i) => {
      ctx.fillText(ln, centerX, 158 + i * 32);
    });
    ctx.restore();

    const cx = centerX;
    const cy = 418;
    const orbitR = 148;
    const nodeLabels = points.slice(0, 4);
    const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

    // Pulsing outer orbit ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, orbitR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    nodeLabels.forEach((label, idx) => {
      const ang = angles[idx % angles.length] + Math.sin(progress * Math.PI * 2) * 0.08;
      const nx = cx + Math.cos(ang) * orbitR;
      const ny = cy + Math.sin(ang) * orbitR;
      const appear = easeOutCubic(Math.max(0, Math.min(1, (progress - idx * 0.1) / 0.28)));

      // Connecting spoke
      ctx.save();
      ctx.strokeStyle = accent.primary;
      ctx.globalAlpha = 0.55 * appear;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + (nx - cx) * appear, cy + (ny - cy) * appear);
      ctx.stroke();

      // Traveling signal dot
      const pulseT = (progress * 2.2 + idx * 0.25) % 1;
      const dotX = cx + (nx - cx) * pulseT;
      const dotY = cy + (ny - cy) * pulseT;
      ctx.globalAlpha = 0.95 * appear;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = accent.secondary;
      ctx.fill();
      ctx.restore();

      // Satellite node card
      ctx.save();
      ctx.globalAlpha = appear;
      const nw = 136;
      const nh = 54;
      drawRoundedRect(ctx, nx - nw / 2, ny - nh / 2, nw, nh, 14);
      ctx.fillStyle = '#121521';
      ctx.fill();
      ctx.strokeStyle = accent.primary;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f4f4f5';
      ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const clipped = label.length > 16 ? `${label.slice(0, 15)}…` : label;
      ctx.fillText(clipped, nx, ny);
      ctx.restore();
    });

    // Center hub
    const hubPulse = 1 + Math.sin(progress * Math.PI * 6) * 0.04;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(hubPulse, hubPulse);
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fillStyle = accent.soft;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fillStyle = accent.primary;
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const coreText = (metricRaw || 'CORE').slice(0, 8).toUpperCase();
    ctx.fillText(coreText, 0, 0);
    ctx.restore();
    return;
  }

  if (preset === 'audio-pulse') {
    const hAlpha = easeOutCubic(Math.min(1, progress / 0.25));
    ctx.save();
    ctx.globalAlpha = hAlpha;
    ctx.fillStyle = accent.primary;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(metricRaw || 'NOW PLAYING', centerX, 165);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
    wrapCanvasText(ctx, headline, width - 76, 2).forEach((ln, i) => {
      ctx.fillText(ln, centerX, 210 + i * 42);
    });
    ctx.restore();

    // Expanding concentric pulse rings
    const ringY = 445;
    for (let r = 0; r < 3; r++) {
      const rp = (progress * 1.4 + r * 0.33) % 1;
      const rad = 55 + rp * 165;
      ctx.save();
      ctx.globalAlpha = (1 - rp) * 0.36;
      ctx.strokeStyle = r % 2 === 0 ? accent.primary : accent.secondary;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(centerX, ringY, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Symmetrical live waveform bars
    const barCount = 26;
    const barW = 8;
    const gap = 8;
    const totalW = barCount * barW + (barCount - 1) * gap;
    const startX = centerX - totalW / 2;
    for (let i = 0; i < barCount; i++) {
      const dist = Math.abs(i - (barCount - 1) / 2) / (barCount / 2);
      const envelope = 1 - dist * 0.65;
      const osc = Math.abs(Math.sin(progress * Math.PI * 10 + i * 0.55));
      const bh = 22 + osc * 160 * envelope;
      const bx = startX + i * (barW + gap);
      drawRoundedRect(ctx, bx, ringY - bh / 2, barW, bh, 5);
      const bGrad = ctx.createLinearGradient(0, ringY - bh / 2, 0, ringY + bh / 2);
      bGrad.addColorStop(0, accent.primary);
      bGrad.addColorStop(1, accent.secondary);
      ctx.fillStyle = bGrad;
      ctx.fill();
    }
    return;
  }

  // Default: 'kinetic-title' — bold editorial kinetic typography with animated accent bar & pill
  const badgeIn = easeOutCubic(Math.min(1, progress / 0.2));
  const titleIn = easeOutBack(Math.min(1, Math.max(0, (progress - 0.08) / 0.32)));
  const barIn = easeOutCubic(Math.min(1, Math.max(0, (progress - 0.2) / 0.3)));

  // Animated floating decorative rings behind headline
  ctx.save();
  ctx.strokeStyle = accent.soft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, 390, 175 + Math.sin(progress * Math.PI * 2) * 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.arc(centerX, 390, 225 - Math.sin(progress * Math.PI * 2) * 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Eyebrow badge
  ctx.save();
  ctx.globalAlpha = badgeIn;
  const badgeLabel = (metricRaw || 'KEY POINT').slice(0, 18).toUpperCase();
  ctx.font = '700 13px "JetBrains Mono", monospace';
  const bw = Math.min(width - 100, ctx.measureText(badgeLabel).width + 36);
  drawRoundedRect(ctx, centerX - bw / 2, 232 - (1 - badgeIn) * 18, bw, 34, 17);
  ctx.fillStyle = accent.soft;
  ctx.fill();
  ctx.strokeStyle = accent.primary;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = accent.primary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, centerX, 249 - (1 - badgeIn) * 18);
  ctx.restore();

  // Hero kinetic headline
  ctx.save();
  ctx.translate(centerX, 390);
  const scale = 0.88 + titleIn * 0.12 + progress * 0.04;
  ctx.scale(scale, scale);
  ctx.font = '800 50px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapCanvasText(ctx, headline, width - 84, 3);
  const lh = 60;
  const startY = -((lines.length - 1) * lh) / 2;
  lines.forEach((ln, idx) => {
    const lineT = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.06 - idx * 0.08) / 0.25)));
    ctx.globalAlpha = lineT;
    ctx.fillStyle = idx === lines.length - 1 ? accent.primary : '#ffffff';
    ctx.fillText(ln, 0, startY + idx * lh + (1 - lineT) * 26);
  });
  ctx.restore();

  // Animated underline bar
  const lineW = 190 * barIn;
  ctx.save();
  drawRoundedRect(ctx, centerX - lineW / 2, 515, lineW, 6, 3);
  const lGrad = ctx.createLinearGradient(centerX - 100, 0, centerX + 100, 0);
  lGrad.addColorStop(0, accent.primary);
  lGrad.addColorStop(1, accent.secondary);
  ctx.fillStyle = lGrad;
  ctx.fill();
  ctx.restore();

  // Optional crisp sub-points row below bar
  if (beat.motionPoints && beat.motionPoints.length > 0) {
    const sub = beat.motionPoints[0].slice(0, 44);
    const subAlpha = easeOutCubic(Math.max(0, Math.min(1, (progress - 0.32) / 0.28)));
    ctx.save();
    ctx.globalAlpha = subAlpha;
    ctx.fillStyle = '#d4d4d8';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sub, centerX, 558 + (1 - subAlpha) * 14);
    ctx.restore();
  }
}

function drawBeatBackground(
  ctx: CanvasRenderingContext2D,
  lWidth: number,
  lHeight: number,
  beat: Beat,
  progress: number,
  imageCache: Map<string, HTMLImageElement>,
): void {
  if (beat.visualType === 'code') {
    drawCodeCardVisual(ctx, lWidth, lHeight, beat.codeSnippet);
    return;
  }
  if (beat.visualType === 'motion') {
    drawMotionGraphicsVisual(ctx, lWidth, lHeight, beat, progress);
    return;
  }
  const cachedImg = beat.imageUrl ? imageCache.get(beat.imageUrl) : undefined;
  if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
    const zoom = 1 + progress * 0.08;
    const imgAspect = cachedImg.naturalWidth / cachedImg.naturalHeight;
    const canvasAspect = lWidth / lHeight;

    let drawW = lWidth;
    let drawH = lHeight;
    if (imgAspect > canvasAspect) {
      drawH = lHeight * zoom;
      drawW = drawH * imgAspect;
    } else {
      drawW = lWidth * zoom;
      drawH = drawW / imgAspect;
    }
    const dx = (lWidth - drawW) / 2;
    const dy = (lHeight - drawH) / 2;
    ctx.drawImage(cachedImg, dx, dy, drawW, drawH);

    const vignette = ctx.createLinearGradient(0, lHeight * 0.45, 0, lHeight);
    vignette.addColorStop(0, 'rgba(9, 9, 11, 0)');
    vignette.addColorStop(0.55, 'rgba(9, 9, 11, 0.55)');
    vignette.addColorStop(1, 'rgba(9, 9, 11, 0.92)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, lWidth, lHeight);
  } else {
    drawProceduralFallbackVisual(ctx, lWidth, lHeight, progress);
  }
}

export function renderFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
  totalProgress: number,
  captionStyle: CaptionStyle,
  imageCache: Map<string, HTMLImageElement>,
  prevBeat?: Beat | null,
  localElapsedSec?: number,
  watermarkText: string = 'mukty_codes',
  captionProgressOverride?: number,
): void {
  const scaleX = width / LOGICAL_WIDTH;
  const scaleY = height / LOGICAL_HEIGHT;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scaleX, scaleY);

  const lWidth = LOGICAL_WIDTH;
  const lHeight = LOGICAL_HEIGHT;

  const transition = beat.transition ?? 'crossfade';
  const elapsedInBeat = typeof localElapsedSec === 'number' ? localElapsedSec : progress * beat.duration;
  const inTransition =
    Boolean(prevBeat) &&
    transition !== 'cut' &&
    elapsedInBeat >= 0 &&
    elapsedInBeat < TRANSITION_DURATION_SEC;

  if (inTransition && prevBeat) {
    const rawT = Math.max(0, Math.min(1, elapsedInBeat / TRANSITION_DURATION_SEC));
    const t = easeOutCubic(rawT);
    const prevCanvas = getLayerCanvas('prev', lWidth, lHeight);
    const currCanvas = getLayerCanvas('curr', lWidth, lHeight);
    const prevCtx = prevCanvas?.getContext('2d');
    const currCtx = currCanvas?.getContext('2d');

    if (prevCanvas && currCanvas && prevCtx && currCtx) {
      prevCtx.clearRect(0, 0, lWidth, lHeight);
      currCtx.clearRect(0, 0, lWidth, lHeight);
      drawBeatBackground(prevCtx, lWidth, lHeight, prevBeat, 1, imageCache);
      drawBeatBackground(currCtx, lWidth, lHeight, beat, progress, imageCache);

      if (transition === 'crossfade') {
        ctx.drawImage(prevCanvas, 0, 0);
        ctx.save();
        ctx.globalAlpha = t;
        ctx.drawImage(currCanvas, 0, 0);
        ctx.restore();
      } else if (transition === 'zoom') {
        const outScale = 1 + t * 0.14;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.translate(lWidth / 2, lHeight / 2);
        ctx.scale(outScale, outScale);
        ctx.drawImage(prevCanvas, -lWidth / 2, -lHeight / 2);
        ctx.restore();

        const inScale = 1.16 - t * 0.16;
        ctx.save();
        ctx.globalAlpha = t;
        ctx.translate(lWidth / 2, lHeight / 2);
        ctx.scale(inScale, inScale);
        ctx.drawImage(currCanvas, -lWidth / 2, -lHeight / 2);
        ctx.restore();
      } else if (transition === 'slide-left') {
        const offset = t * lWidth;
        ctx.drawImage(prevCanvas, -offset, 0);
        ctx.drawImage(currCanvas, lWidth - offset, 0);
      } else if (transition === 'slide-up') {
        const offset = t * lHeight;
        ctx.drawImage(prevCanvas, 0, -offset);
        ctx.drawImage(currCanvas, 0, lHeight - offset);
      } else if (transition === 'flash') {
        ctx.drawImage(rawT < 0.45 ? prevCanvas : currCanvas, 0, 0);
        const flashAlpha = Math.sin(rawT * Math.PI) * 0.85;
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, lWidth, lHeight);
        ctx.restore();
      } else if (transition === 'glitch') {
        ctx.drawImage(rawT < 0.5 ? prevCanvas : currCanvas, 0, 0);
        const intensity = Math.sin(rawT * Math.PI);
        const slices = 6;
        for (let s = 0; s < slices; s++) {
          const sy = Math.floor((lHeight / slices) * s);
          const sh = Math.ceil(lHeight / slices);
          const shift = Math.sin(rawT * 34 + s * 2.1) * 28 * intensity;
          const src = s % 2 === 0 ? currCanvas : prevCanvas;
          ctx.drawImage(src, 0, sy, lWidth, sh, shift, sy, lWidth, sh);
        }
        ctx.save();
        ctx.fillStyle = `rgba(99, 102, 241, ${(intensity * 0.22).toFixed(3)})`;
        ctx.fillRect(0, 0, lWidth, lHeight);
        ctx.restore();
      }
    } else {
      drawBeatBackground(ctx, lWidth, lHeight, beat, progress, imageCache);
    }
  } else {
    drawBeatBackground(ctx, lWidth, lHeight, beat, progress, imageCache);
  }

  // Cold-open dual-tone hook overlay on AI/code scenes marked isColdOpen
  if (beat.isColdOpen && beat.visualType !== 'motion') {
    drawColdOpenOverlay(ctx, lWidth, beat, progress);
  }

  // Top progress bar (6px, Studio Cerulean #3b82f6)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, 0, lWidth, 6);
  ctx.fillStyle = beat.lookVariant === 'editorial' && beat.isColdOpen ? '#ef4444' : '#3b82f6';
  ctx.fillRect(0, 0, Math.max(0, Math.min(1, totalProgress)) * lWidth, 6);

  // Customizable creator watermark pill (hidden when cleared)
  const cleanWatermark = watermarkText.trim();
  if (cleanWatermark) {
    ctx.save();
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const pillW = Math.ceil(ctx.measureText(cleanWatermark).width) + 28;
    drawRoundedRect(ctx, 20, 22, pillW, 30, 15);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanWatermark, 20 + pillW / 2, 37);
    ctx.restore();
  }

  // Fast 2–3 word kinetic captions ('pop') or clean full-line pill ('box')
  if (captionStyle !== 'none') {
    const captionProgress =
      typeof captionProgressOverride === 'number' && Number.isFinite(captionProgressOverride)
        ? Math.max(0, Math.min(1, captionProgressOverride))
        : progress;
    const info = getCaptionChunkInfo(beat.narration, captionProgress, captionStyle === 'pop' ? 3 : 4);
    if (info && info.words.length > 0) {
      ctx.save();
      const baseY = lHeight - 208;

      if (captionStyle === 'box') {
        const text = info.words.join(' ');
        ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = drawWrappedTextLines(ctx, text, lWidth - 72);
        const lineHeight = 40;
        const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const boxW = Math.min(lWidth - 44, maxLineW + 36);
        const boxH = lines.length * lineHeight + 20;
        const boxX = (lWidth - boxW) / 2;
        const boxY = baseY - boxH / 2;

        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
        ctx.fillStyle = 'rgba(10, 14, 20, 0.84)';
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        lines.forEach((line, i) => {
          const ly = boxY + 10 + lineHeight * i + lineHeight / 2;
          ctx.fillText(line, lWidth / 2, ly);
        });
      } else {
        // Upgraded fast 2–3 word kinetic captions with subtle dark pill & active-word pop
        const popT = easeOutBack(Math.min(1, info.chunkProgress * 3.8));
        const entryScale = 0.90 + popT * 0.10;
        ctx.translate(lWidth / 2, baseY);
        ctx.scale(entryScale, entryScale);

        const activeColor = beat.lookVariant === 'editorial' ? '#fb7185' : '#60a5fa';
        const fontSize = info.words.join(' ').length > 16 ? 28 : 34;
        ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';

        const spaceW = ctx.measureText(' ').width + 2;
        const wordWidths = info.words.map((w) => ctx.measureText(w).width);
        const totalW = wordWidths.reduce((s, w) => s + w, 0) + spaceW * (info.words.length - 1);

        // Translucent dark backing pill for crisp caption readability
        const pillW = Math.min(lWidth - 40, totalW + 38);
        const pillH = fontSize + 24;
        drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 12);
        ctx.fillStyle = 'rgba(10, 14, 20, 0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 1;
        ctx.stroke();

        let xCursor = -totalW / 2;
        info.words.forEach((word, idx) => {
          const isActive = idx === info.activeWordIdx;
          const ww = wordWidths[idx];
          ctx.save();
          ctx.translate(xCursor + ww / 2, 0);
          if (isActive) ctx.scale(1.06, 1.06);
          ctx.fillStyle = isActive ? activeColor : '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText(word, 0, 1);
          ctx.restore();
          xCursor += ww + spaceW;
        });
      }
      ctx.restore();
    }
  }

  ctx.restore();
}
