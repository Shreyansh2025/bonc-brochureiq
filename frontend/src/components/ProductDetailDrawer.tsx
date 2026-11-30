import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eraser,
  FileText,
  ImagePlus,
  Loader2,
  RotateCcw,
  Save,
  Star,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import {
  MAX_IMAGES_PER_PRODUCT,
  deleteProduct,
  getProduct,
  removeBackgroundFile,
  removeBackgroundFromAssetUrl,
  resolveAssetUrl,
  toStoredAssetPath,
  updateProductImages,
  validateImageFile,
  type BrochureRecord,
  type ProductRecord,
} from "../lib/brochure-api";
import { formatDateTime } from "../lib/format";
import ConfirmDialog from "./ConfirmDialog";

export interface ProductDetailDrawerProps {
  idOrSlug: string | number | null;
  initialProduct?: ProductRecord | null;
  brochures: BrochureRecord[];
  onClose: () => void;
  onUpdated: (updated: ProductRecord) => void;
  onDeleted: (deletedId: number) => void;
  onZoomImage: (url: string, caption: string, checkerboard?: boolean) => void;
}

export default function ProductDetailDrawer({
  idOrSlug,
  initialProduct = null,
  brochures,
  onClose,
  onUpdated,
  onDeleted,
  onZoomImage,
}: ProductDetailDrawerProps) {
  const [product, setProduct] = useState<ProductRecord | null>(initialProduct);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Image editor local state (committed via PATCH /api/products/{product_id})
  const [editedImages, setEditedImages] = useState<string[]>(
    initialProduct?.images || [],
  );
  const [cleaningIdx, setCleaningIdx] = useState<number | null>(null);
  const [uploadingClean, setUploadingClean] = useState(false);
  const [savingImages, setSavingImages] = useState(false);
  const [imageFeedback, setImageFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [brochurePickerOpen, setBrochurePickerOpen] = useState(false);

  // Delete confirmation
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (idOrSlug === null || idOrSlug === "") return;
    const controller = new AbortController();
    setProduct(initialProduct);
    setEditedImages(initialProduct?.images || []);
    setLoadError("");
    setImageFeedback(null);
    setBrochurePickerOpen(false);
    setLoading(true);

    getProduct(idOrSlug, controller.signal)
      .then((fresh) => {
        setProduct(fresh);
        setEditedImages(fresh.images || []);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(
          err instanceof Error ? err.message : "Could not load product details.",
        );
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [idOrSlug, initialProduct]);

  useEffect(() => {
    if (idOrSlug === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDeleteOpen) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [idOrSlug, confirmDeleteOpen, onClose]);

  if (idOrSlug === null) return null;

  const originalImages = product?.images || [];
  const hasImageChanges =
    JSON.stringify(editedImages) !== JSON.stringify(originalImages);

  const matchingBrochure = product?.sourceFileName
    ? brochures.find((b) => b.fileName === product.sourceFileName)
    : undefined;

  const handleSetPrimary = (idx: number) => {
    if (idx <= 0 || idx >= editedImages.length) return;
    const next = [...editedImages];
    const [picked] = next.splice(idx, 1);
    next.unshift(picked);
    setEditedImages(next);
    setImageFeedback(null);
  };

  const handleRemoveImage = (idx: number) => {
    setEditedImages((prev) => prev.filter((_, i) => i !== idx));
    setImageFeedback(null);
  };

  const handleAddFromBrochure = (url: string) => {
    const stored = toStoredAssetPath(url);
    if (editedImages.includes(stored)) return;
    if (editedImages.length >= MAX_IMAGES_PER_PRODUCT) {
      setImageFeedback({
        type: "error",
        text: `A product can hold up to ${MAX_IMAGES_PER_PRODUCT} photos.`,
      });
      return;
    }
    setEditedImages((prev) => [...prev, stored]);
    setImageFeedback(null);
  };

  const handleCleanExistingImage = async (idx: number) => {
    const targetUrl = editedImages[idx];
    if (!targetUrl) return;
    setCleaningIdx(idx);
    setImageFeedback(null);
    try {
      const res = await removeBackgroundFromAssetUrl(targetUrl);
      setEditedImages((prev) =>
        prev.map((img, i) => (i === idx ? toStoredAssetPath(res.url) : img)),
      );
      setImageFeedback({
        type: "ok",
        text: "Background removed! Review the preview and click Save Photo Changes to persist.",
      });
    } catch (err) {
      setImageFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Background removal failed for this photo.",
      });
    } finally {
      setCleaningIdx(null);
    }
  };

  const handleUploadAndClean = async (file: File | undefined) => {
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setImageFeedback({ type: "error", text: err });
      return;
    }
    if (editedImages.length >= MAX_IMAGES_PER_PRODUCT) {
      setImageFeedback({
        type: "error",
        text: `Maximum ${MAX_IMAGES_PER_PRODUCT} images allowed per product.`,
      });
      return;
    }
    setUploadingClean(true);
    setImageFeedback(null);
    try {
      const res = await removeBackgroundFile(file);
      setEditedImages((prev) => [...prev, toStoredAssetPath(res.url)]);
      setImageFeedback({
        type: "ok",
        text: "Uploaded image cleaned! Click Save Photo Changes to update this product.",
      });
    } catch (e) {
      setImageFeedback({
        type: "error",
        text:
          e instanceof Error ? e.message : "Failed to clean uploaded image.",
      });
    } finally {
      setUploadingClean(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveImages = async () => {
    if (!product) return;
    setSavingImages(true);
    setImageFeedback(null);
    try {
      const updated = await updateProductImages(product._id, editedImages);
      setProduct(updated);
      setEditedImages(updated.images || []);
      onUpdated(updated);
      setImageFeedback({
        type: "ok",
        text: "Product photos saved successfully.",
      });
    } catch (err) {
      setImageFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Could not save product photos.",
      });
    } finally {
      setSavingImages(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!product) return;
    setDeleting(true);
    try {
      await deleteProduct(product._id);
      setConfirmDeleteOpen(false);
      onDeleted(product._id);
      onClose();
    } catch (err) {
      setConfirmDeleteOpen(false);
      setImageFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not delete product.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const specEntries = product
    ? Object.entries(product.specifications || {})
    : [];

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-label="Product details"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
                My Products · Listing Detail
              </p>
              <h2 className="truncate text-lg font-extrabold text-heading">
                {product?.productName || `Product #${idOrSlug}`}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {product && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-bg"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product detail"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          <div className="scrollbar-subtle flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {loading && !product && (
              <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-muted">
                <Loader2 className="h-5 w-5 animate-spin text-brand" />
                Loading product from{" "}
                <code className="font-mono text-xs text-brand">
                  GET /api/products/{idOrSlug}
                </code>
                ...
              </div>
            )}

            {loadError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-danger-bg p-4 text-sm text-danger">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-bold">Could not load product</p>
                  <p className="mt-0.5 text-xs">{loadError}</p>
                </div>
              </div>
            )}

            {product && (
              <>
                {/* Metadata Strip */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand">
                    {product.category}
                  </span>
                  {product.price && (
                    <span className="rounded-full bg-ok-bg px-3 py-1 text-xs font-bold text-ok">
                      {product.price}
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700">
                    ID #{product._id}
                  </span>
                  {product.model && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      Model: {product.model}
                    </span>
                  )}
                  {product.slug && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600">
                      slug: {product.slug}
                    </span>
                  )}
                </div>

                {/* Product Photos & Background Cleanup Section (PATCH /api/products/{id}) */}
                <section className="rounded-2xl border border-brand-border bg-brand-soft/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-heading">
                        Product Photos ({editedImages.length}/{MAX_IMAGES_PER_PRODUCT})
                      </h3>
                      <p className="text-xs text-muted">
                        Clean backgrounds, reorder, or replace photos and save via{" "}
                        <code className="font-mono text-[11px] text-brand">
                          PATCH /api/products/{product._id}
                        </code>
                        .
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadAndClean(e.target.files?.[0])
                        }
                      />
                      <button
                        type="button"
                        disabled={
                          uploadingClean ||
                          editedImages.length >= MAX_IMAGES_PER_PRODUCT
                        }
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand disabled:opacity-50"
                      >
                        {uploadingClean ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        Upload + Clean BG
                      </button>

                      {matchingBrochure &&
                        matchingBrochure.extractedImages.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBrochurePickerOpen((prev) => !prev)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-brand-border bg-white px-2.5 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                            Brochure Pages (
                            {matchingBrochure.extractedImages.length})
                          </button>
                        )}
                    </div>
                  </div>

                  {imageFeedback && (
                    <div
                      className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                        imageFeedback.type === "ok"
                          ? "border-emerald-200 bg-ok-bg text-ok"
                          : "border-red-200 bg-danger-bg text-danger"
                      }`}
                    >
                      {imageFeedback.type === "ok" ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <span>{imageFeedback.text}</span>
                    </div>
                  )}

                  {editedImages.length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-xs text-muted">
                      No images attached to this product yet. Upload an image above
                      to clean and attach it.
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {editedImages.map((imgPath, idx) => {
                        const resolved = resolveAssetUrl(imgPath);
                        const isCleaning = cleaningIdx === idx;
                        const isBgRemoved = imgPath.includes("bg-removed");
                        return (
                          <div
                            key={`${imgPath}-${idx}`}
                            className={`overflow-hidden rounded-xl border bg-white ${
                              idx === 0
                                ? "border-brand ring-1 ring-brand/20"
                                : "border-slate-200"
                            }`}
                          >
                            <div className="relative flex aspect-square items-center justify-center bg-checkerboard p-2">
                              <img
                                src={resolved}
                                alt={`${product.productName} photo ${idx + 1}`}
                                className="max-h-full max-w-full object-contain"
                              />
                              {idx === 0 && (
                                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  <Star className="h-2.5 w-2.5 fill-current" />
                                  Primary
                                </span>
                              )}
                              {isBgRemoved && (
                                <span className="absolute top-1.5 right-1.5 rounded-md bg-ok-bg px-1.5 py-0.5 text-[10px] font-bold text-ok ring-1 ring-emerald-200">
                                  BG Clean
                                </span>
                              )}
                              {isCleaning && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-900/60 text-white">
                                  <Loader2 className="h-5 w-5 animate-spin" />
                                  <span className="text-[11px] font-semibold">
                                    Removing BG...
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5">
                              <button
                                type="button"
                                disabled={isCleaning}
                                onClick={() =>
                                  void handleCleanExistingImage(idx)
                                }
                                className="inline-flex items-center gap-1 rounded-md bg-brand-soft px-2 py-1 text-[10.5px] font-semibold text-brand transition hover:bg-brand hover:text-white disabled:opacity-50"
                              >
                                <Eraser className="h-3 w-3" />
                                Clean BG
                              </button>
                              <div className="flex items-center gap-0.5">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrimary(idx)}
                                    title="Set as primary"
                                    className="rounded-md p-1 text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                                  >
                                    <Star className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onZoomImage(
                                      resolved,
                                      `${product.productName} · Photo ${idx + 1}`,
                                      isBgRemoved,
                                    )
                                  }
                                  title="Zoom image"
                                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                >
                                  <ZoomIn className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveImage(idx)}
                                  title="Remove image"
                                  className="rounded-md p-1 text-slate-500 hover:bg-danger-bg hover:text-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Optional Source Brochure Pages Picker */}
                  {brochurePickerOpen && matchingBrochure && (
                    <div className="mt-3 rounded-xl border border-line bg-white p-3">
                      <p className="mb-2 text-xs font-bold text-heading">
                        Add page image from {matchingBrochure.fileName}
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {matchingBrochure.extractedImages.map((url, idx) => {
                          const stored = toStoredAssetPath(url);
                          const added = editedImages.includes(stored);
                          return (
                            <button
                              key={`${url}-${idx}`}
                              type="button"
                              disabled={
                                added ||
                                editedImages.length >= MAX_IMAGES_PER_PRODUCT
                              }
                              onClick={() => handleAddFromBrochure(url)}
                              className={`overflow-hidden rounded-lg border p-1 transition ${
                                added
                                  ? "border-ok bg-ok-bg/40"
                                  : "border-slate-200 hover:border-brand"
                              }`}
                            >
                              <img
                                src={resolveAssetUrl(url)}
                                alt={`Brochure page ${idx + 1}`}
                                className="aspect-square w-full object-contain"
                              />
                              <span className="mt-0.5 block text-center text-[10px] font-semibold text-muted">
                                {added ? "Added" : `Img ${idx + 1}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Save / Revert Photo Changes Bar */}
                  {hasImageChanges && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand bg-white px-3.5 py-2.5 shadow-xs">
                      <span className="text-xs font-semibold text-brand">
                        Unsaved photo changes
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={savingImages}
                          onClick={() => {
                            setEditedImages(originalImages);
                            setImageFeedback(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Revert
                        </button>
                        <button
                          type="button"
                          disabled={savingImages}
                          onClick={() => void handleSaveImages()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-brand-hover disabled:opacity-60"
                        >
                          {savingImages ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          Save Photo Changes
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Description */}
                <section>
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                    Description
                  </h3>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {product.description || "No description recorded."}
                  </p>
                </section>

                {/* Specifications Table */}
                {specEntries.length > 0 && (
                  <section>
                    <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                      Technical Specifications ({specEntries.length})
                    </h3>
                    <div className="mt-2 overflow-hidden rounded-xl border border-line">
                      <table className="w-full border-collapse text-left text-xs">
                        <tbody>
                          {specEntries.map(([key, val], idx) => (
                            <tr
                              key={key}
                              className={
                                idx % 2 === 0 ? "bg-slate-50/70" : "bg-white"
                              }
                            >
                              <th className="w-2/5 border-b border-slate-100 px-3.5 py-2.5 font-semibold text-slate-700">
                                {key}
                              </th>
                              <td className="border-b border-slate-100 px-3.5 py-2.5 text-ink">
                                {String(val)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Features List */}
                {product.features.length > 0 && (
                  <section>
                    <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                      Key Features ({product.features.length})
                    </h3>
                    <ul className="mt-2 space-y-1.5">
                      {product.features.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-sm text-ink"
                        >
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* Source Provenance */}
                <section className="rounded-xl border border-line bg-slate-50 p-4 text-xs text-muted">
                  <div className="flex items-center gap-2 font-semibold text-heading">
                    <FileText className="h-4 w-4 text-brand" />
                    Source Brochure Provenance
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <div>
                      <span className="font-semibold text-slate-600">
                        Source File:
                      </span>{" "}
                      {product.sourceFileName || "—"}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">
                        Saved On:
                      </span>{" "}
                      {formatDateTime(product.createdDate)}
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Product Listing?"
        description={`This will permanently remove "${product?.productName || "this product"}" from your BrochureIQ SQL Server product catalog.`}
        confirmLabel="Delete Product"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
