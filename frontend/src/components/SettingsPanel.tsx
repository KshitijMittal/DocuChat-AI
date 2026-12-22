import { useEffect, useState } from "react";
import { deleteDocument, getDocuments } from "../lib/api";
import type { DocumentItem } from "../lib/types";
import { cn } from "../lib/cn";
import { DialogShell } from "./dialogs";
import { AlertIcon, CheckIcon, DocumentIcon, TrashIcon } from "./icons";

interface Props {
  open: boolean;
  onClose: () => void;
  email: string | null;
  name: string | null;
  hasKey: boolean;
  onNameSave: (value: string) => void;
  onKeySave: (value: string) => Promise<boolean>;
  onKeyClear: () => void;
  onDocumentsChanged: () => void;
  onLogout: () => void;
}

export default function SettingsPanel({
  open,
  onClose,
  email,
  name,
  hasKey,
  onNameSave,
  onKeySave,
  onKeyClear,
  onDocumentsChanged,
  onLogout
}: Props) {
  const [nameValue, setNameValue] = useState(name ?? "");
  const [keyInput, setKeyInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySaved, setKeySaved] = useState(false);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [confirmDoc, setConfirmDoc] = useState<string | null>(null);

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

  async function saveKey() {
    const key = keyInput.trim();
    if (!key) return;
    setVerifying(true);
    setKeyError(null);
    const ok = await onKeySave(key);
    setVerifying(false);
    if (ok) {
      setKeyInput("");
      setKeySaved(true);
      setTimeout(() => setKeySaved(false), 2000);
    } else {
      setKeyError("That key was rejected by Gemini. Check it and try again.");
    }
  }

  async function removeDoc(doc: DocumentItem) {
    try {
      await deleteDocument(doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setDocsError(null);
      onDocumentsChanged();
    } catch (err) {
      setDocsError((err as Error).message);
    } finally {
      setConfirmDoc(null);
    }
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Settings"
      description="Account, API key and your document library."
      width="max-w-lg"
    >
      <div className="space-y-6">
        <section>
          <h3 className="label mb-2">Profile</h3>
          <label
            htmlFor="display-name"
            className="mb-1 block text-xs text-ink-2"
          >
            Display name
          </label>
          <input
            id="display-name"
            type="text"
            value={nameValue}
            placeholder="Your name"
            onChange={(e) => setNameValue(e.target.value)}
            onBlur={() => onNameSave(nameValue.trim())}
            className="field"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="num truncate text-2xs text-ink-3">
              {email ?? "Not signed in"}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="btn btn-ghost h-8 flex-none px-2 text-xs"
            >
              Sign out
            </button>
          </div>
        </section>

        <section className="border-t border-line pt-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="label">API key</h3>
            <span className="num text-2xs text-ink-3">
              {hasKey ? "Set" : "Not set"}
            </span>
          </div>
          <p className="mb-2 text-xs leading-relaxed text-ink-2">
            Use your own Gemini key to bypass the shared rate limit. It is
            stored on your profile and used only for your requests.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={hasKey ? "Replace key" : "Paste a Gemini API key"}
              aria-label="Gemini API key"
              className="field"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={saveKey}
              disabled={verifying || !keyInput.trim()}
              className="btn btn-secondary flex-none"
            >
              {verifying ? "Verifying…" : "Verify"}
            </button>
          </div>

          {keySaved && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
              <CheckIcon className="h-3.5 w-3.5" />
              Key verified and saved.
            </p>
          )}
          {keyError && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-danger">
              <AlertIcon className="mt-px h-3.5 w-3.5 flex-none" />
              {keyError}
            </p>
          )}
          {hasKey && !keySaved && (
            <button
              type="button"
              onClick={() => {
                onKeyClear();
                setKeyError(null);
              }}
              className="mt-2 text-xs text-ink-3 underline underline-offset-2 hover:text-danger"
            >
              Remove stored key
            </button>
          )}
        </section>

        <section className="border-t border-line pt-5">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="label">Documents</h3>
            <span className="num text-2xs text-ink-3">{docs.length}</span>
          </div>

          {docsError && (
            <p className="mb-2 text-xs text-danger">{docsError}</p>
          )}
          {docs.length === 0 && !docsError && (
            <p className="text-xs leading-relaxed text-ink-2">
              No documents yet. Attach a PDF from a conversation to add one.
            </p>
          )}

          <ul className="divide-y divide-line rounded-lg border border-line">
            {docs.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center gap-2 px-3 py-2"
              >
                <DocumentIcon className="h-3.5 w-3.5 flex-none text-ink-3" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-ink">{doc.filename}</p>
                  <p className="num text-2xs text-ink-3">
                    {doc.total_pages} pp · {doc.total_chunks} ch
                  </p>
                </div>

                {confirmDoc === doc.id ? (
                  <div className="flex flex-none items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setConfirmDoc(null)}
                      className="btn btn-ghost h-7 px-2 text-2xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeDoc(doc)}
                      className="btn h-7 bg-danger px-2 text-2xs text-white hover:bg-danger/90"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDoc(doc.id)}
                    aria-label={`Delete ${doc.filename}`}
                    className={cn(
                      "icon-btn h-7 w-7 flex-none",
                      "hover:bg-danger/10 hover:text-danger"
                    )}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </DialogShell>
  );
}
