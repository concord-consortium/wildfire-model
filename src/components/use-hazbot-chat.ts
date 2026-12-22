import { RefObject, useEffect, useRef } from "react";
import { createCoachmarksEngine, EngineHandle, EngineStep } from "@concord-consortium/coachmarks";
import { useStores } from "../use-stores";
import { log } from "../log";
import { AiHelpTurn, useAiHelpTurn } from "../ai/use-ai-help-turn";
import { getAnalysisEngine } from "../hazbot/wildfire";
import { IHazbotView, readHazbotView } from "../hazbot/wildfire/hazbot-ai-context";
import { buildWildfireAiContext } from "../ai-context";
import { HAZBOT_ARROW, HAZBOT_BUBBLE_POPOVER_OFFSET } from "../hazbot/wildfire/coach-mark-style";
import { onAvatarGrown } from "./hazbot-avatar";

export const HAZBOT_CHAT_PENDING = "Thinking…";
// The id Hazbot's turns name as their origin; it need not be a guidance target.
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
    log("HazbotChatTurnRequested", shownFor(viewRef.current));
    return { targetId: HAZBOT_TARGET_ID, context: buildWildfireAiContext(stores).context };
  });
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const bubbleRef = useRef<EngineHandle | null>(null);
  // Set once the robot has grown for this open; a turn that reaches pending or reply after that is drawn as it arrives.
  const grownRef = useRef(false);
  // The reply's step and turn once it is handed to the bubble; it counts as shown when the bubble draws that step.
  const replyStepRef = useRef<{ step: EngineStep; turn: AiHelpTurn & { phase: "reply" } } | null>(null);

  // The bubble's buttons are set per engine, so the pending line and the reply each get their own: the pending
  // line offers only close, since a done button there would end the turn as quietly as closing it.
  const openBubble = (pending: boolean) => {
    const bubble = createCoachmarksEngine({
      showButtons: pending ? ["close"] : ["next", "close"],
      doneBtnText: "Okay",
      showOutlineRing: false,
      showAvatar: false,
      popoverOffset: HAZBOT_BUBBLE_POPOVER_OFFSET,
      arrow: HAZBOT_ARROW,
      onHighlightStarted: (_el, step) => replyDrawnRef.current(step),
      onCancelRequested: () => bubble.destroy(),
      // Only the bubble on screen closes Hazbot; one replaced or torn down by this hook is already off bubbleRef.
      onDestroyed: () => { if (bubbleRef.current === bubble) ui.showHazbotFeedback = false; },
    });
    bubbleRef.current = bubble;
    return bubble;
  };
  const closeBubble = () => {
    const bubble = bubbleRef.current;
    bubbleRef.current = null;
    bubble?.destroy();
  };
  const drawTurn = (current: AiHelpTurn) => {
    const avatar = avatarRef.current;
    if (!avatar || current.phase === "idle" || current.phase === "fallback") return;
    if (current.phase === "reply" && replyStepRef.current) return;
    const step: EngineStep = {
      element: avatar,
      ringElement: buttonRef.current ?? undefined,
      popover: {
        side: "top", align: "center", description: current.phase === "reply" ? current.text : HAZBOT_CHAT_PENDING,
      },
    };
    if (current.phase === "reply") replyStepRef.current = { step, turn: current };
    closeBubble();
    openBubble(current.phase === "pending").highlight(step);
  };
  const replyDrawn = (step: EngineStep) => {
    const reply = replyStepRef.current;
    if (!reply || reply.step !== step) return;
    reply.turn.shown();
    log("HazbotChatReplyShown", {
      ...shownFor(viewRef.current), turnId: reply.turn.turnId, waitMs: Date.now() - reply.turn.startedAt,
    });
  };
  const drawTurnRef = useRef(drawTurn);
  drawTurnRef.current = drawTurn;
  const closeBubbleRef = useRef(closeBubble);
  closeBubbleRef.current = closeBubble;
  const replyDrawnRef = useRef(replyDrawn);
  replyDrawnRef.current = replyDrawn;

  useEffect(() => {
    if ((turn.phase === "pending" || turn.phase === "reply") && grownRef.current) {
      drawTurnRef.current(turn);
    } else if (turn.phase === "fallback") {
      log("HazbotChatFallback", { ...shownFor(viewRef.current), reason: turn.reason, turnId: turn.turnId ?? null });
      ui.hazbotBubble = "rules";
    }
  }, [turn, ui]);

  useEffect(() => {
    const avatar = avatarRef.current;
    if (!open || !avatar) return;
    let cleanup = false;
    replyStepRef.current = null;
    const stopWaiting = onAvatarGrown(avatar, () => {
      if (cleanup) return;
      grownRef.current = true;
      drawTurnRef.current(turnRef.current);
    });
    return () => {
      cleanup = true;
      grownRef.current = false;
      stopWaiting();
      closeBubbleRef.current();
    };
  }, [open, avatarRef, buttonRef, ui]);
};
