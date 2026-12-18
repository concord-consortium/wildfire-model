import { RefObject, useEffect, useRef } from "react";
import { createCoachmarksEngine, EngineHandle } from "@concord-consortium/coachmarks";
import { useStores } from "../use-stores";
import { log } from "../log";
import { AiHelpTurn, useAiHelpTurn } from "../ai/use-ai-help-turn";
import { getAnalysisEngine } from "../hazbot/wildfire";
import { IHazbotView, readHazbotView } from "../hazbot/wildfire/hazbot-ai-context";
import { buildWildfireAiContext } from "../ai-context";
import { HAZBOT_ARROW, HAZBOT_BUBBLE_POPOVER_OFFSET } from "../hazbot/wildfire/coach-mark-style";
import { onAvatarGrown } from "./hazbot-avatar";

export const HAZBOT_CHAT_PENDING = "Thinking…";
// The id Hazbot's turns name as their origin. It is not one of Wildfire's declared guidance targets.
export const HAZBOT_TARGET_ID = "hazbot-help-button";

// What every chat event repeats: the rule set, and the category and level the rules would have shown when the
// turn started.
const shownFor = (view: IHazbotView | null) => ({
  ruleSetId: view?.ruleSetId ?? null,
  categoryId: view?.categoryId ?? null,
  feedbackLevel: view?.feedbackLevel ?? null,
});

// Hazbot's chat bubble: while `open`, asks the tutor with Hazbot's analysis as context and shows the
// pending line, then the reply, on the robot. A fallback switches the open bubble to the rules feedback,
// which HazbotButton's own effect then shows; closing the bubble abandons the turn.
export const useHazbotChat = (
  open: boolean, avatarRef: RefObject<HTMLElement>, buttonRef: RefObject<HTMLElement>
) => {
  const stores = useStores();
  const { ui } = stores;
  const viewRef = useRef<IHazbotView | null>(null);
  const turn = useAiHelpTurn(open, () => {
    viewRef.current = readHazbotView(getAnalysisEngine(), ui.hazbotFeedbackLevels);
    return { targetId: HAZBOT_TARGET_ID, context: buildWildfireAiContext(stores).context };
  });
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const bubbleRef = useRef<EngineHandle | null>(null);
  const replyShownRef = useRef(false);

  const drawTurn = (bubble: EngineHandle, current: AiHelpTurn) => {
    const avatar = avatarRef.current;
    if (!avatar || current.phase === "idle" || current.phase === "fallback") return;
    if (current.phase === "reply" && replyShownRef.current) return;
    bubble.highlight({
      element: avatar,
      ringElement: buttonRef.current ?? undefined,
      popover: {
        side: "top", align: "center", description: current.phase === "reply" ? current.text : HAZBOT_CHAT_PENDING,
      },
    });
    if (current.phase === "reply") {
      replyShownRef.current = true;
      current.shown();
      log("HazbotChatReplyShown", {
        ...shownFor(viewRef.current), turnId: current.turnId, waitMs: Date.now() - current.startedAt,
      });
    }
  };
  const drawTurnRef = useRef(drawTurn);
  drawTurnRef.current = drawTurn;

  const requestLoggedRef = useRef<number | null>(null);
  useEffect(() => {
    if (turn.phase === "idle") return;
    // A turn that fails within microtasks (outside an iframe, a host without the AI API) is batched with its
    // pending state into one render, so the request is logged on whichever phase is seen first.
    if (requestLoggedRef.current !== turn.startedAt) {
      requestLoggedRef.current = turn.startedAt;
      log("HazbotChatTurnRequested", shownFor(viewRef.current));
    }
    if (turn.phase === "reply" && bubbleRef.current) {
      drawTurnRef.current(bubbleRef.current, turn);
    } else if (turn.phase === "fallback") {
      log("HazbotChatFallback", { ...shownFor(viewRef.current), reason: turn.reason, turnId: turn.turnId ?? null });
      ui.hazbotBubble = "rules";
    }
  }, [turn, ui]);

  useEffect(() => {
    const avatar = avatarRef.current;
    if (!open || !avatar) return;
    let cleanup = false;
    replyShownRef.current = false;
    const stopWaiting = onAvatarGrown(avatar, () => {
      if (cleanup) return;
      const bubble = createCoachmarksEngine({
        showButtons: ["next", "close"],
        doneBtnText: "Okay",
        showOutlineRing: false,
        showAvatar: false,
        popoverOffset: HAZBOT_BUBBLE_POPOVER_OFFSET,
        arrow: HAZBOT_ARROW,
        onCancelRequested: () => bubble.destroy(),
        onDestroyed: () => { if (!cleanup) ui.showHazbotFeedback = false; },
      });
      bubbleRef.current = bubble;
      drawTurnRef.current(bubble, turnRef.current);
    });
    return () => {
      cleanup = true;
      const bubble = bubbleRef.current;
      bubbleRef.current = null;
      stopWaiting();
      bubble?.destroy();
    };
  }, [open, avatarRef, buttonRef, ui]);
};
