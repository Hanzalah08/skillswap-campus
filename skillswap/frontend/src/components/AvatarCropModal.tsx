import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Move, Check } from 'lucide-react';
import { Button, Modal } from './ui/index.tsx';

export function AvatarCropModal({
  file,
  onClose,
  onConfirm,
  loading = false,
}: {
  file: File | null;
  onClose: () => void;
  onConfirm: (croppedFile: File) => void;
  loading?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [zoom, setZoom] = useState(1.1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, startX: 0, startY: 0 });

  useEffect(() => {
    if (!file) {
      setImgLoaded(false);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setZoom(1.1);
      setOffset({ x: 0, y: 0 });
      setImgLoaded(true);
    };
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
      imgRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgLoaded) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 280;
    ctx.clearRect(0, 0, size, size);

    const minDim = Math.min(img.width, img.height);
    const baseScale = size / minDim;
    const scale = baseScale * zoom;
    const drawW = img.width * scale;
    const drawH = img.height * scale;

    const dx = (size - drawW) / 2 + offset.x;
    const dy = (size - drawH) / 2 + offset.y;

    ctx.save();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  }, [imgLoaded, zoom, offset]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: Math.max(-140, Math.min(140, dragStartRef.current.startX + dx)),
      y: Math.max(-140, Math.min(140, dragStartRef.current.startY + dy)),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleApply = () => {
    const img = imgRef.current;
    if (!img || !file) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = 400;
    outCanvas.height = 400;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    const ratio = 400 / 280;
    const minDim = Math.min(img.width, img.height);
    const scale = (400 / minDim) * zoom;
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (400 - drawW) / 2 + offset.x * ratio;
    const dy = (400 - drawH) / 2 + offset.y * ratio;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 400, 400);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    outCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        const cropped = new File([blob], 'profile-avatar.jpg', { type: 'image/jpeg' });
        onConfirm(cropped);
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <Modal
      open={Boolean(file)}
      onClose={onClose}
      title="Crop Profile Picture"
      description="Drag to reposition and adjust zoom so your face sits cleanly inside the frame."
      maxWidth="max-w-md"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="relative rounded-full p-1 bg-gradient-to-tr from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-500 shadow-lg">
          <canvas
            ref={canvasRef}
            width={280}
            height={280}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="h-[280px] w-[280px] rounded-full bg-slate-100 dark:bg-slate-900 cursor-grab active:cursor-grabbing touch-none"
          />
        </div>

        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Move className="h-3.5 w-3.5" />
          Drag image to center
        </p>

        <div className="flex w-full items-center gap-3 px-2">
          <ZoomOut className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="range"
            min="1"
            max="2.8"
            step="0.05"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Zoom profile picture"
            className="w-full accent-[var(--brand-ink,#6950D9)]"
          />
          <ZoomIn className="h-4 w-4 text-slate-400 shrink-0" />
        </div>

        <div className="flex w-full justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" onClick={handleApply} loading={loading}>
            <Check className="h-4 w-4" />
            Save Photo
          </Button>
        </div>
      </div>
    </Modal>
  );
}
