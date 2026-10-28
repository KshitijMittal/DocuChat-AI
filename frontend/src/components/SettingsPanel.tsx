import { useEffect, useState } from "react";
import { deleteDocument, getDocuments } from "../lib/api";
import type { DocumentItem } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  email: string | null;
  name: string | null;
  onNameSave: (value: string) => void;
  onLogout: () => void;
}

export default function SettingsPanel({
  open,
  onClose,
  email,
  name,
  onNameSave,
  onLogout
}: Props) {
  const [nameValue, setNameValue] = useState(name ?? "");
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [docsError, setDocsError] = useState<string | null>(null);

  useEffect(() => {
    setNameValue(name ?? "");
  }, [name, open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDocsError(null);
    getDocuments()
      .then((rows) => {
        if (!cancelled) setDocs(rows);
      })
      .catch((err: Error) => {
        if (!cancelled) setDocsError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  async function removeDoc(doc: DocumentItem) {
    if (!window.confirm(`Delete "${doc.filename}"? Its chunks are removed too.`)) {
      return;
    }
    try {
      await deleteDocument(doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setDocsError(null);
    } catch (err) {
      setDocsError((err as Error).message);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-card bg-surface p-6 shadow-float dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink dark:text-white">
            Settings
          </h2>
          <button
            onClick={onClose}
            className="rounded-input px-2 py-1 text-sm text-muted hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        <section className="rounded-card border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted dark:text-slate-400">
            My Profile
          </h3>
          <label className="mb-1 block text-xs text-muted dark:text-slate-400">
            Display name
          </label>
          <input
            type="text"
            value={nameValue}
            placeholder="Your name"
            onChange={(e) => setNameValue(e.target.value)}
            onBlur={() => onNameSave(nameValue.trim())}
            className="mb-3 w-full rounded-input border border-slate-300 bg-white px-2 py-1.5 text-sm text-ink placeholder:text-slate-300 focus:border-primary focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-600"
          />
          <div className="truncate text-xs text-muted dark:text-slate-400">
            {email ?? "Not signed in"}
          </div>
          <button
            onClick={onLogout}
            className="mt-3 w-full rounded-input border border-slate-300 px-3 py-1.5 text-sm text-muted hover:border-danger hover:text-danger dark:border-slate-600 dark:text-slate-300"
          >
            Sign out
          </button>
        </section>

        <section className="mt-4 rounded-card border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted dark:text-slate-400">
            My Documents
          </h3>
          {docsError && (
            <p className="mb-2 text-xs text-danger">{docsError}</p>
          )}
          {docs.length === 0 && !docsError && (
            <p className="text-xs text-muted dark:text-slate-400">
              No documents yet. Attach a PDF in a chat to add one.
            </p>
          )}
          <ul className="space-y-2">
            {docs.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-input border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm text-ink dark:text-white">
                    {doc.filename}
                  </div>
                  <div className="text-[11px] text-muted dark:text-slate-400">
                    {doc.total_pages} pages · {doc.total_chunks} chunks
                  </div>
                </div>
                <button
                  onClick={() => removeDoc(doc)}
                  title={`Delete ${doc.filename}`}
                  className="flex-none rounded-input px-2 py-1 text-xs text-muted hover:bg-danger/10 hover:text-danger dark:text-slate-300"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
