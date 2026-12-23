import type { IGuidanceTarget } from "@concord-consortium/lara-interactive-api";
import { ANCHOR_TESTIDS, AnchorTestId } from "../hazbot/wildfire/anchor-testids";
import { bottomBarLabels } from "../components/bottom-bar-labels";
import {
  firstTerrainPanelStep, shownTerrainPanelStep, TerrainPanelStep, TerrainPanelStepValue
} from "../models/terrain-panel-steps";
import type { IStores } from "../models/stores";

export type GuidanceStores = Pick<IStores, "simulation" | "ui">;

export interface ITargetSpec {
  label: (stores: GuidanceStores) => string;
  visible: (stores: GuidanceStores) => boolean;
  // For a target inside the setup panel: the step to open or move the panel to for a step on it.
  panelStep?: (stores: GuidanceStores) => TerrainPanelStepValue;
  // Popover placement; defaults to top. The panel is tall and centered, so its bubble sits to its right.
  side?: "top" | "right";
  // A click on the target completes its step whatever the step's advance: using this control removes it.
  clickCompletes?: true;
  // Declared only while this holds, so the tutor never points at a tool the page has turned off.
  offered?: (stores: GuidanceStores) => boolean;
}

const always = () => true;
// The step the open panel shows, through the same clamp the panel uses.
export const shownPanelStep = ({ ui, simulation }: GuidanceStores) =>
  shownTerrainPanelStep(ui.terrainPanelStep, simulation.config);
const panelOpenAt = (...steps: TerrainPanelStepValue[]) => (stores: GuidanceStores) =>
  stores.ui.showTerrainUI && steps.includes(shownPanelStep(stores));
const fixed = (text: string) => () => text;

// Typed by AnchorTestId, so adding an anchor without a target entry does not compile. Tell ForeverLearning
// before adding or renaming an id: whether one reaches the tutor depends on its catalog (docs/guidance.md).
export const guidanceTargetSpecs: Record<AnchorTestId, ITargetSpec> = {
  "restart-button": { label: fixed(bottomBarLabels.restart), visible: always },
  "clear-all-button": { label: fixed(bottomBarLabels.clearAll), visible: always },
  "terrain-button": { label: fixed(bottomBarLabels.setup), visible: always },
  "spark-button": { label: fixed(bottomBarLabels.spark), visible: always },
  "start-button": {
    label: ({ simulation }) => simulation.simulationRunning ? bottomBarLabels.pause : bottomBarLabels.start,
    visible: always,
  },
  "fireline-button": {
    label: fixed(bottomBarLabels.fireline),
    visible: always,
    offered: ({ simulation }) => simulation.config.fireLineAvailable,
  },
  "helitack-button": {
    label: fixed(bottomBarLabels.helitack),
    visible: always,
    offered: ({ simulation }) => simulation.config.helitackAvailable,
  },
  "terrain-panel-container": {
    label: fixed("Setup panel"),
    visible: ({ ui }) => ui.showTerrainUI,
    panelStep: stores =>
      stores.ui.showTerrainUI ? shownPanelStep(stores) : firstTerrainPanelStep(stores.simulation.config),
    side: "right",
  },
  "terrain-next": {
    label: fixed("Next"),
    visible: panelOpenAt(TerrainPanelStep.Zones, TerrainPanelStep.Conditions),
    // A closed panel opens at its first step, which always holds Next; the wind step has none.
    panelStep: stores => {
      if (!stores.ui.showTerrainUI) return firstTerrainPanelStep(stores.simulation.config);
      const shown = shownPanelStep(stores);
      return shown === TerrainPanelStep.Wind ? TerrainPanelStep.Conditions : shown;
    },
    clickCompletes: true,
  },
  "terrain-wind": {
    label: fixed("Wind"),
    visible: panelOpenAt(TerrainPanelStep.Wind),
    panelStep: () => TerrainPanelStep.Wind,
  },
};

export const offeredTargetIds = (stores: GuidanceStores): AnchorTestId[] =>
  ANCHOR_TESTIDS.filter(id => guidanceTargetSpecs[id].offered?.(stores) ?? true);

export const isOfferedTargetId = (id: string, stores: GuidanceStores): id is AnchorTestId =>
  (offeredTargetIds(stores) as string[]).includes(id);

export const buildGuidanceTargets = (stores: GuidanceStores): IGuidanceTarget[] =>
  offeredTargetIds(stores).map(id => ({
    id, label: guidanceTargetSpecs[id].label(stores), visible: guidanceTargetSpecs[id].visible(stores)
  }));
