import { useState, type FormEvent, type ReactNode } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileUp,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { API_BASE_URL, type ReadinessResponse } from "../lib/brochure-api";

export type NavSection =
  | "overview"
  | "products"
  | "import"
  | "brochures"
  | "studio";

export interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  globalSearch: string;
  onGlobalSearchChange: (value: string) => void;
  onGlobalSearchSubmit: () => void;
  productCount: number;
  brochureCount: number;
  readiness: ReadinessResponse | null;
  readinessState: "checking" | "ready" | "degraded" | "offline";
  onRefreshAll: () => void;
  refreshing: boolean;
  children: ReactNode;
}

interface NavItemDef {
  id: NavSection;
  label: string;
  shortHint: string;
  icon: typeof LayoutDashboard;
  badge?: string | number;
  highlight?: boolean;
}

export default function AppShell({
  activeSection,
  onNavigate,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  productCount,
  brochureCount,
  readiness,
  readinessState,
  onRefreshAll,
  refreshing,
  children,
}: AppShellProps) {
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: NavItemDef[] = [
    {
      id: "overview",
      label: "Dashboard",
      shortHint: "Business Catalog Overview",
      icon: LayoutDashboard,
    },
    {
      id: "products",
      label: "My Products",
      shortHint: "Saved BONC Catalog Listings",
      icon: Package,
      badge: productCount,
    },
    {
      id: "import",
      label: "Import Brochure",
      shortHint: "Add Brochure / AI Catalog Import",
      icon: FileUp,
      badge: "AI",
      highlight: true,
    },
    {
      id: "brochures",
      label: "Brochure History",
      shortHint: "Processed PDFs & Extracted Assets",
      icon: BookOpen,
      badge: brochureCount,
    },
    {
      id: "studio",
      label: "Background Studio",
      shortHint: "Product Image Cleanup (rembg)",
      icon: Sparkles,
    },
  ];

  const handleNavClick = (section: NavSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
  };

  const handleSearchFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onGlobalSearchSubmit();
  };

  const statusMeta = {
    checking: {
      label: "Checking API",
      pill: "bg-slate-100 text-slate-600 border-slate-200",
      dot: "bg-amber-500",
    },
    ready: {
      label: "API Ready",
      pill: "bg-ok-bg text-ok border-emerald-200",
      dot: "bg-ok",
    },
    degraded: {
      label: "Not Ready",
      pill: "bg-warn-bg text-warn border-amber-200",
      dot: "bg-amber-500",
    },
    offline: {
      label: "API Offline",
      pill: "bg-danger-bg text-danger border-red-200",
      dot: "bg-danger",
    },
  }[readinessState];

  const readinessTooltip = readiness
    ? `Database: ${readiness.checks.database} · Uploads: ${readiness.checks.uploads} · Background Removal: ${readiness.checks.backgroundRemoval}`
    : `Backend target: ${API_BASE_URL}`;

  const renderSidebarNav = (expanded: boolean) => (
    <div className="flex h-full flex-col">
      {/* Business Workspace Badge */}
      <div
        className={`flex items-center gap-3 px-3 pt-4 pb-3 ${
          expanded ? "justify-between" : "justify-center"
        }`}
      >
        <div
          className={`flex items-center gap-2.5 overflow-hidden ${
            expanded ? "" : "justify-center"
          }`}
          title="BONC Business Catalog Hub"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sm font-extrabold tracking-tight text-white ring-1 ring-white/25">
            IQ
          </span>
          {expanded && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">
                Business Hub
              </p>
              <p className="truncate text-[11px] font-medium text-blue-100/85">
                BrochureIQ Catalog
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Primary Business Navigation Group (mirroring boncnetwork.com Business sidebar) */}
      <nav
        aria-label="Business Catalog Navigation"
        className="scrollbar-subtle flex flex-1 flex-col gap-1 overflow-y-auto px-2.5 pt-2 pb-4"
      >
        {expanded && (
          <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-blue-100/75 uppercase">
            Business Catalog
          </p>
        )}

        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  title={expanded ? item.shortHint : `${item.label} — ${item.shortHint}`}
                  onClick={() => handleNavClick(item.id)}
                  className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors duration-150 ${
                    expanded ? "justify-start" : "justify-center"
                  } ${
                    isActive
                      ? "bg-brand-soft text-brand shadow-xs"
                      : "text-white/92 hover:bg-brand-soft hover:text-brand"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 transition-colors ${
                      isActive
                        ? "text-brand"
                        : "text-white/90 group-hover:text-brand"
                    }`}
                  />
                  {expanded && (
                    <>
                      <span className="flex-1 truncate text-left">
                        {item.label}
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            item.highlight
                              ? isActive
                                ? "bg-brand text-white"
                                : "bg-bonc-orange text-white"
                              : isActive
                                ? "bg-brand/12 text-brand"
                                : "bg-white/15 text-white group-hover:bg-brand/12 group-hover:text-brand"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {/* Contextual Integration Note */}
        {expanded && (
          <div className="mt-6 rounded-xl border border-white/15 bg-white/10 p-3 text-xs text-blue-50">
            <p className="font-semibold text-white">Catalog Automation</p>
            <p className="mt-1 leading-relaxed text-blue-100/90">
              Upload multi-page PDF brochures or flyers to auto-extract products,
              specs, and clean transparent photos into My Products.
            </p>
          </div>
        )}
      </nav>

      {/* Bottom Sidebar Utilities */}
      <div className="border-t border-white/15 px-2.5 py-3">
        <a
          href="https://www.boncnetwork.com"
          target="_blank"
          rel="noopener noreferrer"
          title="Open BONC Network"
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-blue-100 transition hover:bg-white/12 hover:text-white ${
            expanded ? "justify-start" : "justify-center"
          }`}
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          {expanded && <span className="truncate">boncnetwork.com</span>}
        </a>

        <button
          type="button"
          onClick={() => setSidebarExpanded((prev) => !prev)}
          title={expanded ? "Collapse sidebar" : "Expand sidebar"}
          className={`mt-1 hidden w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-blue-100 transition hover:bg-white/12 hover:text-white md:flex ${
            expanded ? "justify-start" : "justify-center"
          }`}
        >
          {expanded ? (
            <>
              <ChevronLeft className="h-4 w-4 shrink-0" />
              <span>Collapse sidebar</span>
            </>
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      {/* Top White BONC Navigation Header */}
      <header className="sticky top-0 z-30 w-full border-b border-brand-soft bg-white shadow-[0_1px_4px_rgba(17,24,39,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-6">
          {/* Left: Mobile Menu + Brand Wordmark */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-700 transition hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <a
              href="#/overview"
              onClick={(e) => {
                e.preventDefault();
                handleNavClick("overview");
              }}
              className="flex items-baseline gap-2.5 no-underline"
            >
              <span
                className="font-display text-2xl font-extrabold tracking-tight"
                aria-label="BONC"
              >
                <span className="text-[#1c3f8f]">B</span>
                <span className="text-[#3a9a3a]">O</span>
                <span className="text-[#d9432f]">N</span>
                <span className="text-[#2d8fc4]">C</span>
              </span>
              <span className="hidden text-xs font-semibold text-muted sm:inline">
                Network · <span className="text-brand">BrochureIQ</span>
              </span>
            </a>
          </div>

          {/* Center: BONC Signature Rounded-Full Search Pill */}
          <form
            role="search"
            onSubmit={handleSearchFormSubmit}
            className="order-3 flex h-10 w-full items-center gap-2 rounded-full border border-slate-200 bg-white pr-1.5 pl-3.5 transition hover:border-blue-300 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15 md:order-2 md:max-w-md lg:max-w-lg"
          >
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              aria-label="Search products, models, categories, or brochures"
              placeholder="Search products, models, categories, or brochures..."
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-slate-400"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => onGlobalSearchChange("")}
                aria-label="Clear search"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-brand-soft px-3 text-xs font-semibold text-brand transition hover:bg-brand hover:text-white"
            >
              Search
            </button>
          </form>

          {/* Right: API Endpoint Chip, Live Readiness Status, Primary CTA */}
          <div className="order-2 flex items-center gap-2 md:order-3">
            <div
              className="hidden items-center gap-1.5 rounded-full border border-brand-border bg-white px-2.5 py-1 text-[11px] text-muted xl:inline-flex"
              title={`Connected BrochureIQ backend: ${API_BASE_URL}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              <span>API</span>
              <code className="font-mono text-[11px] font-semibold text-brand">
                {API_BASE_URL}
              </code>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusMeta.pill}`}
              title={readinessTooltip}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
              <span className="hidden sm:inline">{statusMeta.label}</span>
              <button
                type="button"
                onClick={onRefreshAll}
                disabled={refreshing}
                title="Refresh backend status and catalog data"
                aria-label="Refresh backend status and catalog data"
                className="ml-0.5 rounded-full p-0.5 transition hover:bg-black/5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleNavClick("import")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-hover sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Import Brochure</span>
              <span className="sm:hidden">Import</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout: Collapsible Brand-Blue Sidebar + Scrollable Content */}
      <div className="flex min-h-0 flex-1">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-[1px] md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Mobile Drawer Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-68 bg-brand text-white shadow-2xl transition-transform duration-250 ease-in-out md:hidden ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-end px-3 pt-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="h-[calc(100%-48px)]">{renderSidebarNav(true)}</div>
        </aside>

        {/* Desktop Collapsible Sidebar (mirrors boncnetwork.com bg-brand sidebar) */}
        <aside
          className={`sticky top-[57px] hidden h-[calc(100vh-57px)] shrink-0 flex-col border-r border-brand-hover/30 bg-brand text-white transition-[width] duration-250 ease-in-out md:flex ${
            sidebarExpanded ? "w-62" : "w-17"
          }`}
        >
          {renderSidebarNav(sidebarExpanded)}
        </aside>

        {/* Workspace Main Content */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 md:px-7">
            {children}
          </div>

          <footer className="mt-auto border-t border-brand/10 bg-brand-soft/25 px-4 py-4 text-xs text-muted md:px-7">
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-2">
              <span>
                <strong className="font-semibold text-heading">BONC Network</strong>{" "}
                · Business Catalog &amp; BrochureIQ AI Importer
              </span>
              <span>
                Upload &amp; Preview · OCR + AI Extraction · Background Cleanup · Product Library
              </span>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
