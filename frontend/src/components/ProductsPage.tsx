import { useMemo, useState, type FormEvent } from "react";
import {
  FileUp,
  ImageIcon,
  LayoutGrid,
  List,
  Package,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  deleteProduct,
  resolveAssetUrl,
  type ProductRecord,
} from "../lib/brochure-api";
import { formatShortDate } from "../lib/format";
import ConfirmDialog from "./ConfirmDialog";

export interface ProductsPageProps {
  products: ProductRecord[];
  loading: boolean;
  error: string;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onImportClick: () => void;
  onSelectProduct: (product: ProductRecord) => void;
  onLookupByIdOrSlug: (idOrSlug: string) => void;
  onProductDeleted: (deletedId: number) => void;
}

export default function ProductsPage({
  products,
  loading,
  error,
  searchQuery,
  onSearchQueryChange,
  onImportClick,
  onSelectProduct,
  onLookupByIdOrSlug,
  onProductDeleted,
}: ProductsPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [lookupInput, setLookupInput] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const cat = p.category || "General";
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== "All" && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        (p.model || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.sourceFileName || "").toLowerCase().includes(q) ||
        String(p._id) === q
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const handleLookupSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = lookupInput.trim();
    if (!cleaned) return;
    onLookupByIdOrSlug(cleaned);
    setLookupInput("");
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      await deleteProduct(deleteTarget._id);
      onProductDeleted(deleteTarget._id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to delete product.",
      );
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Heading — Mirrors BONC My Products (/product-listings) with Integrated Import CTA */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
            Business Catalog · My Products
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-heading">
            Product Catalog ({products.length})
          </h1>
          <p className="mt-1 text-sm text-muted">
            Inspect extracted product listings, curate up to 5 photos with
            background cleanup, or import more items from a brochure.
          </p>
        </div>

        <button
          type="button"
          onClick={onImportClick}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-brand-hover"
        >
          <FileUp className="h-4 w-4" />
          Import from Brochure
        </button>
      </div>

      {/* Filters, ID/Slug Direct Lookup, and View Switcher Bar */}
      <section className="space-y-3 rounded-2xl border border-line bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold text-muted">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Category:
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategory("All")}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                selectedCategory === "All"
                  ? "bg-brand text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-brand-soft hover:text-brand"
              }`}
            >
              All ({products.length})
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

          {/* View Mode + Direct ID/Slug Lookup */}
          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={handleLookupSubmit}
              className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 focus-within:border-brand focus-within:bg-white"
            >
              <Search className="ml-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Open by ID or slug..."
                className="w-38 bg-transparent px-2 py-1.5 text-xs text-ink outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={!lookupInput.trim()}
                className="border-l border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft disabled:opacity-40"
              >
                Open
              </button>
            </form>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="Grid view"
                className={`rounded-md p-1.5 transition ${
                  viewMode === "grid"
                    ? "bg-white text-brand shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                title="Table view"
                className={`rounded-md p-1.5 transition ${
                  viewMode === "table"
                    ? "bg-white text-brand shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {searchQuery && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-muted">
            <span>
              Showing{" "}
              <strong className="text-heading">{filteredProducts.length}</strong>{" "}
              match{filteredProducts.length === 1 ? "" : "es"} for &ldquo;
              {searchQuery}&rdquo;
            </span>
            <button
              type="button"
              onClick={() => onSearchQueryChange("")}
              className="font-semibold text-brand hover:underline"
            >
              Clear search
            </button>
          </div>
        )}
      </section>

      {(error || actionError) && (
        <div className="rounded-xl border border-red-200 bg-danger-bg px-4 py-3 text-sm text-danger">
          {error || actionError}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-2xl border border-line bg-white"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && filteredProducts.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Package className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-heading">
            {products.length === 0
              ? "Your product catalog is empty"
              : "No products match your filters"}
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted">
            {products.length === 0
              ? "Upload a PDF or image brochure to extract structured product listings automatically."
              : "Try clearing your search filter or switching back to All categories."}
          </p>
          {products.length === 0 ? (
            <button
              type="button"
              onClick={onImportClick}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-hover"
            >
              <FileUp className="h-4 w-4" />
              Import Brochure
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("All");
                onSearchQueryChange("");
              }}
              className="mt-4 rounded-lg border border-line bg-white px-4 py-2 text-xs font-semibold text-brand hover:bg-brand-soft"
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Grid View */}
      {!loading && filteredProducts.length > 0 && viewMode === "grid" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProducts.map((product) => {
            const primaryImg = resolveAssetUrl(
              product.images[0] || product.imagePath,
            );
            const isBgClean = (product.images[0] || "").includes("bg-removed");
            return (
              <article
                key={product._id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-xs transition hover:border-brand hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => onSelectProduct(product)}
                  className={`relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-slate-100 p-4 ${
                    isBgClean ? "bg-checkerboard" : "bg-slate-50"
                  }`}
                >
                  {primaryImg ? (
                    <img
                      src={primaryImg}
                      alt={product.productName}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain transition duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-300">
                      <ImageIcon className="h-9 w-9" />
                      <span className="text-xs font-medium">No photo</span>
                    </div>
                  )}
                  <span className="absolute top-2.5 left-2.5 rounded-full bg-white/92 px-2.5 py-0.5 text-[11px] font-bold text-brand shadow-xs ring-1 ring-brand/15">
                    {product.category}
                  </span>
                  <span className="absolute right-2.5 bottom-2.5 rounded-full bg-slate-900/70 px-2 py-0.5 text-[10.5px] font-semibold text-white">
                    {product.images.length} photo
                    {product.images.length === 1 ? "" : "s"}
                  </span>
                </button>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="line-clamp-2 text-left text-sm font-bold text-heading transition group-hover:text-brand"
                    >
                      {product.productName}
                    </button>
                    {product.price && (
                      <span className="shrink-0 rounded-md bg-ok-bg px-2 py-0.5 text-xs font-extrabold text-ok">
                        {product.price}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-muted">
                    {product.description || "No description available."}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    {product.model && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                        {product.model}
                      </span>
                    )}
                    <span className="truncate">
                      {product.sourceFileName || "Manual entry"}
                    </span>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand transition hover:bg-brand hover:text-white"
                    >
                      Inspect &amp; Photos
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(product)}
                      title={`Delete ${product.productName}`}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-danger-bg hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Table View */}
      {!loading && filteredProducts.length > 0 && viewMode === "table" && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-slate-50 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Photos</th>
                <th className="px-4 py-3">Source Brochure</th>
                <th className="px-4 py-3">Saved</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => {
                const thumb = resolveAssetUrl(
                  product.images[0] || product.imagePath,
                );
                return (
                  <tr
                    key={product._id}
                    className="border-b border-slate-100 transition hover:bg-brand-soft/20 last:border-b-0"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="flex items-center gap-3 text-left"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={product.productName}
                              className="h-full w-full object-contain p-0.5"
                            />
                          ) : (
                            <ImageIcon className="h-4 w-4 text-slate-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="max-w-xs truncate text-sm font-bold text-heading hover:text-brand">
                            {product.productName}
                          </p>
                          <p className="font-mono text-[11px] text-muted">
                            #{product._id}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-semibold text-brand">
                        {product.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {product.model || "—"}
                    </td>
                    <td className="px-4 py-3 font-bold text-ok">
                      {product.price || "—"}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {product.images.length} / 5
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-muted">
                      {product.sourceFileName || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {formatShortDate(product.createdDate)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="rounded-lg border border-brand-border bg-white px-2.5 py-1 font-semibold text-brand hover:bg-brand-soft"
                        >
                          Manage
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(product)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-danger-bg hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product?"
        description={`Remove "${deleteTarget?.productName || ""}" (#${deleteTarget?._id ?? ""}) from your catalog? This action cannot be undone.`}
        confirmLabel="Delete Product"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
