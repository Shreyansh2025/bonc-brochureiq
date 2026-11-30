const rawApiBase =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) ||
  "http://127.0.0.1:8003";

export const API_BASE_URL = rawApiBase.replace(/\/+$/, "");

/** Matches app/brochureiq/models.py CATEGORIES exactly */
export const BROCHURE_CATEGORIES = [
  "General",
  "Medical",
  "Electronics",
  "Tractor",
  "Shoes",
  "Solar",
  "AI",
  "MRI",
  "Rice",
  "Agriculture",
  "Plant Equipment",
  "Automobile",
  "Machinery",
] as const;

export type BrochureCategory = (typeof BROCHURE_CATEGORIES)[number];

/** Backend validation limits mirrored from app/brochureiq/routes/brochure.py */
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_IMAGES_PER_PRODUCT = 5;
export const MAX_PDF_PAGES = 100;
export const ALLOWED_BROCHURE_EXTS = [".pdf", ".jpg", ".jpeg", ".png"] as const;
export const ALLOWED_IMAGE_EXTS = [".jpg", ".jpeg", ".png"] as const;

export class ApiError extends Error {
  status: number;
  detail?: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export interface ReadinessResponse {
  status: "ready" | "not_ready" | string;
  service: string;
  checks: {
    database: "ready" | "not_ready" | string;
    uploads: "ready" | "not_ready" | string;
    backgroundRemoval: "pending" | "ready" | "failed" | string;
  };
}

export interface PreviewPage {
  pageNumber: number;
  imageUrl: string;
}

export interface PreviewBrochureResponse {
  isPdf: boolean;
  totalPages: number;
  pages: PreviewPage[];
  fileName: string;
}

export interface ExtractedProduct {
  name: string;
  model: string | null;
  category: string | null;
  description: string | null;
  price: string | null;
  specifications: Record<string, string>;
  features: string[];
  pages: number[];
  images: string[];
  imageRegion?: string | null;
}

export interface ImagePoolItem {
  id: string;
  url: string;
  pageNumber: number;
  source: "embedded" | "page" | string;
}

export interface ProcessBrochureResponse {
  brochureId: string;
  title: string;
  description: string;
  specifications: string[];
  extractedImages: string[];
  products: ExtractedProduct[];
  imagePool: ImagePoolItem[];
}

export interface RemoveBackgroundResponse {
  url: string;
}

export interface AdditionalSection {
  heading: string | null;
  content: string | null;
}

export interface BrochureRecord {
  _id: number;
  fileName: string;
  category: string;
  title: string | null;
  description: string | null;
  specifications: string[];
  additionalSections: AdditionalSection[];
  extractedText: string | null;
  extractedImages: string[];
  uploadDate: string | null;
}

export interface ProductRecord {
  _id: number;
  productName: string;
  category: string;
  model: string | null;
  description: string | null;
  price: string | null;
  features: string[];
  specifications: Record<string, string>;
  images: string[];
  imagePath: string | null;
  slug: string | null;
  sourceFileName: string | null;
  createdDate: string | null;
}

/** Matches app/brochureiq/models.py ProductCreate */
export interface ProductCreatePayload {
  productName: string;
  category: string;
  model: string | null;
  description: string;
  price: string | null;
  features: string[];
  specifications: Record<string, string>;
  images: string[];
  sourceFileName: string;
  imagePath: string | null;
}

export interface SaveProductsResponse {
  savedCount: number;
  products: ProductRecord[];
}

export interface DeleteResponse {
  message: string;
  id: string;
}

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export function toStoredAssetPath(url: string): string {
  const trimmed = url.trim();
  if (API_BASE_URL && trimmed.startsWith(`${API_BASE_URL}/`)) {
    return trimmed.slice(API_BASE_URL.length);
  }
  return trimmed;
}

export function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf(".");
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : "";
}

export function validateBrochureFile(file: File): string | null {
  const ext = getFileExtension(file.name);
  if (!(ALLOWED_BROCHURE_EXTS as readonly string[]).includes(ext)) {
    return `Unsupported file type "${ext || "unknown"}". Please upload a PDF, JPG, JPEG, or PNG file.`;
  }
  if (file.size === 0) {
    return "The selected file is empty.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "File exceeds the 50 MB upload limit.";
  }
  return null;
}

export function validateImageFile(file: File): string | null {
  const ext = getFileExtension(file.name);
  if (!(ALLOWED_IMAGE_EXTS as readonly string[]).includes(ext)) {
    return `Unsupported image type "${ext || "unknown"}". Only JPG, JPEG, and PNG images are supported.`;
  }
  if (file.size === 0) {
    return "The selected image is empty.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "Image exceeds the 50 MB upload limit.";
  }
  return null;
}

function extractErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === "string" && record.detail.trim()) {
      return record.detail.trim();
    }
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        const loc = Array.isArray((first as { loc?: unknown }).loc)
          ? (first as { loc: unknown[] }).loc.join(".")
          : "";
        return loc
          ? `${loc}: ${String((first as { msg: unknown }).msg)}`
          : String((first as { msg: unknown }).msg);
      }
    }
    if (typeof record.message === "string" && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.error === "string" && record.error.trim()) {
      return record.error.trim();
    }
  }
  return `Request failed with HTTP ${status}.`;
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = `${API_BASE_URL}${path}`;
  try {
    return await fetch(url, {
      ...init,
      credentials: "omit",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(
      `Could not reach the BrochureIQ backend at ${API_BASE_URL}. Verify the FastAPI service is running and CORS allows this origin.`,
      0,
    );
  }
}

async function readJson<T>(response: Response, allowStatuses: number[] = []): Promise<T> {
  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new ApiError(
        `BrochureIQ API returned an unexpected non-JSON response (HTTP ${response.status}).`,
        response.status,
      );
    }
  }

  if (!response.ok && !allowStatuses.includes(response.status)) {
    throw new ApiError(extractErrorMessage(payload, response.status), response.status, payload);
  }
  return payload as T;
}

// ---------------------------------------------------------------------------
// Health Probes (GET /health/ready, GET /api/healthz)
// ---------------------------------------------------------------------------

export async function getBackendReadiness(
  signal?: AbortSignal,
): Promise<ReadinessResponse> {
  const response = await apiFetch("/health/ready", {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  return readJson<ReadinessResponse>(response, [503]);
}

// ---------------------------------------------------------------------------
// Brochure Preview & AI Extraction (POST /api/preview, POST /api/process)
// ---------------------------------------------------------------------------

export async function previewBrochure(
  file: File,
  signal?: AbortSignal,
): Promise<PreviewBrochureResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await apiFetch("/api/preview", {
    method: "POST",
    body: formData,
    signal,
  });
  return readJson<PreviewBrochureResponse>(response);
}

export async function processBrochure(input: {
  file: File;
  category: string;
  selectedPages?: number[] | null;
  signal?: AbortSignal;
}): Promise<ProcessBrochureResponse> {
  const formData = new FormData();
  formData.append("file", input.file);
  formData.append("category", input.category);

  const ext = getFileExtension(input.file.name);
  if (ext === ".pdf" && input.selectedPages && input.selectedPages.length > 0) {
    const cleanPages = Array.from(
      new Set(input.selectedPages.filter((p) => Number.isInteger(p) && p >= 1)),
    ).sort((a, b) => a - b);
    if (cleanPages.length > 0) {
      formData.append("selectedPages", JSON.stringify(cleanPages));
    }
  }

  const response = await apiFetch("/api/process", {
    method: "POST",
    body: formData,
    signal: input.signal,
  });
  return readJson<ProcessBrochureResponse>(response);
}

// ---------------------------------------------------------------------------
// Background Removal (POST /api/remove-background)
// ---------------------------------------------------------------------------

export async function removeBackgroundFile(
  file: File,
  signal?: AbortSignal,
): Promise<RemoveBackgroundResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await apiFetch("/api/remove-background", {
    method: "POST",
    body: formData,
    signal,
  });
  return readJson<RemoveBackgroundResponse>(response);
}

/**
 * Fetches an already-uploaded image (e.g. from /api/uploads/...) and submits it
 * to POST /api/remove-background so vendors can clean extracted product photos
 * in one click.
 */
export async function removeBackgroundFromAssetUrl(
  assetUrl: string,
  signal?: AbortSignal,
): Promise<RemoveBackgroundResponse> {
  const resolved = resolveAssetUrl(assetUrl);
  let res: Response;
  try {
    res = await fetch(resolved, { credentials: "omit", signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError("Could not download the source image for background removal.", 0);
  }
  if (!res.ok) {
    throw new ApiError(
      `Failed to load source image for background cleanup (HTTP ${res.status}).`,
      res.status,
    );
  }
  const blob = await res.blob();
  const mime = (blob.type || "").toLowerCase();
  const lowerPath = resolved.split("?")[0].toLowerCase();

  let ext = ".png";
  if (mime.includes("jpeg") || mime.includes("jpg") || lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) {
    ext = ".jpg";
  } else if (mime.includes("png") || lowerPath.endsWith(".png")) {
    ext = ".png";
  }

  const file = new File([blob], `product-image${ext}`, {
    type: ext === ".jpg" ? "image/jpeg" : "image/png",
  });
  return removeBackgroundFile(file, signal);
}

// ---------------------------------------------------------------------------
// Brochures Management (GET /api/brochures, DELETE /api/brochures/{id})
// ---------------------------------------------------------------------------

export async function listBrochures(signal?: AbortSignal): Promise<BrochureRecord[]> {
  const response = await apiFetch("/api/brochures", {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  return readJson<BrochureRecord[]>(response);
}

export async function deleteBrochure(brochureId: number | string): Promise<DeleteResponse> {
  const response = await apiFetch(`/api/brochures/${encodeURIComponent(String(brochureId))}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return readJson<DeleteResponse>(response);
}

// ---------------------------------------------------------------------------
// Products Management
// (GET /api/products, GET /api/products/{id_or_slug}, POST /api/products,
//  PATCH /api/products/{product_id}, DELETE /api/products/{product_id})
// ---------------------------------------------------------------------------

export async function listProducts(signal?: AbortSignal): Promise<ProductRecord[]> {
  const response = await apiFetch("/api/products", {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  return readJson<ProductRecord[]>(response);
}

export async function getProduct(
  idOrSlug: number | string,
  signal?: AbortSignal,
): Promise<ProductRecord> {
  const response = await apiFetch(`/api/products/${encodeURIComponent(String(idOrSlug))}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  return readJson<ProductRecord>(response);
}

export async function saveProducts(
  products: ProductCreatePayload[],
): Promise<SaveProductsResponse> {
  const response = await apiFetch("/api/products", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ products }),
  });
  return readJson<SaveProductsResponse>(response);
}

export async function updateProductImages(
  productId: number | string,
  images: string[],
): Promise<ProductRecord> {
  const cleanImages = images
    .map((img) => toStoredAssetPath(img))
    .filter(Boolean)
    .slice(0, MAX_IMAGES_PER_PRODUCT);

  const response = await apiFetch(`/api/products/${encodeURIComponent(String(productId))}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ images: cleanImages }),
  });
  return readJson<ProductRecord>(response);
}

export async function deleteProduct(productId: number | string): Promise<DeleteResponse> {
  const response = await apiFetch(`/api/products/${encodeURIComponent(String(productId))}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return readJson<DeleteResponse>(response);
}
