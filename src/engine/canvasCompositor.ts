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

function drawMotionGraphicsVisual(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beat: Beat,
  progress: number,
): void {
  const accent = MOTION_ACCENT_HEX[beat.motionAccent ?? 'indigo'] ?? MOTION_ACCENT_HEX.indigo;
  const preset = beat.motionPreset ?? 'kinetic-title';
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

  // Top progress bar (6px, Studio Cerulean #3b82f6)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, 0, lWidth, 6);
  ctx.fillStyle = '#3b82f6';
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
