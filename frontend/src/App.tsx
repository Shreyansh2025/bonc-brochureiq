import { useCallback, useEffect, useState } from "react";
import AppShell, { type NavSection } from "./components/AppShell";
import BackgroundStudioPage from "./components/BackgroundStudioPage";
import BrochureImportPage from "./components/BrochureImportPage";
import BrochuresPage from "./components/BrochuresPage";
import ImageLightbox from "./components/ImageLightbox";
import OverviewPage from "./components/OverviewPage";
import ProductDetailDrawer from "./components/ProductDetailDrawer";
import ProductsPage from "./components/ProductsPage";
import {
  getBackendReadiness,
  listBrochures,
  listProducts,
  type BrochureRecord,
  type ProductRecord,
  type ReadinessResponse,
} from "./lib/brochure-api";

interface ParsedHashRoute {
  section: NavSection;
  productIdOrSlug: string | null;
  brochureId: string | null;
}

function parseHashRoute(hash: string): ParsedHashRoute {
  const cleaned = hash.replace(/^#\/?/, "").trim();
  const [segment, param] = cleaned.split("/").map((s) => decodeURIComponent(s || ""));

  switch (segment) {
    case "products":
      return {
        section: "products",
        productIdOrSlug: param || null,
        brochureId: null,
      };
    case "import":
      return { section: "import", productIdOrSlug: null, brochureId: null };
    case "brochures":
      return {
        section: "brochures",
        productIdOrSlug: null,
        brochureId: param || null,
      };
    case "studio":
      return { section: "studio", productIdOrSlug: null, brochureId: null };
    case "overview":
    default:
      return { section: "overview", productIdOrSlug: null, brochureId: null };
  }
}

function writeHashRoute(section: NavSection, param?: string | number | null): void {
  const nextHash =
    param !== undefined && param !== null && String(param).trim() !== ""
      ? `#/${section}/${encodeURIComponent(String(param))}`
      : `#/${section}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, "", nextHash);
  }
}

export default function App() {
  const initialRoute =
    typeof window !== "undefined"
      ? parseHashRoute(window.location.hash)
      : { section: "overview" as NavSection, productIdOrSlug: null, brochureId: null };

  const [activeSection, setActiveSection] = useState<NavSection>(initialRoute.section);
  const [globalSearch, setGlobalSearch] = useState("");

  // Live backend state
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [readinessState, setReadinessState] = useState<
    "checking" | "ready" | "degraded" | "offline"
  >("checking");
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [productsError, setProductsError] = useState("");
  const [brochures, setBrochures] = useState<BrochureRecord[]>([]);
  const [brochuresError, setBrochuresError] = useState("");
  const [loadingData, setLoadingData] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Active inspection drawers
  const [activeProductIdOrSlug, setActiveProductIdOrSlug] = useState<string | number | null>(
    initialRoute.productIdOrSlug,
  );
  const [activeProductInitial, setActiveProductInitial] = useState<ProductRecord | null>(
    null,
  );
  const [pendingBrochureId, setPendingBrochureId] = useState<string | null>(
    initialRoute.brochureId,
  );
  const [selectedBrochure, setSelectedBrochure] = useState<BrochureRecord | null>(
    null,
  );

  // Shared Lightbox
  const [lightbox, setLightbox] = useState<{
    src: string;
    caption: string;
    checkerboard?: boolean;
  } | null>(null);

  const loadAllData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoadingData(true);

    const [readyRes, prodRes, brochRes] = await Promise.allSettled([
      getBackendReadiness(),
      listProducts(),
      listBrochures(),
    ]);

    if (readyRes.status === "fulfilled") {
      setReadiness(readyRes.value);
      setReadinessState(readyRes.value.status === "ready" ? "ready" : "degraded");
    } else {
      setReadiness(null);
      setReadinessState("offline");
    }

    if (prodRes.status === "fulfilled") {
      setProducts(prodRes.value);
      setProductsError("");
    } else {
      setProductsError(
        prodRes.reason instanceof Error
          ? prodRes.reason.message
          : "Could not load products.",
      );
    }

    if (brochRes.status === "fulfilled") {
      setBrochures(brochRes.value);
      setBrochuresError("");
    } else {
      setBrochuresError(
        brochRes.reason instanceof Error
          ? brochRes.reason.message
          : "Could not load brochure history.",
      );
    }

    setLoadingData(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  // Resolve deep-linked brochure ID once brochure history arrives
  useEffect(() => {
    if (!pendingBrochureId || brochures.length === 0) return;
    const match = brochures.find((b) => String(b._id) === pendingBrochureId);
    if (match) {
      setSelectedBrochure(match);
    }
    setPendingBrochureId(null);
  }, [pendingBrochureId, brochures]);

  // Sync browser hash changes (Back/Forward buttons or manual hash edits)
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash);
      setActiveSection(parsed.section);
      setActiveProductIdOrSlug(parsed.productIdOrSlug);
      setActiveProductInitial(null);
      if (parsed.brochureId) {
        const match = brochures.find((b) => String(b._id) === parsed.brochureId);
        setSelectedBrochure(match || null);
      } else {
        setSelectedBrochure(null);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [brochures]);

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    setActiveProductIdOrSlug(null);
    setActiveProductInitial(null);
    setSelectedBrochure(null);
    writeHashRoute(section);
  };

  const handleOpenProduct = (product: ProductRecord) => {
    setActiveProductInitial(product);
    setActiveProductIdOrSlug(product._id);
    if (activeSection === "products") {
      writeHashRoute("products", product._id);
    }
  };

  const handleLookupProductByIdOrSlug = (idOrSlug: string) => {
    const localMatch = products.find(
      (p) => String(p._id) === idOrSlug || p.slug === idOrSlug,
    );
    setActiveProductInitial(localMatch || null);
    setActiveProductIdOrSlug(idOrSlug);
    setActiveSection("products");
    writeHashRoute("products", idOrSlug);
  };

  const handleCloseProductDrawer = () => {
    setActiveProductIdOrSlug(null);
    setActiveProductInitial(null);
    if (activeSection === "products") {
      writeHashRoute("products");
    }
  };

  const handleOpenBrochure = (brochure: BrochureRecord) => {
    setActiveSection("brochures");
    setSelectedBrochure(brochure);
    writeHashRoute("brochures", brochure._id);
  };

  const handleSelectBrochureOnPage = (brochure: BrochureRecord | null) => {
    setSelectedBrochure(brochure);
    writeHashRoute("brochures", brochure?._id ?? null);
  };

  const handleProductUpdated = (updated: ProductRecord) => {
    setProducts((prev) =>
      prev.map((item) => (item._id === updated._id ? updated : item)),
    );
  };

  const handleProductDeleted = (deletedId: number) => {
    setProducts((prev) => prev.filter((item) => item._id !== deletedId));
  };

  const handleBrochureDeleted = (deletedId: number) => {
    setBrochures((prev) => prev.filter((item) => item._id !== deletedId));
  };

  const handleGlobalSearchSubmit = () => {
    if (activeSection !== "products" && activeSection !== "brochures") {
      handleNavigate("products");
    }
  };

  const handleZoomImage = (
    src: string,
    caption: string,
    checkerboard = false,
  ) => {
    setLightbox({ src, caption, checkerboard });
  };

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onNavigate={handleNavigate}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        onGlobalSearchSubmit={handleGlobalSearchSubmit}
        productCount={products.length}
        brochureCount={brochures.length}
        readiness={readiness}
        readinessState={readinessState}
        onRefreshAll={() => void loadAllData(true)}
        refreshing={refreshing}
      >
        {activeSection === "overview" && (
          <OverviewPage
            products={products}
            brochures={brochures}
            loading={loadingData}
            readiness={readiness}
            readinessState={readinessState}
            onNavigate={handleNavigate}
            onOpenProduct={handleOpenProduct}
            onOpenBrochure={handleOpenBrochure}
          />
        )}

        {activeSection === "import" && (
          <BrochureImportPage
            onImportComplete={() => void loadAllData(true)}
            onGoToProducts={() => handleNavigate("products")}
            onOpenProduct={handleOpenProduct}
            onZoomImage={handleZoomImage}
          />
        )}

        {activeSection === "products" && (
          <ProductsPage
            products={products}
            loading={loadingData}
            error={productsError}
            searchQuery={globalSearch}
            onSearchQueryChange={setGlobalSearch}
            onImportClick={() => handleNavigate("import")}
            onSelectProduct={handleOpenProduct}
            onLookupByIdOrSlug={handleLookupProductByIdOrSlug}
            onProductDeleted={handleProductDeleted}
          />
        )}

        {activeSection === "brochures" && (
          <BrochuresPage
            brochures={brochures}
            products={products}
            loading={loadingData}
            error={brochuresError}
            searchQuery={globalSearch}
            selectedBrochure={selectedBrochure}
            onSelectBrochure={handleSelectBrochureOnPage}
            onImportClick={() => handleNavigate("import")}
            onOpenProduct={handleOpenProduct}
            onBrochureDeleted={handleBrochureDeleted}
            onZoomImage={handleZoomImage}
          />
        )}

        {activeSection === "studio" && (
          <BackgroundStudioPage
            products={products}
            onProductUpdated={handleProductUpdated}
            onZoomImage={handleZoomImage}
          />
        )}
      </AppShell>

      {/* Product Detail & Media Drawer (GET /api/products/{id_or_slug}, PATCH, DELETE) */}
      <ProductDetailDrawer
        idOrSlug={activeProductIdOrSlug}
        initialProduct={activeProductInitial}
        brochures={brochures}
        onClose={handleCloseProductDrawer}
        onUpdated={handleProductUpdated}
        onDeleted={handleProductDeleted}
        onZoomImage={handleZoomImage}
      />

      {/* Fullscreen Image Preview Lightbox */}
      <ImageLightbox
        src={lightbox?.src ?? null}
        caption={lightbox?.caption}
        checkerboard={lightbox?.checkerboard}
        onClose={() => setLightbox(null)}
      />
    </>
  );
}
