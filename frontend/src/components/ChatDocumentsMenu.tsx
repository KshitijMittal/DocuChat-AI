import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Conversation, DocumentItem } from "../lib/types";
import DocumentPreviewDialog from "./DocumentPreviewDialog";
import { ChevronRightIcon, DocumentIcon } from "./icons";

interface Props {
  conversation: Conversation;
  documents: DocumentItem[];
}

/** Header popup: unique documents used in the active conversation. No
 *  deletion or central library — documents stay bound to their chat. */
export default function ChatDocumentsMenu({ conversation, documents }: Props) {
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const docsById = new Map(documents.map((d) => [d.id, d]));
  const uniqueIds = Array.from(new Set(conversation.document_ids ?? []));

  if (uniqueIds.length === 0) return null;

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="icon-btn flex-none"
            aria-label="Documents in this chat"
            title="Documents in this chat"
          >
            <DocumentIcon className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="menu z-50 w-[320px] rounded-2xl border border-line/80 bg-surface p-2 shadow-float"
            style={{
              transformOrigin:
                "var(--radix-dropdown-menu-content-transform-origin)"
            }}
          >
            <div className="flex items-baseline justify-between px-2 pb-1.5 pt-1">
              <span className="label">In this chat</span>
              <span className="num text-2xs text-ink-3">
                {uniqueIds.length} {uniqueIds.length === 1 ? "document" : "documents"}
              </span>
            </div>
            <ul className="max-h-64 overflow-y-auto">
              {uniqueIds.map((id) => {
                const doc = docsById.get(id);
                return (
                  <li key={id}>
                    <DropdownMenu.Item
                      asChild
                      disabled={!doc}
                      onSelect={() => doc && setPreviewDoc(doc)}
                    >
                      <button
                        type="button"
                        className="menu-item group gap-2.5 px-2.5 py-2 text-left"
                        title="Open document preview"
                      >
                        <DocumentIcon
                          className="h-4 w-4 flex-none text-ink-3"
                          strokeWidth={1.75}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">
                            {doc?.filename ?? "PDF document"}
                          </span>
                          {doc && (
                            <span className="num mt-0.5 block text-2xs text-ink-3">
                              {doc.total_pages} pp · Open PDF
                            </span>
                          )}
                        </span>
                        {doc && (
                          <ChevronRightIcon
                            className="h-3.5 w-3.5 flex-none text-ink-3 transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5"
                            strokeWidth={1.75}
                          />
                        )}
                      </button>
                    </DropdownMenu.Item>
                  </li>
                );
              })}
            </ul>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <DocumentPreviewDialog
        document={previewDoc}
        onClose={() => setPreviewDoc(null)}
      />
    </>
  );
}
