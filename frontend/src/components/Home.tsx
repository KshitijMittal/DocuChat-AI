import { useRef, useState } from "react";
import type { DocumentItem } from "../lib/types";
import { cn } from "../lib/cn";
import { DocumentIcon, OpenIcon, UploadIcon } from "./icons";

const SUGGESTIONS = [
  "Summarise this document in five points",
  "What are the key obligations and deadlines?",
  "List every figure or table with its page number"
];

const METHOD = [
  {
    step: "01",
    title: "Extract & chunk",
    body: "Text is lifted page by page and split into child chunks for retrieval."
  },
  {
    step: "02",
    title: "Embed & index",
    body: "Gemini embeddings plus PostgreSQL full-text, fused with reciprocal rank."
  },
  {
    step: "03",
    title: "Ask & verify",
    body: "Answers stream with [1] footnotes to the exact page and its score."
  }
];

interface Props {
  documents: DocumentItem[];
  onUpload: (file: File) => void;
  onSuggestion: (text: string) => void;
}

export default function Home({ documents, onUpload, onSuggestion }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  function takeFile(file: File | undefined) {
    if (!file) return;
    onUpload(file);
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[720px] px-5 pb-10 pt-12 sm:px-6 sm:pt-16">
        <h1 className="rise text-3xl font-semibold tracking-[-0.035em] text-ink sm:text-4xl">
          Ask the document.
        </h1>
        <p
          className="rise mt-3 max-w-[56ch] text-md leading-relaxed text-ink-2"
          style={{ animationDelay: "40ms" }}
        >
          Drop in a PDF and ask anything. Every answer streams back with a
          footnote to the page it came from.
        </p>

        <div
          className="rule-ticks rise mt-8 w-full opacity-50"
          aria-hidden="true"
          style={{ animationDelay: "80ms" }}
        />

        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            takeFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            takeFile(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "rise mt-4 flex w-full items-center gap-4 rounded-lg border bg-surface p-4 text-left transition-colors duration-150",
            dragging
              ? "border-accent-text bg-accent/5"
              : "border-line hover:border-line-strong"
          )}
          style={{ animationDelay: "120ms" }}
        >
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded border border-line bg-surface-2">
            <UploadIcon className="h-4 w-4 text-ink-2" strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-md font-medium text-ink">
              Drop a PDF here, or browse
            </span>
            <span className="mt-0.5 block text-xs text-ink-2">
              Up to 50 MB · extracted, chunked and embedded privately
            </span>
          </span>
          <span className="label flex-none">PDF</span>
        </button>

        {documents.length > 0 ? (
          <>
            <section className="mt-10">
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="label">Your documents</h2>
                <span className="num text-2xs text-ink-3">
                  {documents.length}
                </span>
              </div>
              <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                {documents.slice(0, 5).map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center gap-3 px-3 py-2.5"
                  >
                    <DocumentIcon
                      className="h-4 w-4 flex-none text-ink-3"
                      strokeWidth={1.75}
                    />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                      {doc.filename}
                    </span>
                    <span className="num flex-none text-2xs text-ink-3">
                      {doc.total_pages} pp · {doc.total_chunks} ch
                    </span>
                  </li>
                ))}
              </ul>
              {documents.length > 5 && (
                <p className="mt-2 text-2xs text-ink-3">
                  {documents.length - 5} more in Settings.
                </p>
              )}
            </section>

            <section className="mt-10">
              <h2 className="label mb-1">Ask</h2>
              <ul className="divide-y divide-line border-y border-line">
                {SUGGESTIONS.map((text, i) => (
                  <li key={text}>
                    <button
                      type="button"
                      onClick={() => onSuggestion(text)}
                      className="group flex w-full items-center gap-3 py-3 text-left"
                    >
                      <span className="num w-6 flex-none text-2xs text-ink-3">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="flex-1 text-[13.5px] text-ink-2 transition-colors group-hover:text-ink">
                        {text}
                      </span>
                      <OpenIcon className="h-3.5 w-3.5 flex-none text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : (
          <section className="mt-10">
            <h2 className="label mb-3">How it works</h2>
            <ol className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
              {METHOD.map((item) => (
                <li key={item.step} className="bg-surface p-4">
                  <span className="num text-2xs text-accent-text">
                    {item.step}
                  </span>
                  <h3 className="mt-2 text-[12.5px] font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-2">
                    {item.body}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
