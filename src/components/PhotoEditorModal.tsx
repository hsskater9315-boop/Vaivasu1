import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { motion } from 'motion/react';
import { Check, Pencil, RotateCcw, Type, Undo2, X } from 'lucide-react';
import { MAX_MEDIA_DATA_URL_LENGTH } from '../services/firestoreChat';
import { IOS_BACKDROP_TRANSITION, IOS_SPRING_SHEET } from '../utils/iosMotion';

interface PhotoEditorModalProps {
  imageUrl: string;
  onSave: (editedDataUrl: string) => void;
  onClose: () => void;
}

interface Stroke {
  color: string;
  size: number;
  points: { x: number; y: number }[];
}

type CaptionPosition = 'top' | 'center' | 'bottom';

const BRUSH_COLORS = [
  '#FFEC1F',
  '#FFFFFF',
  '#0F172A',
  '#EF4444',
  '#3B82F6',
  '#10B981',
  '#EC4899',
];

const BRUSH_SIZES = [3, 6, 12] as const;

export function PhotoEditorModal({ imageUrl, onSave, onClose }: PhotoEditorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);

  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [brushColor, setBrushColor] = useState<string>(BRUSH_COLORS[0]);
  const [brushSize, setBrushSize] = useState<number>(6);
  const [captionText, setCaptionText] = useState('');
  const [captionPos, setCaptionPos] = useState<CaptionPosition>('center');
  const [captionColor, setCaptionColor] = useState<string>('#FFFFFF');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const renderCanvas = useCallback(
    (extraStroke?: Stroke | null) => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const allStrokes = extraStroke ? [...strokes, extraStroke] : strokes;
      for (const stroke of allStrokes) {
        if (stroke.points.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
        ctx.lineWidth = stroke.size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (stroke.points.length === 1) {
          ctx.beginPath();
          ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
          for (let i = 1; i < stroke.points.length; i += 1) {
            ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      const trimmed = captionText.trim();
      if (trimmed) {
        ctx.save();
        const fontSize = Math.max(18, Math.round(canvas.width * 0.052));
        ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const y =
          captionPos === 'top'
            ? canvas.height * 0.14
            : captionPos === 'bottom'
              ? canvas.height * 0.86
              : canvas.height * 0.5;

        const barHeight = fontSize * 1.65;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
        ctx.fillRect(0, y - barHeight / 2, canvas.width, barHeight);

        ctx.fillStyle = captionColor;
        ctx.fillText(trimmed.slice(0, 60), canvas.width / 2, y, canvas.width - 36);
        ctx.restore();
      }
    },
    [strokes, captionText, captionPos, captionColor],
  );

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(120, Math.round(img.width * scale));
      const h = Math.max(120, Math.round(img.height * scale));
      if (canvasRef.current) {
        canvasRef.current.width = w;
        canvasRef.current.height = h;
      }
      setLoaded(true);
    };
    img.onerror = () => {
      setError('Could not load photo into editor.');
    };
    img.src = imageUrl;
  }, [imageUrl]);

  useEffect(() => {
    if (loaded) {
      renderCanvas();
    }
  }, [loaded, renderCanvas]);

  function getPoint(e: PointerEvent<HTMLCanvasElement>): { x: number; y: number } | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!loaded) return;
    const pt = getPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const stroke: Stroke = { color: brushColor, size: brushSize, points: [pt] };
    activeStrokeRef.current = stroke;
    renderCanvas(stroke);
  }

  function handlePointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const active = activeStrokeRef.current;
    if (!active) return;
    const pt = getPoint(e);
    if (!pt) return;
    active.points.push(pt);
    renderCanvas(active);
  }

  function handlePointerUp() {
    const active = activeStrokeRef.current;
    if (!active) return;
    activeStrokeRef.current = null;
    setStrokes((prev) => [...prev, active]);
  }

  function handleUndo() {
    setStrokes((prev) => prev.slice(0, -1));
  }

  function handleReset() {
    setStrokes([]);
    setCaptionText('');
    setCaptionPos('center');
    setError(null);
  }

  function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas || !loaded) return;
    setSaving(true);
    setError(null);
    try {
      renderCanvas();
      let quality = 0.86;
      let out = canvas.toDataURL('image/jpeg', quality);
      while (out.length > MAX_MEDIA_DATA_URL_LENGTH && quality > 0.42) {
        quality -= 0.1;
        out = canvas.toDataURL('image/jpeg', quality);
      }
      if (out.length > MAX_MEDIA_DATA_URL_LENGTH) {
        const tmp = document.createElement('canvas');
        tmp.width = Math.round(canvas.width * 0.72);
        tmp.height = Math.round(canvas.height * 0.72);
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
          out = tmp.toDataURL('image/jpeg', 0.75);
        }
      }
      onSave(out);
    } catch {
      setError('Could not export edited photo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={IOS_BACKDROP_TRANSITION}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Draw and caption photo"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 18 }}
        transition={IOS_SPRING_SHEET}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] sm:max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Draw &amp; Caption Photo
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              className="ios-press inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="ios-press inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo editor"
              className="ios-press rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-950 p-4 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="max-h-[46vh] max-w-full cursor-crosshair touch-none rounded-xl shadow-lg"
          />
        </div>

        <div className="space-y-3 border-t border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Brush
              </span>
              <div className="flex items-center gap-1.5">
                {BRUSH_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Select color ${color}`}
                    onClick={() => {
                      setBrushColor(color);
                      setCaptionColor(color);
                    }}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      brushColor === color
                        ? 'scale-110 border-slate-900 dark:border-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {BRUSH_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setBrushSize(sz)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border text-xs transition-colors ${
                    brushSize === sz
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                  aria-label={`Brush size ${sz}`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: Math.min(14, sz + 3), height: Math.min(14, sz + 3) }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Type
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={captionText}
                maxLength={60}
                onChange={(e) => setCaptionText(e.target.value)}
                placeholder="Add overlay text banner..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
              />
            </div>

            <div className="flex items-center gap-1">
              {(['top', 'center', 'bottom'] as CaptionPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setCaptionPos(pos)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold capitalize transition-colors ${
                    captionPos === pos
                      ? 'bg-slate-900 text-white dark:bg-[#FFEC1F] dark:text-slate-950'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!loaded || saving}
              onClick={handleSave}
              className="ios-press inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Applying...' : 'Apply Edits'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
