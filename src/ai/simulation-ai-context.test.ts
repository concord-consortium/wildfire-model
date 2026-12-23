import { SimulationModel } from "../models/simulation";
import { ChartStore } from "../models/chart-store";
import { UIModel } from "../models/ui";
import type { IStores } from "../models/stores";
import { simulationState } from "./simulation-ai-context";

describe("simulationState", () => {
  it("says whether the setup panel is open and counts each zone's sparks", async () => {
    const simulation = new SimulationModel({
      modelWidth: 120000, modelHeight: 80000, gridWidth: 60, zonesCount: 2, sparks: [[10000, 40000]],
      elevation: [[0]], unburntIslands: [[0]], riverData: null,
    });
    await simulation.dataReadyPromise;
    const stores: IStores = { simulation, chartStore: new ChartStore(), ui: new UIModel() };
    expect(simulationState(stores)).toBe("Setup panel closed. Sparks: 1, 0");
    stores.ui.showTerrainUI = true;
    expect(simulationState(stores)).toBe("Setup panel open. Sparks: 1, 0");
  });
});
