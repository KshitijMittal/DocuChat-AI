import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "../lib/cn";

interface ShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}

/** Shared dialog frame: focus trap, Esc, scroll lock and ARIA come from Radix. */
export function DialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = "max-w-md"
}: ShellProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className={cn(
            "modal z-50 w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-5 shadow-float",
            width
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-md font-semibold tracking-[-0.015em] text-ink">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-sm text-ink-2">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="icon-btn -mr-1 -mt-1 h-7 w-7"
              aria-label="Close dialog"
            >
              <span aria-hidden="true" className="text-[15px] leading-none">
                ×
              </span>
            </Dialog.Close>
          </div>
          <div className="mt-4">{children}</div>
          {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  destructive?: boolean;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onOpenChange,
  onConfirm,
  destructive = false
}: ConfirmProps) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      width="max-w-sm"
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className={cn(
              "btn",
              destructive
                ? "bg-danger text-white hover:bg-danger/90"
                : "btn-primary"
            )}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <span className="sr-only">{description}</span>
    </DialogShell>
  );
}

interface RenameProps {
  open: boolean;
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: string) => void;
}

export function RenameDialog({
  open,
  initial,
  onOpenChange,
  onSave
}: RenameProps) {
  const [value, setValue] = useState(initial);

  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);

  function submit() {
    const next = value.trim();
    if (!next) return;
    onSave(next);
    onOpenChange(false);
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="Rename conversation"
      description="Only you can see this name."
      width="max-w-sm"
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={!value.trim()}
          >
            Save name
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          autoFocus
          value={value}
          maxLength={120}
          onChange={(e) => setValue(e.target.value)}
          className="field"
          aria-label="Conversation name"
          placeholder="Conversation name"
        />
      </form>
    </DialogShell>
  );
}
