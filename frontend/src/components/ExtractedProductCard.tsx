import { useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eraser,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  ZoomIn,
} from "lucide-react";
import {
  BROCHURE_CATEGORIES,
  MAX_IMAGES_PER_PRODUCT,
  removeBackgroundFile,
  removeBackgroundFromAssetUrl,
  resolveAssetUrl,
  toStoredAssetPath,
  validateImageFile,
  type ImagePoolItem,
} from "../lib/brochure-api";

export interface EditableExtractedProduct {
  draftId: string;
  selected: boolean;
  productName: string;
  category: string;
  model: string;
  price: string;
  description: string;
  features: string[];
  specifications: Array<{ key: string; value: string }>;
  images: string[];
  pages: number[];
}

export interface ExtractedProductCardProps {
  product: EditableExtractedProduct;
  index: number;
  imagePool: ImagePoolItem[];
  onChange: (updated: EditableExtractedProduct) => void;
  onRemoveDraft: () => void;
  onZoomImage: (url: string, caption: string, checkerboard?: boolean) => void;
}

export default function ExtractedProductCard({
  product,
  index,
  imagePool,
  onChange,
  onRemoveDraft,
  onZoomImage,
}: ExtractedProductCardProps) {
  const [expanded, setExpanded] = useState(index < 3);
  const [poolOpen, setPoolOpen] = useState(false);
  const [poolFilter, setPoolFilter] = useState<"all" | "embedded" | "page">("all");
  const [cleaningIndex, setCleaningIndex] = useState<number | null>(null);
  const [uploadingClean, setUploadingClean] = useState(false);
  const [imageError, setImageError] = useState("");
  const [newFeature, setNewFeature] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const patch = (partial: Partial<EditableExtractedProduct>) => {
    onChange({ ...product, ...partial });
  };

  const handleSetPrimary = (imgIdx: number) => {
    if (imgIdx <= 0 || imgIdx >= product.images.length) return;
    const next = [...product.images];
    const [picked] = next.splice(imgIdx, 1);
    next.unshift(picked);
    patch({ images: next });
  };

  const handleRemoveImage = (imgIdx: number) => {
    patch({ images: product.images.filter((_, idx) => idx !== imgIdx) });
  };

  const handleAddPoolImage = (url: string) => {
    const stored = toStoredAssetPath(url);
    if (product.images.includes(stored)) return;
    if (product.images.length >= MAX_IMAGES_PER_PRODUCT) {
      setImageError(`Maximum ${MAX_IMAGES_PER_PRODUCT} images allowed per product.`);
      return;
    }
    setImageError("");
    patch({ images: [...product.images, stored] });
  };

  const handleCleanExistingImage = async (imgIdx: number) => {
    const targetUrl = product.images[imgIdx];
    if (!targetUrl) return;
    setCleaningIndex(imgIdx);
    setImageError("");
    try {
      const res = await removeBackgroundFromAssetUrl(targetUrl);
      const nextImages = [...product.images];
      nextImages[imgIdx] = toStoredAssetPath(res.url);
      patch({ images: nextImages });
    } catch (err) {
      setImageError(
        err instanceof Error
          ? err.message
          : "Background removal failed for this image.",
      );
    } finally {
      setCleaningIndex(null);
    }
  };

  const handleUploadAndClean = async (file: File | undefined) => {
    if (!file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setImageError(validationErr);
      return;
    }
    if (product.images.length >= MAX_IMAGES_PER_PRODUCT) {
      setImageError(`Maximum ${MAX_IMAGES_PER_PRODUCT} images allowed per product.`);
      return;
    }
    setUploadingClean(true);
    setImageError("");
    try {
      const res = await removeBackgroundFile(file);
      patch({ images: [...product.images, toStoredAssetPath(res.url)] });
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Could not process uploaded image.",
      );
    } finally {
      setUploadingClean(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSpecChange = (specIdx: number, field: "key" | "value", val: string) => {
    const next = product.specifications.map((row, idx) =>
      idx === specIdx ? { ...row, [field]: val } : row,
    );
    patch({ specifications: next });
  };

  const handleAddSpec = () => {
    patch({
      specifications: [...product.specifications, { key: "", value: "" }],
    });
  };

  const handleRemoveSpec = (specIdx: number) => {
    patch({
      specifications: product.specifications.filter((_, idx) => idx !== specIdx),
    });
  };

  const handleAddFeature = () => {
    const trimmed = newFeature.trim();
    if (!trimmed) return;
    patch({ features: [...product.features, trimmed] });
    setNewFeature("");
  };

  const handleRemoveFeature = (featIdx: number) => {
    patch({ features: product.features.filter((_, idx) => idx !== featIdx) });
  };

  const filteredPool = imagePool.filter((item) =>
    poolFilter === "all" ? true : item.source === poolFilter,
  );

  const primaryThumb = resolveAssetUrl(product.images[0]);

  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs transition ${
        product.selected
          ? "border-brand-border ring-1 ring-brand/15"
          : "border-slate-200 opacity-80"
      }`}
    >
      {/* Card Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={product.selected}
            aria-label={`Select ${product.productName || "product"} for saving`}
            onClick={() => patch({ selected: !product.selected })}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              product.selected
                ? "border-brand bg-brand text-white"
                : "border-slate-300 bg-white text-transparent hover:border-brand"
            }`}
          >
            <Check className="h-3.5 w-3.5" />
          </button>

          {primaryThumb ? (
            <img
              src={primaryThumb}
              alt={product.productName}
              className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 bg-checkerboard object-contain p-0.5"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-[10px] font-semibold text-slate-400">
              No img
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-bold text-heading">
                {product.productName || "Untitled Product"}
              </span>
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                {product.category || "General"}
              </span>
              {product.price && (
                <span className="rounded-full bg-ok-bg px-2 py-0.5 text-[11px] font-bold text-ok">
                  {product.price}
                </span>
              )}
              {product.pages.length > 0 && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  Page {product.pages.join(", ")}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted">
              {product.model ? `Model: ${product.model} · ` : ""}
              {product.images.length}/{MAX_IMAGES_PER_PRODUCT} photos ·{" "}
              {product.specifications.filter((s) => s.key.trim()).length} specs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
          >
            {expanded ? (
              <>
                Collapse <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Edit Details <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onRemoveDraft}
            title="Discard extracted product draft"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-red-300 hover:bg-danger-bg hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Expandable Full Editor + Image Gallery & Background Removal */}
      {expanded && (
        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
          {/* Left 7 columns: Structured Product Details */}
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">
                  Product Name *
                </span>
                <input
                  type="text"
                  value={product.productName}
                  onChange={(e) => patch({ productName: e.target.value })}
                  placeholder="e.g. Heavy Duty Brass Coupler"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-700">
                  Category
                </span>
                <select
                  value={
                    (BROCHURE_CATEGORIES as readonly string[]).includes(
                      product.category,
                    )
                      ? product.category
                      : "__custom__"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      patch({ category: e.target.value });
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                >
                  {BROCHURE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {!(BROCHURE_CATEGORIES as readonly string[]).includes(
                    product.category,
                  ) && (
                    <option value="__custom__">
                      {product.category || "Custom"}
                    </option>
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-700">
                  Model / Part Code
                </span>
                <input
                  type="text"
                  value={product.model}
                  onChange={(e) => patch({ model: e.target.value })}
                  placeholder="Auto-generated if left blank"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">
                  Price / MRP
                </span>
                <input
                  type="text"
                  value={product.price}
                  onChange={(e) => patch({ price: e.target.value })}
                  placeholder="e.g. ₹15,999 or $240 (optional)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">
                  Description
                </span>
                <textarea
                  rows={3}
                  value={product.description}
                  onChange={(e) => patch({ description: e.target.value })}
                  placeholder="Product overview and buyer-facing description..."
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </label>
            </div>

            {/* Specifications Key-Value Editor */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                  Specifications ({product.specifications.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddSpec}
                  className="inline-flex items-center gap-1 rounded-md border border-brand-border bg-white px-2 py-1 text-[11px] font-semibold text-brand transition hover:bg-brand-soft"
                >
                  <Plus className="h-3 w-3" /> Add Spec
                </button>
              </div>

              {product.specifications.length === 0 ? (
                <p className="mt-2 text-xs text-muted">
                  No structured specifications extracted. Click &ldquo;Add Spec&rdquo; to
                  include dimensions, materials, or ratings.
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {product.specifications.map((row, specIdx) => (
                    <div key={specIdx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={row.key}
                        onChange={(e) =>
                          handleSpecChange(specIdx, "key", e.target.value)
                        }
                        placeholder="Attribute (e.g. Power)"
                        className="w-2/5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                      />
                      <input
                        type="text"
                        value={row.value}
                        onChange={(e) =>
                          handleSpecChange(specIdx, "value", e.target.value)
                        }
                        placeholder="Value (e.g. 5 kW)"
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSpec(specIdx)}
                        aria-label="Remove specification"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-danger-bg hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Key Features Editor */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <span className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                Key Features ({product.features.length})
              </span>
              {product.features.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {product.features.map((feat, featIdx) => (
                    <span
                      key={featIdx}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                    >
                      {feat}
                      <button
                        type="button"
                        onClick={() => handleRemoveFeature(featIdx)}
                        aria-label={`Remove feature ${feat}`}
                        className="text-slate-400 hover:text-danger"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={newFeature}
                  onChange={(e) => setNewFeature(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddFeature();
                    }
                  }}
                  placeholder="Add a product feature and press Enter..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                />
                <button
                  type="button"
                  onClick={handleAddFeature}
                  className="rounded-lg border border-brand-border bg-white px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 columns: Product Images + Background Removal + Image Pool */}
          <div className="space-y-3 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                  Product Photos ({product.images.length}/{MAX_IMAGES_PER_PRODUCT})
                </h4>
                <p className="text-[11px] text-muted">
                  First photo becomes the primary catalog thumbnail.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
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
                    product.images.length >= MAX_IMAGES_PER_PRODUCT
                  }
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload a photo and automatically remove its background"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-brand hover:text-brand disabled:opacity-50"
                >
                  {uploadingClean ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Upload + Clean BG
                </button>
                {imagePool.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPoolOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      poolOpen
                        ? "border-brand bg-brand text-white"
                        : "border-brand-border bg-brand-soft text-brand hover:bg-brand hover:text-white"
                    }`}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    Image Pool ({imagePool.length})
                  </button>
                )}
              </div>
            </div>

            {imageError && (
              <div className="rounded-lg border border-red-200 bg-danger-bg px-3 py-2 text-xs text-danger">
                {imageError}
              </div>
            )}

            {/* Current Assigned Images */}
            {product.images.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                <ImagePlus className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-600">
                  No photos assigned yet
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Pick from the Brochure Image Pool or upload an image.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {product.images.map((imgPath, imgIdx) => {
                  const resolved = resolveAssetUrl(imgPath);
                  const isCleaning = cleaningIndex === imgIdx;
                  const isBgRemoved = imgPath.includes("bg-removed");
                  return (
                    <div
                      key={`${imgPath}-${imgIdx}`}
                      className={`group relative overflow-hidden rounded-xl border bg-white ${
                        imgIdx === 0
                          ? "border-brand ring-1 ring-brand/20"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="relative flex aspect-square items-center justify-center bg-checkerboard p-2">
                        <img
                          src={resolved}
                          alt={`${product.productName} photo ${imgIdx + 1}`}
                          className="max-h-full max-w-full object-contain"
                        />
                        {imgIdx === 0 && (
                          <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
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
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-900/55 text-white backdrop-blur-[1px]">
                            <Loader2 className="h-5 w-5 animate-spin" />
                            <span className="text-[11px] font-semibold">
                              Cleaning BG...
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1 border-t border-slate-100 bg-white px-2 py-1.5">
                        <button
                          type="button"
                          disabled={isCleaning}
                          onClick={() => void handleCleanExistingImage(imgIdx)}
                          title="Remove background via POST /api/remove-background"
                          className="inline-flex items-center gap-1 rounded-md bg-brand-soft px-2 py-1 text-[10.5px] font-semibold text-brand transition hover:bg-brand hover:text-white disabled:opacity-50"
                        >
                          <Eraser className="h-3 w-3" />
                          Clean BG
                        </button>

                        <div className="flex items-center gap-0.5">
                          {imgIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSetPrimary(imgIdx)}
                              title="Make primary image"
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
                                `${product.productName} · Photo ${imgIdx + 1}`,
                                isBgRemoved,
                              )
                            }
                            title="Zoom photo"
                            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveImage(imgIdx)}
                            title="Remove photo"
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

            {/* Interactive Image Pool Picker */}
            {poolOpen && imagePool.length > 0 && (
              <div className="rounded-xl border border-brand-border bg-brand-soft/35 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-brand">
                    <Sparkles className="h-3.5 w-3.5" />
                    Extracted Brochure Image Pool
                  </span>
                  <div className="flex gap-1">
                    {(["all", "embedded", "page"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setPoolFilter(tab)}
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold capitalize transition ${
                          poolFilter === tab
                            ? "bg-brand text-white"
                            : "bg-white text-slate-600 hover:text-brand"
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="scrollbar-subtle grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pr-1">
                  {filteredPool.map((item) => {
                    const stored = toStoredAssetPath(item.url);
                    const alreadyAdded = product.images.includes(stored);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={
                          alreadyAdded ||
                          product.images.length >= MAX_IMAGES_PER_PRODUCT
                        }
                        onClick={() => handleAddPoolImage(item.url)}
                        className={`group relative overflow-hidden rounded-lg border bg-white p-1 text-left transition ${
                          alreadyAdded
                            ? "border-ok bg-ok-bg/40"
                            : "border-slate-200 hover:border-brand"
                        }`}
                      >
                        <div className="flex aspect-square items-center justify-center bg-slate-50">
                          <img
                            src={resolveAssetUrl(item.url)}
                            alt={`Page ${item.pageNumber} ${item.source}`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between px-0.5 text-[10px] font-semibold text-slate-600">
                          <span>P{item.pageNumber}</span>
                          <span className="capitalize">
                            {alreadyAdded ? "Added" : item.source}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
