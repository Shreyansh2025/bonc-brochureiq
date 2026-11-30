import asyncio
import json
import os
import re
from typing import Any, TypedDict

import httpx

from app.shared.logger import logger

DEFAULT_GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
DEFAULT_GROQ_PAGE_DELAY_SEC = 0.2
MAX_RETRIES_PER_PAGE = 3
BASE_RETRY_DELAY_SEC = 1.0
MAX_BACKOFF_SEC = 30.0

GROQ_API_URL = os.getenv("GROQ_API_URL", "").strip() or DEFAULT_GROQ_API_URL
GROQ_MODEL = os.getenv("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL

PAGE_PATTERN = re.compile(r"---\s*PAGE\s+(\d+)\s*---", re.IGNORECASE)

SYSTEM_PROMPT = """You are an expert parts catalog and tabular price list parser.

CRITICAL RULES FOR TABULAR / LIST PAGES:
1. ROW-BY-ROW EXTRACTION: This page contains a table or list where each row is a separate product (e.g., matching a product name/title with its size, code, or description).
2. YOU MUST CREATE A SEPARATE PRODUCT OBJECT FOR EVERY SINGLE ROW in the table. Never group multiple table rows into a single product's features.
3. MAP FIELDS ACCURATELY:
   - "title": The product name from that row (e.g., "Brass Copler", "Brass Male Female Nipple").
   - "specifications": Put sizes, dimensions, or material codes found in that row here.
   - "price": Any price listed in that row.

4. OUTPUT FORMAT (valid JSON only):
{
  "products": [
    {
      "title": "Row Product Name",
      "model": "Model code if present, else null",
      "category": "Fittings / Hardware",
      "description": "Description from row",
      "price": "null",
      "specifications": { "Size": "3/4\\" x 1/2\\"" },
      "features": [],
      "pages": [4],
      "imageRegion": "left"
    }
  ]
}

IMPORTANT: Return ONLY valid JSON containing an array for every single row."""


class ExtractedProduct(TypedDict):
    name: str
    model: str | None
    category: str | None
    description: str | None
    price: str | None
    specifications: dict[str, str]
    features: list[str]
    pages: list[int]
    imageRegion: str | None


class _RetryableGroqError(RuntimeError):
    """Transient Groq API failure eligible for exponential backoff retry."""

    def __init__(self, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.retry_after = retry_after


def _get_groq_api_url() -> str:
    return os.getenv("GROQ_API_URL", "").strip() or DEFAULT_GROQ_API_URL


def _get_groq_model() -> str:
    return os.getenv("GROQ_MODEL", "").strip() or DEFAULT_GROQ_MODEL


def _get_page_delay_sec() -> float:
    raw = os.getenv("GROQ_PAGE_DELAY_SEC")
    if raw is None or not raw.strip():
        return DEFAULT_GROQ_PAGE_DELAY_SEC
    try:
        delay = float(raw.strip())
    except ValueError:
        logger.warning("Invalid GROQ_PAGE_DELAY_SEC=%r; using %ss", raw, DEFAULT_GROQ_PAGE_DELAY_SEC)
        return DEFAULT_GROQ_PAGE_DELAY_SEC
    if delay < 0:
        logger.warning("Negative GROQ_PAGE_DELAY_SEC=%r; using %ss", raw, DEFAULT_GROQ_PAGE_DELAY_SEC)
        return DEFAULT_GROQ_PAGE_DELAY_SEC
    return delay


def _parse_retry_after(response: Any) -> float | None:
    headers = getattr(response, "headers", None)
    if headers is None or not hasattr(headers, "get"):
        return None
    raw = headers.get("Retry-After")
    if raw is None:
        raw = headers.get("retry-after")
    if not isinstance(raw, (str, int, float)):
        return None
    try:
        seconds = float(str(raw).strip())
    except ValueError:
        return None
    if seconds < 0:
        return 0.0
    return min(seconds, MAX_BACKOFF_SEC)


def _compute_backoff(attempt: int, retry_after: float | None) -> float:
    exponential = min(BASE_RETRY_DELAY_SEC * (2 ** attempt), MAX_BACKOFF_SEC)
    if retry_after is not None:
        return min(max(exponential, retry_after), MAX_BACKOFF_SEC)
    return exponential


async def structure_text_with_ai(raw_text: str) -> dict[str, Any]:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY not configured")

    if not raw_text or len(raw_text.strip()) < 50:
        raise RuntimeError("Insufficient text for AI structuring")

    # Split strictly page by page to keep token payload tiny and safe from rate limits
    pages = [page_content for page_content in raw_text.split("--- PAGE") if page_content.strip()]
    logger.info(f"AI structuring total pages: {len(pages)}")

    page_delay = _get_page_delay_sec()
    all_products: list[ExtractedProduct] = []

    async with httpx.AsyncClient(timeout=60) as client:
        for i, page_content in enumerate(pages):
            page_text = f"--- PAGE {page_content}"

            chunk_products = await _process_page_with_retry(client, page_text, api_key, page_index=i + 1)
            if chunk_products:
                all_products.extend(chunk_products)

            if i < len(pages) - 1 and page_delay > 0:
                await asyncio.sleep(page_delay)

    if not all_products:
        raise RuntimeError("AI structuring returned no products")

    deduped = _deduplicate_products(all_products)
    return _build_structured_response(deduped)


async def _process_page_with_retry(
    client: httpx.AsyncClient, page_text: str, api_key: str, *, page_index: int
) -> list[ExtractedProduct]:
    for attempt in range(MAX_RETRIES_PER_PAGE + 1):
        try:
            return await _process_chunk(client, page_text, api_key)
        except (_RetryableGroqError, httpx.TransportError) as err:
            if attempt >= MAX_RETRIES_PER_PAGE:
                logger.error("Page %s AI processing failed after retries: %s", page_index, err)
                return []
            retry_after = err.retry_after if isinstance(err, _RetryableGroqError) else None
            delay = _compute_backoff(attempt, retry_after)
            logger.warning(
                "Page %s AI request transient failure (%s); retrying in %.2fs (attempt %s/%s)",
                page_index,
                err,
                delay,
                attempt + 1,
                MAX_RETRIES_PER_PAGE,
            )
            await asyncio.sleep(delay)
        except Exception as err:
            logger.error("Page %s AI processing failed: %s", page_index, err)
            return []
    return []


async def _process_chunk(
    client: httpx.AsyncClient, chunk_text: str, api_key: str
) -> list[ExtractedProduct]:
    response = await client.post(
        _get_groq_api_url(),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": _get_groq_model(),
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": f"Parse the following OCR text and extract ALL product information completely:\n\n{chunk_text}",
                },
            ],
            "response_format": {"type": "json_object"},
            "max_tokens": 4096,
            "temperature": 0.1,
        },
    )

    if response.status_code == 429 or response.status_code >= 500:
        # Do not include the provider's response body in exceptions or logs.
        # Error bodies are external content and may contain sensitive details.
        raise _RetryableGroqError(
            f"Groq API request failed with HTTP {response.status_code}",
            retry_after=_parse_retry_after(response),
        )

    if response.status_code >= 400:
        raise RuntimeError(f"Groq API request failed with HTTP {response.status_code}")

    data = response.json()
    content = data.get("choices", [{}])[0].get("message", {}).get("content")
    if not content:
        raise RuntimeError("Empty AI response")

    parsed = json.loads(content)
    products = parsed.get("products")
    if not isinstance(products, list):
        return []

    result: list[ExtractedProduct] = []
    for p in products:
        if not isinstance(p, dict):
            continue

        # Robust title fallback
        product_name = str(p.get("title") or p.get("name") or "").strip()
        if not product_name or product_name.lower() in ["null", "none"]:
            product_name = "Unknown Product"

        price_val = str(p.get("price")).strip() if p.get("price") else None
        if price_val and price_val.lower() in ["null", "none", "n/a"]:
            price_val = None

        result.append(
            {
                "name": product_name,
                "model": str(p["model"]).strip() if p.get("model") else None,
                "category": str(p["category"]).strip() if p.get("category") else None,
                "description": str(p["description"]).strip() if p.get("description") else None,
                "price": price_val,
                "specifications": _parse_specs(p.get("specifications")),
                "features": _parse_string_array(p.get("features")),
                "pages": _parse_number_array(p.get("pages")),
                "imageRegion": str(p["imageRegion"]) if p.get("imageRegion") else None,
            }
        )
    return result


def _parse_specs(val: Any) -> dict[str, str]:
    if not isinstance(val, dict):
        return {}
    return {str(k): str(v) for k, v in val.items()}


def _parse_string_array(val: Any) -> list[str]:
    if not isinstance(val, list):
        return []
    return [str(v) for v in val if str(v)]


def _parse_number_array(val: Any) -> list[int]:
    if not isinstance(val, list):
        return []
    result = []
    for v in val:
        try:
            result.append(int(v))
        except (ValueError, TypeError):
            continue
    return result


def _deduplicate_products(products: list[ExtractedProduct]) -> list[ExtractedProduct]:
    """Drop exact duplicates only. Uses a composite key of (name, model) so
    that two different products that happen to share a model code are NOT
    incorrectly merged — only truly identical rows are removed."""
    seen: set[str] = set()
    deduped: list[ExtractedProduct] = []
    for p in products:
        name_part = (p["name"] or "").lower().strip()
        model_part = (p["model"] or "").lower().strip()

        # Composite key: always include both name and model.
        # Previously only model was used, which caused products with the
        # same model code but different names to be silently dropped.
        key = f"{name_part}|{model_part}" if name_part else ""

        if not key:
            # No usable name at all — keep it, don't try to deduplicate
            deduped.append(p)
            continue

        if key in seen:
            continue
        seen.add(key)
        deduped.append(p)
    return deduped


def _build_structured_response(products: list[ExtractedProduct]) -> dict[str, Any]:
    formatted_products = [
        {
            "name": p["name"],
            "model": p["model"],
            "category": p["category"],
            "description": p["description"],
            "price": p["price"],
            "specifications": p["specifications"],
            "features": p["features"],
            "pages": sorted(p["pages"]),
            "images": [],
            "imageRegion": p["imageRegion"],
        }
        for p in products
    ]

    title = ""
    description = ""

    if len(formatted_products) == 1:
        title = formatted_products[0]["name"]
        description = formatted_products[0]["description"] or ""
    elif len(formatted_products) > 1:
        categories = list(
            dict.fromkeys(p["category"] for p in formatted_products if p["category"])
        )
        title = f"Product Catalog ({len(formatted_products)} products)"
        description = f"Contains: {', '.join(categories)}"

    specifications: list[str] = []
    if formatted_products and formatted_products[0]["specifications"]:
        for k, v in formatted_products[0]["specifications"].items():
            specifications.append(f"{k}: {v}")

    return {
        "title": title,
        "description": description,
        "specifications": specifications,
        "additionalSections": [],
        "products": formatted_products,
    }
