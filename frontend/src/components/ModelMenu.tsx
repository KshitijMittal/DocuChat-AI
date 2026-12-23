import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Persona, Reasoning } from "../lib/types";
import {
  CheckIcon,
  ChevronDownIcon,
  KeyIcon,
  ModelIcon
} from "./icons";

// Single fixed backend model; shown as static context, not a selector.
const MODEL_LABEL = "gemini-3.5-flash-lite";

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
  reasoning: Reasoning;
  persona: Persona;
  hasKey: boolean;
  onReasoningChange: (value: Reasoning) => void;
  onPersonaChange: (value: Persona) => void;
  onOpenApiKey: () => void;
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
      <span className="text-[13px] leading-tight text-ink">{title}</span>
      <span className="text-2xs leading-tight text-ink-3">{hint}</span>
    </span>
  );
}

export default function ModelMenu({
  reasoning,
  persona,
  hasKey,
  onReasoningChange,
  onPersonaChange,
  onOpenApiKey
}: Props) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="group flex h-10 items-center gap-1.5 rounded-full px-2.5 text-ink-2 transition-[background-color,color,transform] duration-200 ease-out hover:bg-surface-2 hover:text-ink active:scale-[0.97]"
          aria-label="Model and answer preferences"
        >
          <ModelIcon className="h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
          <span className="num hidden text-[12.5px] sm:inline">
            {MODEL_LABEL}
          </span>
          <ChevronDownIcon
            className="h-3.5 w-3.5 flex-none text-ink-3 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[state=open]:rotate-180"
            strokeWidth={1.75}
          />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          className="menu z-50 w-[300px] rounded-2xl border border-line bg-surface p-2 shadow-float"
          style={{
            transformOrigin:
              "var(--radix-dropdown-menu-content-transform-origin)"
          }}
        >
          <p className="label px-2 pb-1.5 pt-1">Reasoning</p>
          <DropdownMenu.RadioGroup
            value={reasoning}
            onValueChange={(v) => onReasoningChange(v as Reasoning)}
          >
            {REASONING.map((r) => (
              <DropdownMenu.RadioItem
                key={r.value}
                value={r.value}
                className="menu-item py-2"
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
                className="menu-item py-2"
              >
                <Row title={p.value} hint={p.hint} />
                <DropdownMenu.ItemIndicator>
                  <CheckIcon className="h-3.5 w-3.5 text-accent-text" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>

          <DropdownMenu.Separator className="my-1.5 h-px bg-line" />

          <DropdownMenu.Item className="menu-item" onSelect={onOpenApiKey}>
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
