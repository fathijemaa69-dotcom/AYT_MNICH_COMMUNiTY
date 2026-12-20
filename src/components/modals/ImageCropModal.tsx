import React, { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { apiFetch } from '../../lib/firebase.ts';
import { useApp } from '../../context/AppContext.tsx';

interface ImageCropModalProps {
  open: boolean;
  mediaType: 'avatar' | 'banner' | 'photo';
  onClose: () => void;
  onUploaded: (dataUrl: string) => void;
}

export function ImageCropModal({ open, mediaType, onClose, onUploaded }: ImageCropModalProps) {
  const { toast } = useApp();
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  if (!open) return null;

  const targetW = mediaType === 'avatar' ? 400 : mediaType === 'banner' ? 1200 : 960;
  const targetH = mediaType === 'avatar' ? 400 : mediaType === 'banner' ? 360 : 600;

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast('Only JPEG, PNG, and WebP images are supported.', 'error');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast('Choose an image under 6 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSourceUrl(String(reader.result));
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    reader.readAsDataURL(file);
  };

  const cropAndUpload = async () => {
    const img = imgRef.current;
    if (!img || !sourceUrl) return;
    setUploading(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const baseScale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
      const scale = baseScale * zoom;
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const dx = (targetW - drawW) / 2 + (offsetX / 100) * (drawW * 0.4);
      const dy = (targetH - drawH) / 2 + (offsetY / 100) * (drawH * 0.4);

      ctx.drawImage(img, dx, dy, drawW, drawH);
      const outDataUrl = canvas.toDataURL('image/webp', 0.84);

      const res = await apiFetch<{ media: { dataUrl: string } }>(
        '/api/media/upload',
        {
          method: 'POST',
          body: JSON.stringify({
            mediaType,
            dataUrl: outDataUrl,
            caption: caption.trim() || undefined,
            setAsCurrent: mediaType !== 'photo',
          }),
        },
        true,
      );
      onUploaded(res.media.dataUrl);
      toast(`${mediaType.charAt(0).toUpperCase() + mediaType.slice(1)} uploaded securely.`, 'success');
      setSourceUrl(null);
      setCaption('');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl ayt-surface p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold capitalize">
            Upload & Crop {mediaType}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close uploader"
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-violet-500 cursor-pointer text-xs text-slate-500">
          <Upload className="w-5 h-5 text-violet-500" />
          <span>Select JPEG, PNG, or WebP image (automatically resized)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFileSelect} className="hidden" />
        </label>

        {sourceUrl && (
          <div className="space-y-4">
            <div
              className={`relative mx-auto overflow-hidden bg-black border border-slate-700 ${
                mediaType === 'avatar' ? 'w-48 h-48 rounded-full' : 'w-full h-36 rounded-xl'
              }`}
            >
              <img
                ref={imgRef}
                src={sourceUrl}
                alt="Crop preview"
                className="w-full h-full object-cover pointer-events-none select-none"
                style={{
                  transform: `scale(${zoom}) translate(${offsetX}%, ${offsetY}%)`,
                  transformOrigin: 'center center',
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span>Zoom ({zoom.toFixed(1)}×)</span>
                <input type="range" min="1" max="2.5" step="0.1" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-violet-600" />
              </label>
              <label className="space-y-1">
                <span>Horizontal</span>
                <input type="range" min="-40" max="40" step="1" value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} className="w-full accent-violet-600" />
              </label>
              <label className="space-y-1">
                <span>Vertical</span>
                <input type="range" min="-40" max="40" step="1" value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} className="w-full accent-violet-600" />
              </label>
            </div>

            {mediaType === 'photo' && (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Optional photo caption…"
                maxLength={160}
                className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              />
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-800">
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={cropAndUpload}
                className="ayt-btn-primary px-5 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
              >
                {uploading ? 'Uploading…' : 'Save & Upload'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
