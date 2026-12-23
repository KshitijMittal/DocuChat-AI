import { useEffect, useState } from "react";
import { getDocumentFile, getDocumentPreview } from "../lib/api";
import type { DocumentItem, DocumentPreview } from "../lib/types";
import { DialogShell } from "./dialogs";

interface Props {
  document: DocumentItem | null;
  onClose: () => void;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

/** Opens a bound document as its full PDF, falling back to a text excerpt. */
export default function DocumentPreviewDialog({ document: item, onClose }: Props) {
  const [preview, setPreview] = useState<DocumentPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const open = !!item;
  const docId = item?.id ?? null;

  useEffect(() => {
    if (!open || !docId) {
      setPreview(null);
      setError(null);
      setLoading(false);
      setPdfUrl(null);
      setPdfLoading(false);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setPreview(null);
    setError(null);
    setLoading(true);
    setPdfUrl(null);
    setPdfLoading(true);

    getDocumentPreview(docId)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load this preview."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    getDocumentFile(docId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      })
      .catch(() => {
        /* fall back to the extracted text preview */
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL?.(objectUrl);
    };
  }, [open, docId]);

  const created = item?.created_at ? formatDate(item.created_at) : "";

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={item?.filename ?? "Document preview"}
      description={
        item
          ? `${item.total_pages} ${item.total_pages === 1 ? "page" : "pages"} · ${item.total_chunks} chunks${created ? ` · Added ${created}` : ""}`
          : undefined
      }
      width="max-w-4xl"
    >
      <div className="max-h-[72vh] space-y-3 overflow-y-auto pr-1">
        {(pdfLoading || loading) && !pdfUrl && (
          <div className="flex items-center gap-2.5 rounded-xl bg-surface-2/60 px-3.5 py-4">
            <span className="signal-dot" aria-hidden="true" />
            <span role="status" className="text-sm text-ink-2">
              Loading PDF…
            </span>
          </div>
        )}

        {pdfUrl && (
          <iframe
            src={pdfUrl}
            title={`${item?.filename ?? "Document"} PDF`}
            className="h-[65vh] min-h-[420px] w-full rounded-xl border border-line bg-surface-2"
          />
        )}

        {!pdfUrl && !pdfLoading && error && (
          <div
            role="alert"
            className="rounded-xl bg-danger/10 px-3.5 py-3 text-sm leading-relaxed text-danger"
          >
            {error}
          </div>
        )}

        {!pdfUrl && !pdfLoading && preview && !error && (
          <>
            {preview.pages.length > 0 ? (
              preview.pages.map((page) => (
                <article
                  key={page.page_num}
                  className="rounded-xl bg-surface-2/70 p-3.5"
                >
                  <h4 className="label mb-1.5">Page {page.page_num}</h4>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">
                    {page.text}
                  </p>
                </article>
              ))
            ) : (
              <p className="rounded-xl bg-surface-2/70 px-3.5 py-4 text-sm leading-relaxed text-ink-2">
                No preview is available for this document.
              </p>
            )}
          </>
        )}
      </div>
    </DialogShell>
  );
}
