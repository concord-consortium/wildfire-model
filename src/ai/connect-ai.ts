import { comparer, reaction } from "mobx";
import { setAiActionHandler, setAiActions, setAiContext } from "@concord-consortium/lara-interactive-api";
import type { IStores } from "../models/stores";
import type { SettingActions } from "./actions/setting-actions";
import { buildWildfireAiContext } from "../ai-context";

// The host replaces its list on each aiActions message, so resend it only when the offered declarations change.
// Long enough for a question, short enough that the confirmation stays a small dialog.
export const MAX_LABEL_LENGTH = 200;

const tutorLabel = (label: unknown) => {
  const text = typeof label === "string" ? label.trim() : "";
  return text.length > MAX_LABEL_LENGTH ? `${text.slice(0, MAX_LABEL_LENGTH - 1).replace(/\s+$/, "")}…` : text;
};

export const connectAiConversation = (stores: IStores, actions: SettingActions) => {
  reaction(() => actions.declarations(), declarations => setAiActions(declarations),
    { fireImmediately: true, equals: comparer.structural });
  // The tutor's confirmation label is not in the interactive API's request type; the API passes it through.
  setAiActionHandler((request, cancellation) => {
    const { name, parameters, turnId } = request;
    const label = tutorLabel((request as { label?: unknown }).label);
    return actions.run(name, parameters, { source: "tutor", turnId, ...(label ? { label } : {}), cancellation });
  });
  actions.onOutcome(() => setAiContext(buildWildfireAiContext(stores).context));
};
