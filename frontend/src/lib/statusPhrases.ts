import { useEffect, useState } from "react";

// Generic whimsical status phrases shown while waiting for the first token.
// Each conversation draws from its own never-reused set (module-level so the
// history survives ChatView remounts when switching chats).
const PHRASES = [
  "Mulling",
  "Pondering",
  "Sifting",
  "Synthesizing",
  "Orchestrating",
  "Noodling",
  "Cogitating",
  "Ruminating",
  "Assembling",
  "Untangling",
  "Percolating",
  "Marinating",
  "Tinkering",
  "Calibrating",
  "Weaving",
  "Distilling",
  "Scanning margins",
  "Consulting the pages",
  "Reading between the lines",
  "Sharpening pencils",
  "Turning pages",
  "Lining up footnotes",
  "Connecting dots",
  "Checking the fine print",
  "Sorting thoughts",
  "Tracing citations",
  "Gathering threads",
  "Weighing evidence",
  "Drafting in the margins",
  "Cross-referencing",
  "Indexing ideas",
  "Polishing prose",
  "Stacking paragraphs",
  "Following footnotes",
  "Sketching an outline",
  "Reviewing the record",
  "Balancing the ledger",
  "Marking the page",
  "Untangling clauses",
  "Finding the thread",
  "Steeping the details",
  "Warming up the press",
  "Setting the type",
  "Proofing the galley",
  "Binding the answer",
  "Leafing through",
  "Mapping the argument",
  "Straightening the stack",
  "Counting the pages",
  "Consulting the index",
  "Tuning the instrument",
  "Focusing the lens",
  "Aligning the margins",
  "Gathering highlights",
  "Considering the context",
  "Snipping ribbon",
  "Winding the clockwork",
  "Fanning the pages",
  "Smoothing the paper",
  "Chasing a footnote",
  "Pinning down a phrase",
  "Measuring the margins",
  "Stamping the ledger",
  "Comparing editions",
  "Reading the room",
  "Consulting the archive",
  "Lifting the latch",
  "Knocking on the index",
  "Tracing the thread",
  "Dusting off a chapter",
  "Opening the folio",
  "Checking the appendix",
  "Scanning the summary",
  "Highlighting quietly",
  "Jotting a note",
  "Turning the key",
  "Winding the spring",
  "Focusing the scope",
  "Tuning the dial",
  "Sharpening the nib",
  "Folding the map",
  "Sounding the depths",
  "Sifting the footnotes",
  "Reading the fine print",
  "Sorting the excerpts",
  "Matching the phrase",
  "Setting the bookmark",
  "Weighing the paragraphs",
  "Consulting the glossary",
  "Raking the index",
  "Squaring the page",
  "Mending the spine",
  "Bringing the lens in",
  "Rinsing the teacup",
  "Lighting the lamp",
  "Pulling a quote",
  "Threading the needle",
  "Reading twice",
  "Framing the answer",
  "Counting footnotes",
  "Strolling the stacks",
  "Reading over the shoulder"
];

const usedByConversation = new Map<string, Set<string>>();

/** Next phrase for *conversationId* that has never appeared in that chat. */
export function pickStatusPhrase(conversationId: string): string {
  let used = usedByConversation.get(conversationId);
  if (!used) {
    used = new Set<string>();
    usedByConversation.set(conversationId, used);
  }
  let available = PHRASES.filter((phrase) => !used!.has(phrase));
  if (available.length === 0) {
    // Pool exhausted after 100+ waits in one very long chat; start a fresh
    // cycle instead of ever showing a numbered fallback.
    used.clear();
    available = PHRASES;
  }
  const phrase = available[Math.floor(Math.random() * available.length)];
  used.add(phrase);
  return phrase;
}

/** Test helper: forget all per-conversation phrase history. */
export function resetStatusPhrases(): void {
  usedByConversation.clear();
}

export function useRotatingStatus(
  conversationId: string,
  active: boolean,
  intervalMs = 2400
): string {
  const [phrase, setPhrase] = useState("");

  useEffect(() => {
    if (!active) {
      setPhrase("");
      return;
    }
    setPhrase(pickStatusPhrase(conversationId));
    const id = setInterval(() => {
      setPhrase(pickStatusPhrase(conversationId));
    }, intervalMs);
    return () => clearInterval(id);
  }, [active, conversationId, intervalMs]);

  return phrase;
}
