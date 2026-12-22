import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Spinner, useLeaving } from './ui';

/** Read a picture and shrink it to at most `max` px on its longest side, so the original can be kept for cropping again later. */
export function loadPicture(file: File, max = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(toData(c, 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}
const toData = (c: HTMLCanvasElement, q: number) => { const w = c.toDataURL('image/webp', q); return w.startsWith('data:image/webp') ? w : c.toDataURL('image/jpeg', q); };

const CROP_BOX = 280;
/** Drag to move and slide to zoom the picture inside the square, then save a 128px crop. */
export function Cropper({ src, onDone, onCancel }: { src: string; onDone: (dataUrl: string) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const cancel = useRef(onCancel); cancel.current = onCancel;
  const leaving = useLeaving();
  useEffect(() => { const i = new Image(); i.onload = () => setImg(i); i.src = src; }, [src]);
  // Escape closes only the cropper, not the settings screen behind it.
  useEffect(() => {
    if (leaving) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cancel.current(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [leaving]);
  const scale = img ? Math.max(CROP_BOX / img.width, CROP_BOX / img.height) * zoom : 1;
  const w = img ? img.width * scale : 0, h = img ? img.height * scale : 0;
  // Keep the picture covering the whole square.
  const clamp = (o: { x: number; y: number }) => ({ x: Math.min((w - CROP_BOX) / 2, Math.max(-(w - CROP_BOX) / 2, o.x)), y: Math.min((h - CROP_BOX) / 2, Math.max(-(h - CROP_BOX) / 2, o.y)) });
  const o = clamp(off);
  const left = (CROP_BOX - w) / 2 + o.x, top = (CROP_BOX - h) / 2 + o.y;
  const done = () => {
    if (!img) return;
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    c.getContext('2d')!.drawImage(img, -left / scale, -top / scale, CROP_BOX / scale, CROP_BOX / scale, 0, 0, 128, 128);
    onDone(toData(c, 0.88));
  };
  return (
    <div inert={leaving} className={`${leaving ? 'anim-fade-out' : 'anim-fade'} fixed inset-0 z-[60] grid place-items-center bg-stone-950/60 p-4 backdrop-blur-sm`} onMouseDown={onCancel}>
      <div className={`card ${leaving ? 'anim-modal-out' : 'anim-modal'} w-full max-w-sm p-5`} role="dialog" aria-label="Crop picture" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-medium">Crop picture</h2>
        <p className="muted mb-4 text-sm">Drag to move it. Use the slider to zoom.</p>
        <div className="relative mx-auto touch-none select-none overflow-hidden rounded-2xl bg-stone-100 dark:bg-stone-800" style={{ width: CROP_BOX, height: CROP_BOX, cursor: drag.current ? 'grabbing' : 'grab' }}
          data-testid="crop-box"
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: o.x, oy: o.y }; }}
          onPointerMove={(e) => { const d = drag.current; if (d) setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y })); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY / 500)))}>
          {img ? <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ left, top, width: w, height: h }} /> : <div className="grid h-full place-items-center"><Spinner /></div>}
          {/* Avatars are round: the dimmed corners are cut off. */}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(0_0_0/0.45)] ring-2 ring-inset ring-white/80" />
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm">
          <span className="muted w-10">Zoom</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-brand-600" aria-label="Zoom" />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={done} disabled={!img}><Check className="h-4 w-4" />Use picture</Button>
        </div>
      </div>
    </div>
  );
}
