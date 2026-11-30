# BONC BrochureIQ — Architecture & Session Context (`context.md`)

Last updated: 2026-11-30  
Extracted from: `D:\Study\Internships\Costipro\Project\BONC_Project_stage_audit` (`py-backend/`)  
Target repository: `D:\Study\Internships\Costipro\Project\bonc-brochureiq`  
Status: **Standalone backend + React/Vite/TypeScript/Tailwind CSS frontend ready**

---

## 1. Service Purpose & Architectural Boundary

`bonc-brochureiq` is the standalone Python/FastAPI microservice responsible for brochure/catalog ingestion, PDF/image rendering, OCR, LLM product structuring, background removal, brochure history, and the local extracted-product library for BONC Network.

- **Strict Standalone Database Scope:** `app/shared/db.py` reflects only `["Brochures", "Products"]`. All `B2BCompanies` / `B2BProducts` reflection, fallback queries, and B2B serializers have been removed.
- **Strict Microservice Split:** Search AI (`bonc-search-ai`, port `8002`) runs as a separate process/repository and owns all FAISS/sentence-transformer indexes and `/api/search` routes.
- **Cross-Service Integration:** BrochureIQ never builds or holds search indexes in memory. After `POST /api/products` or `DELETE /api/products/{product_id}` commits its SQLAlchemy transaction, `app/brochureiq/services/search_index_client.py` sends an authenticated `POST /internal/v1/indexes/local-products/refresh` request (`Authorization: Bearer <SEARCH_INTERNAL_API_TOKEN>`) with `{event_id, reason}` to `SEARCH_INTERNAL_BASE_URL`. Transport/5xx errors retry once (preserving `event_id`); failures are logged and never fail the already-committed public API response (Search AI's hourly refresh acts as the eventual-consistency fallback).
- **Upload Privacy Boundary:** Source PDFs are written only to `PRIVATE_PDF_UPLOAD_DIR` (`0700` dir / `0600` file permissions on POSIX, validated to be outside `UPLOADS_DIR`) and deleted in `finally` blocks immediately after preview/processing completes. Only rendered page images, extracted product photos, crops, and image uploads are stored in `UPLOADS_DIR` (mounted publicly at `/api/uploads`).

---

## 2. Key Modules & Entrypoints

| Path | Role |
|---|---|
| `app/brochure_main.py` | ASGI entrypoint (`app.brochure_main:app`). Validates `PORT` (default `8003`), configures CORS and request logging, mounts `/api/uploads`, mounts `brochure_router` under `/api`, exposes `/api/healthz`, `/health/live`, and `/health/ready`, and runs async startup tasks for SQL Server initialization and `rembg` warmup. |
| `gunicorn-brochure.conf.py` | Production Gunicorn config (`UvicornWorker`, `127.0.0.1:${PORT:-8003}`, `WEB_CONCURRENCY=1`, `GUNICORN_TIMEOUT=120`, `proc_name="bonc-brochureiq"`). |
| `start.sh` | Bash launcher that sources `.env` (if present), activates `venv/` or `.venv/` when available, and `exec`s `gunicorn -c gunicorn-brochure.conf.py app.brochure_main:app`. |
| `app/brochureiq/config.py` | Resolves `UPLOADS_DIR` (`os.getenv("UPLOADS_DIR") or os.path.join(os.getcwd(), "uploads")`). |
| `app/brochureiq/models.py` | Defines supported `CATEGORIES` (with `"General"` fallback), `BrochureCreate`, `ProductCreate` (auto-populating `Model` via `slugify()` and `ImagePath` from `images[0]`), `SaveProductsBody`, and `UpdateProductImages`. |
| `app/brochureiq/routes/brochure.py` | Implements upload/magic-byte/dimension/page-limit validation, `POST /preview`, `POST /process`, `POST /remove-background`, `GET/DELETE /brochures`, `GET/POST/PATCH/DELETE /products`, `GET /products/{id_or_slug}` (strictly querying `Products`), artifact cleanup on failure/cancellation, and sanitized 500 error responses. |
| `app/brochureiq/services/image_extractor.py` | PyMuPDF (`fitz`) + Pillow helpers: PDF page counting, 2.5x JPEG thumbnails, 3.0x lossless PNG OCR renders, XObject embedded photo extraction (filtering soft-masks, `<2500px²` icons, and `>4:1` strips, with MD5 dedup and 6-zone page quadrant classification), quadrant cropping, and `imagePool` assembly. |
| `app/brochureiq/services/ocr_pool.py` | Lazy `ThreadPoolExecutor` (`OCR_WORKER_COUNT`, default `4`) running `pytesseract.image_to_string(..., lang="eng")` concurrently across pages; tolerates partial page failures and raises only if all pages fail. |
| `app/brochureiq/services/ai_structure.py` | Splits OCR text by `--- PAGE <n> ---` markers, calls configurable Groq endpoint (`GROQ_API_URL`, `GROQ_MODEL`) in JSON mode (`temperature=0.1`, `max_tokens=4096`), applies configurable inter-page delay (`GROQ_PAGE_DELAY_SEC`, default `0.2s`), retries HTTP `429`/5xx/transport errors with exponential backoff and `Retry-After` support, sanitizes provider error bodies, and deduplicates products by `(name, model)`. |
| `app/brochureiq/services/bg_remover.py` | Builds a single `@lru_cache` ONNX `SessionOptions` (pinned to 1 intra/inter-op thread) for `rembg` (`u2netp`), downscales images `>1500px`, and returns transparent PNG bytes. |
| `app/brochureiq/services/search_index_client.py` | Async `httpx` client (`2s` connect/write/pool, `60s` read timeout) calling Search AI's internal local-product refresh endpoint. |
| `app/shared/db.py` | Builds SQL Server engine URL from `APP_ENV` + `SQL_SERVER_ODBC_CONNECT_<ENV>` (or `SQL_SERVER_CONNECTION_STRING_<ENV>`), configures connection pooling (`pool_size=5, max_overflow=10, pool_timeout=30, pool_recycle=1800`), and reflects `["Brochures", "Products"]` at startup. |
| `app/shared/logger.py` | Configures stdout `api-server` logger using `LOG_LEVEL`. |
| `app/shared/serialize.py` | Converts SQL Server `Brochures` and `Products` rows (including JSON-encoded `NVARCHAR(MAX)` columns and `datetime` fields) to camelCase API dicts. |
| `sql/` | `schema.sql` and incremental migrations `001_add_product_model_description.sql` and `002_add_image_and_slug_columns.sql`. |
| `tests/` | 7 `unittest` test modules (59 test cases total) covering upload validation, page-selection validation, OCR/Groq reliability, backoff & artifact cleanup, deduplication & PDF privacy, API error sanitization, standalone SQL reflection/serialization decoupling, and the Search AI internal HTTP client. |

---

## 3. Environment Variables

| Variable | Read In | Default | Notes |
|---|---|---|---|
| `APP_ENV` | `app/shared/db.py` | `local` | Selects env suffix (`LOCAL`, `STAGING`, `PRODUCTION`). |
| `SQL_SERVER_ODBC_CONNECT_<ENV>` | `app/shared/db.py` | — | Preferred raw ODBC string for active `APP_ENV`. Falls back to `SQL_SERVER_ODBC_CONNECT`. |
| `SQL_SERVER_CONNECTION_STRING_<ENV>` | `app/shared/db.py` | — | SQLAlchemy URL fallback if ODBC var is unset. Falls back to `SQL_SERVER_CONNECTION_STRING`. |
| `PORT` | `app/brochure_main.py`, `gunicorn-brochure.conf.py` | `8003` | Validated integer `1..65535` at import time. |
| `WEB_CONCURRENCY` | `gunicorn-brochure.conf.py` | `1` | Gunicorn worker count. |
| `GUNICORN_TIMEOUT` | `gunicorn-brochure.conf.py` | `120` | Worker timeout in seconds. |
| `LOG_LEVEL` | `app/shared/logger.py`, `gunicorn-brochure.conf.py` | `INFO` / `info` | Logger and Gunicorn log level. |
| `ALLOWED_ORIGINS` | `app/brochure_main.py` | `*` | Comma-separated origins for `CORSMiddleware`. |
| `UPLOADS_DIR` | `app/brochureiq/config.py` | `<cwd>/uploads` | Public static directory mounted at `/api/uploads`. |
| `PRIVATE_PDF_UPLOAD_DIR` | `app/brochureiq/routes/brochure.py` | `<tempdir>/bonc_brochureiq_private_uploads` | Private temp storage for uploaded PDFs; must not be inside `UPLOADS_DIR`. |
| `GROQ_API_KEY` | `app/brochureiq/services/ai_structure.py` | `None` | Required for Groq AI structuring; triggers `_fallback_structure()` in `brochure.py` if unset. |
| `GROQ_API_URL` | `app/brochureiq/services/ai_structure.py` | `https://api.groq.com/openai/v1/chat/completions` | Chat completions endpoint URL. |
| `GROQ_MODEL` | `app/brochureiq/services/ai_structure.py` | `openai/gpt-oss-120b` | Model identifier for Groq structuring calls. |
| `GROQ_PAGE_DELAY_SEC` | `app/brochureiq/services/ai_structure.py` | `0.2` | Delay between non-empty pages (`>= 0`). |
| `OCR_WORKER_COUNT` | `app/brochureiq/services/ocr_pool.py` | `4` | Max threads in OCR `ThreadPoolExecutor`. |
| `TESSERACT_CMD` | `app/brochureiq/services/ocr_pool.py` | `None` | Explicit path to `tesseract` binary. |
| `SEARCH_INTERNAL_BASE_URL` | `app/brochureiq/services/search_index_client.py` | `""` | Loopback URL of `bonc-search-ai` (e.g., `http://127.0.0.1:8002`). |
| `SEARCH_INTERNAL_API_TOKEN` | `app/brochureiq/services/search_index_client.py` | `""` | Bearer secret matching `bonc-search-ai`'s `SEARCH_INTERNAL_API_TOKEN`. |

*(Implicit third-party runtime env var: `U2NET_HOME` controls where `rembg` caches `u2netp.onnx`, defaulting to `~/.u2net`.)*

---

## 4. Dependencies (`requirements.txt` & Host Packages)

**Python packages (`requirements.txt` — 14 packages):**
- Web/ASGI: `fastapi==0.115.6`, `uvicorn==0.34.0`, `gunicorn==23.0.0`, `python-multipart==0.0.20`, `pydantic==2.12.5`, `python-dotenv==1.0.1`, `httpx==0.28.1`
- Database: `SQLAlchemy==2.0.51`, `pyodbc==5.3.0`
- PDF / OCR / Image / ML: `PyMuPDF==1.25.1`, `pytesseract==0.3.13`, `pillow==12.3.0`, `rembg==2.0.77`, `onnxruntime==1.24.4`

**Required host binaries/drivers:**
- Microsoft ODBC Driver 17 or 18 for SQL Server
- `tesseract-ocr` binary (`eng` language data)

---

## 5. Completed Decoupling & Hardening Summary

1. **SQL & Route Decoupling:** `app/shared/db.py` now reflects strictly `["Brochures", "Products"]`; `b2b_companies_table()`, `b2b_products_table()`, `serialize_b2b_product_row()`, and the `B2BProducts` fallback query in `GET /api/products/{id_or_slug}` have been removed.
2. **Schema Cleanup:** Removed unused `BusinessSearchResult`, `ProductSearchResult`, `PaginationMeta`, and `UnifiedSearchResponse` from `app/brochureiq/models.py`.
3. **Configurable Groq & Resilience:** `GROQ_API_URL`, `GROQ_MODEL`, and `GROQ_PAGE_DELAY_SEC` (default `0.2s`) are environment-configurable, replacing the fixed `3s` inter-page sleep; transient/rate-limit responses (`429`, `5xx`, `httpx.TransportError`) use exponential backoff and honor numeric `Retry-After` headers.
4. **Deployment Readiness:** All Search AI routes, indexes, B2B tables, and legacy compatibility shims are removed. Populate `.env` from `.env.example` (including an absolute persistent `UPLOADS_DIR`, SQL Server credentials, `GROQ_API_KEY`, and optional `SEARCH_INTERNAL_*`), run `sql/schema.sql` (or migrations), and launch via `./start.sh` or `gunicorn -c gunicorn-brochure.conf.py app.brochure_main:app` behind Nginx (`127.0.0.1:8003`).

---

## 6. Standalone Frontend (`frontend/`)

- **Stack & Conventions:** React 19.1, Vite 7.3, TypeScript 5.9 (`strict: true`), Tailwind CSS v4 (`@tailwindcss/vite`), and `lucide-react` — matching `BONC_Search_Admin/frontend` React/Vite/TS conventions while adopting `boncnetwork.com`'s exact color tokens (`#1f5dac` brand blue, `#1a4f94` hover, `#2f74c9` light, `#eaf3ff` soft tint, `#fe610c` accent orange, Manrope/Inter typography). Note: `package.json` pins `overrides.rollup = "4.68.1"` to match `BONC_Search_Admin` and avoid Windows Smart App Control blocking `rollup@4.69.1` native `.node` binaries.
- **Vendor UX Integration Point:** Modeled on `boncnetwork.com`'s collapsible brand-blue **Business** sidebar (`Dashboard`, `My Products`), placing **Import Brochure** ("Add Brochure / Import Catalog") directly inside the **Business Catalog** navigation shell, as a primary CTA inside **My Products** and the sticky header, and as the hero workflow inside **Dashboard**, paired with **Brochure History** and **Background Studio**.
- **Verified Backend API Mapping (`frontend/src/lib/brochure-api.ts`, `VITE_API_BASE_URL` default `http://127.0.0.1:8003`):**
  - `GET /health/ready`: Live header readiness indicator showing database, uploads, and `rembg` background-removal warmup status.
  - `POST /api/preview` + `GET /api/uploads/{filename}`: Uploads PDF/image brochures (validated client-side for `.pdf/.jpg/.jpeg/.png` and 50 MB limit) and renders interactive selectable page thumbnails with quick page-range input (`1-3, 5`) and lightbox zoom. Source `File` stays in client memory between preview and extraction because the backend deletes source PDFs immediately after preview.
  - `POST /api/process`: Submits `file`, `category` (from the 13 `CATEGORIES` in `app/brochureiq/models.py`), and optional `selectedPages` JSON integer array for PDFs; renders multi-stage extraction progress and error recovery, then loads editable product drafts plus the `imagePool` (`embedded` + `page` assets).
  - `POST /api/remove-background`: Exposed in three places — 1-click cleanup on extracted product images (fetching the `/api/uploads/...` asset as a `File`), 1-click/upload cleanup inside `ProductDetailDrawer`, and the standalone **Background Studio** with Before/After transparency checkerboard preview and direct attach to saved products.
  - `POST /api/products`: Maps reviewed drafts (`name` -> `productName`, specs, features, up to 5 relative `/api/uploads/...` images, `sourceFileName`, `imagePath`) to save selected items to SQL Server.
  - `GET /api/products`, `GET /api/products/{id_or_slug}`, `PATCH /api/products/{product_id}`, `DELETE /api/products/{product_id}`: Full **My Products** catalog grid/table, direct ID/slug lookup & hash deep-linking (`#/products/:idOrSlug`), photo curation/reordering/background cleanup (`PATCH` up to 5 images), and confirmed deletion.
  - `GET /api/brochures` & `DELETE /api/brochures/{brochure_id}`: **Brochure History** list and detail drawer (displaying complete brochure fields returned by `GET /api/brochures` — summary, extracted page images, specifications, additional sections, collapsible OCR text, and linked saved products — since no separate `GET /api/brochures/{id}` route exists in `brochure.py`).
- **Build & Run Commands:** From `frontend/`: `npm install`, `npm run dev` (`http://127.0.0.1:5176`), `npm run typecheck`, `npm run build` (`dist/`), `npm run preview` (`http://127.0.0.1:4176`).
