export default function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="relative flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[5px] border border-line-strong">
        <span className="absolute left-[3px] top-[3px] h-[6px] w-[6px] bg-accent" />
        <span className="absolute bottom-[3px] right-[3px] h-[1.5px] w-[7px] bg-ink-3" />
        <span className="absolute bottom-[7px] right-[3px] h-[1.5px] w-[4px] bg-ink-3" />
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-[-0.025em] text-ink">
          DocuChat <span className="font-normal text-ink-3">AI</span>
        </span>
      )}
    </span>
  );
}
