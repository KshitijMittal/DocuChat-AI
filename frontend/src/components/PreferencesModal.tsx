import type { Persona, Reasoning } from "../lib/types";

const REASONING: Reasoning[] = ["Strict", "Balanced", "Creative"];
const PERSONAS: Persona[] = ["Formal", "Friendly", "Minimalist"];

interface Props {
  open: boolean;
  onClose: () => void;
  reasoning: Reasoning;
  persona: Persona;
  onReasoningChange: (value: Reasoning) => void;
  onPersonaChange: (value: Persona) => void;
}

function optionClass(active: boolean): string {
  return (
    "flex-1 rounded-input border px-2 py-2 text-sm transition-colors " +
    (active
      ? "border-primary bg-primary/10 text-primary font-medium"
      : "border-slate-300 text-muted hover:border-primary dark:border-slate-700 dark:text-slate-300")
  );
}

export default function PreferencesModal({
  open,
  onClose,
  reasoning,
  persona,
  onReasoningChange,
  onPersonaChange
}: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-card bg-surface p-6 shadow-float dark:bg-slate-900 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-ink dark:text-white">
          Chat preferences
        </h2>
        <p className="mb-5 mt-1 text-sm text-muted dark:text-slate-400">
          Choose how DocuChat should respond. You can change this anytime from
          the model menu.
        </p>

        <section className="mb-5">
          <h3 className="mb-2 text-sm font-medium text-ink dark:text-white">
            Reasoning
          </h3>
          <div className="flex gap-2">
            {REASONING.map((r) => (
              <button
                key={r}
                onClick={() => onReasoningChange(r)}
                className={optionClass(reasoning === r)}
              >
                {r}
              </button>
            ))}
          </div>
        </section>

        <section className="mb-6">
          <h3 className="mb-2 text-sm font-medium text-ink dark:text-white">
            Persona
          </h3>
          <div className="flex gap-2">
            {PERSONAS.map((p) => (
              <button
                key={p}
                onClick={() => onPersonaChange(p)}
                className={optionClass(persona === p)}
              >
                {p}
              </button>
            ))}
          </div>
        </section>

        <button
          onClick={onClose}
          className="w-full rounded-input bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
        >
          Save
        </button>
      </div>
    </div>
  );
}
