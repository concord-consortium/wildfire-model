import React from "react";
import { render, screen } from "@testing-library/react";
import { Provider } from "mobx-react";
import { act } from "react-dom/test-utils";
import { createStores, IStores } from "../models/stores";
import { BottomBar } from "../components/bottom-bar";
import { ANCHOR_TESTIDS } from "../hazbot/wildfire/anchor-testids";
import { TerrainPanelStep, TerrainPanelStepValue } from "../models/terrain-panel-steps";
import { buildGuidanceTargets, guidanceTargetSpecs, isOfferedTargetId } from "./targets";

jest.mock("../log", () => ({ log: jest.fn() }));

const byId = <T,>(entries: Array<[string, T]>) =>
  entries.reduce<Record<string, T>>((acc, [id, value]) => { acc[id] = value; return acc; }, {});

const panelTargets = ["terrain-panel-container", "terrain-next", "terrain-wind"];
const bottomBarTargets = ANCHOR_TESTIDS.filter(id => !panelTargets.includes(id));

describe("guidance targets", () => {
  let stores: IStores;
  beforeEach(() => {
    stores = createStores();
  });

  const visibleById = () => byId(buildGuidanceTargets(stores).map(t => [t.id, t.visible]));

  it("with Fireline and Helitack on, declares every anchor, in order", () => {
    const targets = buildGuidanceTargets(stores);
    expect(targets).toHaveLength(10);
    expect(targets.map(t => t.id)).toEqual([...ANCHOR_TESTIDS]);
  });

  it.each<["fireLineAvailable" | "helitackAvailable", string, string]>([
    ["fireLineAvailable", "fireline-button", "helitack-button"],
    ["helitackAvailable", "helitack-button", "fireline-button"],
  ])("with %s off, leaves %s out and keeps %s", (flag, dropped, kept) => {
    stores.simulation.config[flag] = false;
    const ids = buildGuidanceTargets(stores).map(t => t.id);
    expect(ids).toEqual(ANCHOR_TESTIDS.filter(id => id !== dropped));
    expect(ids).toContain(kept);
    expect(isOfferedTargetId(dropped, stores)).toBe(false);
    expect(isOfferedTargetId(kept, stores)).toBe(true);
  });

  describe("bottom-bar labels match the rendered buttons", () => {
    const renderBar = () => render(<Provider stores={stores}><BottomBar /></Provider>);
    const labelById = () => byId(buildGuidanceTargets(stores).map(t => [t.id, t.label]));

    it("before a run", () => {
      renderBar();
      const labels = labelById();
      expect(bottomBarTargets).toHaveLength(7);
      bottomBarTargets.forEach(id => {
        expect(screen.getByTestId(id).textContent).toBe(labels[id]);
      });
      expect(labels["start-button"]).toBe("Start");
    });

    it("while the model runs", () => {
      renderBar();
      act(() => { stores.simulation.simulationRunning = true; });
      const labels = labelById();
      expect(labels["start-button"]).toBe("Pause");
      expect(screen.getByTestId("start-button").textContent).toBe("Pause");
    });
  });

  it("with the panel closed, the bottom-bar targets are visible and the panel targets are not", () => {
    const visible = visibleById();
    expect(bottomBarTargets).toHaveLength(7);
    bottomBarTargets.forEach(id => expect(visible[id]).toBe(true));
    panelTargets.forEach(id => expect(visible[id]).toBe(false));
  });

  it("reads the panel's step through the clamp when the author fixed the zone count", () => {
    stores.simulation.config.zonesCount = 2;
    stores.ui.terrainPanelStep = TerrainPanelStep.Zones;
    stores.ui.showTerrainUI = true;
    expect(guidanceTargetSpecs["terrain-panel-container"].panelStep?.(stores)).toBe(TerrainPanelStep.Conditions);
  });

  it.each<[string, TerrainPanelStepValue, Record<string, boolean>]>([
    ["zones", TerrainPanelStep.Zones,
      { "terrain-panel-container": true, "terrain-next": true, "terrain-wind": false }],
    ["conditions", TerrainPanelStep.Conditions,
      { "terrain-panel-container": true, "terrain-next": true, "terrain-wind": false }],
    ["wind", TerrainPanelStep.Wind,
      { "terrain-panel-container": true, "terrain-next": false, "terrain-wind": true }],
  ])("with the panel open at the %s step, shows the targets that step holds", (_name, step, expected) => {
    stores.ui.openTerrainPanel(step);
    const visible = visibleById();
    expect(byId(panelTargets.map(id => [id, visible[id]]))).toEqual(expected);
  });

  describe("the panel step for terrain-next", () => {
    const nextStep = () => guidanceTargetSpecs["terrain-next"].panelStep?.(stores);

    it.each<[string, TerrainPanelStepValue, TerrainPanelStepValue]>([
      ["zones", TerrainPanelStep.Zones, TerrainPanelStep.Zones],
      ["conditions", TerrainPanelStep.Conditions, TerrainPanelStep.Conditions],
      ["wind", TerrainPanelStep.Wind, TerrainPanelStep.Conditions],
    ])("keeps an open panel on a step with Next, or moves it off wind (open at %s)", (_name, open, expected) => {
      stores.ui.openTerrainPanel(open);
      expect(nextStep()).toBe(expected);
    });

    it("reads an open panel's step through the clamp when the author fixed the zone count", () => {
      stores.simulation.config.zonesCount = 2;
      stores.ui.openTerrainPanel(TerrainPanelStep.Zones);
      expect(nextStep()).toBe(TerrainPanelStep.Conditions);
    });

    it.each([
      [undefined, TerrainPanelStep.Zones],
      [2, TerrainPanelStep.Conditions],
    ])("opens a closed panel at its first step (zonesCount %s)", (zonesCount, first) => {
      stores.simulation.config.zonesCount = zonesCount as any;
      expect(nextStep()).toBe(first);
    });
  });

  it.each([
    [undefined, TerrainPanelStep.Zones],
    [2, TerrainPanelStep.Conditions],
  ])("opens a closed panel at its first step for terrain-panel-container (zonesCount %s)", (zonesCount, first) => {
    stores.simulation.config.zonesCount = zonesCount as any;
    expect(guidanceTargetSpecs["terrain-panel-container"].panelStep?.(stores)).toBe(first);
  });

  it.each<[string, boolean]>([["closed", false], ["open at conditions", true]])(
    "puts terrain-wind on the wind step with the panel %s", (_name, open) => {
      if (open) stores.ui.openTerrainPanel(TerrainPanelStep.Conditions);
      expect(guidanceTargetSpecs["terrain-wind"].panelStep?.(stores)).toBe(TerrainPanelStep.Wind);
    });

  it("accepts only declared anchors as target ids", () => {
    expect(isOfferedTargetId("terrain-wind", stores)).toBe(true);
    expect(isOfferedTargetId("fireline-button", stores)).toBe(true);
    expect(isOfferedTargetId("fire-intensity-scale", stores)).toBe(false);
  });
});
