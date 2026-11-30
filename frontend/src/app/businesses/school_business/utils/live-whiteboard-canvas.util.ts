import { LiveWhiteboardStroke } from '../models/school-live-class.models';

export function wrapWhiteboardTextLines(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  fontSize: number,
  maxWidth: number
): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const safeMaxW = Math.max(120, maxWidth);
  const measure = (str: string): number => {
    if (!ctx) return str.length * fontSize * 0.56;
    return ctx.measureText(str).width;
  };
  if (ctx) {
    ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  }

  const paragraphs = raw.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measure(candidate) <= safeMaxW) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        if (measure(word) <= safeMaxW) {
          currentLine = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (measure(chunk + ch) > safeMaxW && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines.length > 0 ? lines : [raw];
}

export function computeWhiteboardContentMaxY(
  strokes: LiveWhiteboardStroke[],
  measureCtx: CanvasRenderingContext2D | null = null
): number {
  let maxY = 0;
  for (const s of strokes) {
    if (s.kind === 'text' && s.text) {
      const fontSize = s.fontSize || 24;
      const lineH = s.lineHeight || Math.round(fontSize * 1.4);
      const y = s.y ?? s.points?.[0]?.[1] ?? 48;
      const lines = wrapWhiteboardTextLines(measureCtx, s.text, fontSize, s.maxWidth || 872);
      const bottom = y + Math.max(lineH, lines.length * lineH);
      if (bottom > maxY) maxY = bottom;
    } else if (s.points?.length) {
      for (const pt of s.points) {
        if (pt[1] > maxY) maxY = pt[1];
      }
    }
  }
  return maxY;
}

export function computeRequiredWhiteboardHeight(
  strokes: LiveWhiteboardStroke[],
  extraHeight = 0,
  measureCtx: CanvasRenderingContext2D | null = null
): number {
  const contentBottom = computeWhiteboardContentMaxY(strokes, measureCtx);
  const dynamicMin = contentBottom > 0 ? Math.ceil((contentBottom + 240) / 360) * 360 : 640;
  return Math.max(640, dynamicMin, 640 + extraHeight);
}

export function renderWhiteboardStrokesToCanvas(
  strokes: LiveWhiteboardStroke[],
  canvas: HTMLCanvasElement | undefined,
  targetHeight?: number
): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const h = targetHeight ?? computeRequiredWhiteboardHeight(strokes, 0, ctx);
  if (canvas.height !== h) {
    canvas.height = h;
  }
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.lineWidth = 1;
  for (let gy = 60; gy < canvas.height; gy += 60) {
    ctx.beginPath();
    ctx.strokeStyle = gy % 720 === 0 ? '#e2e8f0' : '#f1f5f9';
    ctx.moveTo(24, gy);
    ctx.lineTo(canvas.width - 24, gy);
    ctx.stroke();
  }
  ctx.restore();

  for (const stroke of strokes) {
    if (stroke.kind === 'text' && stroke.text) {
      const fontSize = stroke.fontSize || 24;
      const lineHeight = stroke.lineHeight || Math.round(fontSize * 1.4);
      const x = stroke.x ?? stroke.points?.[0]?.[0] ?? 44;
      const y = stroke.y ?? stroke.points?.[0]?.[1] ?? 48;
      const maxWidth = stroke.maxWidth || 872;
      const lines = wrapWhiteboardTextLines(ctx, stroke.text, fontSize, maxWidth);

      ctx.save();
      ctx.fillStyle = stroke.color || '#0f172a';
      ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, x, y + idx * lineHeight);
      });
      ctx.restore();
      continue;
    }

    if (!stroke.points?.length) continue;
    const strokeColor = stroke.kind === 'eraser' ? '#ffffff' : stroke.color || '#0f172a';
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.fillStyle = strokeColor;
      ctx.arc(stroke.points[0][0], stroke.points[0][1], Math.max(1.5, (stroke.width || 3) / 2), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.beginPath();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = stroke.width || 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i][0], stroke.points[i][1]);
    }
    ctx.stroke();
  }
}
