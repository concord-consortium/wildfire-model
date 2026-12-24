import React, { useEffect } from "react";
import { observer } from "mobx-react";
import { reaction } from "mobx";
import { View3d } from "./view-3d/view-3d";
import { SimulationInfo } from "./simulation-info";
import { TerrainPanel } from "./terrain-panel";
import { RightPanel } from "./right-panel";
import { BottomBar } from "./bottom-bar";
import { FireIntensityScale } from "./fire-intensity-scale";
import { useStores } from "../use-stores";
import { TopBar } from "./top-bar/top-bar";
import { AssistConfirmation } from "./assist/assist-confirmation";
import { getSettingActions } from "../ai/actions/instance";
import { AboutDialogContent } from "./top-bar/about-dialog-content";
import { ShareDialogContent } from "./top-bar/share-dialog-content";
import { CameraSettingsPanel } from "./camera-settings-panel/camera-settings-panel";
import { LogMonitor } from "@concord-consortium/log-monitor";
import { getUrlConfig } from "../config";
import { log } from "../log";
import { logSimulationEnded } from "../interactive-state";
import Shutterbug from "shutterbug";
import { AnalysisEngineProvider } from "../hazbot/engine";
import { Sidebar } from "../hazbot/engine/sidebar";
import {
  APP_RULES_VERSION, getAnalysisEngine, getRequestedPresetInfo, buildPresetDiagnostics,
  buildFeedbackLevelDiagnostics,
} from "../hazbot/wildfire";

import css from "./app.scss";
import { useCustomCursor } from "./use-custom-cursors";
import { useFireLinePlacementCancel } from "./use-fire-line-placement-cancel";

const getMousePosition = (e: React.MouseEvent) => {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    clientX: e.clientX,
    clientY: e.clientY,
    percentX: Math.round(((e.clientX - rect.left) / rect.width) * 100),
    percentY: Math.round(((e.clientY - rect.top) / rect.height) * 100)
  };
};

const handleMouseEnter = (e: React.MouseEvent) => {
  log("SimulationMouseEnter", getMousePosition(e));
};

const handleMouseLeave = (e: React.MouseEvent) => {
  log("SimulationMouseLeave", getMousePosition(e));
};

export const AppComponent = observer(function WrappedComponent() {
  const stores = useStores();
  const { simulation, ui } = stores;
  const { logMonitor, hazbotSidebar } = getUrlConfig();
  // Construct (or retrieve cached) the Hazbot analysis engine. Returns undefined
  // when neither URL flag (?hazbotRules / ?hazbotSidebar) is set.
  const engine = getAnalysisEngine();

  useEffect(() => {
    Shutterbug.enable("." + css.app);
    return () => {
      Shutterbug.disable();
    };
  }, []);

  // MobX reaction for natural simulation end (fire burned out)
  useEffect(() => {
    const dispose = reaction(
      () => ({
        running: simulation.simulationRunning,
        fireDidStop: simulation.engine?.fireDidStop
      }),
      ({ running, fireDidStop }, prev) => {
        if (prev.running && !running && fireDidStop && !simulation.simulationEndedLogged) {
          logSimulationEnded(stores, "ByItself");
        }
      }
    );
    return dispose;
  }, [simulation, stores]);

  // This will setup document cursor based on various states of UI store (interactions).
  useCustomCursor();

  useFireLinePlacementCancel();

  const actions = getSettingActions();
  const config = simulation.config;
  // Convert time from minutes to days.
  const timeInDays = Math.floor(simulation.time / 1440);
  const timeHours = Math.floor((simulation.time % 1440) / 60);
  const showModelScale = config.showModelDimensions;

  const content = (
    <div
      className={css.app}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <TopBar projectName="Wildfire Explorer" aboutContent={<AboutDialogContent />} shareContent={<ShareDialogContent />} />
      {actions && <AssistConfirmation actions={actions} />}
      {config.cameraSettings && <CameraSettingsPanel />}
      { showModelScale &&
        <div className={css.modelInfo}>
          <div>Model Dimensions: { config.modelWidth } ft x { config.modelHeight } ft</div>
          <div>Highest Point Possible: {config.heightmapMaxElevation} ft</div>
        </div>
      }
      {config.topLines && <div className={`${css.topLine} ${css.topLineUpper}`} />}
      {config.topLines && <div className={`${css.topLine} ${css.topLineLower}`} />}
      <div className={css.timeDisplay}>
        {timeInDays} {timeInDays === 1 ? "day" : "days"} and <br /> {timeHours} {timeHours === 1 ? "hour" : "hours"}
      </div>
      {config.showBurnIndex &&
        <div className={css.fireIntensityScaleContainer}>
          <FireIntensityScale />
        </div>
      }
      <div className={`${css.mainContent} ${ui.showChart && css.shrink}`}>
        <SimulationInfo />
        <View3d />
        <TerrainPanel />
      </div>
      <div className={`${css.rightContent} ${ui.showChart && css.grow}`}>
        <RightPanel />
      </div>
      <BottomBar />
    </div>
  );

  // Mount the Hazbot sidebar as a third optional right column when ?hazbotSidebar=true
  // AND the engine constructed (per FE-4 / R9-2 — Provider mounts iff Sidebar mounts).
  const showHazbotSidebar = hazbotSidebar && engine !== undefined && !ui.readOnly;
  const showAnyRightSidebar = logMonitor || showHazbotSidebar;
  // The preset half is undefined without ?preset; the level half always has at least one
  // row, so it is spread directly and in production the section renders whenever the
  // sidebar is mounted. The length guard still matters for a host that supplies neither
  // half. Reading the level map here is what subscribes this observer to it.
  const buildDiagnostics = () => {
    const rows = [
      ...(buildPresetDiagnostics(getRequestedPresetInfo()) ?? []),
      ...buildFeedbackLevelDiagnostics(ui.hazbotFeedbackLevels, ui.hazbotLastFeedbackShown),
    ];
    return rows.length > 0 ? rows : undefined;
  };
  return (
    <div style={showAnyRightSidebar ? { display: "flex", width: "100%", height: "100%" } : { width: "100%", height: "100%" }}>
      {showAnyRightSidebar
        ? <div style={{ flex: 1, overflow: "hidden", position: "relative", transform: "scale(1)" }}>{content}</div>
        : content
      }
      {logMonitor && <LogMonitor logFilePrefix="wildfire-log-events" />}
      {/* `buildDiagnostics` is a top-level const, but it BINDS a function: its body,
          including the getUrlConfig() scan inside getRequestedPresetInfo(), runs only at
          the call site below, inside the sidebar-mount branch. So the scan still costs
          production users with ?hazbotSidebar unset nothing. */}
      {showHazbotSidebar && engine && (
        <AnalysisEngineProvider engine={engine} appRulesVersion={APP_RULES_VERSION}>
          <Sidebar title="Hazbot" diagnostics={buildDiagnostics()} />
        </AnalysisEngineProvider>
      )}
    </div>
  );
});
