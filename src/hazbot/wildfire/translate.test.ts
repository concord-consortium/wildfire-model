import { translate } from "./translate";
import { WildfireReading } from "./types";
import { ConsumedEvent } from "../engine";

function ev(name: string, extra: Partial<ConsumedEvent> = {}): ConsumedEvent {
  return { name, at: 100, ...extra };
}

describe("wildfire translate", () => {
  it("maps SimulationStarted to a trigger Reading with payload", () => {
    const result = translate(
      ev("SimulationStarted", {
        data: { zones: [{ index: 0, terrainType: "Plains" }], sparks: [], wind: { speed: 5, direction: 0 } },
      }),
      "session-id-1",
    );
    expect(result.kind).toBe("trigger");
    if (result.kind !== "trigger") throw new Error("expected trigger");
    expect(result.reading.triggeredBy).toBe("SimulationStarted");
    expect(result.reading.sessionId).toBe("session-id-1");
    expect(result.reading.zones).toEqual([{ index: 0, terrainType: "Plains" }]);
  });

  it("carries fireLineMarkers from the SimulationStarted payload", () => {
    const result = translate(
      ev("SimulationStarted", {
        data: { fireLineMarkers: [{ x: 0.1, y: 0.2, elevation: 5 }, { x: 0.3, y: 0.2, elevation: 6 }] },
      }),
      "s",
    );
    if (result.kind !== "trigger") throw new Error("expected trigger");
    expect(result.reading.fireLineMarkers).toHaveLength(2);
  });

  it("forwards heightmapMaxElevation and tpiMarginFraction from the SimulationStarted payload", () => {
    const result = translate(
      ev("SimulationStarted", { data: { heightmapMaxElevation: 20000, tpiMarginFraction: 0.025 } }),
      "s",
    );
    if (result.kind !== "trigger") throw new Error("expected trigger");
    expect(result.reading.heightmapMaxElevation).toBe(20000);
    expect(result.reading.tpiMarginFraction).toBe(0.025);
  });

  it("does not carry the TPI margin fields on SimulationEnded / SimulationStopped", () => {
    const ended = translate(ev("SimulationEnded", { data: { outcome: {} } }), "s");
    const stopped = translate(ev("SimulationStopped"), "s");
    if (ended.kind !== "trigger" || stopped.kind !== "trigger") throw new Error("expected triggers");
    expect(ended.reading.heightmapMaxElevation).toBeUndefined();
    expect(ended.reading.tpiMarginFraction).toBeUndefined();
    expect(stopped.reading.heightmapMaxElevation).toBeUndefined();
    expect(stopped.reading.tpiMarginFraction).toBeUndefined();
  });

  it("maps SimulationEnded to a trigger Reading carrying outcome", () => {
    const result = translate(ev("SimulationEnded", { data: { outcome: { burned: 50 } } }), "s");
    expect(result.kind).toBe("trigger");
    if (result.kind !== "trigger") throw new Error("expected trigger");
    expect(result.reading.triggeredBy).toBe("SimulationEnded");
    expect(result.reading.outcome).toEqual({ burned: 50 });
  });

  it("maps SimulationStopped to a trigger Reading", () => {
    const result = translate(ev("SimulationStopped"), "s");
    expect(result.kind).toBe("trigger");
  });

  it("maps ChartTabShown / ChartTabHidden to no-op (handled by chartTabOpen temporal variable)", () => {
    // Pure state changes — no longer produce modifier updates; the engine's
    // temporal-variable phase folds them into the chartTabOpen projection.
    expect(translate(ev("ChartTabShown"), "s").kind).toBe("no-op");
    expect(translate(ev("ChartTabHidden"), "s").kind).toBe("no-op");
  });

  it("maps AnalysisEngineActivated to no-op", () => {
    // The three no-op run terminators (Restart / Reload / TopBarReload) now return
    // modifiers (see the run-window tests below); only AnalysisEngineActivated stays
    // a no-op among the events this assertion used to bundle.
    expect(translate(ev("AnalysisEngineActivated"), "s").kind).toBe("no-op");
  });

  it("returns no-op for unknown event names rather than throwing", () => {
    expect(translate(ev("UnknownEvent"), "s").kind).toBe("no-op");
  });

  it("maps HazbotButtonClicked to no-op (WM-6 invariant: the click must not become a reading)", () => {
    // log() routes every event through engine.consume(), so HazbotButtonClicked
    // reaches translate() like any other event. It MUST stay unhandled (no-op)
    // here — otherwise the click would mutate the matched category it just
    // reported in its own log payload. This pins that invariant against a future
    // translate() case accidentally turning the click into a trigger/modifier.
    expect(translate(ev("HazbotButtonClicked", { data: { matchedCategory: 3 } }), "s").kind).toBe("no-op");
  });

  it.each<[string, Record<string, unknown>]>([
    ["GuidancePanelOpened", { stepId: "s1", targetId: "terrain-wind", panel: "wind" }],
    ["HazbotCoachMarkReplaced", {
      ruleSetId: "23", categoryId: 3, phase: "tour", lastStepIndex: 1, skippedSteps: 0, feedbackLevel: 1, stepId: "s1",
    }],
  ])("maps %s to no-op, so guidance's events never become readings", (name, data) => {
    expect(translate(ev(name, { data }), "s")).toEqual({ kind: "no-op" });
  });

  it("maps AssistedChange to no-op, so the summary of a tutor's change never becomes a reading", () => {
    expect(translate(ev("AssistedChange", { data: {
      changeId: "c1", action: "wind-speed", parameters: { value: 20 }, source: "tutor", status: "applied",
      changes: [{ field: "windSpeed", from: 0, to: 20 }], windFrom: "0 MPH",
    } }), "s").kind).toBe("no-op");
  });

  it.each(["HazbotChatTurnRequested", "HazbotChatReplyShown", "HazbotChatFallback"])(
    "maps %s to no-op, so Hazbot's chat events never become readings", (name) => {
      expect(translate(ev(name, { data: { ruleSetId: "23", categoryId: 3, feedbackLevel: 1 } }), "s").kind)
        .toBe("no-op");
    });

  describe("Helitack run-window modifiers", () => {
    const openRunStart = (): WildfireReading => ({
      triggeredBy: "SimulationStarted", sessionId: "s", at: 50, temporalHistory: [],
    });

    it("Helitack returns a modifier; apply on an open run-start reading sets helitack and returns true", () => {
      const result = translate(ev("Helitack"), "s");
      expect(result.kind).toBe("modifier");
      if (result.kind !== "modifier") throw new Error("expected modifier");
      const reading = openRunStart();
      expect(result.apply(reading)).toBe(true);
      expect(reading.helitack).toBe(true);
    });

    it("Helitack apply on a terminating reading returns false and does not set helitack", () => {
      const result = translate(ev("Helitack"), "s");
      if (result.kind !== "modifier") throw new Error("expected modifier");
      const reading: WildfireReading = {
        triggeredBy: "SimulationEnded", sessionId: "s", at: 50, temporalHistory: [],
      };
      expect(result.apply(reading)).toBe(false);
      expect(reading.helitack).toBeUndefined();
    });

    it("Helitack apply on undefined (no readings) returns false", () => {
      const result = translate(ev("Helitack"), "s");
      if (result.kind !== "modifier") throw new Error("expected modifier");
      expect(result.apply(undefined)).toBe(false);
    });

    it("Helitack apply on a run-start reading already flagged runWindowClosed returns false", () => {
      const result = translate(ev("Helitack"), "s");
      if (result.kind !== "modifier") throw new Error("expected modifier");
      const reading: WildfireReading = { ...openRunStart(), runWindowClosed: true };
      expect(result.apply(reading)).toBe(false);
      expect(reading.helitack).toBeUndefined();
    });

    it.each(["SimulationRestarted", "SimulationReloaded", "TopBarReloadButtonClicked"])(
      "%s returns a modifier that closes the window on an open run-start reading",
      (name) => {
        const result = translate(ev(name), "s");
        expect(result.kind).toBe("modifier");
        if (result.kind !== "modifier") throw new Error("expected modifier");
        const reading = openRunStart();
        expect(result.apply(reading)).toBe(true);
        expect(reading.runWindowClosed).toBe(true);
      },
    );

    it.each(["SimulationRestarted", "SimulationReloaded", "TopBarReloadButtonClicked"])(
      "%s no-ops (apply false) on a terminating / closed / undefined reading",
      (name) => {
        const result = translate(ev(name), "s");
        if (result.kind !== "modifier") throw new Error("expected modifier");
        const terminating: WildfireReading = {
          triggeredBy: "SimulationEnded", sessionId: "s", at: 50, temporalHistory: [],
        };
        const closed: WildfireReading = { ...openRunStart(), runWindowClosed: true };
        expect(result.apply(terminating)).toBe(false);
        expect(result.apply(closed)).toBe(false);
        expect(result.apply(undefined)).toBe(false);
      },
    );
  });
});
