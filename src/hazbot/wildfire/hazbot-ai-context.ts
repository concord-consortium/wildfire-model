import type { Engine } from "../engine";
import { parseFeedback, readCategories } from "./hazbot-feedback";
import { selectFeedback } from "./feedback-levels";
import type { WildfireDefaults, WildfireReading } from "./types";

// What Hazbot's rules would show on a press now, read without spending the press.
export interface IHazbotView {
  ruleSetId: string | null;
  categoryId: number | null;
  // The researchers' description of what the category detects.
  studentAction: string | null;
  feedbackLevel: number | null;
  feedbackText: string | null;
}

// Pure: reading it neither advances the feedback ladder nor logs.
export const readHazbotView = (
  engine: Engine<WildfireReading, WildfireDefaults> | undefined, feedbackLevels: ReadonlyMap<number, number>
): IHazbotView => {
  const ruleSet = engine?.ruleSet;
  const { used } = readCategories(engine);
  const category = used != null ? ruleSet?.categories.find(c => c.id === used) : undefined;
  const selected = used != null ? selectFeedback(ruleSet, used, feedbackLevels.get(used) ?? 0) : null;
  const parsed = selected ? parseFeedback(selected.feedback) : null;
  return {
    ruleSetId: ruleSet?.id ?? null,
    categoryId: category?.id ?? null,
    studentAction: category?.studentAction ?? null,
    feedbackLevel: selected && parsed ? selected.level : null,
    feedbackText: parsed?.body ?? null,
  };
};

// Hazbot's part of the AI context: the rule set and category as values, and the category's studentAction and
// the feedback text as feedback items.
export const hazbotAiContextPart = (view: IHazbotView) => ({
  values: { hazbot: { ruleSetId: view.ruleSetId, categoryId: view.categoryId } },
  feedbackItems: [view.studentAction, view.feedbackText].filter((item): item is string => !!item),
});
