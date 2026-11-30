import re
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from app.shared.serialize import json_col

CATEGORIES = [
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
]


class AdditionalSection(BaseModel):
    heading: str | None = None
    content: str | None = None


class BrochureCreate(BaseModel):
    fileName: str
    category: str
    title: str = ""
    description: str = ""
    specifications: list[str] = Field(default_factory=list)
    additionalSections: list[AdditionalSection] = Field(default_factory=list)
    extractedText: str = ""
    extractedImages: list[str] = Field(default_factory=list)

    def to_row(self) -> dict[str, Any]:
        """Builds the PascalCase / JSON-encoded row dict for INSERT INTO Brochures."""
        return {
            "FileName": self.fileName,
            "Category": self.category,
            "Title": self.title,
            "Description": self.description,
            "Specifications": json_col(self.specifications),
            "AdditionalSections": json_col([s.model_dump() for s in self.additionalSections]),
            "ExtractedText": self.extractedText,
            "ExtractedImages": json_col(self.extractedImages),
            "UploadDate": datetime.now(timezone.utc),
        }



class ProductCreate(BaseModel):
    productName: str
    category: str
    model: str | None = None
    description: str = ""
    price: str | None = None
    features: list[str] = Field(default_factory=list)
    specifications: dict[str, Any] = Field(default_factory=dict)
    images: list[str] = Field(default_factory=list, max_length=5)
    sourceFileName: str = ""
    imagePath: str | None = None

    def to_row(self) -> dict[str, Any]:
        """Builds the row dict for INSERT INTO Products with automatic fallbacks."""

        # 1. Fallback for Model: If model is missing, use a slugified version of the product name
        resolved_model = self.model
        if not resolved_model or not resolved_model.strip():
            resolved_model = slugify(self.productName, fallback="model")

        # 2. Fallback for ImagePath: Grab the first image from the images list if imagePath is empty
        resolved_image_path = self.imagePath
        if not resolved_image_path and self.images:
            resolved_image_path = self.images[0]

        row = {
            "ProductName": self.productName,
            "Category": self.category,
            "Model": resolved_model,              # Automatically populated!
            "Description": self.description,
            "Price": self.price,
            "Features": json_col(self.features),
            "Specifications": json_col(self.specifications),
            "Images": json_col(self.images),
            "SourceFileName": self.sourceFileName,
            "CreatedDate": datetime.now(timezone.utc),
            "ImagePath": resolved_image_path,     # Automatically populated!
            # No Slug written here anymore — extracted products live only in
            # our own Products table (never published to the main site's
            # catalog), so they're routed by numeric Id, not a slug. See
            # routes/search.py and the frontend's /products/:idOrSlug route.
        }
        return row


class SaveProductsBody(BaseModel):
    products: list[ProductCreate]
    brochureId: str | None = None


class UpdateProductImages(BaseModel):
    images: list[str] = Field(default_factory=list, max_length=5)


# ─── Slugify helper ─────────────────────────────────────────────────────
# NOTE: this is no longer used to generate URL slugs (see ProductCreate.to_row
# above — the Slug column is never written for extracted products anymore).
# It's kept only as the fallback for the Model field when a product has no
# model number, e.g. "Heavy Duty Tractor #2" -> "heavy-duty-tractor-2".
_SLUG_STRIP_RE = re.compile(r"[^a-z0-9]+")


def slugify(text: str | None, fallback: str = "") -> str:
    """Turns arbitrary text into a URL-friendly slug. Falls back to
    `fallback` (usually a row id) if the text has no usable characters,
    e.g. slugify(None, fallback="42") -> "product-42"."""
    raw = (text or "").strip().lower()
    slug = _SLUG_STRIP_RE.sub("-", raw).strip("-")
    if slug:
        return slug
    return f"product-{fallback}" if fallback else "product"
