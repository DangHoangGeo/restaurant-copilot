"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SETUP_STEPS, type SetupEdits, type SetupStep } from "./setup-form";
import type { AiSuggestion } from "./ai-suggestion";

export interface SetupDraft {
  version: 2;
  savedAt: number;
  step: SetupStep;
  edits: SetupEdits;
  suggestion: AiSuggestion | null;
}

/** `off` means this browser refused to keep the draft, so closing the page loses it. */
export type DraftState =
  | { status: "none" | "saving" | "off" }
  | { status: "saved"; at: number };

const SAVE_DELAY_MS = 400;

export function readDraft(key: string): SetupDraft | null {
  try {
    const draft = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as SetupDraft | null;
    const valid =
      draft?.version === 2 &&
      typeof draft.edits === "object" &&
      draft.edits !== null &&
      SETUP_STEPS.includes(draft.step);
    return valid ? draft : null;
  } catch {
    return null;
  }
}

/** Keeps the owner's own changes on this device until the server confirms setup. */
export function useSetupDraft(
  key: string,
  content: Pick<SetupDraft, "step" | "edits" | "suggestion">,
  ready: boolean,
) {
  const [state, setState] = useState<DraftState>({ status: "none" });
  const latest = useRef(content);
  latest.current = content;
  const pending = useRef(false);
  const cleared = useRef(false);

  const save = useCallback(() => {
    if (!pending.current || cleared.current) return;
    pending.current = false;
    const savedAt = Date.now();
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 2,
          savedAt,
          ...latest.current,
        } satisfies SetupDraft),
      );
      setState({ status: "saved", at: savedAt });
    } catch {
      setState({ status: "off" });
    }
  }, [key]);

  const { step, edits, suggestion } = content;
  useEffect(() => {
    if (!ready || (Object.keys(edits).length === 0 && !suggestion)) return;
    pending.current = true;
    setState((current) =>
      current.status === "off" ? current : { status: "saving" },
    );
    const timer = setTimeout(save, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, step, edits, suggestion, save]);

  // A phone call or app switch can end the page without another chance to save.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  const clear = useCallback(() => {
    cleared.current = true;
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(key.replace(/_v2$/, ""));
    } catch {
      // Nothing was kept, so nothing is left to remove.
    }
  }, [key]);

  return { state, save, clear };
}
