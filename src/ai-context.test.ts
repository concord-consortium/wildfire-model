import { setAiContext } from "@concord-consortium/lara-interactive-api";
import { AI_FEEDBACK_ITEMS_KEY, buildWildfireAiContext, pushWildfireAiContext } from "./ai-context";
import { getAnalysisEngine } from "./hazbot/wildfire";
import { readHazbotView } from "./hazbot/wildfire/hazbot-ai-context";
import { IStores } from "./models/stores";
import { getAiRunState } from "./run-state";

jest.mock("@concord-consortium/lara-interactive-api", () => ({ setAiContext: jest.fn() }));
jest.mock("./hazbot/wildfire", () => ({ getAnalysisEngine: jest.fn() }));
jest.mock("./run-state", () => ({ getAiRunState: jest.fn() }));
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
    (getAiRunState as jest.Mock).mockReturnValueOnce({ state: "idle" }).mockReturnValueOnce({ state: "running", runId: "r1" });
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: "23", categoryId: 2, studentAction: "Did not run", feedbackLevel: 2, feedbackText: "Run it!",
    });

    const built = buildWildfireAiContext(stores);
    const later = buildWildfireAiContext(stores);

    expect((readHazbotView as jest.Mock).mock.calls).toEqual([[first, levels], [second, levels]]);
    expect(built).toEqual({
      context: { hazbot: { ruleSetId: "23", categoryId: 2 }, [AI_FEEDBACK_ITEMS_KEY]: ["Did not run", "Run it!"] },
      run: { state: "idle" },
    });
    expect(later.run).toEqual({ state: "running", runId: "r1" });
  });

  it("pushes the built context with the run it is given, not the tracker's latest", () => {
    const stores = { ui: { hazbotFeedbackLevels: new Map() } } as unknown as IStores;
    (getAiRunState as jest.Mock).mockReturnValue({ state: "idle" });
    (readHazbotView as jest.Mock).mockReturnValue({
      ruleSetId: null, categoryId: null, studentAction: null, feedbackLevel: null, feedbackText: null,
    });
    pushWildfireAiContext(stores, { state: "paused", runId: "r2" });
    expect((setAiContext as jest.Mock).mock.calls).toEqual([[
      { hazbot: { ruleSetId: null, categoryId: null }, [AI_FEEDBACK_ITEMS_KEY]: [] },
      { state: "paused", runId: "r2" },
    ]]);
  });
});
