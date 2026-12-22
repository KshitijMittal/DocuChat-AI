import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Persona, Reasoning } from "../lib/types";
import {
  CheckIcon,
  ChevronDownIcon,
  KeyIcon,
  ModelIcon
} from "./icons";

const MODELS: { id: string; label: string }[] = [
  { id: "gemini-3.6-flash", label: "gemini-3.6-flash" }
];

const REASONING: { value: Reasoning; hint: string }[] = [
  { value: "Strict", hint: "Only what the sources say" },
  { value: "Balanced", hint: "Sources first, light inference" },
  { value: "Creative", hint: "More synthesis and rewriting" }
];

const PERSONAS: { value: Persona; hint: string }[] = [
  { value: "Formal", hint: "Neutral and precise" },
  { value: "Friendly", hint: "Plain language, direct" },
  { value: "Minimalist", hint: "Shortest usable answer" }
];

interface Props {
  model: string;
  reasoning: Reasoning;
  persona: Persona;
  hasKey: boolean;
  onReasoningChange: (value: Reasoning) => void;
  onPersonaChange: (value: Persona) => void;
  onOpenSettings: () => void;
}

function Row({
  title,
  hint
}: {
  title: string;
  hint: string;
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="text-[12.5px] leading-tight text-ink">{title}</span>
      <span className="text-2xs leading-tight text-ink-3">{hint}</span>
    </span>
  );
}

export default function ModelMenu({
  model,
  reasoning,
  persona,
  hasKey,
  onReasoningChange,
  onPersonaChange,
  onOpenSettings
}: Props) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex h-10 items-center gap-1.5 rounded px-2 text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
          aria-label="Model and answer preferences"
        >
          <ModelIcon className="h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
          <span className="num hidden text-[11.5px] sm:inline">
            {MODELS.find((m) => m.id === model)?.label ?? model}
          </span>
          <ChevronDownIcon className="h-3.5 w-3.5 flex-none text-ink-3" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          className="menu z-50 w-[280px] rounded-lg border border-line bg-surface p-1.5 shadow-float"
          style={{
            transformOrigin:
              "var(--radix-dropdown-menu-content-transform-origin)"
          }}
        >
          <p className="label px-2 pb-1 pt-1.5">Model</p>
          <DropdownMenu.RadioGroup value={model}>
            {MODELS.map((m) => (
              <DropdownMenu.RadioItem
                key={m.id}
                value={m.id}
                className="menu-item"
              >
                <ModelIcon className="h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
                <span className="num flex-1 text-[11.5px]">{m.label}</span>
                <DropdownMenu.ItemIndicator>
                  <CheckIcon className="h-3.5 w-3.5 text-accent-text" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>

          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />

          <p className="label px-2 pb-1">Reasoning</p>
          <DropdownMenu.RadioGroup
            value={reasoning}
            onValueChange={(v) => onReasoningChange(v as Reasoning)}
          >
            {REASONING.map((r) => (
              <DropdownMenu.RadioItem
                key={r.value}
                value={r.value}
                className="menu-item py-1.5"
              >
                <Row title={r.value} hint={r.hint} />
                <DropdownMenu.ItemIndicator>
                  <CheckIcon className="h-3.5 w-3.5 text-accent-text" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>

          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />

          <p className="label px-2 pb-1">Persona</p>
          <DropdownMenu.RadioGroup
            value={persona}
            onValueChange={(v) => onPersonaChange(v as Persona)}
          >
            {PERSONAS.map((p) => (
              <DropdownMenu.RadioItem
                key={p.value}
                value={p.value}
                className="menu-item py-1.5"
              >
                <Row title={p.value} hint={p.hint} />
                <DropdownMenu.ItemIndicator>
                  <CheckIcon className="h-3.5 w-3.5 text-accent-text" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>

          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />

          <DropdownMenu.Item className="menu-item" onSelect={onOpenSettings}>
            <KeyIcon className="h-3.5 w-3.5 flex-none" />
            <span className="flex-1">API key</span>
            <span className="num text-2xs text-ink-3">
              {hasKey ? "Set" : "Not set"}
            </span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
