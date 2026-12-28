import type { Beat, CaptionStyle } from '../types/studio';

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

function getCaptionChunk(narration: string, progress: number): string {
  const words = narration.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 4) {
    chunks.push(words.slice(i, i + 4).join(' '));
  }
  if (chunks.length === 1) return chunks[0];

  // Weight each chunk by spoken length + punctuation pause so captions track real speech closely
  const weights = chunks.map((chunk) => {
    const cleanLen = chunk.replace(/\s+/g, '').length;
    const pause = (chunk.match(/[.!?]/g)?.length ?? 0) * 6 + (chunk.match(/[,;:—–-]/g)?.length ?? 0) * 3;
    return Math.max(4, cleanLen + pause);
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const target = Math.max(0, Math.min(0.9999, progress)) * totalWeight;
  let acc = 0;
  for (let i = 0; i < chunks.length; i++) {
    acc += weights[i];
    if (target <= acc) return chunks[i];
  }
  return chunks[chunks.length - 1];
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

  // Top progress bar (6px, #6366f1)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, 0, lWidth, 6);
  ctx.fillStyle = '#6366f1';
  ctx.fillRect(0, 0, Math.max(0, Math.min(1, totalProgress)) * lWidth, 6);

  // mukty_codes watermark pill
  const watermarkText = 'mukty_codes';
  ctx.save();
  ctx.font = '600 13px "JetBrains Mono", monospace';
  const pillW = Math.ceil(ctx.measureText(watermarkText).width) + 28;
  drawRoundedRect(ctx, 20, 22, pillW, 30, 15);
  ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#e4e4e7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(watermarkText, 20 + pillW / 2, 37);
  ctx.restore();

  // Dynamic 4-word chunked captions at y = lHeight - 210
  if (captionStyle !== 'none') {
    const chunk = getCaptionChunk(beat.narration, progress);
    if (chunk) {
      ctx.save();
      ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = drawWrappedTextLines(ctx, chunk, lWidth - 72);
      const baseY = lHeight - 210;

      if (captionStyle === 'box') {
        const lineHeight = 42;
        const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const boxW = Math.min(lWidth - 44, maxLineW + 38);
        const boxH = lines.length * lineHeight + 22;
        const boxX = (lWidth - boxW) / 2;
        const boxY = baseY - boxH / 2;

        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        lines.forEach((line, i) => {
          const ly = boxY + 11 + lineHeight * i + lineHeight / 2;
          ctx.fillText(line, lWidth / 2, ly);
        });
      } else {
        const lineHeight = 40;
        const startY = baseY - ((lines.length - 1) * lineHeight) / 2;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#000000';
        ctx.fillStyle = '#10b981';

        lines.forEach((line, i) => {
          const ly = startY + i * lineHeight;
          ctx.strokeText(line, lWidth / 2, ly);
          ctx.fillText(line, lWidth / 2, ly);
        });
      }
      ctx.restore();
    }
  }

  ctx.restore();
}
