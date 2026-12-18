import { computeCategorySelectionForEngine, Engine, RuleSet } from "../engine";
import { hazbotAiContextPart, readHazbotView } from "./hazbot-ai-context";
import { WildfireDefaults, WildfireReading } from "./types";

jest.mock("../engine", () => ({
  ...jest.requireActual("../engine"),
  computeCategorySelectionForEngine: jest.fn(),
}));

const cat = (id: number, studentAction: string, feedback: string, round2?: string) => ({
  id, studentAction, feedback, feedbackRound2: round2, visualFeedback: "", expression: "x",
});
// The highest id is the top category, whose ladder differs, so the categories under test sit below a filler.
const ruleSet: RuleSet<WildfireDefaults> = {
  id: "23",
  categories: [
    cat(1, "Ran once", "Hazbot: Try again [Okay]"),
    cat(2, "Did not run", "Hazbot: Run it! [Show me]", "Hazbot: Really, run it. [Okay]"),
    cat(9, "filler", "Hazbot: Top [Hooray!]"),
  ],
  factorVariables: [],
};
const engine = { ruleSet } as unknown as Engine<WildfireReading, WildfireDefaults>;
const select = (best: number | null, used: number | null) =>
  (computeCategorySelectionForEngine as jest.Mock).mockReturnValue({ best, current: null, used });

describe("readHazbotView", () => {
  it("is all null with no engine, and the part has empty values and no feedback items", () => {
    const view = readHazbotView(undefined, new Map());
    expect(view).toEqual({
      ruleSetId: null, categoryId: null, studentAction: null, feedbackLevel: null, feedbackText: null,
    });
    expect(hazbotAiContextPart(view)).toEqual({ values: { hazbot: { ruleSetId: null, categoryId: null } }, feedbackItems: [] });
  });

  it("reads the matched category and the level the next press would show", () => {
    select(2, 2);
    expect(readHazbotView(engine, new Map())).toEqual({
      ruleSetId: "23", categoryId: 2, studentAction: "Did not run", feedbackLevel: 1, feedbackText: "Run it!",
    });
    const view = readHazbotView(engine, new Map([[2, 1]]));
    expect(view).toMatchObject({ feedbackLevel: 2, feedbackText: "Run it!" });
    expect(hazbotAiContextPart(view)).toEqual({
      values: { hazbot: { ruleSetId: "23", categoryId: 2 } },
      feedbackItems: ["Did not run", "Run it!"],
    });
  });

  it("reads the used category, not the best", () => {
    select(2, 1);
    expect(readHazbotView(engine, new Map())).toMatchObject({
      categoryId: 1, studentAction: "Ran once", feedbackText: "Try again",
    });
  });

  it("leaves the ladder map unchanged", () => {
    select(2, 2);
    const levels = new Map([[2, 1]]);
    const set = jest.spyOn(levels, "set");
    readHazbotView(engine, levels);
    expect(set).not.toHaveBeenCalled();
    expect(Array.from(levels)).toEqual([[2, 1]]);
  });
});
