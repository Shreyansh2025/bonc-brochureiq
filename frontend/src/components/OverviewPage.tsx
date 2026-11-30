import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileUp,
  ImageIcon,
  Layers,
  Package,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import {
  resolveAssetUrl,
  type BrochureRecord,
  type ProductRecord,
  type ReadinessResponse,
} from "../lib/brochure-api";
import { formatShortDate } from "../lib/format";
import type { NavSection } from "./AppShell";

export interface OverviewPageProps {
  products: ProductRecord[];
  brochures: BrochureRecord[];
  loading: boolean;
  readiness: ReadinessResponse | null;
  readinessState: "checking" | "ready" | "degraded" | "offline";
  onNavigate: (section: NavSection) => void;
  onOpenProduct: (product: ProductRecord) => void;
  onOpenBrochure: (brochure: BrochureRecord) => void;
}

export default function OverviewPage({
  products,
  brochures,
  loading,
  readiness,
  readinessState,
  onNavigate,
  onOpenProduct,
  onOpenBrochure,
}: OverviewPageProps) {
  const uniqueCategories = Array.from(
    new Set(products.map((p) => p.category).filter(Boolean)),
  );
  const recentProducts = products.slice(0, 6);
  const recentBrochures = brochures.slice(0, 5);

  const bgState = readiness?.checks.backgroundRemoval || "pending";
  const bgLabel =
    bgState === "ready"
      ? "Warmed Up (u2netp)"
      : bgState === "failed"
        ? "Lazy Fallback"
        : readinessState === "offline"
          ? "Backend Offline"
          : "Warming Up...";

  return (
    <div className="space-y-6">
      {/* Hero Banner: Natural entry point for Add Brochure / Import Catalog inside BONC Business Hub */}
      <section className="relative overflow-hidden rounded-2xl border border-brand-border bg-gradient-to-br from-brand via-brand to-brand-light p-6 text-white shadow-sm md:p-8">
        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-blue-50 ring-1 ring-white/20">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              BONC Business Hub · AI Catalog Ingestion
            </div>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white md:text-3xl">
              Add Brochures &amp; Import Your Product Catalog
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-blue-100 md:text-[15px]">
              Skip manual listing entry. Upload any product brochure (PDF, JPG, or PNG),
              select the pages you want to parse, let BrochureIQ extract structured products
              and photos with OCR + AI, clean image backgrounds, and publish straight to{" "}
              <strong className="font-semibold text-white">My Products</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("import")}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-brand shadow-md transition hover:bg-brand-soft"
            >
              <UploadCloud className="h-4 w-4" />
              Import Brochure
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("products")}
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <Package className="h-4 w-4" />
              Manage My Products
            </button>
          </div>
        </div>

        {/* 3-Step Workflow Strip */}
        <div className="relative z-10 mt-6 grid gap-3 border-t border-white/15 pt-5 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-xl bg-white/10 px-3.5 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-extrabold text-brand">
              1
            </span>
            <div>
              <p className="text-xs font-bold text-white">Upload &amp; Pick Pages</p>
              <p className="mt-0.5 text-xs text-blue-100/90">
                Preview PDF thumbnails and check only the catalog pages you need.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl bg-white/10 px-3.5 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-extrabold text-brand">
              2
            </span>
            <div>
              <p className="text-xs font-bold text-white">AI Extract &amp; Clean Photos</p>
              <p className="mt-0.5 text-xs text-blue-100/90">
                Review specs, swap photos from the image pool, and remove backgrounds.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl bg-white/10 px-3.5 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-extrabold text-brand">
              3
            </span>
            <div>
              <p className="text-xs font-bold text-white">Publish to My Products</p>
              <p className="mt-0.5 text-xs text-blue-100/90">
                Save verified products to SQL Server and keep your catalog current.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate("products")}
          className="group flex flex-col gap-1.5 rounded-xl border border-line bg-white p-5 text-left shadow-xs transition hover:border-brand hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-muted uppercase">
              My Products
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Package className="h-4 w-4" />
            </span>
          </div>
          <strong className="font-display text-2xl font-extrabold text-heading tabular-nums">
            {loading ? "—" : products.length.toLocaleString()}
          </strong>
          <span className="text-xs text-muted group-hover:text-brand">
            Saved catalog listings →
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("brochures")}
          className="group flex flex-col gap-1.5 rounded-xl border border-line bg-white p-5 text-left shadow-xs transition hover:border-brand hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-muted uppercase">
              Imported Brochures
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <BookOpen className="h-4 w-4" />
            </span>
          </div>
          <strong className="font-display text-2xl font-extrabold text-heading tabular-nums">
            {loading ? "—" : brochures.length.toLocaleString()}
          </strong>
          <span className="text-xs text-muted group-hover:text-brand">
            View brochure history →
          </span>
        </button>

        <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-muted uppercase">
              Active Categories
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <strong className="font-display text-2xl font-extrabold text-heading tabular-nums">
            {loading ? "—" : uniqueCategories.length}
          </strong>
          <span className="truncate text-xs text-muted">
            {uniqueCategories.length > 0
              ? uniqueCategories.slice(0, 3).join(", ")
              : "No categories saved yet"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("studio")}
          className="group flex flex-col gap-1.5 rounded-xl border border-line bg-white p-5 text-left shadow-xs transition hover:border-brand hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-muted uppercase">
              Background Cleaner
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ok-bg text-ok">
              <Sparkles className="h-4 w-4" />
            </span>
          </div>
          <strong className="font-display text-lg font-extrabold text-heading">
            {bgLabel}
          </strong>
          <span className="text-xs text-muted group-hover:text-brand">
            Open Background Studio →
          </span>
        </button>
      </section>

      {/* Two-Column Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Products (7 cols) */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
                Catalog Listings
              </p>
              <h2 className="text-lg font-bold text-heading">
                Recently Saved Products
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("products")}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
            >
              View All ({products.length})
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-xl border border-slate-100 bg-slate-50"
                />
              ))}
            </div>
          ) : recentProducts.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Package className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-heading">
                No products saved yet
              </h3>
              <p className="mt-1 max-w-sm text-xs text-muted">
                Import your first PDF catalog or product flyer to automatically populate
                your BONC product library.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("import")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover"
              >
                <FileUp className="h-3.5 w-3.5" />
                Import First Brochure
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {recentProducts.map((product) => {
                const thumb = resolveAssetUrl(
                  product.images[0] || product.imagePath,
                );
                return (
                  <button
                    key={product._id}
                    type="button"
                    onClick={() => onOpenProduct(product)}
                    className="group flex items-center gap-3.5 rounded-xl border border-line bg-white p-3 text-left transition hover:border-brand hover:bg-brand-soft/25"
                  >
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={product.productName}
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <ImageIcon className="h-5 w-5 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-heading group-hover:text-brand">
                        {product.productName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10.5px] font-semibold text-brand">
                          {product.category}
                        </span>
                        {product.price && (
                          <span className="text-xs font-bold text-ok">
                            {product.price}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted">
                        {product.model ? `Model: ${product.model}` : "No model code"} ·{" "}
                        {product.images.length} photo{product.images.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Brochures (5 cols) */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-xs lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
                Processing History
              </p>
              <h2 className="text-lg font-bold text-heading">
                Recent Brochures
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("brochures")}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand-soft"
            >
              All History
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="mt-4 space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-xl border border-slate-100 bg-slate-50"
                />
              ))}
            </div>
          ) : recentBrochures.length === 0 ? (
            <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <BookOpen className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-heading">
                No brochures processed yet
              </h3>
              <p className="mt-1 text-xs text-muted">
                Every processed PDF or catalog image is recorded here with its
                extracted pages and OCR summary.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {recentBrochures.map((brochure) => (
                <button
                  key={brochure._id}
                  type="button"
                  onClick={() => onOpenBrochure(brochure)}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-3 text-left transition hover:border-brand hover:bg-brand-soft/25"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-heading group-hover:text-brand">
                      {brochure.title || brochure.fileName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {brochure.fileName}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        {brochure.category}
                      </span>
                      <span>
                        {brochure.extractedImages.length} page
                        {brochure.extractedImages.length === 1 ? "" : "s"}
                      </span>
                      <span>· {formatShortDate(brochure.uploadDate)}</span>
                    </div>
                  </div>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
