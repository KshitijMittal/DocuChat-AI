import { useRef, useState } from "react";
import { cn } from "../lib/cn";
import { AlertIcon, UploadIcon } from "./icons";

const METHOD = [
  {
    step: "01",
    title: "Upload a PDF",
    body: "The document opens its own chat, private to your account."
  },
  {
    step: "02",
    title: "Ask anything",
    body: "Questions search only the PDFs filed in that conversation."
  },
  {
    step: "03",
    title: "Check the footnotes",
    body: "Answers stream back with clickable citations to the exact page."
  }
];

interface Props {
  onUpload: (file: File) => void;
  error?: string | null;
}

export default function Home({ onUpload, error = null }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  function takeFile(file: File | undefined) {
    if (!file) return;
    onUpload(file);
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[760px] flex-col px-5 pb-12 pt-10 sm:px-6 sm:pt-16">
        <p className="label rise">New conversation</p>
        <h1 className="rise mt-3 text-4xl font-semibold tracking-[-0.04em] text-ink sm:text-[3.25rem] sm:leading-[1.05]">
          Ask the document.
        </h1>
        <p
          className="rise mt-4 max-w-[54ch] text-md leading-relaxed text-ink-2"
          style={{ animationDelay: "40ms" }}
        >
          Drop in a PDF and it opens a private chat of its own. Answers stream
          back with footnotes to the page they came from.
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

        {error && (
          <div
            role="alert"
            className="rise mt-5 flex items-start gap-2.5 rounded-lg border border-danger/40 bg-danger/10 px-3.5 py-3 text-xs leading-relaxed text-danger"
          >
            <AlertIcon className="mt-px h-4 w-4 flex-none" />
            <span>{error}</span>
          </div>
        )}

        <div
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
            "rise mt-6 flex flex-col items-start gap-5 rounded-xl border bg-surface p-5 shadow-raised transition-colors duration-150 sm:flex-row sm:items-center sm:p-6",
            dragging ? "border-accent-text bg-accent/5" : "border-line"
          )}
          style={{ animationDelay: "120ms" }}
        >
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-lg border border-line bg-surface-2">
            <UploadIcon className="h-5 w-5 text-ink-2" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-md font-medium text-ink">
              Drop a PDF here to begin
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">
              Up to 50 MB. The file stays bound to this new chat, and you can
              attach more inside it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn btn-primary w-full flex-none sm:w-auto"
          >
            <UploadIcon className="h-4 w-4" strokeWidth={2} />
            Choose a PDF
          </button>
        </div>

        <section className="rise mt-12" style={{ animationDelay: "160ms" }}>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="label">How it works</h2>
            <span className="num text-2xs text-ink-3">3 steps</span>
          </div>
          <ol className="divide-y divide-line border-y border-line">
            {METHOD.map((item) => (
              <li
                key={item.step}
                className="flex items-start gap-4 py-4 sm:gap-6"
              >
                <span className="num w-7 flex-none pt-0.5 text-2xs text-accent-text">
                  {item.step}
                </span>
                <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[180px_1fr] sm:gap-6">
                  <h3 className="text-[13.5px] font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-2 sm:mt-0 sm:pt-0.5">
                    {item.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
