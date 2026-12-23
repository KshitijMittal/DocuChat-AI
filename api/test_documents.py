"""Document listing and deletion, with Supabase mocked out."""

from __future__ import annotations

import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from api.routers import documents

USER = {"user_id": "u1", "email": "e@x", "token": "t"}


class TestListDocuments(unittest.IsolatedAsyncioTestCase):
    async def test_returns_only_the_callers_documents(self) -> None:
        rows = [{"id": "d1", "filename": "a.pdf"}]
        with patch.object(
            documents.crud, "get_documents", return_value=rows
        ) as get_documents:
            result = await documents.list_documents(user=USER)

        get_documents.assert_called_once_with("u1")
        self.assertEqual(result, rows)


class TestDeleteDocument(unittest.IsolatedAsyncioTestCase):
    async def test_removes_row_and_storage_object(self) -> None:
        supabase = MagicMock()

        with (
            patch.object(
                documents.crud,
                "get_document",
                return_value={"id": "d1", "storage_path": "u1/a.pdf"},
            ) as get_document,
            patch.object(documents.crud, "delete_document") as delete_document,
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            result = await documents.delete_document("d1", user=USER)

        get_document.assert_called_once_with("d1")
        delete_document.assert_called_once_with("d1")
        supabase.storage.from_.assert_called_once_with("documents")
        supabase.storage.from_.return_value.remove.assert_called_once_with(
            ["u1/a.pdf"]
        )
        self.assertEqual(result, {"ok": True})

    async def test_unknown_document_is_404_and_untouched(self) -> None:
        with (
            patch.object(documents.crud, "get_document", return_value=None),
            patch.object(documents.crud, "delete_document") as delete_document,
        ):
            with self.assertRaises(HTTPException) as caught:
                await documents.delete_document("nope", user=USER)

        self.assertEqual(caught.exception.status_code, 404)
        delete_document.assert_not_called()

    async def test_missing_storage_path_skips_storage(self) -> None:
        supabase = MagicMock()

        with (
            patch.object(
                documents.crud,
                "get_document",
                return_value={"id": "d1", "storage_path": None},
            ),
            patch.object(documents.crud, "delete_document"),
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            await documents.delete_document("d1", user=USER)

        supabase.storage.from_.assert_not_called()

    async def test_storage_failure_does_not_fail_the_request(self) -> None:
        supabase = MagicMock()
        supabase.storage.from_.return_value.remove.side_effect = RuntimeError("boom")

        with (
            patch.object(
                documents.crud,
                "get_document",
                return_value={"id": "d1", "storage_path": "u1/a.pdf"},
            ),
            patch.object(documents.crud, "delete_document"),
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            result = await documents.delete_document("d1", user=USER)

        self.assertEqual(result, {"ok": True})


class TestGetDocumentLookup(unittest.TestCase):
    def test_selects_storage_path_for_one_id(self) -> None:
        query = MagicMock()
        query.select.return_value = query
        query.eq.return_value = query
        query.limit.return_value = query
        query.execute.return_value = MagicMock(
            data=[{"id": "d1", "storage_path": "u1/a.pdf"}]
        )

        with patch.object(documents.crud, "get_user_supabase") as client:
            client.return_value.table.return_value = query
            row = documents.crud.get_document("d1")

        self.assertEqual(row, {"id": "d1", "storage_path": "u1/a.pdf"})
        query.select.assert_called_once_with("id,storage_path,filename")
        query.eq.assert_called_once_with("id", "d1")

    def test_returns_none_when_no_row_matches(self) -> None:
        query = MagicMock()
        query.select.return_value = query
        query.eq.return_value = query
        query.limit.return_value = query
        query.execute.return_value = MagicMock(data=[])

        with patch.object(documents.crud, "get_user_supabase") as client:
            client.return_value.table.return_value = query
            row = documents.crud.get_document("missing")

        self.assertIsNone(row)


class TestGetDocumentFile(unittest.IsolatedAsyncioTestCase):
    async def test_streams_pdf_inline_for_owner(self) -> None:
        supabase = MagicMock()
        supabase.storage.from_.return_value.download.return_value = b"%PDF-1.7"
        with (
            patch.object(
                documents.crud,
                "get_document",
                return_value={"id": "d1", "storage_path": "u1/abc/report.pdf"},
            ),
            patch.object(
                documents.database,
                "get_user_supabase",
                return_value=supabase,
            ),
        ):
            res = await documents.get_document_file("d1", user=USER)

        supabase.storage.from_.assert_called_once_with("documents")
        supabase.storage.from_.return_value.download.assert_called_once_with(
            "u1/abc/report.pdf"
        )
        self.assertEqual(res.media_type, "application/pdf")
        self.assertEqual(res.body, b"%PDF-1.7")
        self.assertIn("inline", res.headers["content-disposition"])
        self.assertIn("no-store", res.headers["cache-control"])

    async def test_legacy_row_falls_back_to_original_storage_path(self) -> None:
        supabase = MagicMock()
        supabase.storage.from_.return_value.download.return_value = b"%PDF-1.7"
        with (
            patch.object(
                documents.crud,
                "get_document",
                return_value={
                    "id": "d1",
                    "filename": "Roadmap.pdf",
                    "storage_path": None,
                },
            ),
            patch.object(
                documents.database,
                "get_user_supabase",
                return_value=supabase,
            ),
        ):
            res = await documents.get_document_file("d1", user=USER)

        supabase.storage.from_.return_value.download.assert_called_once_with(
            "u1/Roadmap.pdf"
        )
        self.assertEqual(res.body, b"%PDF-1.7")

    async def test_missing_row_or_file_is_404(self) -> None:
        with patch.object(documents.crud, "get_document", return_value=None):
            with self.assertRaises(HTTPException) as caught:
                await documents.get_document_file("nope", user=USER)
        self.assertEqual(caught.exception.status_code, 404)

        with patch.object(
            documents.crud,
            "get_document",
            return_value={"id": "d1", "storage_path": None},
        ):
            with self.assertRaises(HTTPException) as caught:
                await documents.get_document_file("d1", user=USER)
        self.assertEqual(caught.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
