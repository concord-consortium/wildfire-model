import { IAiRunState, JsonObject, setAiContext } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "./models/stores";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { hazbotAiContextPart, readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";
import { getAiRunState } from "./run-state";
import { getSettingActions } from "./ai/actions/instance";
import { simulationState } from "./ai/simulation-ai-context";

// The top-level key the tutor's backend reserves for an interactive's feedback items.
export const AI_FEEDBACK_ITEMS_KEY = "aiFeedbackItems";

// Wildfire's whole AI context. Every context Wildfire sends replaces the previous one, so each is built here:
// a turn's, a getAiContext answer, a run-change push and the push after each assisted setting change. A part of
// the context is added here, not sent alone.
export interface IWildfireAiContext {
  context: JsonObject;
  // The run's state, sent only on a run-change push, since the host keeps the latest.
  run: IAiRunState;
}

// `run` defaults to the tracker's current state; a run-change push passes the run that change reported.
export const buildWildfireAiContext = (stores: IStores, run: IAiRunState = getAiRunState()): IWildfireAiContext => {
  const hazbot = hazbotAiContextPart(readHazbotView(getAnalysisEngine(), stores.ui.hazbotFeedbackLevels));
  const actions = getSettingActions();
  return {
    context: {
      ...(actions ? actions.settingValues() : {}),
      ...hazbot.values,
      [AI_FEEDBACK_ITEMS_KEY]: hazbot.feedbackItems,
      ...(actions ? { simulation: { state: simulationState(stores) } } : {}),
    },
    run,
  };
};

export const pushWildfireAiContext = (stores: IStores, run: IAiRunState) => {
  const built = buildWildfireAiContext(stores, run);
  setAiContext(built.context, built.run);
};
