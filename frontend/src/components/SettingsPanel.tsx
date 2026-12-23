import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "../lib/cn";
import { DialogShell } from "./dialogs";
import { ApiKeyForm } from "./ApiKeyDialog";
import { MoonIcon, SunIcon } from "./icons";

type Theme = "dark" | "light";

const THEMES = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon }
] as const;

function ThemeToggle({
  theme,
  onChange
}: {
  theme: Theme;
  onChange: (theme: Theme) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragPct, setDragPct] = useState<number | null>(null);
  const dragRef = useRef({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0
  });
  const suppressClickRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  function pctAt(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }

  // Window-level pointer listeners let the thumb keep following the cursor
  // even when the pointer leaves the track mid-drag.
  useEffect(() => {
    function onMove(e: PointerEvent) {
      const d = dragRef.current;
      if (!d.active || e.pointerId !== d.pointerId) return;
      if (!d.moved && Math.abs(e.clientX - d.startX) < 4) return;
      if (!d.moved) {
        d.moved = true;
        trackRef.current?.setPointerCapture?.(e.pointerId);
      }
      setDragPct(pctAt(e.clientX));
    }
    function onUp(e: PointerEvent) {
      const d = dragRef.current;
      if (!d.active || e.pointerId !== d.pointerId) return;
      d.active = false;
      const track = trackRef.current;
      if (track?.hasPointerCapture?.(e.pointerId)) {
        track.releasePointerCapture(e.pointerId);
      }
      if (!d.moved) return;
      setDragPct(null);
      suppressClickRef.current = true;
      const next: Theme = pctAt(e.clientX) >= 0.5 ? "dark" : "light";
      if (next !== theme) onChangeRef.current(next);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [theme]);

  function beginDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX
    };
  }

  return (
    <div
      ref={trackRef}
      className="relative flex touch-none select-none rounded-full bg-surface-2 p-0.5 ring-1 ring-inset ring-line/70"
      role="group"
      aria-label="Theme"
      onPointerDown={beginDrag}
      onClickCapture={(e) => {
        if (suppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-accent shadow-[0_2px_12px_rgb(var(--accent)/0.35)]",
          dragPct === null &&
            "transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
          dragPct === null && theme === "dark" && "translate-x-full"
        )}
        style={
          dragPct !== null
            ? {
                transform: `translateX(${
                  Math.min(1, Math.max(0, (dragPct - 0.25) / 0.5)) * 100
                }%)`
              }
            : undefined
        }
      />
      {THEMES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => onChange(value)}
          className={cn(
            "relative z-10 flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium transition-colors duration-200",
            theme === value ? "text-accent-ink" : "text-ink-2 hover:text-ink"
          )}
        >
          <Icon className="h-4 w-4" strokeWidth={1.75} />
          {label}
        </button>
      ))}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  email: string | null;
  name: string | null;
  hasKey: boolean;
  theme: "dark" | "light";
  onThemeChange: (theme: "dark" | "light") => void;
  onNameSave: (value: string) => void;
  onKeySave: (value: string) => Promise<boolean>;
  onKeyClear: () => void;
  onLogout: () => void;
}

export default function SettingsPanel({
  open,
  onClose,
  email,
  name,
  hasKey,
  theme,
  onThemeChange,
  onNameSave,
  onKeySave,
  onKeyClear,
  onLogout
}: Props) {
  const [nameValue, setNameValue] = useState(name ?? "");

  useEffect(() => {
    setNameValue(name ?? "");
  }, [name, open]);

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title="Settings"
      description="Account, appearance and API key."
      width="max-w-lg"
    >
      <div className="space-y-6">
        <section>
          <h3 className="label mb-2">Profile</h3>
          <label htmlFor="display-name" className="label mb-1 block">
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
              className="btn btn-ghost flex-none px-2 text-xs"
            >
              Sign out
            </button>
          </div>
        </section>

        <section className="border-t border-line pt-5">
          <h3 className="label mb-2">Appearance</h3>
          <ThemeToggle theme={theme} onChange={onThemeChange} />
        </section>

        <section className="border-t border-line pt-5">
          <ApiKeyForm
            hasKey={hasKey}
            onKeySave={onKeySave}
            onKeyClear={onKeyClear}
          />
        </section>
      </div>
    </DialogShell>
  );
}
