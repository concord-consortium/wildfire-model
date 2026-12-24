import { SimulationModel } from "./simulation";
import { ChartStore } from "./chart-store";
import { FireState } from "./cell";

describe("SimulationModel", () => {
  it("should let user add fire line after model reset", async () => {
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [ [50000, 50000] ],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    expect(sim.canAddFireLineMarker).toEqual(true);
    sim.buildFireLine({x: 0, y: 50000}, {x: 50000, y: 50000});
    expect(sim.canAddFireLineMarker).toEqual(false);
    sim.restart();
    expect(sim.canAddFireLineMarker).toEqual(true);
  });

  it("should report constant totalCellCountByZone values after model reload", async () => {
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [ [50000, 50000] ],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    expect(sim.totalCellCountByZone[0]).toEqual(25);
    sim.reload();
    await sim.dataReadyPromise;
    expect(sim.totalCellCountByZone[0]).toEqual(25);
  });

  describe("getOutcomeData", () => {
    const createSimAndChartStore = () => {
      const sim = new SimulationModel({
        modelWidth: 100000,
        modelHeight: 100000,
        gridWidth: 5,
        sparks: [[50000, 50000]],
        zoneIndex: [[0]],
        elevation: [[0]],
        unburntIslands: [[1]],
        unburntIslandProbability: 1,
        riverData: null,
      });
      const chartStore = new ChartStore();
      return { sim, chartStore };
    };

    it("returns correct structure with no simulation data", async () => {
      const { sim, chartStore } = createSimAndChartStore();
      await sim.dataReadyPromise;
      const outcome = sim.getOutcomeData(chartStore);
      expect(outcome.durationMinutes).toBe(0);
      expect(outcome.durationHours).toBe(0);
      expect(outcome.zones).toHaveLength(sim.zones.length);
      outcome.zones.forEach(z => {
        expect(z.burnPercentage).toBe(0);
        expect(z.burnedAcres).toBe(0);
        expect(z.burnRates).toEqual([]);
        expect(z.maxBurnRate).toBe(0);
        expect(z.timeOfMaxBurnRate).toBe(0);
      });
      expect(outcome.towns).toEqual([]);
    });

    it("returns correct structure when cells are not loaded", () => {
      const { sim, chartStore } = createSimAndChartStore();
      // Don't await dataReadyPromise — cells not loaded
      const outcome = sim.getOutcomeData(chartStore);
      expect(outcome.durationMinutes).toBe(0);
      expect(outcome.zones).toBeDefined();
      expect(outcome.towns).toEqual([]);
    });

    it("burnRates array is empty when fewer than 2 data points", async () => {
      const { sim, chartStore } = createSimAndChartStore();
      await sim.dataReadyPromise;

      chartStore.rawBurnData[0] = [{ time: 1, acres: 10 }];

      const outcome = sim.getOutcomeData(chartStore);
      expect(outcome.zones[0].burnRates).toEqual([]);
    });

    it("computes piecewise burn rates from raw burn data using simulated time", async () => {
      const { sim, chartStore } = createSimAndChartStore();
      await sim.dataReadyPromise;

      chartStore.rawBurnData[0] = [
        { time: 1, acres: 10.5 },
        { time: 2, acres: 30.7 },
        { time: 3, acres: 35.2 }
      ];

      const outcome = sim.getOutcomeData(chartStore);
      const zone = outcome.zones[0];
      expect(zone.burnRates).toHaveLength(2);
      // burnRate1 = (30.7-10.5)/(2-1) = 20.2, rounded to 4 decimal places
      expect(zone.burnRates[0]).toBe(20.2);
      // burnRate2 = (35.2-30.7)/(3-2) = 4.5
      expect(zone.burnRates[1]).toBe(4.5);
      expect(zone.maxBurnRate).toBe(20.2);
      expect(zone.timeOfMaxBurnRate).toBe(2);
    });

    it("reports town outcomes as not burned when cells not loaded", () => {
      const sim = new SimulationModel({
        modelWidth: 100000,
        modelHeight: 100000,
        gridWidth: 5,
        sparks: [[50000, 50000]],
        zoneIndex: [[0]],
        elevation: [[0]],
        unburntIslands: [[1]],
        unburntIslandProbability: 1,
        riverData: null,
        towns: [{ name: "TestTown", x: 0.5, y: 0.5 }],
      });
      const chartStore = new ChartStore();
      // Don't await — cells not loaded
      const outcome = sim.getOutcomeData(chartStore);
      expect(outcome.towns).toHaveLength(1);
      expect(outcome.towns[0]).toEqual({ name: "TestTown", burned: false });
    });

    it("returns valid burnPercentage when totalCellCountByZone is zero", async () => {
      const { sim, chartStore } = createSimAndChartStore();
      await sim.dataReadyPromise;
      // Force totalCellCountByZone to be empty
      sim.totalCellCountByZone = {};
      const outcome = sim.getOutcomeData(chartStore);
      outcome.zones.forEach(z => {
        expect(z.burnPercentage).toBe(0);
        expect(isNaN(z.burnPercentage)).toBe(false);
      });
    });
  });

  it("resets simulationEndedLogged flag in start()", async () => {
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [[50000, 50000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    sim.simulationEndedLogged = true;
    sim.start();
    expect(sim.simulationEndedLogged).toBe(false);
  });

  it("changes the wind if changeWindOnDay config is defined and then restore wind properties after reset", async () => {
    const windScaleFactor = 0.2;
    const newWindDirection = 20;
    const newWindSpeed = 20; // mph
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [ [50000, 50000] ],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[0]],
      riverData: null,
      changeWindOnDay: 0.5,
      newWindDirection,
      newWindSpeed,
      windScaleFactor
    });
    await sim.dataReadyPromise;
    expect(sim.windDidChange).toBe(false);

    const userWindDirection = 10;
    const userWindSpeed = 10;
    sim.setWindDirection(userWindDirection);
    sim.setWindSpeed(userWindSpeed); // model units

    sim.start();
    expect(sim.wind.direction).toBe(userWindDirection);
    expect(sim.wind.speed).toBe(userWindSpeed);
    expect(sim.engine?.wind.direction).toBe(userWindDirection);
    expect(sim.engine?.wind.speed).toBe(userWindSpeed); // model units

    sim.tick(1440 / 2); // half of a day in minutes

    expect(sim.timeInDays).toBe(0.5);
    expect(sim.windDidChange).toBe(true);
    expect(sim.wind.direction).toBe(newWindDirection);
    expect(sim.wind.speed).toBe(newWindSpeed * windScaleFactor); // model units

    sim.restart();
    sim.start();

    expect(sim.wind.direction).toBe(userWindDirection);
    expect(sim.wind.speed).toBe(userWindSpeed);
    expect(sim.engine?.wind.direction).toBe(userWindDirection);
    expect(sim.engine?.wind.speed).toBe(userWindSpeed); // model units

    const newUserWindDirection = 15;
    const bewUserWindSpeed = 15;
    sim.setWindDirection(newUserWindDirection);
    sim.setWindSpeed(bewUserWindSpeed); // model units

    sim.restart();
    sim.start();

    expect(sim.wind.direction).toBe(newUserWindDirection);
    expect(sim.wind.speed).toBe(bewUserWindSpeed);
    expect(sim.engine?.wind.direction).toBe(newUserWindDirection);
    expect(sim.engine?.wind.speed).toBe(bewUserWindSpeed); // model units
  });

  describe("lastRunSetup", () => {
    const createSim = async () => {
      const sim = new SimulationModel({
        modelWidth: 100000, modelHeight: 100000, gridWidth: 5, sparks: [[50000, 50000]], zoneIndex: [[0]],
        elevation: [[0]], unburntIslands: [[1]], unburntIslandProbability: 1, riverData: null,
      });
      await sim.dataReadyPromise;
      return sim;
    };

    it("is recorded when a run starts fresh, not when a paused run resumes", async () => {
      const sim = await createSim();
      expect(sim.lastRunSetup).toBeUndefined();
      sim.setWindSpeed(3);
      sim.start();
      const recorded = sim.lastRunSetup;
      expect(recorded?.windSpeed).toBe(3);
      sim.stop();
      sim.setWindSpeed(5);
      sim.start();
      expect(sim.lastRunSetup).toBe(recorded);
    });

    it("is replaced by the next fresh run's setup after Restart", async () => {
      const sim = await createSim();
      sim.setWindSpeed(3);
      sim.start();
      sim.restart();
      sim.setWindSpeed(5);
      sim.start();
      expect(sim.lastRunSetup?.windSpeed).toBe(5);
    });

    it("survives restart() and reload()", async () => {
      const sim = await createSim();
      sim.start();
      const recorded = sim.lastRunSetup;
      sim.restart();
      expect(sim.lastRunSetup).toBe(recorded);
      sim.reload();
      await sim.dataReadyPromise;
      expect(sim.lastRunSetup).toBe(recorded);
    });
  });

  it("restart() preserves setupChanged", async () => {
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [[50000, 50000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    sim.setSetupChanged(true);
    sim.restart();
    expect(sim.setupChanged).toBe(true);
  });

  it("reload() resets setupChanged to false", async () => {
    const sim = new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [[50000, 50000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    sim.setSetupChanged(true);
    sim.reload();
    await sim.dataReadyPromise;
    expect(sim.setupChanged).toBe(false);
  });

  describe("simulationEnded", () => {
    const createSim = () => new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [[50000, 50000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });

    it("is false pre-start (simulationStarted=false)", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      expect(sim.simulationEnded).toBe(false);
    });

    it("is false while Running", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      try {
        expect(sim.simulationStarted).toBe(true);
        expect(sim.simulationRunning).toBe(true);
        expect(sim.simulationEnded).toBe(false);
      } finally {
        // start() schedules a real rAF loop (simulation.ts:235). Tests #3-5
        // below call tick() which flips simulationRunning=false and lets
        // the loop self-terminate; this test asserts mid-Running and would
        // otherwise leave the rAF loop scheduling itself across tests.
        // Stop the sim to flip simulationRunning=false so the next rAF
        // callback no-ops. Any new test added here that calls start()
        // without an organic stop/tick path should do the same.
        sim.stop();
      }
    });

    it("is false in user-Pause sub-state (Pause pressed, engine not finished)", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      sim.stop();
      // engine kept around, fireDidStop is still false
      expect(sim.simulationStarted).toBe(true);
      expect(sim.simulationRunning).toBe(false);
      expect(sim.engine?.fireDidStop).toBe(false);
      expect(sim.simulationEnded).toBe(false);
    });

    it("is true when fire finishes naturally (fireDidStop flips inside tick)", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      // Drive the supported tick() path that flips both simulationRunning=false
      // and engine.fireDidStop=true. The real FireEngine.updateFire() unconditionally
      // resets fireDidStop=true at line 162 then flips it back to false for any
      // burning cell (line 167) — so a manually-set fireDidStop is overwritten
      // before tick()'s post-updateFire check reads it. Stub updateFire to a no-op
      // that preserves the manual flip; tick() then sees fireDidStop===true and
      // flips simulationRunning=false (simulation.ts:315-316), producing the
      // simulationEnded=true edge.
      (sim.engine as any).updateFire = function () { this.fireDidStop = true; };
      sim.tick(1);
      expect(sim.simulationEnded).toBe(true);
    });

    it("is false after Restart (engine nulled, simulationStarted=false)", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      // Same updateFire stub as above — preserves the manual fireDidStop flip
      // through tick(), since the real updateFire would otherwise overwrite it.
      (sim.engine as any).updateFire = function () { this.fireDidStop = true; };
      sim.tick(1);
      expect(sim.simulationEnded).toBe(true);
      sim.restart();
      expect(sim.engine).toBeNull();
      expect(sim.simulationStarted).toBe(false);
      expect(sim.simulationEnded).toBe(false);
    });

    it("reactivity contract: observers re-fire when simulationEnded flips on natural fire completion", async () => {
      const { reaction } = await import("mobx");
      const sim = createSim();
      await sim.dataReadyPromise;
      // Do NOT insert awaits between sim.start() and the updateFire stub below.
      // start() schedules a real rAF callback; in jsdom rAF is async, so the
      // callback can't fire before this synchronous block completes — but an
      // await would yield to the rAF callback and could call the real
      // updateFire. Escape hatch: replace start() with a manual engine +
      // observable setup that doesn't schedule rAF if an await is unavoidable.
      sim.start();

      const seen: boolean[] = [];
      const dispose = reaction(
        () => sim.simulationEnded,
        (value) => { seen.push(value); }
      );

      // Drive the supported tick() path: stub updateFire so the manual
      // fireDidStop flip survives (real updateFire resets fireDidStop at
      // fire-engine.ts:162 and recomputes it from cell state), then call
      // tick() to flip simulationRunning=false. The reaction must observe
      // the resulting simulationEnded=true.
      (sim.engine as any).updateFire = function () { this.fireDidStop = true; };
      sim.tick(1);

      expect(seen).toContain(true);
      dispose();
    });
  });

  // The predicate the Hazbot button reads (WM-31): a run is in progress from Start until
  // the fire is out, so both pause routes sit on the in-progress side.
  describe("runInProgress", () => {
    const createSim = () => new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [[50000, 50000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });

    it("is false before the first Start", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      expect(sim.runInProgress).toBe(false);
    });

    it("is true while running and stays true across a pause", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      try {
        expect(sim.runInProgress).toBe(true);
      } finally {
        // Also the Fire Line route: handleFireLine pauses through the same stop().
        sim.stop();
      }
      expect(sim.simulationRunning).toBe(false);
      expect(sim.runInProgress).toBe(true);
    });

    it("is false once the fire is out", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      // Stub updateFire so the manual fireDidStop flip survives the tick, the same
      // shape the simulationEnded cases above use.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sim.engine as any).updateFire = function () { this.fireDidStop = true; };
      sim.tick(1);
      expect(sim.runInProgress).toBe(false);
    });

    it("is false after a fire line is built over a cell that is already burning", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      sim.tick(1440);
      const burning = sim.cells.filter(c => c.fireState === FireState.Burning);
      expect(burning.length).toBeGreaterThan(0);
      // buildFireLine erases the ignition time of every cell it covers, including one
      // already alight. The engine treats such a cell as finished; without that, the run
      // holds a cell that burns forever and Hazbot never comes back.
      const { cellSize } = sim.config;
      burning.forEach(c => sim.buildFireLine(
        { x: c.x * cellSize, y: c.y * cellSize }, { x: c.x * cellSize, y: c.y * cellSize }
      ));
      for (let day = 2; day <= 10; day++) {
        sim.tick(1440);
      }
      expect(sim.cells.filter(c => c.isBurningOrWillBurn).length).toEqual(0);
      expect(sim.runInProgress).toBe(false);
    });

    it("is false after a mid-run Restart discards the run", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.start();
      sim.restart();
      expect(sim.runInProgress).toBe(false);
    });
  });

  describe("reloadEnabled", () => {
    const createSim = () => new SimulationModel({
      modelWidth: 100000,
      modelHeight: 100000,
      gridWidth: 5,
      sparks: [],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });

    it("is false when setupChanged=false and no sparks (Default)", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      expect(sim.setupChanged).toBe(false);
      expect(sim.sparks.length).toBe(0);
      expect(sim.reloadEnabled).toBe(false);
    });

    it("is true when setupChanged=true and no sparks", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.setSetupChanged(true);
      expect(sim.sparks.length).toBe(0);
      expect(sim.reloadEnabled).toBe(true);
    });

    it("is true when setupChanged=false and at least one spark", async () => {
      const sim = createSim();
      await sim.dataReadyPromise;
      sim.addSpark(50000, 50000);
      expect(sim.setupChanged).toBe(false);
      expect(sim.sparks.length).toBeGreaterThan(0);
      expect(sim.reloadEnabled).toBe(true);
    });
  });

  // WM-15: the topography-dependent SimulationStarted payload data the Hazbot
  // SparksAtTopAndBottom predicate consumes. A numeric config.elevation array routes
  // through populateGrid (pure arithmetic) rather than the canvas/PNG decode path, so
  // this runs cleanly under jsdom. The array values pass through unscaled, so they
  // ARE the per-cell baseElevation.
  describe("buildStartReadingData (R9)", () => {
    const uniformElevation = [
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
    ];
    const makeSim = (elevation: number[][], fillTerrainEdges = false) =>
      new SimulationModel({
        modelWidth: 100000,
        modelHeight: 100000,
        gridWidth: 5,
        sparks: [],
        zoneIndex: [[0]],
        elevation,
        unburntIslands: [[1]],
        unburntIslandProbability: 1,
        riverData: null,
        fillTerrainEdges,
      });

    it("attaches a per-band tpi array for an interior spark and undefined for an excluded edge spark", async () => {
      const sim = makeSim(uniformElevation, true); // default tpiBands [3, 8, 15]
      await sim.dataReadyPromise;
      sim.addSpark(50000, 50000); // interior
      sim.addSpark(10000, 50000); // grid column 0 → edge, fails closed
      const data = sim.buildStartReadingData();
      expect(Array.isArray(data.sparks[0].tpi)).toBe(true);
      expect(data.sparks[0].tpi).toHaveLength(3); // one entry per band
      expect(data.sparks[1].tpi).toBeUndefined();
    });
  });

  // Localized multi-scale Topographic Position Index. Two tight bands ([1, 2]
  // cells) over a 5x5 / 20000 ft-cell grid give exact, hand-checkable averages.
  describe("tpiForSpark (localized valley/ridge)", () => {
    const uniformElevation = [
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
      [5000, 5000, 5000, 5000, 5000],
    ];
    const makeSim = (fillTerrainEdges = false) =>
      new SimulationModel({
        modelWidth: 100000,
        modelHeight: 100000,
        gridWidth: 5,
        sparks: [],
        zoneIndex: [[0]],
        elevation: uniformElevation,
        unburntIslands: [[1]],
        unburntIslandProbability: 1,
        riverData: null,
        fillTerrainEdges,
        tpiBands: [1, 2],
      });

    it("returns positive TPI at every band for a spark above its surroundings (ridge/peak)", async () => {
      const sim = makeSim();
      await sim.dataReadyPromise;
      sim.cellAt(50000, 50000).baseElevation = 8000; // center peak; neighbors stay 5000
      // band 0 = the four orthogonal neighbors (dist 1), band 1 = the diagonals
      // (√2) plus the dist-2 cells — all at 5000, so TPI = 8000 - 5000 = 3000.
      expect(sim.tpiForSpark(50000, 50000)).toEqual([3000, 3000]);
    });

    it("returns negative TPI at every band for a spark below its surroundings (valley)", async () => {
      const sim = makeSim();
      await sim.dataReadyPromise;
      sim.cellAt(50000, 50000).baseElevation = 2000; // center valley
      expect(sim.tpiForSpark(50000, 50000)).toEqual([-3000, -3000]);
    });

    it("fails closed (undefined) for a spark on an excluded fillTerrainEdges cell", async () => {
      const sim = makeSim(true);
      await sim.dataReadyPromise;
      expect(sim.isTerrainEdge(sim.cellAt(10000, 50000).x, sim.cellAt(10000, 50000).y)).toBe(true);
      expect(sim.tpiForSpark(10000, 50000)).toBeUndefined();
    });

    it("fails closed (undefined) when the grid is empty", async () => {
      const sim = makeSim();
      await sim.dataReadyPromise;
      sim.cells = [];
      expect(sim.tpiForSpark(50000, 50000)).toBeUndefined();
    });
  });

  const createInterventionSim = async () => {
    const sim = new SimulationModel({
      modelWidth: 120000,
      modelHeight: 80000,
      gridWidth: 240,
      sparks: [[60000, 40000]],
      zoneIndex: [[0]],
      elevation: [[0]],
      unburntIslands: [[1]],
      unburntIslandProbability: 1,
      riverData: null,
    });
    await sim.dataReadyPromise;
    return sim;
  };

  describe("a helitack drop at the edge of the map", () => {
    const wetCells = (sim: SimulationModel) => sim.cells.filter(c => c.helitackDropCount > 0);

    it("wets the cells inside the map when dropped on the front edge", async () => {
      const sim = await createInterventionSim();
      expect(() => sim.setHelitackPoint(60000, 0)).not.toThrow();
      const wet = wetCells(sim);
      expect(wet.length).toBeGreaterThan(0);
      expect(wet.every(c => c.y < 10 && Math.abs(c.x - 120) <= 5)).toBe(true);
    });

    it("does not wet the far side of the row above when dropped on the left edge", async () => {
      const sim = await createInterventionSim();
      sim.setHelitackPoint(0, 40000);
      const wet = wetCells(sim);
      expect(wet.length).toBeGreaterThan(0);
      expect(wet.every(c => c.x <= 5)).toBe(true);
    });
  });

  describe("intervention action order", () => {
    it("records a fire line drawn before a helitack as the earlier action", async () => {
      const sim = await createInterventionSim();
      sim.time = 469;
      sim.addFireLineMarker(20000, 40000);
      sim.addFireLineMarker(30000, 40000);
      sim.setHelitackPoint(60000, 40000);

      expect(sim.fireLineActionOrder).toBeLessThan(sim.helitackActionOrder);
      // Both land in the same hour, so the graph cannot order them by time.
      sim.applyFireLineMarkers();
      expect(sim.lastFireLineTimestamp).toEqual(sim.lastHelitackTimestamp);
    });

    it("records a helitack dropped before a fire line as the earlier action", async () => {
      const sim = await createInterventionSim();
      sim.time = 469;
      sim.setHelitackPoint(60000, 40000);
      sim.addFireLineMarker(20000, 40000);
      sim.addFireLineMarker(30000, 40000);

      expect(sim.helitackActionOrder).toBeLessThan(sim.fireLineActionOrder);
    });

    it("resets the ordering on restart", async () => {
      const sim = await createInterventionSim();
      sim.setHelitackPoint(60000, 40000);
      expect(sim.helitackActionOrder).toBeGreaterThan(0);
      sim.restart();
      expect(sim.helitackActionOrder).toEqual(0);
      expect(sim.fireLineActionOrder).toEqual(0);
    });
  });

  describe("recorded interventions", () => {
    it("records a built fire line as one segment once its markers are consumed", async () => {
      const sim = await createInterventionSim();
      sim.addFireLineMarker(20000, 40000);
      sim.addFireLineMarker(30000, 40000);
      sim.applyFireLineMarkers();

      expect(sim.fireLineMarkers).toHaveLength(0);
      expect(sim.fireLineSegments).toEqual([[20000, 40000, 30000, 40000]]);
    });

    it("records each helitack drop with its time", async () => {
      const sim = await createInterventionSim();
      sim.time = 120;
      sim.setHelitackPoint(60000, 40000);
      sim.time = 300;
      sim.setHelitackPoint(70000, 30000);

      expect(sim.helitackDrops).toEqual([
        { x: 60000, y: 40000, time: 120 },
        { x: 70000, y: 30000, time: 300 }
      ]);
    });

    it("clears both lists on restart, even when the old arrays were frozen", async () => {
      const sim = await createInterventionSim();
      sim.buildFireLine({ x: 20000, y: 40000 }, { x: 30000, y: 40000 });
      sim.setHelitackPoint(60000, 40000);
      Object.freeze(sim.fireLineSegments);
      Object.freeze(sim.helitackDrops);

      sim.restart();
      expect(sim.fireLineSegments).toEqual([]);
      expect(sim.helitackDrops).toEqual([]);

      sim.buildFireLine({ x: 20000, y: 40000 }, { x: 30000, y: 40000 });
      sim.setHelitackPoint(60000, 40000);
      expect(sim.fireLineSegments).toHaveLength(1);
      expect(sim.helitackDrops).toHaveLength(1);
    });
  });

  describe("helitack drop", () => {
    it("broadcasts a helitack drop immediately while the model is paused", async () => {
      const sim = await createInterventionSim();
      sim.start();
      sim.stop();
      expect(sim.simulationStarted).toBe(true);
      expect(sim.simulationRunning).toBe(false);
      const flagBefore = sim.cellsStateFlag;
      sim.setHelitackPoint(60000, 40000);

      expect(sim.cellAt(60000, 40000).helitackDropCount).toBeGreaterThan(0);
      expect(sim.cellsStateFlag).toBeGreaterThan(flagBefore);
    });
  });
});
