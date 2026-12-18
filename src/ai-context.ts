import { IAiRunState, JsonObject, setAiContext } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "./models/stores";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { hazbotAiContextPart, readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";
import { getAiRunState } from "./run-state";

// The top-level key the tutor's backend reserves for an interactive's feedback items.
export const AI_FEEDBACK_ITEMS_KEY = "aiFeedbackItems";

// Wildfire's whole AI context. Every context Wildfire sends replaces the previous one, so each is built here:
// a turn's, a getAiContext answer and a run-change push. A part of the context is added here, not sent alone.
export interface IWildfireAiContext {
  context: JsonObject;
  // The run tracker's current state; sent only on a run-change push, since the host keeps the latest.
  run: IAiRunState;
}

export const buildWildfireAiContext = (stores: IStores): IWildfireAiContext => {
  const hazbot = hazbotAiContextPart(readHazbotView(getAnalysisEngine(), stores.ui.hazbotFeedbackLevels));
  return { context: { ...hazbot.values, [AI_FEEDBACK_ITEMS_KEY]: hazbot.feedbackItems }, run: getAiRunState() };
};

// Pushes the whole context with the current run state.
export const pushWildfireAiContext = (stores: IStores) => {
  const { context, run } = buildWildfireAiContext(stores);
  setAiContext(context, run);
};
