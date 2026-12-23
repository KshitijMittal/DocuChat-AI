import { useState } from "react";
import { DialogShell } from "./dialogs";
import { cn } from "../lib/cn";
import { AlertIcon, CheckIcon, EyeIcon, EyeOffIcon } from "./icons";

interface FormProps {
  hasKey: boolean;
  onKeySave: (value: string) => Promise<boolean>;
  onKeyClear: () => void;
  autoFocus?: boolean;
}

/** Shared masked API-key form used by both the Settings panel and the
 *  lightweight API-key dialog reachable from the model menu. */
export function ApiKeyForm({
  hasKey,
  onKeySave,
  onKeyClear,
  autoFocus = false
}: FormProps) {
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySaved, setKeySaved] = useState(false);

  async function saveKey() {
    const key = keyInput.trim();
    if (!key) return;
    setVerifying(true);
    setKeyError(null);
    setKeySaved(false);
    const ok = await onKeySave(key);
    setVerifying(false);
    if (ok) {
      setKeyInput("");
      setKeySaved(true);
      setTimeout(() => setKeySaved(false), 2000);
    } else {
      setKeyError(
        "That key was rejected by Gemini. Check it and try again."
      );
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="label">Gemini API key</span>
        <span className="num text-2xs text-ink-3">
          {hasKey ? "Set" : "Not set"}
        </span>
      </div>
      <p className="mb-2.5 text-xs leading-relaxed text-ink-2">
        Use your own Gemini key to bypass the shared rate limit. It is stored
        on your profile and used only for your requests.
      </p>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            type={showKey ? "text" : "password"}
            value={keyInput}
            onChange={(e) => {
              setKeyInput(e.target.value);
              setKeyError(null);
              setKeySaved(false);
            }}
            placeholder={hasKey ? "Replace key" : "Paste a Gemini API key"}
            aria-label="Gemini API key"
            className="field pr-11"
            autoComplete="new-password"
            name="gemini-api-key"
            spellCheck={false}
            autoFocus={autoFocus}
          />
          <button
            type="button"
            onClick={() => setShowKey((prev) => !prev)}
            aria-label={showKey ? "Hide API key" : "Show API key"}
            aria-pressed={showKey}
            className="icon-btn absolute right-0 top-0"
          >
            {showKey ? (
              <EyeOffIcon className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <EyeIcon className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void saveKey()}
          disabled={verifying || !keyInput.trim()}
          className="btn btn-secondary flex-none"
        >
          {verifying ? "Verifying…" : "Verify"}
        </button>
      </div>

      {keySaved && (
        <p
          role="status"
          className="mt-2 flex items-center gap-1.5 text-xs text-success"
        >
          <CheckIcon className="h-3.5 w-3.5" />
          Key verified and saved.
        </p>
      )}
      {keyError && (
        <p
          role="alert"
          className="mt-2 flex items-start gap-1.5 text-xs text-danger"
        >
          <AlertIcon className="mt-px h-3.5 w-3.5 flex-none" />
          {keyError}
        </p>
      )}
      {hasKey && !keySaved && (
        <button
          type="button"
          onClick={() => {
            onKeyClear();
            setKeyInput("");
            setKeyError(null);
          }}
          className={cn(
            "link-action mt-1.5 inline-flex min-h-10 items-center text-xs"
          )}
        >
          Remove stored key
        </button>
      )}
    </div>
  );
}

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasKey: boolean;
  onKeySave: (value: string) => Promise<boolean>;
  onKeyClear: () => void;
}

export default function ApiKeyDialog({
  open,
  onOpenChange,
  hasKey,
  onKeySave,
  onKeyClear
}: DialogProps) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="API key"
      description="Use your own Gemini key for this account."
      width="max-w-sm"
    >
      <ApiKeyForm
        hasKey={hasKey}
        onKeySave={onKeySave}
        onKeyClear={onKeyClear}
        autoFocus
      />
    </DialogShell>
  );
}
