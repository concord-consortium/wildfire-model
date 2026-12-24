import { createStores } from "./stores";
import { getSettingActions } from "../ai/actions/instance";
import { log } from "../log";

jest.mock("../log", () => ({ log: jest.fn() }));

describe("stores object", () => {

  it("supports creating dummy stores for testing", () => {
    const stores = createStores();
    expect(stores).toBeDefined();
  });

  // The helper is only useful if it reaches the SAME UIModel the returned stores hold.
  it("window.test.resetHazbotFeedbackLevels clears the returned stores' UI state", () => {
    const stores = createStores();
    stores.ui.hazbotFeedbackLevels.set(2, 3);
    stores.ui.hazbotLastFeedbackShown = { level: 3, source: "round3" };
    (window as any).test.resetHazbotFeedbackLevels();
    expect(stores.ui.hazbotFeedbackLevels.size).toBe(0);
    expect(stores.ui.hazbotLastFeedbackShown).toBeUndefined();
  });

  it("window.test.actions runs the page's setting actions as the test source", async () => {
    const stores = createStores();
    stores.simulation.load({
      modelWidth: 120000, modelHeight: 80000, gridWidth: 60, zonesCount: 2,
      elevation: [[0]], unburntIslands: [[0]], riverData: null,
    });
    await stores.simulation.dataReadyPromise;
    const actions = getSettingActions();
    const helpers = (window as any).test.actions;
    expect(helpers.list()).toEqual(actions?.declarations());
    expect(await helpers.run("placeSpark", { zone: 1 }, { confirm: "apply" })).toMatchObject({ status: "applied" });
    expect(stores.simulation.sparks).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("AssistedChange", expect.objectContaining({ action: "placeSpark", source: "test" }));

    const prompted = helpers.run("wind-speed", { value: 20 });
    for (let i = 0; i < 50 && !actions?.confirmation; i++) await new Promise(resolve => setTimeout(resolve, 0));
    expect(actions?.confirmation?.action).toBe("wind-speed");
    actions?.respond("decline");
    expect(await prompted).toMatchObject({ status: "declined" });
  });
});
