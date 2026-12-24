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
    expect(simulationState(stores)).toBe("Run: idle. Setup panel closed. Sparks: 1, 0");
    stores.ui.showTerrainUI = true;
    expect(simulationState(stores)).toBe("Run: idle. Setup panel open. Sparks: 1, 0");
  });

  it("says whether a run is going, paused or over, within 64 characters at its longest", async () => {
    const simulation = new SimulationModel({
      modelWidth: 120000, modelHeight: 80000, gridWidth: 60, zonesCount: 3,
      sparks: [[10000, 40000], [60000, 40000], [110000, 40000]], elevation: [[0]], unburntIslands: [[0]], riverData: null,
    });
    await simulation.dataReadyPromise;
    const stores: IStores = { simulation, chartStore: new ChartStore(), ui: new UIModel() };
    simulation.start();
    expect(simulationState(stores)).toBe("Run: running. Setup panel closed. Sparks: 1, 1, 1");
    expect(simulationState(stores).length).toBeLessThanOrEqual(64);
    simulation.stop();
    expect(simulationState(stores)).toMatch(/^Run: paused\. /);
    simulation.restoredRunEnded = true;
    expect(simulationState(stores)).toMatch(/^Run: ended\. /);
    simulation.restart();
    expect(simulationState(stores)).toMatch(/^Run: idle\. /);
  });
});
