# BONC BrochureIQ — Architecture & Session Context (`context.md`)

Last updated: 2026-11-30  
Extracted from: `D:\Study\Internships\Costipro\Project\BONC_Project_stage_audit` (`py-backend/`)  
Target repository: `D:\Study\Internships\Costipro\Project\bonc-brochureiq`

---

## 1. Service Purpose & Architectural Boundary

`bonc-brochureiq` is the standalone Python/FastAPI microservice responsible for brochure/catalog ingestion, PDF/image rendering, OCR, LLM product structuring, background removal, brochure history, and the local extracted-product library for BONC Network.

- **Strict Microservice Split:** Extracted from the Phase 3A service-separation candidate in `BONC_Project_stage_audit/py-backend`. Search AI (`bonc-search-ai`, port `8002`) runs as a separate process/repository and owns all FAISS/sentence-transformer indexes and `/api/search` routes.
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
| `app/brochureiq/routes/brochure.py` | Implements upload/magic-byte/dimension/page-limit validation, `POST /preview`, `POST /process`, `POST /remove-background`, `GET/DELETE /brochures`, `GET/POST/PATCH/DELETE /products`, `GET /products/{id_or_slug}`, artifact cleanup on failure/cancellation, and sanitized 500 error responses. |
| `app/brochureiq/services/image_extractor.py` | PyMuPDF (`fitz`) + Pillow helpers: PDF page counting, 2.5x JPEG thumbnails, 3.0x lossless PNG OCR renders, XObject embedded photo extraction (filtering soft-masks, `<2500px²` icons, and `>4:1` strips, with MD5 dedup and 6-zone page quadrant classification), quadrant cropping, and `imagePool` assembly. |
| `app/brochureiq/services/ocr_pool.py` | Lazy `ThreadPoolExecutor` (`OCR_WORKER_COUNT`, default `4`) running `pytesseract.image_to_string(..., lang="eng")` concurrently across pages; tolerates partial page failures and raises only if all pages fail. |
| `app/brochureiq/services/ai_structure.py` | Splits OCR text by `--- PAGE <n> ---` markers, calls Groq (`openai/gpt-oss-120b`) with JSON mode (`temperature=0.1`, `max_tokens=4096`), enforces inter-page rate-limit delays, sanitizes provider error bodies, and deduplicates products by `(name, model)`. |
| `app/brochureiq/services/bg_remover.py` | Builds a single `@lru_cache` ONNX `SessionOptions` (pinned to 1 intra/inter-op thread) for `rembg` (`u2netp`), downscales images `>1500px`, and returns transparent PNG bytes. |
| `app/brochureiq/services/search_index_client.py` | Async `httpx` client (`2s` connect/write/pool, `60s` read timeout) calling Search AI's internal local-product refresh endpoint. |
| `app/shared/db.py` | Builds SQL Server engine URL from `APP_ENV` + `SQL_SERVER_ODBC_CONNECT_<ENV>` (or `SQL_SERVER_CONNECTION_STRING_<ENV>`), configures connection pooling (`pool_size=5, max_overflow=10, pool_timeout=30, pool_recycle=1800`), and reflects tables at startup. |
| `app/shared/logger.py` | Configures stdout `api-server` logger using `LOG_LEVEL`. |
| `app/shared/serialize.py` | Converts SQL Server `Brochures`, `Products`, and `B2BProducts` rows (including JSON-encoded `NVARCHAR(MAX)` columns and `Decimal`/`datetime` fields) to camelCase API dicts. |
| `sql/` | `schema.sql` and incremental migrations `001_add_product_model_description.sql` and `002_add_image_and_slug_columns.sql`. |
| `tests/` | 7 `unittest` test modules (56 test cases total) covering upload validation, page-selection validation, OCR/Groq reliability & artifact cleanup, deduplication & PDF privacy, API error sanitization, B2B product detail serialization, and the Search AI internal HTTP client. |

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

**Excluded packages from legacy combined `requirements.txt`:**
- `faiss-cpu`, `sentence-transformers`, `pyspellchecker` (Search AI only)
- `openpyxl` (legacy `scripts/import_b2b_products.py` only)
- `numpy` (not directly imported by BrochureIQ; pulled transitively by `rembg`/`onnxruntime`)

**Required host binaries/drivers:**
- Microsoft ODBC Driver 17 or 18 for SQL Server
- `tesseract-ocr` binary (`eng` language data)

---

## 5. Excluded & Adapted Items from `BONC_Project_stage_audit`

### Excluded
- **Search AI backend code:** `py-backend/app/search_main.py`, `py-backend/app/search_ai/**`, `py-backend/sql/migrations/003_create_search_ai_settings.sql`
- **Legacy combined rollback entrypoint & config:** `py-backend/app/main.py`, `py-backend/gunicorn.conf.py`, `py-backend/ARCHITECTURE.md`, `PHASE3A_README.md`
- **Legacy import-compatibility shims:** `py-backend/app/config.py`, `app/db.py`, `app/logger.py`, `app/models.py`, `app/routes/**`, `app/utils/**` (replaced by canonical `app.brochureiq.*` and `app.shared.*` imports)
- **Search AI unit tests:** `test_internal_refresh.py`, `test_search_app.py`, `test_search_common_spelling.py`, `test_search_runtime_settings.py`, `test_search_settings_api.py`, `test_search_settings_model.py`, `test_search_settings_store.py`
- **Legacy B2B data dumps & importers:** `py-backend/data/` (`b2b_products.xlsx`, `Final_Master_Company_Data.csv`), `py-backend/scripts/` (`import_b2b_companies.py`, `import_b2b_products.py`)
- **Frontend, OpenAPI workspace & Search AI docs:** `react-frontend/`, `search-ai-admin/`, `lib/`, `scripts/`, `docs/`, `package.json`, `package-lock.json`, `tsconfig*.json`, `.npmrc`
- **Caches / local artifacts:** `__pycache__/`, `.pytest_cache/`, `.venv/`, `venv/`, `node_modules/`, `.env`

### Partially Adapted
- **`start.sh`:** Updated from legacy `-c gunicorn.conf.py app.main:app` (port `8000`, 2 workers) to `-c gunicorn-brochure.conf.py app.brochure_main:app` (port `8003`, 1 worker, supporting `venv/`, `.venv/`, or system `gunicorn`).
- **`tests/*.py` (7 Brochure test files):** Updated legacy shim imports and `unittest.mock.patch` targets (`app.routes.brochure`, `app.models`, `app.utils.*`) to canonical standalone module paths (`app.brochureiq.routes.brochure`, `app.brochureiq.models`, `app.brochureiq.services.*`, `app.shared.serialize`), and ensured lightweight `onnxruntime`/`rembg` test stubs are present in every route-importing test file so each file can run independently in CI without model weights installed.
- **`.gitignore`:** Scoped to Python standalone backend (`uploads/*` + `!uploads/.gitkeep` at repo root instead of `py-backend/uploads/*`).

---

## 6. Current Status & Open Items Before Production / Further Improvement

1. **Unconditional reflection of `B2BCompanies` and `B2BProducts` in `app/shared/db.py`:**
   - `connect_sql_server()` runs `metadata.reflect(bind=conn, only=["Brochures", "Products", "B2BCompanies", "B2BProducts"])`.
   - `B2BCompanies` is completely unused by BrochureIQ (`b2b_companies_table()` has zero callers).
   - `B2BProducts` is queried only as a fallback in `brochure.py:_get_product_sync()` (`GET /api/products/{id_or_slug}`).
   - **Impact:** If BrochureIQ connects to a SQL Server database where `B2BCompanies` or `B2BProducts` does not exist (e.g., `RN_BoncNetwork_Prod` which uses live `Company` / `ProductsAndServices` tables rather than the legacy CSV/XLSX tables), `connect_sql_server()` will raise `NoSuchTableError` and `/health/ready` will remain `503`. Inspect/make `B2BProducts` optional (like `bonc-search-ai` did for `Products`) and remove `B2BCompanies` reflection before pointing at a DB without those tables.
2. **Import-time `UPLOADS_DIR` evaluation and directory creation:**
   - `app/brochureiq/config.py` evaluates `UPLOADS_DIR` at import time, and `app/brochure_main.py` calls `ensure_dir(UPLOADS_DIR)` and `StaticFiles(directory=UPLOADS_DIR)` at module import time. Always configure an absolute persistent `UPLOADS_DIR` in staging/production before launching Gunicorn so media survives code deploys.
3. **Hardcoded loopback bind (`127.0.0.1`):**
   - Both `gunicorn-brochure.conf.py` (`bind = f"127.0.0.1:{_port}"`) and `app/brochure_main.py` (`host="127.0.0.1"`) bind strictly to loopback. This matches Contabo host-local Nginx reverse-proxying, but requires adding a `HOST` env override if containerizing with Docker.
4. **Groq model, URL & per-page sleep latency (`app/brochureiq/services/ai_structure.py`):**
   - Hardcodes `GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"` and `GROQ_MODEL = "openai/gpt-oss-120b"`.
   - Sleeps `3s` after every page (`6s` on HTTP 429). Processing a PDF with `>30` selected pages can exceed `GUNICORN_TIMEOUT=120` (~90s+ in sleep alone before OCR/LLM latency). Consider making `GROQ_MODEL` configurable and bounding max selected pages per synchronous `/process` call or moving large batches to async jobs.
5. **First-boot `rembg` weight download:**
   - `bg_remover.py` downloads `u2netp.onnx` (~5 MB) to `~/.u2net` on first warmup if absent. Ensure outbound HTTPS access on first start or pre-populate `U2NET_HOME` for restricted service accounts.
6. **Unused legacy search schemas in `app/brochureiq/models.py`:**
   - `BusinessSearchResult`, `ProductSearchResult`, `PaginationMeta`, and `UnifiedSearchResponse` (lines 139–190) are unused remnants from the pre-split codebase and can be safely removed in a future cleanup commit.
