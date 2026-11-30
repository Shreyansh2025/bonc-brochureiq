import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  Loader2,
  PackagePlus,
  Sparkles,
  UploadCloud,
  ZoomIn,
} from "lucide-react";
import {
  MAX_IMAGES_PER_PRODUCT,
  removeBackgroundFile,
  resolveAssetUrl,
  toStoredAssetPath,
  updateProductImages,
  validateImageFile,
  type ProductRecord,
} from "../lib/brochure-api";
import { formatBytes } from "../lib/format";

export interface BackgroundStudioPageProps {
  products: ProductRecord[];
  onProductUpdated: (updated: ProductRecord) => void;
  onZoomImage: (url: string, caption: string, checkerboard?: boolean) => void;
}

interface CleanedResultItem {
  id: string;
  originalName: string;
  originalPreviewUrl: string;
  cleanedApiUrl: string;
  cleanedFullUrl: string;
  createdAt: string;
}

export default function BackgroundStudioPage({
  products,
  onProductUpdated,
  onZoomImage,
}: BackgroundStudioPageProps) {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string>("");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [cleanedUrl, setCleanedUrl] = useState<string>("");
  const [backdrop, setBackdrop] = useState<"checker" | "white" | "dark">(
    "checker",
  );
  const [copied, setCopied] = useState(false);

  // Attach cleaned image to an existing product via PATCH /api/products/{product_id}
  const [targetProductId, setTargetProductId] = useState<string>("");
  const [attachAsPrimary, setAttachAsPrimary] = useState(true);
  const [attaching, setAttaching] = useState(false);
  const [attachMessage, setAttachMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [history, setHistory] = useState<CleanedResultItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (originalPreviewUrl) URL.revokeObjectURL(originalPreviewUrl);
    };
  }, [originalPreviewUrl]);

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    if (originalPreviewUrl) {
      URL.revokeObjectURL(originalPreviewUrl);
    }
    const localUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setOriginalPreviewUrl(localUrl);
    setCleanedUrl("");
    setError("");
    setAttachMessage(null);
    setCopied(false);

    setProcessing(true);
    try {
      const res = await removeBackgroundFile(file);
      const storedPath = toStoredAssetPath(res.url);
      const fullUrl = resolveAssetUrl(storedPath);
      setCleanedUrl(storedPath);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          originalName: file.name,
          originalPreviewUrl: localUrl,
          cleanedApiUrl: storedPath,
          cleanedFullUrl: fullUrl,
          createdAt: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 5),
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Background removal failed.",
      );
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCopyPath = async () => {
    if (!cleanedUrl) return;
    try {
      await navigator.clipboard.writeText(cleanedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins.
    }
  };

  const handleAttachToProduct = async () => {
    if (!cleanedUrl || !targetProductId) return;
    const product = products.find((p) => String(p._id) === targetProductId);
    if (!product) return;

    const existing = product.images.filter((img) => img !== cleanedUrl);
    let nextImages: string[];
    if (attachAsPrimary) {
      nextImages = [cleanedUrl, ...existing].slice(0, MAX_IMAGES_PER_PRODUCT);
    } else {
      if (existing.length >= MAX_IMAGES_PER_PRODUCT) {
        setAttachMessage({
          type: "error",
          text: `"${product.productName}" already has ${MAX_IMAGES_PER_PRODUCT} images. Enable "Set as primary" to replace the oldest slot, or remove a photo in My Products first.`,
        });
        return;
      }
      nextImages = [...existing, cleanedUrl];
    }

    setAttaching(true);
    setAttachMessage(null);
    try {
      const updated = await updateProductImages(product._id, nextImages);
      onProductUpdated(updated);
      setAttachMessage({
        type: "ok",
        text: `Attached transparent PNG to "${updated.productName}" (#${updated._id}) via PATCH /api/products/${updated._id}.`,
      });
    } catch (err) {
      setAttachMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not attach image to product.",
      });
    } finally {
      setAttaching(false);
    }
  };

  const resolvedCleanedUrl = resolveAssetUrl(cleanedUrl);

  const backdropClass =
    backdrop === "checker"
      ? "bg-checkerboard"
      : backdrop === "white"
        ? "bg-white"
        : "bg-slate-900";

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div>
        <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
          Business Catalog · Product Media Studio
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-heading">
          Background Removal Studio
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Clean product photography into transparent PNGs using BrochureIQ&apos;s{" "}
          <code className="font-mono text-xs text-brand">
            POST /api/remove-background
          </code>{" "}
          (ONNX <code className="font-mono text-xs">u2netp</code>), inspect edges
          against light or dark backdrops, download, or attach directly to any
          listing in <strong className="text-heading">My Products</strong>.
        </p>
      </div>

      {/* Upload Dropzone */}
      <section className="rounded-2xl border border-line bg-white p-6 shadow-xs">
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="hidden"
          onChange={(e) => void handleFilePicked(e.target.files?.[0])}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFilePicked(e.dataTransfer.files?.[0]);
          }}
          onClick={() => !processing && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !processing) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragActive
              ? "border-brand bg-brand-soft/60"
              : "border-slate-300 bg-slate-50/70 hover:border-brand hover:bg-brand-soft/25"
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            {processing ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <UploadCloud className="h-6 w-6" />
            )}
          </div>
          <h2 className="mt-3 text-base font-bold text-heading">
            {processing
              ? "Removing Background..."
              : "Drop a product image here or click to upload"}
          </h2>
          <p className="mt-1 text-xs text-muted">
            Supports JPG, JPEG, and PNG up to 50 MB. Oversized images are
            automatically downscaled (&le; 1500 px) for fast CPU segmentation.
          </p>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-danger-bg px-4 py-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Before / After Comparison Workbench */}
      {(originalPreviewUrl || cleanedUrl) && (
        <section className="space-y-5 rounded-2xl border border-line bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-heading">
                Before &amp; After Preview
              </h2>
              {selectedFile && (
                <p className="text-xs text-muted">
                  {selectedFile.name} · {formatBytes(selectedFile.size)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-muted">Backdrop:</span>
              {(
                [
                  ["checker", "Transparent"],
                  ["white", "White"],
                  ["dark", "Dark"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBackdrop(mode)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    backdrop === mode
                      ? "bg-brand text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-brand hover:text-brand"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Original */}
            <div className="overflow-hidden rounded-xl border border-line bg-slate-50">
              <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3.5 py-2 text-xs font-bold text-slate-700">
                <span>Original Photo</span>
                {originalPreviewUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onZoomImage(originalPreviewUrl, "Original Product Photo")
                    }
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    <ZoomIn className="h-3.5 w-3.5" /> Zoom
                  </button>
                )}
              </div>
              <div className="flex aspect-square items-center justify-center p-4">
                {originalPreviewUrl ? (
                  <img
                    src={originalPreviewUrl}
                    alt="Original product"
                    className="max-h-full max-w-full rounded-lg object-contain"
                  />
                ) : (
                  <span className="text-xs text-muted">No source image</span>
                )}
              </div>
            </div>

            {/* Cleaned Result */}
            <div className="overflow-hidden rounded-xl border border-brand-border bg-white">
              <div className="flex items-center justify-between border-b border-brand-border/60 bg-brand-soft/40 px-3.5 py-2 text-xs font-bold text-brand">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Background Removed (PNG)
                </span>
                {resolvedCleanedUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onZoomImage(
                        resolvedCleanedUrl,
                        "Cleaned Transparent Product PNG",
                        true,
                      )
                    }
                    className="inline-flex items-center gap-1 text-brand hover:underline"
                  >
                    <ZoomIn className="h-3.5 w-3.5" /> Zoom
                  </button>
                )}
              </div>
              <div
                className={`flex aspect-square items-center justify-center p-4 transition-colors ${backdropClass}`}
              >
                {processing ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl bg-white/90 px-5 py-4 text-center shadow-sm">
                    <Loader2 className="h-6 w-6 animate-spin text-brand" />
                    <span className="text-xs font-bold text-heading">
                      Running u2netp segmentation...
                    </span>
                  </div>
                ) : resolvedCleanedUrl ? (
                  <img
                    src={resolvedCleanedUrl}
                    alt="Background removed result"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-xs text-muted">
                    <Eraser className="h-6 w-6 text-slate-300" />
                    <span>Processed cutout will appear here</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Export & Quick-Attach to Product Bar */}
          {cleanedUrl && (
            <div className="space-y-4 rounded-xl border border-line bg-slate-50/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold tracking-wider text-muted uppercase">
                    Hosted Asset Path
                  </span>
                  <code className="mt-0.5 block truncate font-mono text-xs font-semibold text-brand">
                    {cleanedUrl}
                  </code>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPath()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-ok" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Path
                      </>
                    )}
                  </button>
                  <a
                    href={resolvedCleanedUrl}
                    download="product-bg-removed.png"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-hover"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PNG
                  </a>
                </div>
              </div>

              {/* Attach directly to an existing Product in My Products */}
              {products.length > 0 && (
                <div className="border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-[220px] flex-1">
                      <span className="block text-xs font-bold text-heading">
                        Attach to an Existing Listing in My Products
                      </span>
                      <select
                        value={targetProductId}
                        onChange={(e) => {
                          setTargetProductId(e.target.value);
                          setAttachMessage(null);
                        }}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-ink outline-none focus:border-brand"
                      >
                        <option value="">Select a saved product...</option>
                        {products.map((p) => (
                          <option key={p._id} value={String(p._id)}>
                            #{p._id} — {p.productName} ({p.images.length}/5
                            photos)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-2 py-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={attachAsPrimary}
                        onChange={(e) => setAttachAsPrimary(e.target.checked)}
                        className="h-4 w-4 rounded accent-brand"
                      />
                      Set as primary image
                    </label>

                    <button
                      type="button"
                      disabled={!targetProductId || attaching}
                      onClick={() => void handleAttachToProduct()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-hover disabled:opacity-50"
                    >
                      {attaching ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <PackagePlus className="h-3.5 w-3.5" />
                      )}
                      Attach to Product
                    </button>
                  </div>

                  {attachMessage && (
                    <div
                      className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                        attachMessage.type === "ok"
                          ? "border-emerald-200 bg-ok-bg text-ok"
                          : "border-red-200 bg-danger-bg text-danger"
                      }`}
                    >
                      {attachMessage.type === "ok" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>{attachMessage.text}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Session History Strip */}
      {history.length > 0 && (
        <section className="rounded-2xl border border-line bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-heading">
            Cleaned in This Session ({history.length})
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setCleanedUrl(item.cleanedApiUrl);
                  onZoomImage(
                    item.cleanedFullUrl,
                    `${item.originalName} (BG Removed)`,
                    true,
                  );
                }}
                className="overflow-hidden rounded-xl border border-line bg-white p-1.5 text-left transition hover:border-brand"
              >
                <div className="flex aspect-square items-center justify-center rounded-lg bg-checkerboard p-1">
                  <img
                    src={item.cleanedFullUrl}
                    alt={item.originalName}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <p className="mt-1.5 truncate text-[11px] font-semibold text-heading">
                  {item.originalName}
                </p>
                <p className="text-[10px] text-muted">{item.createdAt}</p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
