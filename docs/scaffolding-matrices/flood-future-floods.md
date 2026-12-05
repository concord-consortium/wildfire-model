# Flood Scaffolding Matrix — "Future Floods" (trial draft: forecasting and mitigation)

**Jump to:** [How the AI should use this matrix](#how-the-ai-should-use-this-matrix) · [Inquiry-practice strand](#inquiry-practice-strand) · [Design strand](#design-strand) · [Crosscutting strand](#crosscutting-strand) · [Flood-science strand](#flood-science-strand) · [Student alternative ideas](#companion-student-alternative-ideas) · [Design notes](#design-notes-and-open-questions)

**Scope:** "Flood Risks & Impacts" module (sequence 678), activity 5 *Future Floods* (activity 12811). It is the module's forecasting and mitigation activity. Guiding question: *How will flood risks and impacts change over the next 100 years?*
**Models:**
- *Extreme Rainfall*: Flood Explorer, preset `present` (Silver City), street map, levees off, Extreme rain available.
- *Future problems*: preset `future` ("Silver Metropolis": more roads and buildings, so less ground that water can soak into), permeability map, levees off. The comparison with present-day Silver City is a *provided snapshot image*, not a second model.
- *Future floods*: preset `future`, street map, **up to 10 levees**.

**How the model treats the new factors:**
- **Permeability:** low permeability means surface water drains away more slowly, so floods spread wider and last longer.
- **Levees:** each one raises a river-bank segment by 4 m. Water held back in one place goes somewhere else, often downstream or to the other bank.

**Student work in this activity:**
- *Back to the future of floods*: graphs of global temperature anomalies and of water vapor vs. temperature. **BF1** multiple choice: recent temperatures vs. the 30-year average (higher ✓) · **BF2** open response: how might more water vapor affect the likelihood of rainstorms?
- *Extreme Rainfall* (model): run heavy + long + high starting level, then extreme + very long + high.
  - **EX1** fill-in: peak acres flooded in each run (about 1800 and 3250) · **EX2** multiple choice: days flooded in each (4 vs. more than 11 ✓) · **EX3** select all: which places, if flooded, would affect the most people? (all except Bend Fields) · **EX4** open response: explain · **EX5** open response: how might the flood affect people at Brookside University?
- *Urbanization*: **UR1** snapshot of the Silver Metropolis map, circling what changed most · **UR2** open response: describe the changes (exemplar: more development, lower permeability).
- *Future problems* (model): compare a Silver Metropolis run with the provided Silver City snapshot under the same storm (heavy, long, high).
  - **FP1** multiple choice: which map had the larger flooded area? (Metropolis ✓) · **FP2** multiple choice: which flooded longer? (Metropolis ✓) · **FP3** multiple choice: who is at greater risk? (future Metropolis ✓) · **FP4** open response: explain, considering both the likelihood of flooding and the people and property exposed.
- *Future floods* (model, levees): extreme + long + medium; place 10 levees "to minimize impacts for as many people as possible".
  - **FF1** snapshot of their levee placement · **FF2** open response: were the levees effective? (use the snapshot and all three gauges) · **FF3** open response: unintended consequences of your levees · **FF4** open response: how do extreme rain and urbanization make protecting people harder?
- *Putting it all together*: Cedar Rapids FEMA flood-hazard map. **PT1** multiple choice: how will the map change in 100 years? (both the 100- and 500-year floodplains expand ✓) · **PT2** multiple choice: future floods in Cedar Rapids? (more frequent and more extensive ✓) · **PT3** open response: as a city official, what would you change to reduce flood impacts?
- *Rainfall events*: US flood-trend map. **RE1** multiple choice: largest decrease? (Southwest ✓) · **RE2** open response: explain the decrease using Flood Diamond factors · **RE3** open response: how does climate change affect US flood risk?

## How the AI should use this matrix

This activity asks students to forecast and to design, not only to explain. Two cautions follow from that.
- **Forecasts:** a forecast is a claim about conditions nobody has observed. Push students to say what their forecast rests on (which runs, which trend) and how confident they are, not to reach a "right" prediction.
- **The levee task:** it is set up so that no placement fully works. The teacher notes expect students to find that the city still floods. Treat a student's disappointment as evidence, not a failure. Do not hint at a "best" placement. Ask what their runs show about where the water went.

The matrix has four strands: inquiry practices, design (also NGSS practices), crosscutting concepts and flood science. Practice, design and crosscutting skills use the generic names from `skills-library.md`. Skills shown in activity 2 (*Here Comes the Flood*) count here, and some prerequisites point back to them. Each Skill cell gives the generic meaning first, then what the skill means in this activity.

## Matrix

### Inquiry-practice strand

| Skill | Flood Model Affordance | Prerequisites | Flood Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`model.read`**<br>Know what each representation stands for and which one answers the question. *In this activity:* the permeability layer and its key; the street map and the places and points-of-interest layers (who is where); levees on the river banks; days flooded read from the graph's time axis. | Map layers (street, topographic, permeability); places and points-of-interest layers; Graph tab; gauges; levee tool. | none / foundational | `MapLayerChanged` to `permeability` on *Urbanization* or *Future problems*; `PlacesLayerShow` or `POILayerShown` on *Extreme Rainfall* or *Future floods*. | UR2 names lower permeability or more development. EX2 is read from the graph. **Not yet:** describes Metropolis only as "bigger"; can't find the hospital or school on the map. |
| **`setup.fair_comparison`**<br>Make two conditions that differ only in the factor being tested. *In this activity:* the Metropolis run must match the storm in the Silver City snapshot (heavy, long, high) so that only the map differs. On *Extreme Rainfall*, the page changes amount *and* duration together, which compares two whole scenarios rather than one factor. | Storm settings; the snapshot's stated conditions; on *Future floods*, Restart with the same storm and different levees. | `model.read` | *Future problems*: `SimulationStarted` with heavy, long and high starting level. *Future floods*: a run with no levees (`levees: []`) and a run with levees under the same storm — the control for judging the design. | Says why the storm has to match the snapshot. Notices that the *Extreme Rainfall* comparison changed two things. **Not yet:** compares Metropolis with a different storm; judges the levees with no run without levees. |
| **`evidence.compare_outcomes`**<br>Compare conditions with a measure that fits the question. *In this activity:* there are two measures, how far a flood spreads (peak acres) and how long it lasts (days), and the questions ask about both. For levees, the measure is harm to *people*, not total acres. | Graph (peak and duration); gauges; street map with places. | `setup.fair_comparison` | `floodAreaAcres` and the gauge readings across runs. Neither peak area nor days flooded is in the log (design note 3). | EX1, EX2, FP1 and FP2 match their own runs. FF2 judges the levees by who was protected. **Not yet:** uses total acres alone to judge the levees. |
| **`model.predict`** *(new)*<br>Use a model to predict a condition nobody has observed, and say how far to trust the prediction. *In this activity:* Silver Metropolis is a scenario of the future, not data. The "Extreme" setting stands in for climate-driven downpours. | The `future` preset; the Extreme rain setting. | `model.read`, `ccc.model_limits` | Runs on the future preset. | FP4, PT1 and PT2 are framed as "if this happens, then…". **Not yet:** treats the Metropolis run as a record of what will happen. |
| **`argue.claim_from_evidence`**<br>Make a claim that matches their own evidence, not what they expected. *In this activity:* FP3 and FF2 rest on their own runs. | Their runs, gauges and snapshot. | `evidence.compare_outcomes` | FF2 is consistent with their levee run's gauge readings and `leveeWaterLevels`. | FF2 says how effective the levees were, consistent with their own runs, including "not very". **Not yet:** says the levees worked when their own gauges flooded. |
| **`argue.explain_mechanism`**<br>Explain *why*, with a causal chain. *In this activity:* warmer air holds more water vapor → heavier downpours; more pavement → water can't soak in → floods spread wider and last longer; a levee holds water back in one place → it moves to another. | BF2, UR2, FP4, FF3, FF4, RE3. | `argue.claim_from_evidence`; *in this activity also* `climate.more_vapor_more_rain`, `flood.permeability` | Indirect. | FF4 links both the climate cause and the development cause to the outcome. **Not yet:** "climate change makes floods worse" with no link in between. |
| **`argue.uncertainty`** *(new)*<br>State how confident a claim or forecast is and why: what evidence supports it, and what could change it. *In this activity:* the teacher notes frame flood risk as "inherently uncertain". | FP4, PT1–PT3, RE3; chat. | `argue.claim_from_evidence` | n/a | Gives a reason for their confidence ("all the runs agreed", "but new technology could change it"). **Not yet:** total certainty because "the model proves it"; or "nobody can know the future", with nothing more. |

### Design strand

| Skill | Flood Model Affordance | Prerequisites | Flood Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`design.criteria_constraints`** *(new)*<br>Name what a solution must achieve (criteria) and what limits it (constraints) before building it. *In this activity:* the criterion is to protect the most people. The constraint is 10 levees, because levees are expensive. | Levee tool with a counter; street map and places layer. | `hazard.risk` | Before placing levees: `PlacesLayerShow` or `POILayerShown`, or `MapLayerChanged` to street. | Says which places they want to protect and why (the hospital, the school, the most people). **Not yet:** places levees with no stated goal, or simply where the river is widest. |
| **`design.build_test_iterate`** *(new)*<br>Build a solution, test it against the criteria, and improve it. *In this activity:* place levees, run, check the gauges and places, move levees, run again. | Levee tool (add and remove); Restart keeps the storm; gauges. | `design.criteria_constraints`, `setup.fair_comparison` | Several `SimulationStarted` events with different `levees` arrays under the same storm. `LeveeRemoved` followed by `LeveeAdded` between runs shows deliberate revision. | Describes what they changed and why after a run. **Not yet:** a single placement, run once and reported. |
| **`design.tradeoffs`** *(new)*<br>Every solution has costs and side effects. Protecting one place can put another at more risk. *In this activity:* levees push water downstream or to the other bank. With extreme rain on impermeable ground, no placement keeps the city dry. | Gauges on both banks; `leveeWaterLevels`; the map during a levee run. | `design.build_test_iterate`, `flood.levees` | In `outcome.leveeWaterLevels`, water depth rises beside the levees. Gauge readings downstream or on the other bank rise compared with the no-levee run. | FF3 names a specific unintended consequence ("more water downriver"). PT3 suggests more than levees (zoning, wetlands, monitoring). **Not yet:** "no unintended consequences"; more levees as the only answer. |

### Crosscutting strand

| Skill | Flood Model Affordance | Prerequisites | Flood Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`ccc.multiple_causes`**<br>An effect can have more than one cause. *In this activity:* future flood risk rises from climate (rain) *and* development (permeability) *and* more people living in harm's way. | *Extreme Rainfall* vs. *Future problems*. | `evidence.compare_outcomes` | n/a | FF4 and RE3 name more than one driver. **Not yet:** blames climate alone or development alone. |
| **`ccc.interacting_causes`**<br>Causes can amplify each other. *In this activity:* extreme rain on impermeable ground is worse than either alone, and it overwhelms levees that might work in an ordinary storm. | Extreme rain on the future map. | `evidence.separate_causes` (shown in activity 2) | n/a (the activity never isolates each factor in a run). | FF4 says the two "together" make protection harder. **Not yet:** adds the effects up as if they were independent. |
| **`ccc.stability_change`** *(new)*<br>Systems change over time, so what was true in the past (how often a flood of a given size happened) may not hold in the future. *In this activity:* floodplain maps based on past floods expand as climate and land use change. | Temperature-anomaly graph; flood-trend map; Cedar Rapids hazard map. | `hazard.recurrence` | n/a | PT1 = both floodplains expand. PT2 = more frequent and more extensive. Says a "100-year" floodplain is drawn from the past. **Not yet:** treats hazard maps as permanent. |
| **`ccc.patterns`**<br>A pattern in data suggests a link, but it may not hold everywhere. *In this activity:* warming over decades; the flood-trend map shows decreases in places too (Southwest, parts of the Southeast). | BF graphs; RE map. | none | n/a | BF1 correct. RE1 and RE2 explain a *decrease* using Flood Diamond factors. **Not yet:** "floods are getting worse everywhere". |
| **`ccc.across_scales`**<br>The same mechanism works at different scales. *In this activity:* Silver Metropolis → Cedar Rapids → the US. | Model; FEMA map; national maps. | `argue.claim_from_evidence` | n/a | PT1 and PT2 reason from what the model showed to Cedar Rapids. |
| **`ccc.model_limits`**<br>A model includes some causes and leaves others out. *In this activity:* levees in the model are a fixed 4 m and never fail. There are no storm drains, wetlands, dams or snowmelt. The future map is one scenario. | Settings; levee tool. | `model.read` | n/a | Asks whether the model has drains, dams or levee failure. PT3 proposes measures the model can't test and says so. **Not yet:** concludes that wetlands wouldn't help because they aren't in the model. |

### Flood-science strand

Carries over from activity 2: `flood.floodplain`, `flood.total_rain`, `flood.water_table`, `flood.saturation`, `hazard.risk`, `hazard.recurrence`. New here:

| Skill | Flood Model Affordance | Prerequisites | Flood Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`climate.more_vapor_more_rain`**<br>Warmer air holds more water vapor (about 4% more per °F), so heavy downpours become heavier and more frequent. | BF graphs; *Extreme Rainfall* background. | none | n/a | BF2 links more vapor to more or heavier rain. **Not yet:** "warmer means drier, so fewer floods". |
| **`flood.permeability`**<br>Permeable ground lets water soak in. Pavement and buildings don't, so more water stays on the surface. | Permeability layer; the present vs. future presets. | `flood.saturation` | `MapLayerChanged` to `permeability`. | UR2 and FP4 cite lower permeability. **Not yet:** says urbanization only means more people, not more flooding. |
| **`flood.levees`**<br>Levees raise the bank so the river stays in its channel there, but the water still has to go somewhere. | Levee tool; gauges. | `flood.floodplain` | `LeveeAdded`; levees in `SimulationStarted`. | FF2 and FF3 describe water redirected around or beyond the levees. |
| **`hazard.mitigation`** *(new; a geohazard idea shared across hazards)*<br>Mitigation reduces risk but rarely removes it. It can move risk elsewhere. Strong plans combine structures (levees) with land use, monitoring and planning. | Levee task; Cedar Rapids. | `hazard.risk`, `design.tradeoffs` | n/a | PT3 combines approaches (zoning, keeping development out of floodplains, wetlands, monitoring, levees). **Not yet:** one fix solves it. |

## Companion: student alternative ideas

| Alternative idea | How to detect | Undermines | Probing question |
|---|---|---|---|
| **Levees solve flooding.** | FF2 says "yes, effective" while the gauges flooded; PT3 = more levees. | `design.tradeoffs`, `hazard.mitigation` | "Run the same storm with no levees. Compare the gauges. What actually changed?" |
| **Levees have no downside.** | FF3 = "none". | `design.tradeoffs`, `flood.levees` | "Where did the water go instead? Check the gauge downstream and the one on the other bank." |
| **Protect where the water is deepest.** | Levees placed by flood depth, not by who lives there; EX3 includes Bend Fields. | `hazard.risk`, `design.criteria_constraints` | "Turn on Places. Who is near the spots you protected?" |
| **Urbanization only adds people; it doesn't change floods.** | FP4 mentions population only. | `flood.permeability` | "Switch to the permeability map. What changed between the city and the metropolis, besides the people?" |
| **Warmer climate means drier, so fewer floods.** | BF2 or RE3 says less rain. | `climate.more_vapor_more_rain` | "Look at the right-hand graph. What happens to the water in the air as it warms?" |
| **Floods are getting worse everywhere.** | RE answers ignore the decreases. | `ccc.patterns` | "Find the Southwest on the trend map. What do the triangles say there?" |
| **Hazard maps are permanent.** | PT1 = no significant changes. | `ccc.stability_change`, `hazard.recurrence` | "The map was drawn from past floods. What did your Metropolis runs suggest about future ones?" |
| **The model proves the future**, or **nobody can know the future**. | Certainty with no reasons, or refusal to forecast. | `argue.uncertainty`, `model.predict` | "What is your forecast based on? What could make it wrong?" |

## Design notes and open questions

1. **Authored rain strengths:** on *Future problems* and *Future floods*, the model URL sets `rainStrength=[0.0025,0.005,0.0125,0.01]`. That makes "extreme" rain (0.01) **weaker than "heavy"** (0.0125). The model's default and the *Extreme Rainfall* page have extreme > heavy (0.02 vs. 0.0075). From reading the code, the `&?rainStrength` parameter is applied. If that's right, a student who compares heavy and extreme on the levee page will get data that contradicts the lesson. It needs checking in the browser and probably fixing.
2. **No per-place outcome:** the log can't show which places flooded. The levee task is judged by "protect the most people", but the outcome has only total acres, three gauges and water depth at each levee segment. To let CogOS evaluate a design, add per-place flood status (maximum depth or flooded yes/no for each point of interest) to the outcome.
3. **No peak or duration in the log:** the log records neither the peak flooded area nor how long the area stayed flooded, yet EX1, EX2, FP1 and FP2 ask for both. Log `peakFloodAreaAcres` and `daysFlooded`, or a time series, in the outcome.
4. **The Silver City comparison is an image:** CogOS sees only the student's Metropolis run. The comparison counts as fair if their settings match those stated for the snapshot.
5. **Snapshot state:** the FF1 and UR1 snapshots need the model's state at capture (levee positions, map layer, settings), as in the other matrices.
6. **Certainty question:** the *Future problems* teacher notes discuss students' certainty ratings, but no certainty question appears in the activity's question list. It may be built into another question type. If it exists, it is the best evidence for `argue.uncertainty`.
