import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  ImageIcon,
  Package,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import {
  deleteBrochure,
  resolveAssetUrl,
  type BrochureRecord,
  type ProductRecord,
} from "../lib/brochure-api";
import { formatDateTime, formatShortDate } from "../lib/format";
import ConfirmDialog from "./ConfirmDialog";

export interface BrochuresPageProps {
  brochures: BrochureRecord[];
  products: ProductRecord[];
  loading: boolean;
  error: string;
  searchQuery: string;
  selectedBrochure: BrochureRecord | null;
  onSelectBrochure: (brochure: BrochureRecord | null) => void;
  onImportClick: () => void;
  onOpenProduct: (product: ProductRecord) => void;
  onBrochureDeleted: (deletedId: number) => void;
  onZoomImage: (url: string, caption: string, checkerboard?: boolean) => void;
}

export default function BrochuresPage({
  brochures,
  products,
  loading,
  error,
  searchQuery,
  selectedBrochure,
  onSelectBrochure,
  onImportClick,
  onOpenProduct,
  onBrochureDeleted,
  onZoomImage,
}: BrochuresPageProps) {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showRawText, setShowRawText] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BrochureRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of brochures) {
      const cat = b.category || "General";
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [brochures]);

  const productsBySource = useMemo(() => {
    const map = new Map<string, ProductRecord[]>();
    for (const p of products) {
      const key = p.sourceFileName || "";
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    }
    return map;
  }, [products]);

  const filteredBrochures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return brochures.filter((b) => {
      if (selectedCategory !== "All" && b.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        b.fileName.toLowerCase().includes(q) ||
        (b.title || "").toLowerCase().includes(q) ||
        (b.description || "").toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        String(b._id) === q
      );
    });
  }, [brochures, selectedCategory, searchQuery]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      await deleteBrochure(deleteTarget._id);
      if (selectedBrochure?._id === deleteTarget._id) {
        onSelectBrochure(null);
      }
      onBrochureDeleted(deleteTarget._id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not delete brochure.",
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const linkedProductsForSelected = selectedBrochure
    ? productsBySource.get(selectedBrochure.fileName) || []
    : [];

  return (
    <div className="space-y-5">
      {/* Page Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
            Business Catalog · Brochure History
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-heading">
            Processed Brochures ({brochures.length})
          </h1>
          <p className="mt-1 text-sm text-muted">
            Review every PDF and catalog image processed by BrochureIQ, inspect
            rendered pages and extracted OCR text, and jump to linked products.
          </p>
        </div>

        <button
          type="button"
          onClick={onImportClick}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-brand-hover"
        >
          <FileUp className="h-4 w-4" />
          Import New Brochure
        </button>
      </div>

      {/* Category Filter Strip */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-white p-3.5 shadow-xs">
          <button
            type="button"
            onClick={() => setSelectedCategory("All")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              selectedCategory === "All"
                ? "bg-brand text-white"
                : "bg-slate-100 text-slate-700 hover:bg-brand-soft hover:text-brand"
            }`}
          >
            All ({brochures.length})
          </button>
          {categories.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                selectedCategory === cat
                  ? "bg-brand text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-brand-soft hover:text-brand"
              }`}
            >
              {cat} ({count})
            </button>
          ))}
        </div>
      )}

      {(error || actionError) && (
        <div className="rounded-xl border border-red-200 bg-danger-bg px-4 py-3 text-sm text-danger">
          {error || actionError}
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-line bg-white"
            />
          ))}
        </div>
      )}

      {!loading && filteredBrochures.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <BookOpen className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-heading">
            {brochures.length === 0
              ? "No brochures imported yet"
              : "No brochures match your filter"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted">
            Processed brochures appear here automatically after running AI extraction.
          </p>
          {brochures.length === 0 && (
            <button
              type="button"
              onClick={onImportClick}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-hover"
            >
              <FileUp className="h-4 w-4" />
              Import First Brochure
            </button>
          )}
        </div>
      )}

      {!loading && filteredBrochures.length > 0 && (
        <div className="space-y-3">
          {filteredBrochures.map((brochure) => {
            const linked = productsBySource.get(brochure.fileName) || [];
            const firstThumb = resolveAssetUrl(brochure.extractedImages[0]);
            return (
              <article
                key={brochure._id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-white p-4 shadow-xs transition hover:border-brand sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRawText(false);
                      onSelectBrochure(brochure);
                    }}
                    className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {firstThumb ? (
                      <img
                        src={firstThumb}
                        alt={brochure.fileName}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FileText className="h-6 w-6 text-slate-300" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowRawText(false);
                          onSelectBrochure(brochure);
                        }}
                        className="truncate text-left text-base font-bold text-heading hover:text-brand"
                      >
                        {brochure.title || brochure.fileName}
                      </button>
                      <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand">
                        {brochure.category}
                      </span>
                      <span className="font-mono text-[11px] text-muted">
                        #{brochure._id}
                      </span>
                    </div>

                    <p className="mt-0.5 truncate text-xs text-muted">
                      File: {brochure.fileName}
                    </p>

                    {brochure.description && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                        {brochure.description}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-medium text-muted">
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="h-3.5 w-3.5 text-brand" />
                        {brochure.extractedImages.length} extracted page
                        {brochure.extractedImages.length === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-ok" />
                        {linked.length} saved product
                        {linked.length === 1 ? "" : "s"}
                      </span>
                      <span>Uploaded {formatShortDate(brochure.uploadDate)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRawText(false);
                      onSelectBrochure(brochure);
                    }}
                    className="rounded-lg bg-brand-soft px-3.5 py-2 text-xs font-bold text-brand transition hover:bg-brand hover:text-white"
                  >
                    Inspect Brochure
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(brochure)}
                    title={`Delete brochure ${brochure.fileName}`}
                    className="rounded-lg border border-slate-200 p-2 text-slate-400 transition hover:border-red-200 hover:bg-danger-bg hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Brochure Detail Drawer */}
      {selectedBrochure && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Brochure details"
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelectBrochure(null);
          }}
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
                  Brochure Record #{selectedBrochure._id}
                </p>
                <h2 className="truncate text-lg font-extrabold text-heading">
                  {selectedBrochure.title || selectedBrochure.fileName}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedBrochure)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger-bg"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => onSelectBrochure(null)}
                  aria-label="Close brochure drawer"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="scrollbar-subtle flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {/* Meta pills */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-brand-soft px-3 py-1 font-bold text-brand">
                  {selectedBrochure.category}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
                  {selectedBrochure.fileName}
                </span>
                <span className="text-muted">
                  Processed {formatDateTime(selectedBrochure.uploadDate)}
                </span>
              </div>

              {selectedBrochure.description && (
                <section>
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                    Summary
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink">
                    {selectedBrochure.description}
                  </p>
                </section>
              )}

              {/* Linked Products from My Products */}
              <section>
                <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                  Saved Products from This Brochure (
                  {linkedProductsForSelected.length})
                </h3>
                {linkedProductsForSelected.length === 0 ? (
                  <p className="mt-1.5 text-xs text-muted">
                    No products in My Products currently reference{" "}
                    <code className="font-mono">{selectedBrochure.fileName}</code>.
                  </p>
                ) : (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {linkedProductsForSelected.map((prod) => (
                      <button
                        key={prod._id}
                        type="button"
                        onClick={() => {
                          onSelectBrochure(null);
                          onOpenProduct(prod);
                        }}
                        className="flex items-center gap-2.5 rounded-xl border border-line bg-slate-50/70 p-2.5 text-left transition hover:border-brand hover:bg-brand-soft/30"
                      >
                        <Package className="h-4 w-4 shrink-0 text-brand" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-heading">
                            {prod.productName}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            #{prod._id} · {prod.category}
                            {prod.price ? ` · ${prod.price}` : ""}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Extracted Page Images */}
              {selectedBrochure.extractedImages.length > 0 && (
                <section>
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                    Extracted Page Images (
                    {selectedBrochure.extractedImages.length})
                  </h3>
                  <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {selectedBrochure.extractedImages.map((imgUrl, idx) => {
                      const resolved = resolveAssetUrl(imgUrl);
                      return (
                        <button
                          key={`${imgUrl}-${idx}`}
                          type="button"
                          onClick={() =>
                            onZoomImage(
                              resolved,
                              `${selectedBrochure.fileName} · Extracted Page ${idx + 1}`,
                            )
                          }
                          className="group relative overflow-hidden rounded-xl border border-line bg-slate-50 p-1.5 transition hover:border-brand"
                        >
                          <img
                            src={resolved}
                            alt={`Extracted page ${idx + 1}`}
                            loading="lazy"
                            className="aspect-[3/4] w-full rounded-lg object-contain"
                          />
                          <span className="absolute right-2 bottom-2 rounded-md bg-slate-900/70 p-1 text-white opacity-90 group-hover:bg-brand">
                            <ZoomIn className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Specifications */}
              {selectedBrochure.specifications.length > 0 && (
                <section>
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                    Extracted Specifications (
                    {selectedBrochure.specifications.length})
                  </h3>
                  <ul className="mt-2 space-y-1">
                    {selectedBrochure.specifications.map((spec, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-ink"
                      >
                        {spec}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Additional Sections */}
              {selectedBrochure.additionalSections.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-bold tracking-wider text-muted uppercase">
                    Additional Sections
                  </h3>
                  {selectedBrochure.additionalSections.map((sec, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-line bg-slate-50 p-3 text-xs"
                    >
                      {sec.heading && (
                        <p className="font-bold text-heading">{sec.heading}</p>
                      )}
                      {sec.content && (
                        <p className="mt-1 whitespace-pre-line text-muted">
                          {sec.content}
                        </p>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {/* Collapsible Raw OCR Text */}
              {selectedBrochure.extractedText && (
                <section className="rounded-xl border border-line bg-slate-50 p-3.5">
                  <button
                    type="button"
                    onClick={() => setShowRawText((prev) => !prev)}
                    className="flex w-full items-center justify-between text-xs font-bold text-heading"
                  >
                    <span>Raw OCR Extracted Text</span>
                    {showRawText ? (
                      <ChevronUp className="h-4 w-4 text-muted" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted" />
                    )}
                  </button>
                  {showRawText && (
                    <pre className="scrollbar-subtle mt-3 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-200">
                      {selectedBrochure.extractedText}
                    </pre>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Brochure Record?"
        description={`Delete "${deleteTarget?.title || deleteTarget?.fileName || ""}" from brochure history? Saved products in My Products will remain intact.`}
        confirmLabel="Delete Brochure"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
