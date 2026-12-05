# Wildfire Scaffolding Matrix — Task 25 (draft C: contributing factors)

**Scope:** "Earth, Wind, and Wildfire" pages *The lay of the land* (Task 25) and *Slope style*.
**Model:** Wildfire Explorer, preset `mountainTwoZoneFixedTerrain`: two zones, both mountains (terrain fixed), shrub, mild drought, wind 0 mph from the north. Fire line, helitack, severe drought and burn index are off.
**Student work on these pages:**
- *The lay of the land:* instructions say Zone 1 spark at the bottom of a mountain, Zone 2 spark at the top. Hints: open the graph; try different wind speeds.
  - **LL1** snapshot: "After the fire stops, open the Graph. Click Show All Data. Take a snapshot of the model with the graph open."
  - **LL2** multiple choice: "As you watched the simulation, how do wildfires spread?" (faster uphill ✓ / faster downhill / same speed)
  - **LL3** open response: "Based on your observations, which of the 3 elements of the fire triangle does topography change?" (target: heat)
- *Slope style:* matchstick video (no wind; flat plain, gentle slope, steep slope lit at bottom, steep slope lit at top).
  - **SS1** multiple choice: what happens to each match's flame at first? (rises ✓)
  - **SS2** multiple choice: which setup spread fastest? (steep slope lit at the bottom ✓)
  - **SS3** select all: what happens when heat gets close to vegetation? (heats it / moisture evaporates / dries out / dry vegetation burns easily — all ✓)
  - **SS4** open response: "How does the match experiment help explain how wildfires spread in mountains?"

## How the AI should use this matrix

The goal is inquiry, not compliance. Do not walk the student step by step to the "correct" setup so the model produces an interpretable result. Instead, prod them to notice that more than one thing can make a fire spread faster, and to design runs that pull those things apart. The matrix is grouped by the factors that can make a fire spread faster on a mountain. For each factor, the practice and the science that go with it sit together. The point is for students to notice that more than one factor is at work and to design runs that pull them apart; a practice skill is listed once, under the factor where this task first needs it, and applies to the other factors too.

Prerequisites set the usual order for raising a skill. They are not a script. If a student brings up a later idea on their own, follow it, and return to an unshown prerequisite only when their reasoning depends on it. A skill counts as shown when the evidence columns support it, not when the student has been told about it.

## Matrix

### Reading the model (needed for every factor)

What the model shows and where on the terrain things are.

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`sim.read_model`**<br>Read the sim as a model of a real fire: unburned, burning and burned colors; two zones as two side-by-side experiments; each graph line is one zone's burned area, not one fire's. | 3D terrain view with fire colors; zone lines and labels; Graph panel (one line per zone); Speed control; Start / Restart / Clear All. | none / foundational | At least one `SimulationStarted`, followed by a `SimulationStopped` or `SimulationEnded` with reason `ByItself` (watched it burn out, didn't restart immediately). `ChartTabShown` at least once. | Refers to burned, burning or unburned areas or to a specific zone in chat or answers. Asks what a color or graph line means, or answers that question correctly. **Not yet:** treats a graph line as "the fire from spark 1" when fire has crossed the zone boundary; describes the run without reference to either zone. |
| **`terrain.read_topography`**<br>Find peaks, valleys and which way a slope faces on the 3D terrain; "top" and "bottom" are local to one mountain, not the whole zone. | 3D terrain you can rotate and zoom; elevation shown in relief. | `sim.read_model` | `SparkPlaced` elevations: the "bottom" spark lower than the "top" one; resulting `SimulationStarted` sparks have opposite-signed `tpi`. Repeated `SparkPlaced` → Restart → re-place sequences suggest the student is adjusting placement on purpose. | Describes a spark as "in the valley" or "on the peak" and is right according to `tpi`. **Not yet:** claims "top" and "bottom" when the logged `tpi` values are near zero or the same sign (both mid-slope). |

### Factor: slope (where the spark starts)

The task's target factor. Holding everything else equal, does a fire starting at the bottom spread faster than one at the top, and why?

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`setup.fair_comparison`**<br>Make two conditions that differ only in the factor being tested: spark position on the slope, with vegetation and drought the same in both zones. | Spark tool; two-zone mountain preset; Setup panel (vegetation, drought, wind). Terrain is fixed and wind is global, so both zones always share the same wind. | `sim.read_model`, `terrain.read_topography` | `SimulationStarted` with `sparks` = one per zone (`zoneIdx` 0 and 1), one spark with mean `tpi` below −margin (valley or bottom) and the other above +margin (ridge or top), using the same margin as Hazbot rule set 25 (`tpiMarginFraction` × `heightmapMaxElevation`, both logged in `SimulationStarted`), **and** `zones[0]` and `zones[1]` with equal `vegetation` and `droughtLevel`. Changing vegetation or drought in only one zone (`ZoneUpdated`) before a run breaks this. | Says what they are comparing and what they are keeping the same ("both are shrub so only where the spark is changes"). Can say why the other zone settings matter. **Not yet:** two sparks in one zone; both sparks mid-slope; a different vegetation or drought per zone with no stated reason. |
| **`evidence.compare_rates`**<br>Judge "faster" by rate (how steeply each zone's burned area rises, and the burn rate over time), not by final burned area or a glance. | Graph panel; Show All Data / Show Recent Data toggle; Speed control (slow it down to watch); the snapshot of the graph (LL1). | `setup.fair_comparison` | `ChartTabShown` during or after a fair-comparison run; `GraphDataRangeToggled { showAll: true }`. In that run's `outcome.zones[]`, the bottom-spark zone has the higher `maxBurnRate` and/or the earlier `timeOfMaxBurnRate`. Student evidence is only as good as this difference: when the rates barely differ, the run is weak evidence. | At the LL1 snapshot (model state at capture; see design note 2), the graph is open with Show All Data and the rate difference between zones is visible, i.e. it was taken during or after the period when the zones' rates differ, not only after both have burned out. Talks about "steeper", "climbs faster" or "burned more in the first hours" rather than only "burned more". **Not yet:** calls the zone with the larger final area "faster" when the rate difference is the other way or negligible; can't point to where on the graph the difference shows. |
| **`evidence.replicate`**<br>Check that the pattern holds: re-place the sparks on other mountains or at other heights and run again. | Restart (keeps the setup) and Clear All (full reset); spark tool; the mountain terrain's many peaks and valleys. | `evidence.compare_rates` | Two or more fair-comparison `SimulationStarted` events with different spark `x, y`, and the bottom zone faster in each run's outcome (or the student notices when it isn't). | Mentions trying "another mountain" or "a different spot" to check. Expresses or resolves uncertainty about whether one run is enough. **Not yet:** a single run treated as conclusive, especially when that run's rate difference was small. *(Strengthens a claim; does not gate other skills.)* |
| **`fire.heat_rises`**<br>Flames and hot air rise. | Matchstick video on *Slope style* (no wind in the room). | `fire.triangle` | n/a | SS1 = "the flame rises." Uses "heat rises" or "flames go up" in chat or SS4. **Not yet:** says fire spreads downhill because things fall or roll (see "Gravity" in the companion list). |
| **`fire.preheat_dries_fuel`**<br>Heat that reaches fuel before the flames do evaporates its moisture, so the fuel ignites with less energy. On a slope, the fuel above the fire gets the most of this. Topography acts on the heat side of the triangle. | Matchstick video (steep slope lit at the bottom vs. the top); links to drought (fuel moisture) from earlier pages. | `fire.heat_rises` | Partially: the model's faster spread in the bottom-spark zone is what this explains. | SS3 has all four selected. SS2 = steep slope lit at the bottom. LL3 = heat. Uses "dries out", "preheats" or "warms up the plants above" in SS4 or chat. **Not yet:** says heat rises but cannot say what that does to the fuel. |

### Factor: wind

The competing explanation for fast uphill spread, and the one the hint invites students to try.

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`fire.wind_drives_spread`**<br>Wind pushes flames and heat toward unburned fuel and supplies oxygen, so a fire spreads faster in the direction the wind is blowing. | Wind speed and direction in Setup; taught on the earlier *Red Flag Warning* page. | `fire.triangle` | Runs with `wind.speed` above 0 where the burn is lopsided in the wind's direction. | Predicts or describes the burn shifting with the wind. Answers on the earlier *Red Flag Warning* page. |
| **`evidence.separate_wind_from_slope`**<br>Pull apart two causes that can produce the same "fast uphill" picture: run with no wind and with wind, and give each effect to the right cause. | Wind speed and direction in Setup (hint: "try different wind speeds"); Speed control; Restart to rerun the same sparks. | `evidence.compare_rates`, `fire.wind_drives_spread` | Fair-comparison runs at `wind.speed` 0 **and** above 0 with the same or similar spark placement (`WindUpdated` between them). Stronger still: wind directions both up- and down-slope relative to a spark. | Says the uphill effect shows up even with no wind; describes wind making it larger or masking it depending on direction. **Not yet:** explains the uphill effect only with wind; draws conclusions from a high-wind run where the fire sweeps the whole zone (teacher tip: slow the wind down). |

### Factor: fuel (vegetation and drought)

Held equal by the preset, so it should not explain a difference here, but students often reach for it ("more trees at the bottom").

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`fire.triangle`**<br>Fire needs heat, fuel and oxygen; changing any one changes how the fire behaves. | (Taught on the earlier *Fire Triangle* page.) Vegetation and drought settings in the model act on fuel. | none / foundational | n/a | Answers on the earlier *Fire Triangle* page. Names the three elements in chat. Uses the triangle to frame a question ("which part does the slope change?"). |

### Pulling the factors together

A claim and an explanation that credit the right factor and rule out the others with the student's own runs.

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`argue.claim_from_evidence`**<br>Make a claim that matches *their own* runs, not what they expected. | Their own outcomes (graph, snapshot); LL2. | `evidence.compare_rates` | LL2 answer agrees with the direction of the rate difference in their fair-comparison runs. Answered *after* a qualifying run, not before running at all. | LL2 = "faster going uphill" **and** they can point to their run or snapshot. **Not yet:** LL2 answered with no prior run; a claim that contradicts their own data; "it depends" with no reference to any run. |
| **`argue.explain_mechanism`**<br>Explain *why* with the causal chain: heat rises → it dries (preheats) the fuel upslope → dry fuel ignites more easily → faster uphill spread. Ties the match experiment to the mountain. | LL3 and SS4 open responses; chat. The model shows the pattern but not the mechanism, which the student has to bring. | `argue.claim_from_evidence`, `fire.preheat_dries_fuel` | (Only indirectly from the model.) A student who has also shown `evidence.separate_wind_from_slope` can rule out wind as the explanation using their own data. | LL3 names **heat**. SS4 links the match experiment to the mountain using at least two links of the chain (rubric: one link = simple, two = target, two plus an extra link = strong). **Not yet:** descriptive only ("it goes faster up"); an alternative idea as the mechanism (see the companion list). |

## Companion: student alternative ideas

These come from the non-target categories in the NCME analysis of student explanations (tab "HSL: refined categories") and from the Task 25 teacher tips. Each idea counts against the skill named in its row. Use the probe to send the student back to the model to test the idea, not to tell them it is wrong.

| Alternative idea | How to detect | Undermines | Probing question (sends them back to the model) |
|---|---|---|---|
| **Gravity / "balls roll downhill":** fire should go faster downhill. | LL2 = "faster going downhill"; explanation mentions gravity, falling, rolling. | `fire.heat_rises`, `argue.claim_from_evidence` | "What did *your* graph say? Which zone's line climbed faster in the first few hours?" If their data says uphill: "Watch one match in the video — which way does the flame go?" |
| **Oxygen thins at the top** (or more oxygen at the bottom). | Explanation mentions oxygen and elevation or height. | `argue.explain_mechanism` | "If oxygen at the top were the reason, a spark at the top should burn *faster*. Which spark burned faster in your runs?" (The model has no oxygen term, but don't lead with that; let the student's own data contradict the idea first.) |
| **Room to spread:** from the top it can only go down, from the bottom it has many directions. | Explanation is about available directions or space. | `argue.explain_mechanism`, `terrain.read_topography` | "A spark at the bottom of a valley also has mountains on every side. Try one in a narrow valley and one on a wide slope — does the number of directions predict the speed?" |
| **Wind is stronger at the top.** | Explanation credits wind, especially if the student ran with wind on. | `evidence.separate_wind_from_slope` | "What happens to the uphill difference if you set the wind to 0? Try it." |
| **It's warmer at the top or the sun hits it more.** | Explanation mentions sun, temperature, warmer air at the top. | `fire.preheat_dries_fuel` | "The model doesn't include the sun. So where does the extra heat on the uphill side come from in your runs?" |
| **More or less fuel at the top.** | Explanation says there is more fuel (trees, plants) at the bottom or top. | `setup.fair_comparison`, `sim.read_model` | "Check Setup: what vegetation is on the mountain in each zone? If the fuel is the same, what else is different?" (Real mountains can differ in fuel; it's a good real-world point, but it isn't what the model is testing.) |
| **Terrain-type answer:** "mountains are rocky" or "there are layers on a mountain". | Explanation is about the mountain as a whole, not the slope. | `terrain.read_topography` | "Both zones are mountains. What's different between where your two sparks started?" |
| **Descriptive only:** "it spreads faster going up" (true, but no reason). | SS4 or LL3 restates the pattern with no mechanism. | `argue.explain_mechanism` | "You've shown *that* it's faster uphill. Look at the match video again — what is the flame doing to the next match before it catches?" |
| **"Faster" means bigger.** | Answers based on which zone burned more in total, or a snapshot taken after both zones have burned out. | `evidence.compare_rates` | "Both zones ended up burning a lot. Which one got there first? Where on the graph would you look?" |

## Design notes and open questions

1. Hazbot v1 rule set 25 still runs on this page (`hazbotRules=25`) and gives step-by-step setup coaching that conflicts with this matrix's inquiry stance. Likely plan: replace the in-model Hazbot instructions and highlights with ones sent from CogOS. Until that exists, test with Hazbot off (drop `hazbotRules` from the model URL) so the two don't contradict each other.
2. A snapshot is the student's choice of evidence, so CogOS should know what it showed. Send the *state of the model at the moment the snapshot is taken*, not the image: model time; per-zone `burnedAcres` and `burnRates` so far; whether the graph was open and whether Show All Data was on; sparks (with `tpi`), zones and wind. Today the snapshot is taken by Activity Player and the model logs nothing at that moment, so this needs a new model event or state hand-off.
3. In the model, the uphill effect is an empirical slope factor (Rothermel's spread equations) added to wind as a vector. Preheating is not simulated directly. So a wind blowing downhill can genuinely cancel the slope effect, and the mechanism has to come from the student and the matchstick video, not from the model. Is that the framing the team wants the AI to use if a student asks "how does the model know?"
