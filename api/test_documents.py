"""Document listing and deletion, with Supabase mocked out."""

from __future__ import annotations

import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from api.routers import documents

USER = {"user_id": "u1", "email": "e@x", "token": "t"}


class TestListDocuments(unittest.IsolatedAsyncioTestCase):
    async def test_returns_only_the_callers_documents(self) -> None:
        rows = [{"id": "d1", "filename": "a.pdf", "storage_path": "u1/a.pdf"}]
        with patch.object(
            documents.crud, "get_documents", return_value=rows
        ) as get_documents:
            result = await documents.list_documents(user=USER)

        get_documents.assert_called_once_with("u1")
        self.assertEqual(result, rows)


class TestDeleteDocument(unittest.IsolatedAsyncioTestCase):
    async def test_removes_row_and_storage_object(self) -> None:
        rows = [{"id": "d1", "storage_path": "u1/a.pdf"}]
        supabase = MagicMock()

        with (
            patch.object(documents.crud, "get_documents", return_value=rows),
            patch.object(documents.crud, "delete_document") as delete_document,
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            result = await documents.delete_document("d1", user=USER)

        delete_document.assert_called_once_with("d1")
        supabase.storage.from_.assert_called_once_with("documents")
        supabase.storage.from_.return_value.remove.assert_called_once_with(
            ["u1/a.pdf"]
        )
        self.assertEqual(result, {"ok": True})

    async def test_unknown_document_is_404_and_untouched(self) -> None:
        with (
            patch.object(documents.crud, "get_documents", return_value=[]),
            patch.object(documents.crud, "delete_document") as delete_document,
        ):
            with self.assertRaises(HTTPException) as caught:
                await documents.delete_document("nope", user=USER)

        self.assertEqual(caught.exception.status_code, 404)
        delete_document.assert_not_called()

    async def test_missing_storage_path_skips_storage(self) -> None:
        rows = [{"id": "d1", "storage_path": None}]
        supabase = MagicMock()

        with (
            patch.object(documents.crud, "get_documents", return_value=rows),
            patch.object(documents.crud, "delete_document"),
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            await documents.delete_document("d1", user=USER)

        supabase.storage.from_.assert_not_called()

    async def test_storage_failure_does_not_fail_the_request(self) -> None:
        rows = [{"id": "d1", "storage_path": "u1/a.pdf"}]
        supabase = MagicMock()
        supabase.storage.from_.return_value.remove.side_effect = RuntimeError("boom")

        with (
            patch.object(documents.crud, "get_documents", return_value=rows),
            patch.object(documents.crud, "delete_document"),
            patch.object(
                documents.database, "get_user_supabase", return_value=supabase
            ),
        ):
            result = await documents.delete_document("d1", user=USER)

        self.assertEqual(result, {"ok": True})


if __name__ == "__main__":
    unittest.main(verbosity=2)
