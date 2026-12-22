import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Source } from "../lib/types";
import { CloseIcon } from "./icons";

interface Props {
  source: Source | null;
  onClose: () => void;
}

function Body({ source, onClose }: { source: Source; onClose: () => void }) {
  const excerpt =
    source.content.length > 700
      ? source.content.slice(0, 700).trimEnd() + "…"
      : source.content;

  return (
    <>
      <header className="flex flex-none items-center justify-between border-b border-line px-4 py-3">
        <span className="label">Source</span>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn -mr-1.5 h-7 w-7"
          aria-label="Close source panel"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex items-baseline gap-2">
          <span className="num text-2xs text-accent-text">
            [{source.index}]
          </span>
          <h2 className="min-w-0 break-words text-[13.5px] font-medium leading-snug text-ink">
            {source.filename}
          </h2>
        </div>

        <dl className="mt-3 flex items-center gap-4 border-y border-line py-2">
          <div className="flex items-baseline gap-1.5">
            <dt className="label">Page</dt>
            <dd className="num text-xs text-ink-2">{source.page_num}</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="label">Score</dt>
            <dd className="num text-xs text-ink-2">
              {source.score.toFixed(2)}
            </dd>
          </div>
        </dl>

        <p className="mt-4 whitespace-pre-wrap text-[13.5px] leading-[1.75] text-ink-2">
          {excerpt}
        </p>

        <p className="mt-5 border-t border-line pt-3 text-2xs leading-relaxed text-ink-3">
          Retrieved excerpt. The answer was generated from this parent chunk,
          which sits around it in the original document.
        </p>
      </div>
    </>
  );
}

export default function SourcePanel({ source, onClose }: Props) {
  const reduce = useReducedMotion();

  const desktopTransition = reduce
    ? { duration: 0 }
    : { duration: 0.26, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <>
      <AnimatePresence initial={false}>
        {source && (
          <motion.aside
            key="source-desktop"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={desktopTransition}
            className="hidden w-[360px] flex-none flex-col border-l border-line bg-surface xl:flex"
          >
            <Body source={source} onClose={onClose} />
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {source && (
          <div className="fixed inset-0 z-40 xl:hidden">
            <motion.div
              key="source-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="absolute inset-0 bg-black/60"
            />
            <motion.div
              key="source-sheet"
              role="dialog"
              aria-label="Source excerpt"
              initial={reduce ? false : { y: "100%" }}
              animate={{ y: 0 }}
              exit={reduce ? { opacity: 0 } : { y: "100%" }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 380, damping: 38 }
              }
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.4 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 90 || info.velocity.y > 600) onClose();
              }}
              className="absolute inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-xl border border-b-0 border-line bg-surface shadow-sheet"
            >
              <div className="flex justify-center pb-1 pt-2.5">
                <span
                  aria-hidden="true"
                  className="h-1 w-9 rounded-full bg-line-strong"
                />
              </div>
              <Body source={source} onClose={onClose} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
