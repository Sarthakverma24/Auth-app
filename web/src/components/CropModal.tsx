import { useEffect, useRef, useState } from 'react';

const VIEW = 280; // size of the square crop window in CSS pixels
const OUT = 512; // size of the picture we send to the server

/** Lets the person drag and zoom a picture inside a circle, then returns the square they chose. */
export default function CropModal({
  file,
  onCancel,
  onDone,
}: {
  file: File;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // top-left of the image inside the window
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    let cancelled = false; // ignore events from a picture we have already moved on from
    setFailed(false);
    setImg(null);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => !cancelled && setImg(image);
    image.onerror = () => !cancelled && setFailed(true);
    image.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : 0;
  const h = img ? img.naturalHeight * scale : 0;

  const clamp = (x: number, y: number) => ({
    x: Math.min(0, Math.max(VIEW - w, x)),
    y: Math.min(0, Math.max(VIEW - h, y)),
  });

  // Centre the picture when it loads.
  useEffect(() => {
    if (img) setOffset({ x: (VIEW - img.naturalWidth * base) / 2, y: (VIEW - img.naturalHeight * base) / 2 });
  }, [img, base]);

  function changeZoom(next: number) {
    if (!img) return;
    // Keep whatever is at the centre of the window at the centre.
    const cx = (VIEW / 2 - offset.x) / scale;
    const cy = (VIEW / 2 - offset.y) / scale;
    const s = base * next;
    const nw = img.naturalWidth * s;
    const nh = img.naturalHeight * s;
    setZoom(next);
    setOffset({
      x: Math.min(0, Math.max(VIEW - nw, VIEW / 2 - cx * s)),
      y: Math.min(0, Math.max(VIEW - nh, VIEW / 2 - cy * s)),
    });
  }

  function finish() {
    if (!img) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = OUT;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, -offset.x / scale, -offset.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
    canvas.toBlob((blob) => blob && onDone(blob), 'image/jpeg', 0.9);
  }

  return (
    <div className="overlay modal" role="dialog" aria-modal="true" aria-labelledby="crop-title">
      <div className="card">
        <h2 id="crop-title">Crop your photo</h2>
        <p className="muted center small">Drag to reposition, use the slider to zoom.</p>
        {failed ? (
          <p className="error">That file could not be opened as a picture.</p>
        ) : (
          <div
            className="crop-window"
            style={{ width: VIEW, height: VIEW }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(e) => {
              if (drag.current) setOffset(clamp(drag.current.ox + e.clientX - drag.current.x, drag.current.oy + e.clientY - drag.current.y));
            }}
            onPointerUp={() => (drag.current = null)}
          >
            {img && (
              <img
                src={img.src}
                alt="Preview of your photo"
                draggable={false}
                style={{ width: w, height: h, transform: `translate(${offset.x}px, ${offset.y}px)` }}
              />
            )}
            <div className="crop-mask" />
          </div>
        )}
        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => changeZoom(Number(e.target.value))}
          aria-label="Zoom"
          disabled={!img}
        />
        <div className="row">
          <button className="btn btn-outline" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn-accent" type="button" onClick={finish} disabled={!img}>Use photo</button>
        </div>
      </div>
    </div>
  );
}
