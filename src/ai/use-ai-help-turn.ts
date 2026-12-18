import { useEffect, useRef, useState } from "react";
import type { JsonObject } from "@concord-consortium/lara-interactive-api";
import { AiTurnFallbackReason, IAiTurnRequest, requestAiTurn } from "./ai-turn";

export type AiHelpTurn =
  | { phase: "idle" }
  | { phase: "pending"; context?: JsonObject; startedAt: number }
  | { phase: "reply"; context?: JsonObject; startedAt: number; turnId: string; text: string; shown: () => void }
  | { phase: "fallback"; context?: JsonObject; startedAt: number; reason: AiTurnFallbackReason; turnId?: string };

/**
 * A help button's turn: each time `open` turns true, asks the tutor once with the request built at that moment,
 * and reports the turn as it goes (pending, then a reply or a fallback). The caller calls a reply's `shown` once it
 * draws it; turning `open` false abandons the turn, and an undrawn reply is reported not shown.
 * Knows nothing about the button's UI or which tutor answers; the caller draws the state and shows its own help
 * on a fallback.
 */
export const useAiHelpTurn = (
  open: boolean, buildRequest: () => Omit<IAiTurnRequest, "onAccepted">
): AiHelpTurn => {
  const [turn, setTurn] = useState<AiHelpTurn>({ phase: "idle" });
  // Read when the turn starts, so a caller can pass a new function each render without restarting the turn.
  const buildRef = useRef(buildRequest);
  buildRef.current = buildRequest;
  useEffect(() => {
    if (!open) {
      setTurn({ phase: "idle" });
      return;
    }
    const request = buildRef.current();
    const base = { context: request.context, startedAt: Date.now() };
    setTurn({ phase: "pending", ...base });
    const pending = requestAiTurn(request);
    let live = true;
    pending.result.then(outcome => {
      if (!live || outcome.kind === "abandoned") return;
      setTurn(outcome.kind === "reply"
        ? { phase: "reply", ...base, turnId: outcome.turnId, text: outcome.text, shown: pending.replyShown }
        : { phase: "fallback", ...base, reason: outcome.reason, turnId: outcome.turnId });
    });
    return () => {
      live = false;
      pending.abandon();
    };
  }, [open]);
  return turn;
};
