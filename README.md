# BONC BrochureIQ API (`bonc-brochureiq`)

Standalone FastAPI backend for **BrochureIQ** on [BONC Network](https://www.boncnetwork.com/). It ingests uploaded product brochures and catalogs (PDF, JPG, JPEG, PNG), renders page previews, extracts embedded product images, runs concurrent Tesseract OCR and Groq LLM structuring (with a deterministic heuristic fallback), removes image backgrounds via ONNX/`rembg`, and manages brochure history and extracted product library records in Microsoft SQL Server.

> **Service Boundary:** Search AI routes, FAISS/sentence-transformer indexes, and B2B search pipelines live in the separate `bonc-search-ai` service. After product writes or deletions commit in SQL Server, BrochureIQ notifies Search AI over its loopback internal refresh endpoint (`POST /internal/v1/indexes/local-products/refresh`).

---

## Features

- **Brochure Preview (`POST /api/preview`)** — Validates PDF/image uploads (extension, magic/format verification, 50 MB size cap, page count & pixel bounds), stores source PDFs in request-scoped private storage outside `/api/uploads`, and renders JPEG page thumbnails.
- **OCR + AI Catalog Extraction (`POST /api/process`)** — Renders selected PDF pages at lossless 3.0x scale, extracts embedded XObject product photos with quadrant positions, runs multi-threaded Tesseract OCR (`ocr_pool.py`), structures product listings page-by-page with Groq (`ai_structure.py`) or heuristic fallback, and pairs each product with its best region-matched photo plus a global `imagePool`.
- **Background Removal (`POST /api/remove-background`)** — Runs cached `u2netp` ONNX segmentation (`rembg`) warmed up at service startup, downscaling oversized inputs (`<= 1500px`) for predictable CPU latency.
- **Brochure History & Product Library** — CRUD endpoints over SQL Server `Brochures` and `Products` tables with sanitized public error responses.
- **Health Probes** — Legacy `/api/healthz` compatibility plus `/health/live` and `/health/ready` checks.

---

## Project Structure

```text
bonc-brochureiq/
├── app/
│   ├── __init__.py
│   ├── brochure_main.py                 # Standalone FastAPI entrypoint (app.brochure_main:app)
│   ├── brochureiq/
│   │   ├── __init__.py
│   │   ├── config.py                    # UPLOADS_DIR resolution
│   │   ├── models.py                    # Pydantic schemas, category list & row builders
│   │   ├── routes/
│   │   │   ├── __init__.py
│   │   │   └── brochure.py              # Brochure preview/process, bg-removal & product CRUD routes
│   │   └── services/
│   │       ├── __init__.py
│   │       ├── ai_structure.py          # Groq LLM page-by-page product structuring
│   │       ├── bg_remover.py            # Cached ONNX/rembg u2netp background removal
│   │       ├── image_extractor.py       # PyMuPDF thumbnails, OCR renders, XObject extraction & crops
│   │       ├── ocr_pool.py              # ThreadPoolExecutor wrapper for pytesseract
│   │       └── search_index_client.py   # Internal HTTP client for Search AI index refresh
│   └── shared/
│       ├── __init__.py
│       ├── db.py                        # SQL Server engine pool & SQLAlchemy table reflection
│       ├── logger.py                    # Structured stdout logger
│       └── serialize.py                 # SQL PascalCase/JSON -> camelCase API serializers
├── sql/
│   ├── schema.sql                       # Initial table & index DDL
│   └── migrations/
│       ├── 001_add_product_model_description.sql
│       └── 002_add_image_and_slug_columns.sql
├── frontend/                            # Standalone React 19 + Vite + TypeScript + Tailwind CSS UI
│   ├── src/
│   │   ├── App.tsx                      # Hash-routed BONC Business Catalog workspace
│   │   ├── index.css                    # Tailwind CSS v4 + BONC brand tokens (#1f5dac, #eaf3ff, #fe610c)
│   │   ├── lib/
│   │   │   ├── brochure-api.ts          # Typed BrochureIQ REST client (VITE_API_BASE_URL)
│   │   │   └── format.ts                # Date, byte, and PDF page-range parser helpers
│   │   └── components/
│   │       ├── AppShell.tsx             # BONC topbar + collapsible brand-blue Business sidebar
│   │       ├── OverviewPage.tsx         # Business Catalog dashboard & Brochure import hero
│   │       ├── BrochureImportPage.tsx   # 3-step Upload/Preview -> AI Extract/Review -> Save flow
│   │       ├── ExtractedProductCard.tsx # Inline editor, image pool picker & 1-click BG cleanup
│   │       ├── ProductsPage.tsx         # My Products catalog grid/table + ID/slug lookup
│   │       ├── ProductDetailDrawer.tsx  # GET /api/products/{id_or_slug}, PATCH images & DELETE
│   │       ├── BrochuresPage.tsx        # Brochure history list, detail drawer & DELETE
│   │       ├── BackgroundStudioPage.tsx # Standalone rembg studio + attach to saved products
│   │       ├── ConfirmDialog.tsx        # Reusable destructive confirmation modal
│   │       └── ImageLightbox.tsx        # Fullscreen page/photo zoom viewer
│   ├── .env.example                     # VITE_API_BASE_URL=http://127.0.0.1:8003
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── tests/                               # Unit & regression test suite (unittest)
├── uploads/                             # Default local public media mount (/api/uploads)
├── .env.example                         # Placeholder environment configuration template
├── .gitignore
├── context.md                           # Architecture, boundary & session handoff context
├── gunicorn-brochure.conf.py            # Production Gunicorn config (127.0.0.1:<PORT>, 1 worker)
├── README.md
├── requirements.txt                     # BrochureIQ-only Python dependencies
└── start.sh                             # Linux/Contabo Gunicorn startup script
```

---

## Prerequisites

- **Python** 3.11+
- **Microsoft SQL Server** + [Microsoft ODBC Driver 17 or 18 for SQL Server](https://learn.microsoft.com/sql/connect/odbc/download-odbc-driver-for-sql-server)
- **Tesseract OCR** installed on the host:
  - Ubuntu/Debian: `sudo apt-get update && sudo apt-get install -y tesseract-ocr`
  - macOS: `brew install tesseract`
  - Windows: Install Tesseract OCR (auto-detected on `PATH` or `C:\Program Files\Tesseract-OCR\tesseract.exe`, or set `TESSERACT_CMD` in `.env`)

---

## Setup & Database Initialization

1. **Create a virtual environment and install dependencies:**
   ```bash
   python -m venv venv
   source venv/bin/activate          # Windows PowerShell: .\venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env              # Windows PowerShell: Copy-Item .env.example .env
   ```
   Edit `.env` with your SQL Server connection string, `GROQ_API_KEY`, persistent `UPLOADS_DIR`, and optional `SEARCH_INTERNAL_*` values.

3. **Initialize SQL Server tables:**
   - Fresh database: run `sql/schema.sql`.
   - Existing database: apply incremental scripts in `sql/migrations/` (`001_add_product_model_description.sql`, `002_add_image_and_slug_columns.sql`).

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `APP_ENV` | `local` | Active environment (`local`, `staging`, or `production`); selects `SQL_SERVER_ODBC_CONNECT_<ENV>`. |
| `PORT` | `8003` | TCP port for Uvicorn / Gunicorn (`1..65535`). |
| `WEB_CONCURRENCY` | `1` | Gunicorn worker processes (keep `1` unless host RAM accommodates multiple ONNX sessions). |
| `GUNICORN_TIMEOUT` | `120` | Gunicorn worker timeout in seconds. |
| `LOG_LEVEL` | `INFO` | Logging verbosity (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |
| `ALLOWED_ORIGINS` | `*` | Comma-separated CORS origins (`allow_credentials=False`). |
| `SQL_SERVER_ODBC_CONNECT_<ENV>` | — | Raw ODBC connection string for `<ENV>` (`LOCAL`, `STAGING`, `PRODUCTION`), or unsuffixed `SQL_SERVER_ODBC_CONNECT`. |
| `SQL_SERVER_CONNECTION_STRING_<ENV>` | — | Optional SQLAlchemy URL (`mssql+pyodbc://...`) fallback if raw ODBC string is unset. |
| `UPLOADS_DIR` | `./uploads` | Writable directory mounted at `/api/uploads` for generated previews, crops, and uploaded images. |
| `PRIVATE_PDF_UPLOAD_DIR` | `<tempdir>/bonc_brochureiq_private_uploads` | Temporary private directory for source PDFs (must reside **outside** `UPLOADS_DIR`). |
| `GROQ_API_KEY` | — | Groq API key for LLM product structuring (falls back to heuristic parser when unset or unavailable). |
| `GROQ_API_URL` | `https://api.groq.com/openai/v1/chat/completions` | Chat completions endpoint URL for Groq or compatible provider. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | LLM model identifier used for page-by-page product structuring. |
| `GROQ_PAGE_DELAY_SEC` | `0.2` | Optional delay in seconds between non-empty PDF pages (`0` disables inter-page sleep; exponential backoff handles `429`/5xx retries). |
| `OCR_WORKER_COUNT` | `4` | Thread pool size for concurrent page OCR. |
| `TESSERACT_CMD` | Auto-detected | Optional explicit path to the `tesseract` executable. |
| `SEARCH_INTERNAL_BASE_URL` | `""` | Base URL for Search AI internal API (e.g., `http://127.0.0.1:8002`). |
| `SEARCH_INTERNAL_API_TOKEN` | `""` | Shared Bearer token for `POST /internal/v1/indexes/local-products/refresh`. |

---

## Running the Service

### Local Development

```bash
# Direct module execution (binds to 127.0.0.1:${PORT:-8003})
python -m app.brochure_main

# Or with Uvicorn hot reload
uvicorn app.brochure_main:app --host 127.0.0.1 --port 8003 --reload
```

### Production / Staging (Gunicorn on Linux / Contabo)

```bash
chmod +x start.sh
./start.sh
```

Or invoke Gunicorn directly:

```bash
APP_ENV=staging PORT=8003 WEB_CONCURRENCY=1 \
  UPLOADS_DIR=/var/lib/bonc-brochureiq/uploads \
  SEARCH_INTERNAL_BASE_URL=http://127.0.0.1:8002 \
  SEARCH_INTERNAL_API_TOKEN='<shared-secret>' \
  venv/bin/gunicorn -c gunicorn-brochure.conf.py app.brochure_main:app
```

### Running Tests

```bash
python -B -m unittest discover -s tests -v
```

---

## Frontend (`frontend/`)

Standalone **React 19 + Vite 7 + TypeScript + Tailwind CSS v4** frontend modeled after [boncnetwork.com](https://www.boncnetwork.com/)'s vendor **Business** workspace (white topbar with rounded search pill + collapsible `#1f5dac` brand-blue sidebar) and `BONC_Search_Admin` frontend conventions.

### Where the Brochure Flow Is Integrated

On `boncnetwork.com`, vendors manage their storefront inside the collapsible brand-blue **Business** sidebar (`Dashboard` `/business-dashboard` and `My Products` `/product-listings`). BrochureIQ's **"Add Brochure / Import Catalog"** experience is integrated naturally into that exact vendor catalog workflow:

- **Business Sidebar (`Import Brochure`)**: Dedicated entry directly adjacent to **Dashboard** and **My Products**, alongside **Brochure History** and **Background Studio**.
- **My Products (`Import from Brochure` CTA)**: Primary action button in the catalog header so vendors can bulk-import structured products from PDF/image brochures instead of entering listings manually.
- **Business Dashboard (`Add Brochures & Import Your Product Catalog`)**: Hero workflow card showing live product/brochure counts, active categories, and `rembg` readiness.
- **Top Header Bar (`+ Import Brochure`)**: Persistent quick-launch CTA plus live backend readiness indicator (`GET /health/ready`) and global catalog search.

### Frontend Prerequisites & Setup

- **Node.js** 20+ (verified with Node 24 / npm 11)

1. **Install dependencies:**
   ```bash
   cd frontend
   npm install
   ```

2. **Configure environment variables (optional — defaults to `http://127.0.0.1:8003`):**
   ```bash
   cp .env.example .env.local        # Windows PowerShell: Copy-Item .env.example .env.local
   ```

   | Variable | Default | Description |
   |---|---|---|
   | `VITE_API_BASE_URL` | `http://127.0.0.1:8003` | Base URL of the running BrochureIQ FastAPI backend. |
   | `VITE_BASE_PATH` | `./` | Public base path for static builds behind a reverse proxy. |
   | `VITE_PORT` | `5176` | Local Vite dev server port (`http://127.0.0.1:5176`). |
   | `VITE_PREVIEW_PORT` | `4176` | Local Vite preview server port (`http://127.0.0.1:4176`). |

3. **Run or build the frontend:**
   ```bash
   npm run dev        # Start Vite dev server on http://127.0.0.1:5176
   npm run typecheck  # Run strict TypeScript check (tsc --noEmit)
   npm run build      # Typecheck + production bundle in frontend/dist/
   npm run preview    # Serve production build locally on http://127.0.0.1:4176
   ```

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/healthz` | Legacy public health check (`{"status": "ok"}`). |
| `GET` | `/health/live` | Liveness probe (`200 {"status": "ok", "service": "brochureiq"}`). |
| `GET` | `/health/ready` | Readiness probe (`200` when SQL Server is connected and `UPLOADS_DIR` is writable; `503` otherwise; includes `backgroundRemoval` warmup state). |
| `GET` | `/api/uploads/{filename}` | Static file mount serving generated thumbnails, OCR renders, crops, extracted photos, and background-removed PNGs. |
| `POST` | `/api/preview` | Multipart `file` upload (`.pdf`, `.jpg`, `.jpeg`, `.png`, max 50 MB); returns page count and preview image URLs. |
| `POST` | `/api/process` | Multipart `file`, `category`, and optional `selectedPages` (JSON int array); runs OCR + AI extraction, saves `Brochures` row, and returns structured products + `imagePool`. |
| `POST` | `/api/remove-background` | Multipart image `file` (`.jpg`, `.jpeg`, `.png`); returns `{"url": "/api/uploads/<png>"}` with background removed. |
| `GET` | `/api/brochures` | Lists processed brochure history ordered by `UploadDate DESC`. |
| `DELETE` | `/api/brochures/{brochure_id}` | Deletes a brochure record by numeric ID. |
| `GET` | `/api/products` | Lists saved brochure products ordered by `CreatedDate DESC`. |
| `GET` | `/api/products/{id_or_slug}` | Fetches a product from `Products` by numeric `Id` or `Slug`. |
| `POST` | `/api/products` | Saves/deduplicates extracted products (`{"products": [...]}`) to `Products` (`201 Created`) and triggers Search AI local-product index refresh. |
| `PATCH` | `/api/products/{product_id}` | Replaces a product's `Images` array (up to 5 URLs). |
| `DELETE` | `/api/products/{product_id}` | Deletes a saved product by numeric ID and triggers Search AI local-product index refresh. |
