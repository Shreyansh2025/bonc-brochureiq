import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  FileImage,
  FileText,
  Loader2,
  PackageCheck,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  UploadCloud,
  ZoomIn,
} from "lucide-react";
import {
  BROCHURE_CATEGORIES,
  MAX_IMAGES_PER_PRODUCT,
  MAX_PDF_PAGES,
  previewBrochure,
  processBrochure,
  resolveAssetUrl,
  saveProducts,
  toStoredAssetPath,
  validateBrochureFile,
  type PreviewBrochureResponse,
  type ProcessBrochureResponse,
  type ProductCreatePayload,
  type ProductRecord,
} from "../lib/brochure-api";
import { formatBytes, parsePageRangeExpression } from "../lib/format";
import ExtractedProductCard, {
  type EditableExtractedProduct,
} from "./ExtractedProductCard";

export interface BrochureImportPageProps {
  onImportComplete: () => void;
  onGoToProducts: () => void;
  onOpenProduct: (product: ProductRecord) => void;
  onZoomImage: (url: string, caption: string, checkerboard?: boolean) => void;
}

const PROCESSING_STAGES = [
  "Uploading brochure & verifying page bounds",
  "Rendering lossless 3.0x OCR pages & extracting embedded photos",
  "Running concurrent Tesseract OCR & Groq AI product structuring",
  "Region-matching product photos & recording brochure history",
];

function mapExtractedToEditable(
  result: ProcessBrochureResponse,
  fallbackCategory: string,
): EditableExtractedProduct[] {
  return result.products.map((item, idx) => ({
    draftId: `draft-${Date.now()}-${idx}`,
    selected: true,
    productName: item.name || `Product ${idx + 1}`,
    category: item.category?.trim() || fallbackCategory || "General",
    model: item.model || "",
    price: item.price || "",
    description: item.description || "",
    features: Array.isArray(item.features) ? item.features : [],
    specifications: Object.entries(item.specifications || {}).map(
      ([key, value]) => ({ key, value: String(value ?? "") }),
    ),
    images: (item.images || [])
      .map((u) => toStoredAssetPath(u))
      .slice(0, MAX_IMAGES_PER_PRODUCT),
    pages: Array.isArray(item.pages) ? item.pages : [],
  }));
}

export default function BrochureImportPage({
  onImportComplete,
  onGoToProducts,
  onOpenProduct,
  onZoomImage,
}: BrochureImportPageProps) {
  const [category, setCategory] = useState<string>("General");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Step 1: Preview & Page selection
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewData, setPreviewData] = useState<PreviewBrochureResponse | null>(
    null,
  );
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [rangeInput, setRangeInput] = useState("");
  const [rangeError, setRangeError] = useState("");

  // Step 2: AI Processing & Review
  const [processing, setProcessing] = useState(false);
  const [processingStageIdx, setProcessingStageIdx] = useState(0);
  const [processError, setProcessError] = useState("");
  const [processResult, setProcessResult] =
    useState<ProcessBrochureResponse | null>(null);
  const [draftProducts, setDraftProducts] = useState<
    EditableExtractedProduct[]
  >([]);

  // Step 3: Saving to My Products
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedResult, setSavedResult] = useState<{
    savedCount: number;
    products: ProductRecord[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Advance friendly processing stage text while POST /api/process runs
  useEffect(() => {
    if (!processing) {
      setProcessingStageIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setProcessingStageIdx((prev) =>
        prev < PROCESSING_STAGES.length - 1 ? prev + 1 : prev,
      );
    }, 3200);
    return () => window.clearInterval(timer);
  }, [processing]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentStep = savedResult ? 3 : processResult ? 2 : 1;

  const handleResetAll = () => {
    abortRef.current?.abort();
    setFile(null);
    setPreviewData(null);
    setPreviewError("");
    setSelectedPages([]);
    setRangeInput("");
    setRangeError("");
    setProcessing(false);
    setProcessError("");
    setProcessResult(null);
    setDraftProducts([]);
    setSaving(false);
    setSaveError("");
    setSavedResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSelectFile = async (pickedFile: File | undefined) => {
    if (!pickedFile) return;
    const validationErr = validateBrochureFile(pickedFile);
    if (validationErr) {
      setPreviewError(validationErr);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setFile(pickedFile);
    setPreviewLoading(true);
    setPreviewError("");
    setProcessError("");
    setProcessResult(null);
    setDraftProducts([]);
    setSavedResult(null);
    setRangeInput("");
    setRangeError("");

    try {
      const preview = await previewBrochure(pickedFile, controller.signal);
      setPreviewData(preview);
      setSelectedPages(preview.pages.map((p) => p.pageNumber));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPreviewData(null);
      setSelectedPages([]);
      setPreviewError(
        err instanceof Error ? err.message : "Failed to generate brochure preview.",
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const togglePage = (pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b),
    );
  };

  const handleSelectAllPages = () => {
    if (!previewData) return;
    setSelectedPages(previewData.pages.map((p) => p.pageNumber));
    setRangeError("");
  };

  const handleClearPages = () => {
    setSelectedPages([]);
    setRangeError("");
  };

  const handleApplyPageRange = () => {
    if (!previewData) return;
    const { pages, error } = parsePageRangeExpression(
      rangeInput,
      previewData.totalPages,
    );
    if (error) {
      setRangeError(error);
      return;
    }
    setRangeError("");
    setSelectedPages(pages);
  };

  const handleRunExtraction = async () => {
    if (!file || !previewData) return;
    if (previewData.isPdf && selectedPages.length === 0) {
      setProcessError("Select at least one page before starting AI extraction.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setProcessing(true);
    setProcessError("");
    setSaveError("");

    try {
      const result = await processBrochure({
        file,
        category,
        selectedPages: previewData.isPdf ? selectedPages : undefined,
        signal: controller.signal,
      });
      setProcessResult(result);
      setDraftProducts(mapExtractedToEditable(result, category));
      // Brochure row was saved in SQL Server during POST /api/process
      onImportComplete();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setProcessError(
        err instanceof Error ? err.message : "AI extraction failed.",
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelProcessing = () => {
    abortRef.current?.abort();
    setProcessing(false);
  };

  const handleAddBlankDraft = () => {
    setDraftProducts((prev) => [
      {
        draftId: `draft-manual-${Date.now()}`,
        selected: true,
        productName: "",
        category,
        model: "",
        price: "",
        description: "",
        features: [],
        specifications: [],
        images: [],
        pages: [],
      },
      ...prev,
    ]);
  };

  const selectedDrafts = draftProducts.filter((d) => d.selected);

  const handleSaveSelectedProducts = async () => {
    if (selectedDrafts.length === 0) {
      setSaveError("Select at least one product to save to My Products.");
      return;
    }
    const missingName = selectedDrafts.find((d) => !d.productName.trim());
    if (missingName) {
      setSaveError(
        "Every selected product must have a Product Name before saving.",
      );
      return;
    }

    setSaving(true);
    setSaveError("");

    try {
      const payloads: ProductCreatePayload[] = selectedDrafts.map((d) => {
        const specsObj: Record<string, string> = {};
        for (const row of d.specifications) {
          const k = row.key.trim();
          const v = row.value.trim();
          if (k && v) specsObj[k] = v;
        }
        const cleanImages = d.images
          .map((img) => toStoredAssetPath(img))
          .filter(Boolean)
          .slice(0, MAX_IMAGES_PER_PRODUCT);

        return {
          productName: d.productName.trim(),
          category: d.category.trim() || category || "General",
          model: d.model.trim() || null,
          description: d.description.trim(),
          price: d.price.trim() || null,
          features: d.features.map((f) => f.trim()).filter(Boolean),
          specifications: specsObj,
          images: cleanImages,
          sourceFileName: previewData?.fileName || file?.name || "",
          imagePath: cleanImages[0] || null,
        };
      });

      const res = await saveProducts(payloads);
      setSavedResult(res);
      onImportComplete();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Failed to save products to catalog.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-brand uppercase">
            Business Catalog · Add Brochure / Import Catalog
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-heading">
            Import Products from Brochure
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Upload a PDF brochure or product sheet, choose the pages to extract,
            review AI-structured product listings, clean product photo backgrounds,
            and publish directly into <strong className="text-heading">My Products</strong>.
          </p>
        </div>

        {(file || processResult || savedResult) && (
          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Start New Import
          </button>
        )}
      </div>

      {/* 3-Step Visual Progress Stepper */}
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            num: 1,
            title: "Upload & Select Pages",
            sub: "POST /api/preview",
          },
          {
            num: 2,
            title: "AI Extract & Curate",
            sub: "POST /api/process · /remove-background",
          },
          {
            num: 3,
            title: "Publish to My Products",
            sub: "POST /api/products",
          },
        ].map((step) => {
          const isDone = currentStep > step.num;
          const isCurrent = currentStep === step.num;
          return (
            <li
              key={step.num}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition ${
                isCurrent
                  ? "border-brand bg-brand-soft/60 shadow-xs"
                  : isDone
                    ? "border-emerald-200 bg-ok-bg/60"
                    : "border-line bg-white"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                  isDone
                    ? "bg-ok text-white"
                    : isCurrent
                      ? "bg-brand text-white"
                      : "bg-slate-100 text-slate-500"
                }`}
              >
                {isDone ? <Check className="h-4 w-4" /> : step.num}
              </span>
              <div className="min-w-0">
                <p
                  className={`truncate text-sm font-bold ${
                    isCurrent
                      ? "text-brand"
                      : isDone
                        ? "text-ok"
                        : "text-slate-600"
                  }`}
                >
                  {step.title}
                </p>
                <p className="truncate font-mono text-[11px] text-muted">
                  {step.sub}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      {/* =================================================================== */}
      {/* STEP 1: UPLOAD & PAGE SELECTION                                     */}
      {/* =================================================================== */}
      {currentStep === 1 && !processing && (
        <section className="space-y-5 rounded-2xl border border-line bg-white p-6 shadow-xs">
          {/* Category Selection Row */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="max-w-md flex-1">
              <label
                htmlFor="brochure-category-select"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
                Catalog Category
              </label>
              <p className="mt-0.5 text-xs text-muted">
                Sent to BrochureIQ with your brochure to categorize extracted listings.
              </p>
              <select
                id="brochure-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-2 w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
              >
                {BROCHURE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-2 text-xs text-muted">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium">
                PDF, JPG, JPEG, PNG
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-medium">
                Max 50 MB · Up to {MAX_PDF_PAGES} PDF pages
              </span>
            </div>
          </div>

          {/* Drag & Drop Upload Zone */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            className="hidden"
            onChange={(e) => void handleSelectFile(e.target.files?.[0])}
          />

          {!previewData && !previewLoading && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleSelectFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition ${
                dragActive
                  ? "border-brand bg-brand-soft/60"
                  : "border-slate-300 bg-slate-50/70 hover:border-brand hover:bg-brand-soft/25"
              }`}
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-xs">
                <UploadCloud className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-heading">
                Drop your brochure PDF or product flyer here
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-muted">
                Or click to browse files. BrochureIQ will generate interactive page
                thumbnails so you can select exactly which pages to import.
              </p>
              <span className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover">
                Choose Brochure File
              </span>
            </div>
          )}

          {/* Preview Loading Spinner */}
          {previewLoading && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-brand-border bg-brand-soft/30 px-6 py-14 text-center">
              <Loader2 className="h-9 w-9 animate-spin text-brand" />
              <h3 className="mt-3 text-base font-bold text-heading">
                Generating Page Previews...
              </h3>
              <p className="mt-1 text-sm text-muted">
                Validating{" "}
                <strong className="text-heading">{file?.name}</strong> and
                rendering high-resolution thumbnails via{" "}
                <code className="font-mono text-xs text-brand">
                  POST /api/preview
                </code>
                .
              </p>
            </div>
          )}

          {/* Preview or Process Errors */}
          {(previewError || processError) && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-danger-bg p-4 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {previewError ? "Upload / Preview Error" : "AI Extraction Error"}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  {previewError || processError}
                </p>
              </div>
            </div>
          )}

          {/* Page Thumbnails & Selection Grid */}
          {previewData && !previewLoading && (
            <div className="space-y-4">
              {/* File Info + Action Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-soft/35 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
                    {previewData.isPdf ? (
                      <FileText className="h-5 w-5" />
                    ) : (
                      <FileImage className="h-5 w-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-heading">
                      {previewData.fileName}
                    </p>
                    <p className="text-xs text-muted">
                      {previewData.isPdf ? "PDF Brochure" : "Image Sheet"} ·{" "}
                      {previewData.totalPages} page
                      {previewData.totalPages === 1 ? "" : "s"}
                      {file ? ` · ${formatBytes(file.size)}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
                  >
                    Replace File
                  </button>
                  <button
                    type="button"
                    disabled={previewData.isPdf && selectedPages.length === 0}
                    onClick={() => void handleRunExtraction()}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" />
                    Extract Products with AI
                    {previewData.isPdf && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-bold tabular-nums">
                        {selectedPages.length}/{previewData.totalPages}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* PDF Page Selection Controls */}
              {previewData.isPdf && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-heading">
                      Selected Pages:{" "}
                      <span className="text-brand tabular-nums">
                        {selectedPages.length} of {previewData.totalPages}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleSelectAllPages}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-brand hover:text-brand"
                    >
                      <CheckSquare className="h-3.5 w-3.5" /> Select All
                    </button>
                    <button
                      type="button"
                      onClick={handleClearPages}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-brand hover:text-brand"
                    >
                      <Square className="h-3.5 w-3.5" /> Clear
                    </button>
                  </div>

                  {previewData.totalPages > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={rangeInput}
                        onChange={(e) => setRangeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyPageRange();
                          }
                        }}
                        placeholder={`Pages e.g. 1-${Math.min(3, previewData.totalPages)}`}
                        className="w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-ink outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPageRange}
                        className="rounded-lg border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand hover:text-white"
                      >
                        Apply Range
                      </button>
                      {rangeError && (
                        <span className="text-xs font-medium text-danger">
                          {rangeError}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Interactive Page Thumbnails Grid */}
              <div
                className={`grid gap-4 ${
                  previewData.pages.length === 1
                    ? "max-w-sm grid-cols-1"
                    : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
                }`}
              >
                {previewData.pages.map((page) => {
                  const isSelected =
                    !previewData.isPdf ||
                    selectedPages.includes(page.pageNumber);
                  const resolved = resolveAssetUrl(page.imageUrl);
                  return (
                    <div
                      key={page.pageNumber}
                      onClick={() => {
                        if (previewData.isPdf) togglePage(page.pageNumber);
                      }}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition ${
                        previewData.isPdf ? "cursor-pointer" : ""
                      } ${
                        isSelected
                          ? "border-brand ring-2 ring-brand/25 shadow-sm"
                          : "border-slate-200 opacity-65 hover:opacity-100"
                      }`}
                    >
                      <div className="relative aspect-[3/4] overflow-hidden bg-slate-100">
                        <img
                          src={resolved}
                          alt={`Page ${page.pageNumber} thumbnail`}
                          loading="lazy"
                          className="h-full w-full object-contain p-1.5 transition group-hover:scale-[1.02]"
                        />

                        {previewData.isPdf && (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            aria-label={`Select page ${page.pageNumber}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePage(page.pageNumber);
                            }}
                            className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-md border shadow-xs transition ${
                              isSelected
                                ? "border-brand bg-brand text-white"
                                : "border-slate-300 bg-white/95 text-transparent"
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onZoomImage(
                              resolved,
                              `${previewData.fileName} — Page ${page.pageNumber}`,
                            );
                          }}
                          title={`Zoom page ${page.pageNumber}`}
                          className="absolute top-2 right-2 rounded-lg bg-slate-900/65 p-1.5 text-white opacity-90 transition hover:bg-slate-900"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs">
                        <span className="font-bold text-heading">
                          Page {page.pageNumber}
                        </span>
                        <span
                          className={`font-semibold ${
                            isSelected ? "text-brand" : "text-slate-400"
                          }`}
                        >
                          {isSelected ? "Included" : "Skipped"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Extract CTA Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-muted">
                  {previewData.isPdf && selectedPages.length === 0
                    ? "Select at least one page above to enable AI extraction."
                    : `Ready to run OCR + AI product extraction under category "${category}".`}
                </p>
                <button
                  type="button"
                  disabled={previewData.isPdf && selectedPages.length === 0}
                  onClick={() => void handleRunExtraction()}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  Run AI Extraction
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* =================================================================== */}
      {/* ACTIVE AI EXTRACTION PROGRESS CARD                                  */}
      {/* =================================================================== */}
      {processing && (
        <section className="rounded-2xl border border-brand-border bg-white p-8 shadow-sm">
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <h2 className="mt-4 text-xl font-extrabold text-heading">
              Extracting Your Product Catalog...
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Processing{" "}
              <strong className="text-heading">{previewData?.fileName}</strong>{" "}
              ({previewData?.isPdf ? `${selectedPages.length} selected page(s)` : "1 image"}) via{" "}
              <code className="font-mono text-xs text-brand">
                POST /api/process
              </code>
              . Multi-page PDFs may take 15–45 seconds.
            </p>

            <div className="mt-6 space-y-2.5 text-left">
              {PROCESSING_STAGES.map((label, idx) => {
                const done = idx < processingStageIdx;
                const active = idx === processingStageIdx;
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
                      active
                        ? "border-brand bg-brand-soft/60 text-brand"
                        : done
                          ? "border-emerald-200 bg-ok-bg/60 text-ok"
                          : "border-slate-200 bg-slate-50 text-slate-400"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300" />
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCancelProcessing}
              className="mt-6 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel &amp; Adjust Page Selection
            </button>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* STEP 2: REVIEW EXTRACTED PRODUCTS, CLEAN BG & PUBLISH               */}
      {/* =================================================================== */}
      {currentStep === 2 && processResult && (
        <section className="space-y-5">
          {/* Extracted Brochure Summary Banner */}
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-ok-bg px-2.5 py-0.5 text-xs font-bold text-ok">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Brochure #{processResult.brochureId} Recorded
                  </span>
                  <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">
                    {category}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {processResult.imagePool.length} pool image
                    {processResult.imagePool.length === 1 ? "" : "s"}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-extrabold text-heading">
                  {processResult.title || previewData?.fileName || "Extracted Catalog"}
                </h2>
                {processResult.description && (
                  <p className="mt-1 text-sm text-muted">
                    {processResult.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setProcessResult(null);
                  setDraftProducts([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Page Selection
              </button>
            </div>
          </div>

          {/* Sticky Bulk Actions & Save Bar */}
          <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-white/95 px-4 py-3 shadow-md backdrop-blur-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-bold text-heading">
                Extracted Products ({draftProducts.length})
              </span>
              <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand tabular-nums">
                {selectedDrafts.length} selected to save
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraftProducts((prev) =>
                    prev.map((d) => ({ ...d, selected: true })),
                  )
                }
                className="text-xs font-semibold text-brand hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraftProducts((prev) =>
                    prev.map((d) => ({ ...d, selected: false })),
                  )
                }
                className="text-xs font-semibold text-muted hover:text-ink hover:underline"
              >
                Deselect all
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddBlankDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Manually
              </button>
              <button
                type="button"
                disabled={saving || selectedDrafts.length === 0}
                onClick={() => void handleSaveSelectedProducts()}
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-brand-hover disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PackageCheck className="h-4 w-4" />
                )}
                {saving
                  ? "Saving to Catalog..."
                  : `Save ${selectedDrafts.length} Product${selectedDrafts.length === 1 ? "" : "s"} to My Products`}
              </button>
            </div>
          </div>

          {saveError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-danger-bg px-4 py-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Extracted Product Cards */}
          {draftProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <h3 className="text-base font-bold text-heading">
                No products were automatically detected on these pages
              </h3>
              <p className="mt-1 text-sm text-muted">
                You can go back to select different pages, or add a product manually
                using the extracted images in the brochure image pool.
              </p>
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={handleAddBlankDraft}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Product Manually
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {draftProducts.map((draft, idx) => (
                <ExtractedProductCard
                  key={draft.draftId}
                  product={draft}
                  index={idx}
                  imagePool={processResult.imagePool}
                  onChange={(updated) =>
                    setDraftProducts((prev) =>
                      prev.map((item) =>
                        item.draftId === draft.draftId ? updated : item,
                      ),
                    )
                  }
                  onRemoveDraft={() =>
                    setDraftProducts((prev) =>
                      prev.filter((item) => item.draftId !== draft.draftId),
                    )
                  }
                  onZoomImage={onZoomImage}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* =================================================================== */}
      {/* STEP 3: PUBLISHED CONFIRMATION                                      */}
      {/* =================================================================== */}
      {currentStep === 3 && savedResult && (
        <section className="space-y-5 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ok-bg text-ok">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-heading">
                  {savedResult.savedCount} Product
                  {savedResult.savedCount === 1 ? "" : "s"} Added to My Products
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Your extracted listings have been committed to SQL Server and are
                  ready to inspect, update photos, or share on BONC Network.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand hover:text-brand"
              >
                <UploadCloud className="h-4 w-4" />
                Import Another Brochure
              </button>
              <button
                type="button"
                onClick={onGoToProducts}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-brand-hover"
              >
                Open My Products
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedResult.products.map((prod) => {
              const thumb = resolveAssetUrl(prod.images[0] || prod.imagePath);
              return (
                <button
                  key={prod._id}
                  type="button"
                  onClick={() => onOpenProduct(prod)}
                  className="group flex items-center gap-3 rounded-xl border border-line bg-slate-50/60 p-3 text-left transition hover:border-brand hover:bg-brand-soft/30"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-checkerboard">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={prod.productName}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-400">
                        No img
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-heading group-hover:text-brand">
                      {prod.productName}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      #{prod._id} · {prod.category}
                      {prod.price ? ` · ${prod.price}` : ""}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
