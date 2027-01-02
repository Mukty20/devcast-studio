import type {
  MotionCardLayer,
  MotionConnectorLayer,
  MotionCounterLayer,
  MotionEasingName,
  MotionMeterLayer,
  MotionParticlesLayer,
  MotionSceneLayer,
  MotionScenePalette,
  MotionSceneSpec,
  MotionShapeLayer,
  MotionTextLayer,
} from '../types/studio';

const DEFAULT_PALETTE: MotionScenePalette = {
  bg: '#090d16',
  bgEnd: '#101829',
  surface: '#141d2e',
  text: '#f8fafc',
  muted: '#94a3b8',
  accent: '#3b82f6',
  accentAlt: '#38bdf8',
};

const VALID_BG_STYLES = new Set<MotionSceneSpec['backgroundStyle']>([
  'solid',
  'gradient',
  'radial',
  'grid',
  'stripes',
  'spotlight',
]);

const VALID_EASINGS = new Set<MotionEasingName>([
  'linear',
  'easeOut',
  'easeInOut',
  'spring',
  'snappy',
]);

const VALID_SHAPES = new Set<MotionShapeLayer['shape']>([
  'rect',
  'rounded-rect',
  'circle',
  'ring',
  'arc',
  'line',
  'diamond',
]);

const VALID_SHAPE_ANIMS = new Set<NonNullable<MotionShapeLayer['animate']>>([
  'scale-in',
  'draw',
  'pulse',
  'orbit',
  'sweep',
]);

const VALID_TEXT_REVEALS = new Set<NonNullable<MotionTextLayer['reveal']>>([
  'pop',
  'fade',
  'slide-up',
  'slide-left',
  'typewriter',
  'word-stagger',
  'highlight-sweep',
]);

const VALID_PARTICLE_STYLES = new Set<MotionParticlesLayer['style']>([
  'motes',
  'rings',
  'bars',
  'grid-dots',
]);

const VALID_CARD_ENTER = new Set<NonNullable<MotionCardLayer['enterFrom']>>([
  'bottom',
  'left',
  'right',
  'scale',
]);

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function asNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

function asStr(v: unknown, fallback = '', maxLen = 180): string {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, maxLen);
}

function isSafeColor(c: unknown): c is string {
  if (typeof c !== 'string') return false;
  const trimmed = c.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return true;
  if (/^rgba?\(\s*[\d.,\s%]+\)$/i.test(trimmed)) return true;
  return false;
}

function safeColor(v: unknown, fallback: string): string {
  return isSafeColor(v) ? v.trim() : fallback;
}

function hexToRgba(color: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  if (color.startsWith('rgba(') || color.startsWith('rgb(')) {
    const nums = color.match(/[\d.]+/g);
    if (nums && nums.length >= 3) {
      return `rgba(${nums[0]}, ${nums[1]}, ${nums[2]}, ${a})`;
    }
  }
  const clean = color.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return `rgba(59, 130, 246, ${a})`;
}

export function applyEasing(t: number, easing: MotionEasingName = 'easeOut'): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return x;
    case 'easeInOut':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'spring': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -9 * x) * Math.sin((x * 8 - 0.75) * c4) + 1;
    }
    case 'snappy': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    case 'easeOut':
    default:
      return 1 - Math.pow(1 - x, 3);
  }
}

function sanitizeLayer(raw: unknown, palette: MotionScenePalette): MotionSceneLayer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const kind = obj.kind;
  const start = asNum(obj.start, 0, 0, 0.92);
  const end = asNum(obj.end, 1, Math.min(1, start + 0.08), 1);
  const easing =
    typeof obj.easing === 'string' && VALID_EASINGS.has(obj.easing as MotionEasingName)
      ? (obj.easing as MotionEasingName)
      : 'easeOut';
  const base = {
    id: asStr(obj.id, undefined, 40) || undefined,
    start,
    end,
    easing,
    opacity: asNum(obj.opacity, 1, 0.05, 1),
    rotation: asNum(obj.rotation, 0, -180, 180),
  };

  if (kind === 'text') {
    const text = asStr(obj.text, '', 140);
    if (!text) return null;
    const align = obj.align === 'left' || obj.align === 'right' ? obj.align : 'center';
    const font = obj.font === 'mono' ? 'mono' : 'sans';
    const reveal =
      typeof obj.reveal === 'string' &&
      VALID_TEXT_REVEALS.has(obj.reveal as NonNullable<MotionTextLayer['reveal']>)
        ? (obj.reveal as NonNullable<MotionTextLayer['reveal']>)
        : 'word-stagger';
    return {
      ...base,
      kind: 'text',
      text,
      x: asNum(obj.x, 0.5, 0.04, 0.96),
      y: asNum(obj.y, 0.48, 0.05, 0.95),
      w: asNum(obj.w, 0.88, 0.2, 0.96),
      size: asNum(obj.size, 34, 12, 84),
      weight: Math.round(asNum(obj.weight, 700, 400, 900) / 100) * 100,
      align,
      color: safeColor(obj.color, palette.text),
      font,
      reveal,
      accentBg: isSafeColor(obj.accentBg) ? obj.accentBg.trim() : undefined,
      maxLines: Math.round(asNum(obj.maxLines, 4, 1, 6)),
    };
  }

  if (kind === 'shape') {
    const shape =
      typeof obj.shape === 'string' && VALID_SHAPES.has(obj.shape as MotionShapeLayer['shape'])
        ? (obj.shape as MotionShapeLayer['shape'])
        : 'rounded-rect';
    const animate =
      typeof obj.animate === 'string' &&
      VALID_SHAPE_ANIMS.has(obj.animate as NonNullable<MotionShapeLayer['animate']>)
        ? (obj.animate as NonNullable<MotionShapeLayer['animate']>)
        : 'scale-in';
    return {
      ...base,
      kind: 'shape',
      shape,
      x: asNum(obj.x, 0.5, 0, 1),
      y: asNum(obj.y, 0.5, 0, 1),
      w: asNum(obj.w, 0.22, 0.02, 1),
      h: asNum(obj.h, 0.14, 0.01, 1),
      radius: asNum(obj.radius, 14, 0, 200),
      fill: obj.fill === 'none' ? undefined : safeColor(obj.fill, 'transparent'),
      stroke: obj.stroke === 'none' ? undefined : safeColor(obj.stroke, palette.accent),
      strokeWidth: asNum(obj.strokeWidth, 2, 0.5, 16),
      animate,
    };
  }

  if (kind === 'connector') {
    return {
      ...base,
      kind: 'connector',
      x1: asNum(obj.x1, 0.2, 0, 1),
      y1: asNum(obj.y1, 0.5, 0, 1),
      x2: asNum(obj.x2, 0.8, 0, 1),
      y2: asNum(obj.y2, 0.5, 0, 1),
      cx: obj.cx !== undefined ? asNum(obj.cx, 0.5, 0, 1) : undefined,
      cy: obj.cy !== undefined ? asNum(obj.cy, 0.35, 0, 1) : undefined,
      color: safeColor(obj.color, palette.accent),
      strokeWidth: asNum(obj.strokeWidth, 2.5, 1, 10),
      arrow: obj.arrow !== false,
      dashed: Boolean(obj.dashed),
      pulse: Boolean(obj.pulse),
    };
  }

  if (kind === 'counter') {
    const to = asNum(obj.to, 100, -1_000_000, 1_000_000);
    const from = asNum(obj.from, 0, -1_000_000, 1_000_000);
    return {
      ...base,
      kind: 'counter',
      from,
      to,
      prefix: asStr(obj.prefix, '', 12),
      suffix: asStr(obj.suffix, '', 16),
      label: asStr(obj.label, '', 56),
      decimals: Math.round(asNum(obj.decimals, 0, 0, 2)),
      x: asNum(obj.x, 0.5, 0.08, 0.92),
      y: asNum(obj.y, 0.48, 0.08, 0.92),
      size: asNum(obj.size, 64, 24, 96),
      color: safeColor(obj.color, palette.accent),
    };
  }

  if (kind === 'meter') {
    return {
      ...base,
      kind: 'meter',
      x: asNum(obj.x, 0.5, 0.08, 0.92),
      y: asNum(obj.y, 0.5, 0.08, 0.92),
      w: asNum(obj.w, 0.78, 0.16, 0.94),
      h: asNum(obj.h, 0.032, 0.012, 0.12),
      value: asNum(obj.value, 0.75, 0.02, 1),
      label: asStr(obj.label, '', 48),
      valueLabel: asStr(obj.valueLabel, '', 24),
      color: safeColor(obj.color, palette.accent),
      trackColor: safeColor(obj.trackColor, hexToRgba(palette.muted, 0.22)),
      segments: obj.segments !== undefined ? Math.round(asNum(obj.segments, 0, 0, 20)) : 0,
    };
  }

  if (kind === 'card') {
    const enterFrom =
      typeof obj.enterFrom === 'string' &&
      VALID_CARD_ENTER.has(obj.enterFrom as NonNullable<MotionCardLayer['enterFrom']>)
        ? (obj.enterFrom as NonNullable<MotionCardLayer['enterFrom']>)
        : 'bottom';
    return {
      ...base,
      kind: 'card',
      x: asNum(obj.x, 0.5, 0.08, 0.92),
      y: asNum(obj.y, 0.5, 0.08, 0.92),
      w: asNum(obj.w, 0.8, 0.22, 0.94),
      h: asNum(obj.h, 0.24, 0.08, 0.72),
      title: asStr(obj.title, '', 64),
      body: asStr(obj.body, '', 140),
      eyebrow: asStr(obj.eyebrow, '', 36),
      accent: safeColor(obj.accent, palette.accent),
      fill: safeColor(obj.fill, palette.surface),
      stroke: safeColor(obj.stroke, hexToRgba(palette.muted, 0.28)),
      strikethrough: Boolean(obj.strikethrough),
      checkMark: Boolean(obj.checkMark),
      enterFrom,
    };
  }

  if (kind === 'particles') {
    const style =
      typeof obj.style === 'string' &&
      VALID_PARTICLE_STYLES.has(obj.style as MotionParticlesLayer['style'])
        ? (obj.style as MotionParticlesLayer['style'])
        : 'motes';
    return {
      ...base,
      kind: 'particles',
      style,
      count: Math.round(asNum(obj.count, 18, 4, 42)),
      color: safeColor(obj.color, palette.accent),
    };
  }

  return null;
}

export function sanitizeMotionScene(raw: unknown): MotionSceneSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawPalette = (obj.palette && typeof obj.palette === 'object'
    ? obj.palette
    : {}) as Record<string, unknown>;

  const palette: MotionScenePalette = {
    bg: safeColor(rawPalette.bg, DEFAULT_PALETTE.bg),
    bgEnd: isSafeColor(rawPalette.bgEnd) ? rawPalette.bgEnd.trim() : undefined,
    surface: safeColor(rawPalette.surface, DEFAULT_PALETTE.surface),
    text: safeColor(rawPalette.text, DEFAULT_PALETTE.text),
    muted: safeColor(rawPalette.muted, DEFAULT_PALETTE.muted),
    accent: safeColor(rawPalette.accent, DEFAULT_PALETTE.accent),
    accentAlt: safeColor(rawPalette.accentAlt, DEFAULT_PALETTE.accentAlt),
  };

  const backgroundStyle =
    typeof obj.backgroundStyle === 'string' &&
    VALID_BG_STYLES.has(obj.backgroundStyle as MotionSceneSpec['backgroundStyle'])
      ? (obj.backgroundStyle as MotionSceneSpec['backgroundStyle'])
      : 'gradient';

  const rawLayers = Array.isArray(obj.layers) ? obj.layers : [];
  const layers: MotionSceneLayer[] = [];
  for (const item of rawLayers.slice(0, 18)) {
    const clean = sanitizeLayer(item, palette);
    if (clean) layers.push(clean);
  }
  if (layers.length === 0) return null;

  const rawCam = (obj.camera && typeof obj.camera === 'object'
    ? obj.camera
    : {}) as Record<string, unknown>;

  return {
    concept: asStr(obj.concept, '', 110) || undefined,
    backgroundStyle,
    palette,
    camera: {
      zoomFrom: asNum(rawCam.zoomFrom, 1.0, 0.88, 1.18),
      zoomTo: asNum(rawCam.zoomTo, 1.04, 0.88, 1.18),
      panX: asNum(rawCam.panX, 0, -0.06, 0.06),
      panY: asNum(rawCam.panY, 0, -0.05, 0.05),
      shakeOnEnter: Boolean(rawCam.shakeOnEnter),
    },
    layers,
  };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(Math.max(0, r), w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines - 1) {
        current = words.slice(i).join(' ');
        break;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: MotionSceneSpec,
  progress: number,
): void {
  const { palette, backgroundStyle } = scene;
  const bgEnd = palette.bgEnd || palette.surface;

  if (backgroundStyle === 'solid') {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
  } else if (backgroundStyle === 'radial') {
    const grad = ctx.createRadialGradient(
      width * (0.5 + Math.sin(progress * Math.PI * 2) * 0.08),
      height * 0.36,
      width * 0.05,
      width * 0.5,
      height * 0.45,
      height * 0.72,
    );
    grad.addColorStop(0, hexToRgba(palette.accent, 0.24));
    grad.addColorStop(0.5, bgEnd);
    grad.addColorStop(1, palette.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(0.55, bgEnd);
    grad.addColorStop(1, palette.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  if (backgroundStyle === 'grid') {
    ctx.save();
    const step = 36;
    const shift = (progress * step) % step;
    ctx.strokeStyle = hexToRgba(palette.muted, 0.11);
    ctx.lineWidth = 1;
    for (let x = -step + shift; x < width + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = -step + shift; y < height + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  } else if (backgroundStyle === 'stripes') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(palette.accent, 0.075);
    ctx.lineWidth = 22;
    const drift = progress * 80;
    for (let i = -height; i < width + height; i += 88) {
      ctx.beginPath();
      ctx.moveTo(i + drift, 0);
      ctx.lineTo(i - height * 0.65 + drift, height);
      ctx.stroke();
    }
    ctx.restore();
  } else if (backgroundStyle === 'spotlight') {
    const sx = width * (0.5 + Math.cos(progress * Math.PI * 2) * 0.16);
    const sy = height * (0.34 + Math.sin(progress * Math.PI * 2) * 0.06);
    const glow = ctx.createRadialGradient(sx, sy, 12, sx, sy, width * 0.72);
    glow.addColorStop(0, hexToRgba(palette.accent, 0.28));
    glow.addColorStop(0.45, hexToRgba(palette.accentAlt, 0.09));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle ambient rim glow for depth across all styles
  const rim = ctx.createRadialGradient(width * 0.5, height * 0.88, 20, width * 0.5, height * 0.88, width * 0.9);
  rim.addColorStop(0, hexToRgba(palette.accentAlt, 0.1));
  rim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, width, height);
}

function drawParticlesLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layer: MotionParticlesLayer,
  t: number,
  globalProgress: number,
): void {
  const count = layer.count ?? 18;
  const color = layer.color ?? '#3b82f6';
  const alpha = (layer.opacity ?? 1) * Math.min(1, t * 2.4);
  ctx.save();
  if (layer.style === 'motes') {
    for (let i = 0; i < count; i += 1) {
      const seed = (i + 1) * 97.13;
      const baseX = ((Math.sin(seed) * 0.5 + 0.5) * 0.92 + 0.04) * width;
      const baseY = ((Math.cos(seed * 1.3) * 0.5 + 0.5) * 0.72 + 0.06) * height;
      const x = baseX + Math.sin(globalProgress * Math.PI * 2 + seed) * 14;
      const y = baseY - globalProgress * (16 + (i % 4) * 8);
      const r = 1.6 + (i % 4) * 1.25;
      ctx.fillStyle = hexToRgba(color, alpha * (0.16 + (i % 3) * 0.12));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (layer.style === 'rings') {
    const cx = width * 0.5;
    const cy = height * 0.36;
    const rings = Math.min(6, Math.max(2, Math.round(count / 4)));
    for (let i = 0; i < rings; i += 1) {
      const phase = (globalProgress * 0.8 + i / rings) % 1;
      const r = 28 + phase * width * 0.52;
      ctx.strokeStyle = hexToRgba(color, alpha * (1 - phase) * 0.28);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (layer.style === 'bars') {
    const bars = Math.min(28, Math.max(8, count));
    const barW = (width * 0.76) / bars;
    const startX = width * 0.12;
    const baseY = height * 0.64;
    for (let i = 0; i < bars; i += 1) {
      const wave = Math.abs(Math.sin(globalProgress * Math.PI * 3 + i * 0.55));
      const h = (12 + wave * 68) * t;
      ctx.fillStyle = hexToRgba(color, alpha * (0.16 + wave * 0.24));
      roundRectPath(ctx, startX + i * barW + 2, baseY - h, Math.max(3, barW - 4), h, 3);
      ctx.fill();
    }
  } else {
    const cols = 8;
    const rows = 10;
    const gapX = width / (cols + 1);
    const gapY = (height * 0.64) / (rows + 1);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const pulse = 0.5 + 0.5 * Math.sin(globalProgress * Math.PI * 2 + r * 0.5 + c * 0.7);
        ctx.fillStyle = hexToRgba(color, alpha * (0.06 + pulse * 0.2));
        ctx.beginPath();
        ctx.arc(gapX * (c + 1), 84 + gapY * (r + 1), 1.4 + pulse * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawShapeLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionShapeLayer,
  eased: number,
  globalProgress: number,
): void {
  const cx = stage.x + layer.x * stage.w;
  const cy = stage.y + layer.y * stage.h;
  const w = (layer.w ?? 0.2) * stage.w;
  const h = (layer.h ?? 0.14) * stage.h;
  const animate = layer.animate ?? 'scale-in';
  const alpha = (layer.opacity ?? 1) * clamp(eased * 1.35, 0, 1);

  ctx.save();
  let drawX = cx;
  let drawY = cy;
  let scale = 1;
  let drawFrac = 1;

  if (animate === 'scale-in') {
    scale = 0.2 + eased * 0.8;
  } else if (animate === 'draw') {
    drawFrac = eased;
  } else if (animate === 'pulse') {
    scale = 0.94 + Math.sin(globalProgress * Math.PI * 4) * 0.06;
  } else if (animate === 'orbit') {
    const ang = globalProgress * Math.PI * 2;
    drawX += Math.cos(ang) * 10;
    drawY += Math.sin(ang) * 8;
  } else if (animate === 'sweep') {
    drawX += (eased - 0.5) * 28;
  }

  ctx.translate(drawX, drawY);
  if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  const hasFill = Boolean(layer.fill && layer.fill !== 'transparent');
  const hasStroke = Boolean(layer.stroke && layer.stroke !== 'transparent');
  ctx.fillStyle = layer.fill ?? 'transparent';
  ctx.strokeStyle = layer.stroke ?? 'transparent';
  ctx.lineWidth = layer.strokeWidth ?? 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (layer.shape === 'circle' || layer.shape === 'ring') {
    const r = Math.min(w, h) * 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, r), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * drawFrac);
    if (layer.shape === 'circle' && hasFill) ctx.fill();
    if (hasStroke) ctx.stroke();
  } else if (layer.shape === 'arc') {
    const r = Math.min(w, h) * 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(6, r), -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 1.35 * drawFrac);
    if (hasStroke) ctx.stroke();
  } else if (layer.shape === 'line') {
    const half = w * 0.5 * drawFrac;
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.lineTo(half, 0);
    if (hasStroke) ctx.stroke();
  } else if (layer.shape === 'diamond') {
    const hw = w * 0.5;
    const hh = h * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    if (hasFill) ctx.fill();
    if (hasStroke) ctx.stroke();
  } else if (layer.shape === 'rect') {
    if (hasFill) ctx.fillRect(-w / 2, -h / 2, w * drawFrac, h);
    if (hasStroke) ctx.strokeRect(-w / 2, -h / 2, w * drawFrac, h);
  } else {
    roundRectPath(ctx, -w / 2, -h / 2, Math.max(6, w * drawFrac), h, layer.radius ?? 14);
    if (hasFill) ctx.fill();
    if (hasStroke) ctx.stroke();
  }

  ctx.restore();
}

function drawConnectorLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionConnectorLayer,
  eased: number,
  globalProgress: number,
): void {
  const x1 = stage.x + layer.x1 * stage.w;
  const y1 = stage.y + layer.y1 * stage.h;
  const x2 = stage.x + layer.x2 * stage.w;
  const y2 = stage.y + layer.y2 * stage.h;
  const hasCurve = layer.cx !== undefined && layer.cy !== undefined;
  const cx = hasCurve ? stage.x + (layer.cx ?? 0.5) * stage.w : (x1 + x2) * 0.5;
  const cy = hasCurve ? stage.y + (layer.cy ?? 0.5) * stage.h : (y1 + y2) * 0.5;
  const color = layer.color ?? '#3b82f6';
  const prog = clamp(eased, 0, 1);
  if (prog <= 0.01) return;

  const samplePoint = (u: number) => {
    const inv = 1 - u;
    return {
      x: inv * inv * x1 + 2 * inv * u * cx + u * u * x2,
      y: inv * inv * y1 + 2 * inv * u * cy + u * u * y2,
    };
  };

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = layer.strokeWidth ?? 2.5;
  ctx.lineCap = 'round';
  ctx.globalAlpha = layer.opacity ?? 1;
  if (layer.dashed) ctx.setLineDash([7, 6]);

  const steps = 28;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const p = samplePoint((i / steps) * prog);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  if (layer.arrow && prog > 0.15) {
    const tip = samplePoint(prog);
    const prev = samplePoint(Math.max(0, prog - 0.05));
    const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
    const len = 9;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - Math.cos(ang - 0.5) * len, tip.y - Math.sin(ang - 0.5) * len);
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - Math.cos(ang + 0.5) * len, tip.y - Math.sin(ang + 0.5) * len);
    ctx.stroke();
  }

  if (layer.pulse && prog > 0.5) {
    const u = (globalProgress * 1.4) % 1;
    const dot = samplePoint(u);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hexToRgba(color, 0.36);
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawCardLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionCardLayer,
  palette: MotionScenePalette,
  eased: number,
): void {
  const w = layer.w * stage.w;
  const h = layer.h * stage.h;
  const cx = stage.x + layer.x * stage.w;
  const cy = stage.y + layer.y * stage.h;

  let dx = 0;
  let dy = 0;
  let scale = 1;
  const inv = 1 - eased;
  if (layer.enterFrom === 'left') dx = -inv * 46;
  else if (layer.enterFrom === 'right') dx = inv * 46;
  else if (layer.enterFrom === 'scale') scale = 0.84 + eased * 0.16;
  else dy = inv * 36;

  ctx.save();
  ctx.translate(cx + dx, cy + dy);
  if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha = (layer.opacity ?? 1) * clamp(eased * 1.4, 0, 1);

  const x = -w / 2;
  const y = -h / 2;

  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = layer.fill ?? palette.surface;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = layer.stroke ?? hexToRgba(palette.muted, 0.25);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle top highlight hairline (clean, zero thick side bar)
  const accent = layer.accent ?? palette.accent;
  ctx.fillStyle = hexToRgba(accent, 0.72);
  roundRectPath(ctx, x + 16, y, Math.min(84, w * 0.26), 2.5, 2);
  ctx.fill();

  const padX = 20;
  let curY = y + 26;
  const innerW = Math.max(40, w - padX * 2 - (layer.checkMark ? 30 : 0));

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  if (layer.eyebrow) {
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = accent;
    ctx.fillText(layer.eyebrow.toUpperCase(), x + padX, curY, innerW);
    curY += 20;
  }

  if (layer.title) {
    ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = layer.strikethrough ? palette.muted : palette.text;
    const tLines = wrapTextLines(ctx, layer.title, innerW, 2);
    tLines.forEach((line, idx) => {
      const ly = curY + idx * 25;
      ctx.fillText(line, x + padX, ly, innerW);
      if (layer.strikethrough && eased > 0.35) {
        const lw = Math.min(innerW, ctx.measureText(line).width);
        const strikeFrac = clamp((eased - 0.35) / 0.45, 0, 1);
        ctx.strokeStyle = palette.accentAlt;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x + padX, ly + 12);
        ctx.lineTo(x + padX + lw * strikeFrac, ly + 12);
        ctx.stroke();
      }
    });
    curY += tLines.length * 25 + 6;
  }

  if (layer.body) {
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = palette.muted;
    const bLines = wrapTextLines(ctx, layer.body, innerW, 3);
    bLines.forEach((line, idx) => {
      ctx.fillText(line, x + padX, curY + idx * 19, innerW);
    });
  }

  if (layer.checkMark) {
    const bx = x + w - 30;
    const by = y + 28;
    ctx.fillStyle = hexToRgba(accent, 0.18);
    ctx.beginPath();
    ctx.arc(bx, by, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bx - 5.5, by + 0.5);
    ctx.lineTo(bx - 1.5, by + 4.5);
    ctx.lineTo(bx + 6, by - 4);
    ctx.stroke();
  }

  ctx.restore();
}

function drawMeterLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionMeterLayer,
  palette: MotionScenePalette,
  eased: number,
): void {
  const w = layer.w * stage.w;
  const h = Math.max(8, (layer.h ?? 0.03) * stage.h);
  const cx = stage.x + layer.x * stage.w;
  const cy = stage.y + layer.y * stage.h;
  const x = cx - w / 2;
  const y = cy - h / 2;
  const fillFrac = clamp(layer.value * eased, 0, 1);

  ctx.save();
  ctx.globalAlpha = (layer.opacity ?? 1) * clamp(eased * 2, 0, 1);

  if (layer.label || layer.valueLabel) {
    ctx.textBaseline = 'bottom';
    if (layer.label) {
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = palette.text;
      ctx.textAlign = 'left';
      ctx.fillText(layer.label, x, y - 7, w * 0.72);
    }
    if (layer.valueLabel) {
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillStyle = layer.color ?? palette.accent;
      ctx.textAlign = 'right';
      ctx.fillText(layer.valueLabel, x + w, y - 7, w * 0.35);
    }
  }

  const segments = layer.segments ?? 0;
  if (segments >= 2) {
    const gap = 5;
    const segW = (w - gap * (segments - 1)) / segments;
    const filledCount = fillFrac * segments;
    for (let i = 0; i < segments; i += 1) {
      roundRectPath(ctx, x + i * (segW + gap), y, segW, h, Math.min(5, h / 2));
      ctx.fillStyle =
        i < filledCount
          ? (layer.color ?? palette.accent)
          : (layer.trackColor ?? hexToRgba(palette.muted, 0.2));
      ctx.fill();
    }
  } else {
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = layer.trackColor ?? hexToRgba(palette.muted, 0.22);
    ctx.fill();
    if (fillFrac > 0.01) {
      roundRectPath(ctx, x, y, Math.max(h, w * fillFrac), h, h / 2);
      ctx.fillStyle = layer.color ?? palette.accent;
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawCounterLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionCounterLayer,
  palette: MotionScenePalette,
  eased: number,
): void {
  const cx = stage.x + layer.x * stage.w;
  const cy = stage.y + layer.y * stage.h;
  const val = layer.from + (layer.to - layer.from) * clamp(eased, 0, 1);
  const decimals = layer.decimals ?? 0;
  const numText =
    decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString('en-US');
  const full = `${layer.prefix ?? ''}${numText}${layer.suffix ?? ''}`;
  const size = layer.size ?? 62;

  ctx.save();
  ctx.translate(cx, cy);
  if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
  const scale = 0.86 + clamp(eased, 0, 1.08) * 0.14;
  ctx.scale(scale, scale);
  ctx.globalAlpha = (layer.opacity ?? 1) * clamp(eased * 1.8, 0, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(size)}px "JetBrains Mono", monospace`;
  ctx.fillStyle = layer.color ?? palette.accent;
  ctx.fillText(full, 0, 0, stage.w * 0.9);

  if (layer.label) {
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = palette.muted;
    ctx.fillText(layer.label, 0, size * 0.68, stage.w * 0.86);
  }

  ctx.restore();
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  stage: { x: number; y: number; w: number; h: number },
  layer: MotionTextLayer,
  palette: MotionScenePalette,
  eased: number,
): void {
  const cx = stage.x + layer.x * stage.w;
  const cy = stage.y + layer.y * stage.h;
  const maxW = (layer.w ?? 0.86) * stage.w;
  const size = layer.size ?? 32;
  const weight = layer.weight ?? 700;
  const family =
    layer.font === 'mono' ? '"JetBrains Mono", monospace' : '"Plus Jakarta Sans", sans-serif';
  const reveal = layer.reveal ?? 'word-stagger';
  const align = layer.align ?? 'center';
  const lineH = size * 1.18;

  ctx.save();
  ctx.font = `${weight} ${Math.round(size)}px ${family}`;

  let displayText = layer.text;
  if (reveal === 'typewriter') {
    const chars = Math.max(1, Math.round(layer.text.length * clamp(eased, 0, 1)));
    displayText = layer.text.slice(0, chars);
  }

  const lines = wrapTextLines(ctx, displayText, maxW, layer.maxLines ?? 4);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const totalH = lines.length * lineH;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let alpha = (layer.opacity ?? 1) * clamp(eased * 1.8, 0, 1);

  if (reveal === 'pop') {
    scale = 0.72 + eased * 0.28;
  } else if (reveal === 'slide-up') {
    offsetY = (1 - eased) * 28;
  } else if (reveal === 'slide-left') {
    offsetX = (1 - eased) * 34;
  } else if (reveal === 'fade') {
    alpha = (layer.opacity ?? 1) * clamp(eased, 0, 1);
  }

  ctx.translate(cx + offsetX, cy + offsetY);
  if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  const anchorX = align === 'left' ? -maxW / 2 : align === 'right' ? maxW / 2 : 0;

  if (layer.accentBg) {
    let maxLineW = 0;
    for (const line of lines) {
      maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
    }
    const padX = 14;
    const padY = 8;
    const bgW = Math.min(maxW + padX * 2, maxLineW + padX * 2);
    const bgX = align === 'left' ? anchorX - padX : align === 'right' ? anchorX - bgW + padX : -bgW / 2;
    const sweep = reveal === 'highlight-sweep' ? clamp(eased, 0, 1) : 1;
    roundRectPath(ctx, bgX, -totalH / 2 - padY, bgW * sweep, totalH + padY * 2, 10);
    ctx.fillStyle = layer.accentBg;
    ctx.fill();
  }

  ctx.fillStyle = layer.color ?? palette.text;

  if (reveal === 'word-stagger') {
    const allWords = layer.text.split(/\s+/).filter(Boolean);
    let globalWordIdx = 0;
    lines.forEach((line, lineIdx) => {
      const ly = -totalH / 2 + lineH * (lineIdx + 0.5);
      const lineWords = line.split(/\s+/).filter(Boolean);
      const fullW = ctx.measureText(line).width;
      let cursorX =
        align === 'left' ? anchorX : align === 'right' ? anchorX - fullW : -fullW / 2;
      ctx.textAlign = 'left';
      for (let wi = 0; wi < lineWords.length; wi += 1) {
        const wText = lineWords[wi] + (wi < lineWords.length - 1 ? ' ' : '');
        const wStart = (globalWordIdx / Math.max(1, allWords.length)) * 0.55;
        const wProg = clamp((eased - wStart) / 0.45, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha * wProg;
        ctx.fillText(wText, cursorX, ly + (1 - wProg) * 14);
        ctx.restore();
        cursorX += ctx.measureText(wText).width;
        globalWordIdx += 1;
      }
    });
  } else {
    lines.forEach((line, lineIdx) => {
      const ly = -totalH / 2 + lineH * (lineIdx + 0.5);
      const textToDraw =
        reveal === 'typewriter' && lineIdx === lines.length - 1 && eased < 0.96
          ? `${line}|`
          : line;
      ctx.fillText(textToDraw, anchorX, ly, maxW);
    });
  }

  ctx.restore();
}

export function renderMotionScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rawScene: MotionSceneSpec,
  progress: number,
): void {
  const scene = sanitizeMotionScene(rawScene);
  if (!scene) return;
  const p = clamp(progress, 0, 1);

  drawBackground(ctx, width, height, scene, p);

  // Camera zoom/pan/optional subtle entrance shake
  const cam = scene.camera ?? {};
  const zoom = (cam.zoomFrom ?? 1) + ((cam.zoomTo ?? 1.04) - (cam.zoomFrom ?? 1)) * p;
  const panX = (cam.panX ?? 0) * width * p;
  const panY = (cam.panY ?? 0) * height * p;
  const shakeAmt = cam.shakeOnEnter && p < 0.14 ? (1 - p / 0.14) * 5.5 : 0;
  const shakeX = shakeAmt * Math.sin(p * 140);
  const shakeY = shakeAmt * Math.cos(p * 170);

  ctx.save();
  ctx.translate(width / 2 + panX + shakeX, height / 2 + panY + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-width / 2, -height / 2);

  // Safe stage keeps AI-authored motion scenes cleanly above captions and below top chrome
  const stage = {
    x: 24,
    y: 84,
    w: width - 48,
    h: Math.max(260, height - 372),
  };

  for (const layer of scene.layers) {
    const start = layer.start ?? 0;
    const end = layer.end ?? 1;
    const localT = clamp((p - start) / Math.max(0.06, end - start), 0, 1);
    if (p < start - 0.01) continue;
    const eased = applyEasing(localT, layer.easing ?? 'easeOut');

    switch (layer.kind) {
      case 'particles':
        drawParticlesLayer(ctx, width, height, layer, localT, p);
        break;
      case 'shape':
        drawShapeLayer(ctx, stage, layer, eased, p);
        break;
      case 'connector':
        drawConnectorLayer(ctx, stage, layer, eased, p);
        break;
      case 'card':
        drawCardLayer(ctx, stage, layer, scene.palette, eased);
        break;
      case 'meter':
        drawMeterLayer(ctx, stage, layer, scene.palette, eased);
        break;
      case 'counter':
        drawCounterLayer(ctx, stage, layer, scene.palette, eased);
        break;
      case 'text':
        drawTextLayer(ctx, stage, layer, scene.palette, eased);
        break;
    }
  }

  ctx.restore();
}
