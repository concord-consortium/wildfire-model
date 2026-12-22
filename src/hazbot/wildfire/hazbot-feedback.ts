import { CategorySelection, computeCategorySelectionForEngine, Engine } from "../engine";
import { WildfireDefaults, WildfireReading } from "./types";

// The selection rule itself lives in the substrate, since the sidebar and the
// replay-fixture generator read it too. All this adds is the no-engine case, which the
// substrate cannot express because it takes an Engine.
const NO_ENGINE: CategorySelection = { best: null, current: null, used: null };
export const readCategories = (engine: Engine<WildfireReading, WildfireDefaults> | undefined) =>
  (engine ? computeCategorySelectionForEngine(engine) : NO_ENGINE);

// Parse a category's `feedback` into the popover body + action-button label. The
// avatar is the speaker, so strip the leading "Hazbot:" prefix; the single trailing
// bracket token (e.g. `[Okay]`, `[Show me]`, `[Hooray!]`) becomes the button label.
// Rule-sets carry exactly one token, on the last line. Bold (`**…**`) is left intact
// in the body for the coachmarks library to render.
export function parseFeedback(raw: string): { body: string; label: string } {
  let text = raw.replace(/^\s*Hazbot:\s*/, "");
  const token = text.match(/\[([^\]]+)\]\s*$/);
  const label = token ? token[1].trim() : "";
  if (token) text = text.slice(0, token.index);
  return { body: text.trim(), label };
}
