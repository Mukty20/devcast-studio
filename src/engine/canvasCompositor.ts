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

function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0.1;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function drawPaletteCardVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const rawColors = beat.palette?.colors?.filter((c) => /^#[0-9a-fA-F]{6}$/.test(c)) ?? [];
  const colors = rawColors.length >= 3 ? rawColors : ['#0f172a', '#1e293b', '#6366f1', '#10b981'];
  const c0 = colors[0];
  const c1 = colors[1] ?? c0;
  const c2 = colors[2] ?? '#6366f1';
  const c3 = colors[3] ?? c2;

  const isLight = getRelativeLuminance(c0) > 0.52;
  const fgPrimary = isLight ? '#0f172a' : '#f8fafc';
  const fgSecondary = isLight ? 'rgba(15, 23, 42, 0.72)' : 'rgba(248, 250, 252, 0.72)';
  const cardFill = isLight ? 'rgba(255, 255, 255, 0.62)' : 'rgba(9, 9, 11, 0.42)';
  const cardBorder = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.16)';

  // Atmospheric gradient backdrop using the scene palette
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, c0);
  bg.addColorStop(0.55, c1);
  bg.addColorStop(1, c0);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Slowly drifting ambient orbs for life
  const driftX = Math.sin(progress * Math.PI * 2) * 28;
  const driftY = Math.cos(progress * Math.PI * 2) * 18;

  const orb1 = ctx.createRadialGradient(
    width * 0.28 + driftX,
    height * 0.3 + driftY,
    20,
    width * 0.28 + driftX,
    height * 0.3 + driftY,
    260,
  );
  orb1.addColorStop(0, `${c2}aa`);
  orb1.addColorStop(1, `${c2}00`);
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(
    width * 0.75 - driftX,
    height * 0.58 - driftY,
    20,
    width * 0.75 - driftX,
    height * 0.58 - driftY,
    260,
  );
  orb2.addColorStop(0, `${c3}99`);
  orb2.addColorStop(1, `${c3}00`);
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural frame grid
  drawSubtleGrid(ctx, width, height, isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.05)');

  // Editorial Palette Card
  const cardX = 36;
  const cardY = 148;
  const cardW = width - 72;
  const cardH = 472;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = cardFill;
  ctx.fill();
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Mood label
  const moodLabel = (beat.palette?.moodName || 'SCENE PALETTE').toUpperCase();
  ctx.fillStyle = fgSecondary;
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(moodLabel, cardX + 28, cardY + 28);

  // Swatch bar strip
  const displaySwatches = colors.slice(0, 4);
  const swatchGap = 12;
  const swatchW = (cardW - 56 - swatchGap * (displaySwatches.length - 1)) / displaySwatches.length;
  const swatchY = cardY + 66;
  const swatchH = 92;

  displaySwatches.forEach((hex, idx) => {
    const sx = cardX + 28 + idx * (swatchW + swatchGap);
    drawRoundedRect(ctx, sx, swatchY, swatchW, swatchH, 14);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = fgSecondary;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(hex.toUpperCase(), sx + swatchW / 2, swatchY + swatchH + 8);
  });

  // Accent divider
  ctx.fillStyle = c2;
  ctx.fillRect(cardX + 28, cardY + 210, 56, 4);

  // Focal editorial headline
  const headline = (beat.palette?.headline || beat.narration || 'Key Insight').trim();
  ctx.fillStyle = fgPrimary;
  ctx.font = '800 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const headlineLines = wrapLines(ctx, headline, cardW - 56, 4);
  headlineLines.forEach((line, idx) => {
    ctx.fillText(line, cardX + 28, cardY + 236 + idx * 44);
  });

  ctx.restore();

  // Soft bottom readability vignette for subtitles
  const bottomGrad = ctx.createLinearGradient(0, height * 0.62, 0, height);
  bottomGrad.addColorStop(0, 'rgba(9, 9, 11, 0)');
  bottomGrad.addColorStop(1, isLight ? 'rgba(9, 9, 11, 0.42)' : 'rgba(9, 9, 11, 0.72)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, height * 0.62, width, height * 0.38);
}

function getCaptionChunk(narration: string, progress: number): string {
  const words = narration.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const chunkCount = Math.max(1, Math.ceil(words.length / 4));
  const chunkIndex = Math.min(chunkCount - 1, Math.floor(progress * chunkCount));
  const start = chunkIndex * 4;
  return words.slice(start, start + 4).join(' ');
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

export function renderFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
  totalProgress: number,
  captionStyle: CaptionStyle,
  imageCache: Map<string, HTMLImageElement>,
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

  if (beat.visualType === 'code') {
    drawCodeCardVisual(ctx, lWidth, lHeight, beat.codeSnippet);
  } else if (beat.visualType === 'palette') {
    drawPaletteCardVisual(ctx, lWidth, lHeight, beat, progress);
  } else {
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
