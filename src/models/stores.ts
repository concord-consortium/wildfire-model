import { SimulationModel } from "./simulation";
import { UIModel } from "./ui";
import { DroughtLevel, TerrainType, Vegetation } from "../types";
import { ChartStore } from "./chart-store";
import { log } from "../log";
import { zoneBounds as zoneBoundsOf } from "../ai/actions/zone-geometry";
import { SettingActions } from "../ai/actions/setting-actions";
import { setSettingActions } from "../ai/actions/instance";
import type { ConfirmMode } from "../ai/actions/types";

export interface IStores {
  simulation: SimulationModel;
  ui: UIModel;
  chartStore: ChartStore;
}

export const createStores = (): IStores => {
  // Export some variables and types to window. This lets authors open browser console and load preset manually like:
  // sim.load({
  //   modelWidth: 120000,
  //   modelHeight: 80000,
  //   gridWidth: 240,
  //   heightmapMaxElevation: 20000,
  //   zones: [
  //     { terrainType: TerrainType.Foothills, vegetation: Vegetation.Shrub, droughtLevel: 1 },
  //     { terrainType: TerrainType.Foothills, vegetation: Vegetation.Shrub, droughtLevel: 1 },
  //   ],
  //   zoneIndex: [
  //     [ 0, 1 ]
  //   ]
  // })
  const simulation = new SimulationModel();
  // Constructed here rather than in the returned literal: the test helpers below need
  // the same UIModel the stores hold.
  const ui = new UIModel();
  ui.showVegetationKey = simulation.config.showVegetationKey;
  (window as any).sim = simulation;
  (window as any).DroughtLevel = DroughtLevel;
  (window as any).Vegetation = Vegetation;
  (window as any).TerrainType = TerrainType;
  const stores: IStores = { simulation, ui, chartStore: new ChartStore() };
  const actions = new SettingActions(stores);
  setSettingActions(actions);
  (window as any).test = createTestHelpers(simulation, ui, actions);
  return stores;
};

// Test helpers exposed on window.test so Playwright / browser-console tests can place sparks,
// fire-line endpoints, and helitack drops by zone index without simulating canvas raycasts.
const createTestHelpers = (simulation: SimulationModel, ui: UIModel, actions: SettingActions) => {
  const zoneBounds = (zoneIdx: number) => zoneBoundsOf(simulation, zoneIdx);
  return {
    // Reset Hazbot's per-category feedback levels without a page reload or a Clear All,
    // so a validation walk can check the last level on one category and then move to the next
    // without redoing Terrain Setup.
    resetHazbotFeedbackLevels() {
      ui.resetHazbotFeedback();
    },
    placeSparkInZone(zoneIdx: number) {
      const b = zoneBounds(zoneIdx);
      if (!b) throw new Error(`No cells found for zoneIdx=${zoneIdx}`);
      simulation.addSpark(b.centerX, b.centerY);
    },
    placeFireLineInZone(zoneIdx: number) {
      const b = zoneBounds(zoneIdx);
      if (!b) throw new Error(`No cells found for zoneIdx=${zoneIdx}`);
      const span = b.maxX - b.minX;
      simulation.addFireLineMarker(b.minX + span * 0.25, b.centerY);
      simulation.addFireLineMarker(b.minX + span * 0.75, b.centerY);
    },
    placeHelitackInZone(zoneIdx: number) {
      const b = zoneBounds(zoneIdx);
      if (!b) throw new Error(`No cells found for zoneIdx=${zoneIdx}`);
      simulation.setHelitackPoint(b.centerX, b.centerY);
      // Emit the production Helitack log payload (matching the pointer path in
      // use-helitack-interaction.ts) so the Hazbot engine sees the drop. Unlike
      // sparks / fire lines (captured from the SimulationStarted snapshot), helitack
      // detection is event-based, so mutating the sim alone is not engine-visible.
      const cell = simulation.cellAt(b.centerX, b.centerY);
      log("Helitack", {
        x: b.centerX / simulation.config.modelWidth,
        y: b.centerY / simulation.config.modelHeight,
        elevation: cell.elevation,
      });
    },
    zoneBounds,
    // Runs a setting action as the tutor's requests do, with the same checks, dialog and logs (source "test").
    actions: {
      run: (name: string, parameters: unknown = {}, { confirm = "prompt" }: { confirm?: ConfirmMode } = {}) =>
        actions.run(name, parameters, { source: "test", confirm }),
      list: () => actions.declarations(),
    },
    // Slot populated by BottomBar.componentDidMount; typed as `any` to avoid
    // importing the BottomBar component here, which would cycle via
    // base.ts -> stores.ts.
    __bottomBarRef: null as any,
    // Test-only helper for the Playwright fullscreen-variant walkthrough.
    // Drives BottomBar.state.fullscreen via the instance ref so the four
    // icon variants (enter/exit x default/hover) can be exercised without
    // invoking screenfull (which is gated in headless browsers).
    setFullscreenIconState(value: boolean) {
      (window as any).test.__bottomBarRef?.setState({ fullscreen: value });
    }
  };
};
