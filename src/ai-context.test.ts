import { AI_FEEDBACK_ITEMS_KEY, buildWildfireAiContext } from "./ai-context";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";
import { IStores } from "./models/stores";

jest.mock("./hazbot/wildfire", () => ({ getAnalysisEngine: jest.fn() }));
jest.mock("./hazbot/wildfire/hazbot-ai-context", () => ({
  ...jest.requireActual("./hazbot/wildfire/hazbot-ai-context"),
  readHazbotView: jest.fn(),
}));

describe("buildWildfireAiContext", () => {
  it("reads the engine and the ladder map at each call and puts the feedback items under the reserved key", () => {
    const levels = new Map([[2, 1]]);
    const stores = { ui: { hazbotFeedbackLevels: levels } } as unknown as IStores;
    const first = { id: "first" };
    const second = { id: "second" };
    (getAnalysisEngine as jest.Mock).mockReturnValueOnce(first).mockReturnValueOnce(second);
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: "23", categoryId: 2, studentAction: "Did not run", feedbackLevel: 2, feedbackText: "Run it!",
    });

    const built = buildWildfireAiContext(stores);
    buildWildfireAiContext(stores);

    expect((readHazbotView as jest.Mock).mock.calls).toEqual([[first, levels], [second, levels]]);
    expect(built).toEqual({
      context: { hazbot: { ruleSetId: "23", categoryId: 2 }, [AI_FEEDBACK_ITEMS_KEY]: ["Did not run", "Run it!"] },
    });
  });
});
