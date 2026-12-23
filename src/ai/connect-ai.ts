import { comparer, reaction } from "mobx";
import { setAiActionHandler, setAiActions, setAiContext } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "../models/stores";
import type { SettingActions } from "./actions/setting-actions";
import { buildWildfireAiContext } from "../ai-context";

// The host replaces its list on each aiActions message, so resend it only when the offered declarations change.
export const connectAiConversation = (stores: IStores, actions: SettingActions) => {
  reaction(() => actions.declarations(), declarations => setAiActions(declarations),
    { fireImmediately: true, equals: comparer.structural });
  setAiActionHandler(({ name, parameters, turnId }, cancellation) =>
    actions.run(name, parameters, { source: "tutor", turnId, cancellation }));
  actions.onOutcome(() => setAiContext(buildWildfireAiContext(stores).context));
};
