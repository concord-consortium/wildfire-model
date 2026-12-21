import {
  addAiReplyListener, AiTurnError, defaultAiTurnTimeout, IAiReplyMessage, inIframe, JsonObject, removeAiReplyListener,
  reportAiReplyStatus, startAiTurn
} from "@concord-consortium/lara-interactive-api";

// The interactive API calls a turn needs, behind a port so tests can stand in for the host.
export interface IAiTurnPort {
  startTurn: (request: { text?: string; targetId: string; context?: JsonObject }) => Promise<{
    turnId?: string; error?: AiTurnError;
  }>;
  // Returns the function that stops listening.
  onReply: (listener: (reply: IAiReplyMessage) => void) => () => void;
  // Tells the host whether a reply that carried text was shown to the student.
  replyStatus: (turnId: string, shown: boolean) => void;
}

export const hostAiTurnPort: IAiTurnPort = {
  startTurn: ({ text, targetId, context }) => startAiTurn({ text, targetId, replyTo: "interactive", context }),
  onReply: listener => {
    // Outside an iframe startAiTurn never accepts a turn, so there is no reply to listen for.
    if (!inIframe()) return () => undefined;
    addAiReplyListener(listener);
    return () => removeAiReplyListener(listener);
  },
  replyStatus: (turnId, shown) => reportAiReplyStatus(turnId, shown),
};

let activePort: IAiTurnPort = hostAiTurnPort;
export const setAiTurnPort = (port: IAiTurnPort = hostAiTurnPort) => { activePort = port; };

// The Activity Player chat's own reply timeout, so a turn is not given up on here while the chat still waits.
export const defaultReplyLimitMs = 75000;
// How long a turn given up on still listens for its reply: the host's acknowledgment can take its own timeout, and
// the reply the chat's limit after that. A reply later than this is never reported.
export const lateReplyListenMs = defaultAiTurnTimeout + defaultReplyLimitMs;

export type AiTurnFallbackReason = AiTurnError | "replyFailed" | "replyTimeout" | "noReply" | "replyLimit";
export type AiTurnOutcome =
  | { kind: "reply"; turnId: string; text: string }
  | { kind: "fallback"; reason: AiTurnFallbackReason; turnId?: string }
  | { kind: "abandoned"; turnId?: string };

export interface IAiTurnRequest {
  text?: string;
  // The control the turn came from, which the interactive API requires; it need not be a declared guidance target.
  targetId: string;
  context?: JsonObject;
}

export interface IAiTurn {
  // Always resolves, exactly once.
  result: Promise<AiTurnOutcome>;
  // Reports a "reply" outcome as shown, once.
  replyShown: () => void;
  // Stops waiting: result resolves "abandoned" unless it has already resolved. A reply outcome not yet reported
  // shown is reported not shown.
  abandon: () => void;
}

/**
 * Starts a turn whose reply comes back to the caller, and waits for it. Every way a turn can fail (refused at the
 * start, an error or no-reply outcome, no reply within the limit) resolves as one "fallback" outcome, so the caller
 * shows its own answer instead. A reply that carried text gets a status: the caller reports a drawn reply shown, and
 * a reply that arrives after the turn was abandoned or gave up at the limit is reported not shown. So a turn given up
 * on keeps listening for its reply, for at most `lateReplyListenMs`. Knows nothing about the caller's UI or which
 * tutor answers.
 */
export const requestAiTurn = (request: IAiTurnRequest, port: IAiTurnPort = activePort): IAiTurn => {
  let settled = false;
  let turnId: string | undefined;
  let unreported: string | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;
  let resolveResult: (outcome: AiTurnOutcome) => void = () => undefined;
  const result = new Promise<AiTurnOutcome>(resolve => { resolveResult = resolve; });
  let listening = true;
  let unsubscribe: () => void = () => undefined;
  let listenLimit: ReturnType<typeof setTimeout> | undefined;
  const stopListening = () => {
    if (!listening) return;
    listening = false;
    clearTimeout(listenLimit);
    unsubscribe();
  };
  const settle = (outcome: AiTurnOutcome, keepListening = false) => {
    if (settled) return;
    settled = true;
    clearTimeout(limit);
    if (!keepListening) stopListening();
    else if (listening) listenLimit = setTimeout(stopListening, lateReplyListenMs);
    resolveResult(outcome);
  };
  const report = (id: string, shown: boolean) => {
    unreported = undefined;
    port.replyStatus(id, shown);
  };
  unsubscribe = port.onReply(reply => {
    if (!turnId || reply.turnId !== turnId) return;
    stopListening();
    const hasText = reply.text !== undefined && !reply.noReply && !reply.error;
    if (settled) {
      if (hasText) report(turnId, false);
    } else if (reply.noReply) {
      settle({ kind: "fallback", reason: "noReply", turnId });
    } else if (reply.error) {
      settle({ kind: "fallback", reason: reply.error === "timeout" ? "replyTimeout" : "replyFailed", turnId });
    } else if (!reply.text?.trim()) {
      if (hasText) report(turnId, false);
      settle({ kind: "fallback", reason: "replyFailed", turnId });
    } else {
      unreported = turnId;
      settle({ kind: "reply", turnId, text: reply.text });
    }
  });
  port.startTurn({ text: request.text, targetId: request.targetId, context: request.context }).then(started => {
    if (!started.turnId) {
      stopListening();
      settle({ kind: "fallback", reason: started.error ?? "failed" });
      return;
    }
    turnId = started.turnId;
    // Abandoned before the acknowledgment: the listener stays, within its limit, so the reply is still reported not shown.
    if (settled) return;
    limit = setTimeout(
      () => settle({ kind: "fallback", reason: "replyLimit", turnId }, true), defaultReplyLimitMs
    );
  }, () => {
    stopListening();
    settle({ kind: "fallback", reason: "failed" });
  });
  return {
    result,
    replyShown: () => { if (unreported) report(unreported, true); },
    abandon: () => {
      if (unreported) report(unreported, false);
      settle({ kind: "abandoned", turnId }, true);
    },
  };
};
