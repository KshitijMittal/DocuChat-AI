import { afterEach, describe, expect, it } from "vitest";
import {
  pickStatusPhrase,
  resetStatusPhrases
} from "../lib/statusPhrases";

describe("status phrases", () => {
  afterEach(() => resetStatusPhrases());

  it("never repeats a phrase inside the same conversation", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      const phrase = pickStatusPhrase("c1");
      expect(phrase.length).toBeGreaterThan(0);
      expect(seen.has(phrase)).toBe(false);
      seen.add(phrase);
    }
  });

  it("tracks phrase history per conversation", () => {
    const firstForC1 = pickStatusPhrase("c1");
    const firstForC2 = pickStatusPhrase("c2");
    expect(firstForC2.length).toBeGreaterThan(0);
    // c2 has its own history, so c1's used phrases do not constrain it.
    const again = pickStatusPhrase("c1");
    expect(again).not.toBe(firstForC1);
    expect(typeof firstForC1).toBe("string");
  });

  it("cycles the phrase pool without numbered fallbacks after exhaustion", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 140; i += 1) {
      const phrase = pickStatusPhrase("c-loop");
      expect(phrase).not.toMatch(/\d/);
      seen.add(phrase);
    }
    expect(seen.size).toBeGreaterThan(50);
  });
});
