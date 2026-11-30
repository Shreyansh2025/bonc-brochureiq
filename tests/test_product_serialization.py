"""Regression tests for standalone BrochureIQ SQL reflection, models, and product serialization."""
from __future__ import annotations

import importlib.util
import sys
import types
import unittest
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

from sqlalchemy import Column, Integer, MetaData, String, Table


def _install_optional_model_stubs() -> None:
    try:
        has_onnxruntime = importlib.util.find_spec("onnxruntime") is not None
    except (ImportError, ValueError):
        has_onnxruntime = "onnxruntime" in sys.modules
    if not has_onnxruntime:
        ort_stub = types.ModuleType("onnxruntime")

        class SessionOptions:
            intra_op_num_threads = 0
            inter_op_num_threads = 0

        ort_stub.SessionOptions = SessionOptions
        sys.modules["onnxruntime"] = ort_stub

    try:
        has_rembg = importlib.util.find_spec("rembg") is not None
    except (ImportError, ValueError):
        has_rembg = "rembg" in sys.modules
    if not has_rembg:
        rembg_stub = types.ModuleType("rembg")
        rembg_stub.new_session = lambda *args, **kwargs: object()
        rembg_stub.remove = lambda *args, **kwargs: b""
        sys.modules["rembg"] = rembg_stub


_install_optional_model_stubs()

from app.brochureiq import models as brochure_models  # noqa: E402
from app.brochureiq.routes import brochure as brochure_routes  # noqa: E402
from app.shared import db as shared_db  # noqa: E402
from app.shared.serialize import serialize_row  # noqa: E402


_METADATA = MetaData()
_LOCAL_PRODUCTS = Table(
    "Products",
    _METADATA,
    Column("Id", Integer),
    Column("ProductName", String(500)),
    Column("Category", String(200)),
    Column("Slug", String(500)),
)


class _FakeResult:
    def __init__(self, row):
        self._row = row

    def mappings(self):
        return self

    def first(self):
        return self._row


class _FakeConnection:
    def __init__(self, row_by_lookup=None):
        self.row_by_lookup = row_by_lookup or {}
        self.queried_tables = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        return False

    def execute(self, statement):
        table_name = statement.get_final_froms()[0].name
        self.queried_tables.append(table_name)
        if table_name != "Products":
            raise AssertionError(f"Unexpected table queried: {table_name}")
        return _FakeResult(self.row_by_lookup.get(len(self.queried_tables)))


class _FakeEngine:
    def __init__(self, connection):
        self.connection = connection

    def connect(self):
        return self.connection


class StandaloneDecouplingAndSerializationTests(unittest.TestCase):
    def test_unused_search_schemas_removed_from_models(self):
        for symbol in (
            "BusinessSearchResult",
            "ProductSearchResult",
            "PaginationMeta",
            "UnifiedSearchResponse",
        ):
            self.assertFalse(hasattr(brochure_models, symbol))

    def test_db_exposes_only_brochureiq_tables_and_reflects_strictly(self):
        self.assertFalse(hasattr(shared_db, "b2b_companies_table"))
        self.assertFalse(hasattr(shared_db, "b2b_products_table"))

        fake_conn = MagicMock()
        fake_engine = MagicMock()
        fake_engine.connect.return_value.__enter__.return_value = fake_conn
        reflected_tables = {
            "Brochures": Table("Brochures", MetaData()),
            "Products": Table("Products", MetaData()),
        }

        with (
            patch.object(shared_db, "_engine", None),
            patch.object(shared_db, "brochures", None),
            patch.object(shared_db, "products", None),
            patch.object(shared_db, "build_engine_url", return_value="mssql+pyodbc://test"),
            patch.object(shared_db, "create_engine", return_value=fake_engine),
            patch.object(shared_db, "metadata") as mock_metadata,
        ):
            mock_metadata.tables = reflected_tables
            shared_db.connect_sql_server()

        mock_metadata.reflect.assert_called_once_with(
            bind=fake_conn, only=["Brochures", "Products"]
        )

    def test_product_detail_lookup_queries_only_products_by_id_then_slug(self):
        connection = _FakeConnection(
            row_by_lookup={
                1: {
                    "Id": 12,
                    "ProductName": "Solar Inverter",
                    "Category": "Solar",
                    "Slug": "solar-inverter",
                }
            }
        )
        with (
            patch.object(brochure_routes, "get_engine", return_value=_FakeEngine(connection)),
            patch.object(brochure_routes, "products_table", return_value=_LOCAL_PRODUCTS),
        ):
            result = brochure_routes._get_product_sync("12")

        self.assertEqual(connection.queried_tables, ["Products"])
        self.assertEqual(result["_id"], 12)
        self.assertEqual(result["productName"], "Solar Inverter")

        slug_connection = _FakeConnection(
            row_by_lookup={
                1: {
                    "Id": 15,
                    "ProductName": "Pump PX",
                    "Category": "Machinery",
                    "Slug": "pump-px",
                }
            }
        )
        with (
            patch.object(brochure_routes, "get_engine", return_value=_FakeEngine(slug_connection)),
            patch.object(brochure_routes, "products_table", return_value=_LOCAL_PRODUCTS),
        ):
            slug_result = brochure_routes._get_product_sync("pump-px")

        self.assertEqual(slug_connection.queried_tables, ["Products"])
        self.assertEqual(slug_result["_id"], 15)

        missing_connection = _FakeConnection()
        with (
            patch.object(brochure_routes, "get_engine", return_value=_FakeEngine(missing_connection)),
            patch.object(brochure_routes, "products_table", return_value=_LOCAL_PRODUCTS),
        ):
            missing = brochure_routes._get_product_sync("non-existent-slug")

        self.assertEqual(missing_connection.queried_tables, ["Products"])
        self.assertIsNone(missing)

    def test_existing_products_and_brochures_serializers_keep_their_shape(self):
        local_product = serialize_row(
            "Products",
            {
                "Id": 4,
                "ProductName": "Local Item",
                "Category": "Medical",
                "Images": '["/x.jpg"]',
                "CreatedDate": datetime(2026, 10, 18, tzinfo=timezone.utc),
            },
        )
        brochure = serialize_row(
            "Brochures",
            {"Id": 8, "FileName": "catalog.pdf", "Specifications": '["A"]'},
        )

        self.assertEqual(
            local_product,
            {
                "_id": 4,
                "productName": "Local Item",
                "category": "Medical",
                "images": ["/x.jpg"],
                "createdDate": "2026-10-18T00:00:00+00:00",
            },
        )
        self.assertEqual(
            brochure,
            {
                "_id": 8,
                "fileName": "catalog.pdf",
                "specifications": ["A"],
            },
        )


if __name__ == "__main__":
    unittest.main()
