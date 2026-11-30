import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";

export interface ImageLightboxProps {
  src: string | null;
  alt?: string;
  caption?: string;
  checkerboard?: boolean;
  onClose: () => void;
}

export default function ImageLightbox({
  src,
  alt = "Preview image",
  caption,
  checkerboard = false,
  onClose,
}: ImageLightboxProps) {
  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={caption || alt}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[90vh] max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/60 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-line bg-white px-4 py-3">
          <p className="truncate text-sm font-semibold text-heading">
            {caption || alt}
          </p>
          <div className="flex items-center gap-2">
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Original
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close image preview"
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          className={`flex max-h-[calc(90vh-56px)] items-center justify-center overflow-auto p-4 ${
            checkerboard ? "bg-checkerboard" : "bg-slate-100"
          }`}
        >
          <img
            src={src}
            alt={alt}
            className="max-h-[78vh] w-auto max-w-full rounded-lg object-contain shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
