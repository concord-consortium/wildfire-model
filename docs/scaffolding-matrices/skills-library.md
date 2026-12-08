# Scaffolding Skills Library (draft)

Skills come in three layers. The first two are reused, the third is local:

1. **Generic skills** (practice, design, crosscutting): the same in any sim. A student who separated two causes in wildfire Task 25 has shown `evidence.separate_causes`, and that counts when a flood activity asks for it again with different evidence.
2. **Geohazard skills** (`hazard.*`): ideas about natural hazards that apply to wildfire, flood and any other hazard model.
3. **Domain skills** (`fire.*`, `terrain.*`, `flood.*`, `climate.*`): specific to one phenomenon. They are defined in each task matrix.

Each task matrix *binds* a skill to its task. The skill name and its meaning stay the same, while three things change from task to task:
- the affordance the model offers for it;
- the evidence that shows it in that model's logs and that activity's questions;
- any domain knowledge it needs in that task.

Matrices so far:
- Wildfire Task 25, *The lay of the land* + *Slope style* (`task-25.md`): causal.
- Flood activity 2, *Here Comes the Flood* (`flood-here-comes-the-flood.md`): causal, interacting causes.
- Flood activity 5, *Future Floods* (`flood-future-floods.md`): forecasting and mitigation.
- Wildfire Task 41, *Estimating risk* (`task-41.md`): forecasting.
- Wildfire Task 46, *The Concord Wildfire* (`task-46.md`): mitigation.

The Task 41 and 46 matrices group their rows by where they happen in the task (evidence generation, evidence transformation, argumentation) instead of by NGSS strand. This follows Hee-Sun's comment on the Task 25 tab. The skill names don't change with the grouping.

## Binding a skill to a new task

1. Name the affordance: what in this model lets a student do it?
2. Turn the evidence shape below into this model's log events and this activity's questions.
3. Add the domain prerequisites this task needs. For example, separating slope from wind requires knowing what wind does to a fire.
4. Check whether the model gives the same result every time for the same settings (flood) or varies with placement or chance (wildfire spark positions). This changes what `evidence.replicate` means.
5. Leave out skills the task doesn't give students a way to do. Don't force a row.

## Practice skills (NGSS Science and Engineering Practices)

A prerequisite written as `evidence.compare_outcomes` means either the qualitative or the quantitative version.

| Skill | NGSS | What it means, in any model | Prerequisites | Evidence shape, in any model | Bound in |
|---|---|---|---|---|---|
| **`model.read`** | SEP 2: developing and using models | Know what each representation stands for, and which one answers the question. | none | Uses the representation that answers the question. Says correctly what a color, line or mark means. | Wildfire 25: fire colors, zones, one graph line per zone. Flood 2: flooded area, gauge cross-sections, time slider. Flood 5: permeability layer, places, levees. |
| **`model.predict`** | SEP 2 | Use a model to predict a condition nobody has observed, and say how far to trust the prediction. | `model.read`, `ccc.model_limits` | Runs on a scenario setting. Frames claims as "if…, then…". | Flood 5: the future preset and Extreme rain. |
| **`setup.fair_comparison`** | SEP 3: planning and carrying out investigations | Make two conditions that differ only in the factor being tested. Also applies to testing a design: compare it with a run without it. | `model.read` | A run whose logged setup differs in exactly that factor. The student can say what was held the same. | Wildfire 25: spark at the top vs. the bottom of a slope. Flood 2: one of rain, duration or starting level. Flood 5: Metropolis vs. the Silver City snapshot; levees vs. no levees. |
| **`evidence.compare_outcomes_qualitative`** | SEP 4: analyzing and interpreting data | Compare conditions with a descriptive measure that fits the question: what the outcomes look like. | `setup.fair_comparison` | Points to a visible difference in an image or the model view, taken at a moment when the difference shows. | Wildfire 25: which fire climbed farther in the same time. Wildfire 46: the run with tools against the baseline. |
| **`evidence.compare_outcomes_quantitative`** | SEP 4; SEP 5: using mathematics | Compare conditions with a quantitative measure that fits the question. | `setup.fair_comparison`, often the qualitative version first, plus reading the representation (for example a line's steepness as a rate) | Views the data in the form that shows that measure. Their language uses the measure. The logged outcome supports how they read it. | Wildfire 25: rate, not final area. Flood 2: peak area, not the area at the end. Flood 5: peak area and days flooded; people protected. |
| **`evidence.frequency`** | SEP 4; SEP 5 | When outcomes vary from run to run, summarize them as how often each one happened, out of how many runs. | `evidence.replicate` | Uses counts or "every time / never / some of the time", matching the logged outcomes across their runs. | Wildfire 41: how many runs reached each town. |
| **`evidence.replicate`** | SEP 3 | Check that a result holds across more cases before relying on it. If the model gives the same result every time for the same settings, re-running proves nothing; test the pattern at other settings instead. | `evidence.compare_outcomes` | Two or more qualifying runs with incidental conditions changed, or the same conditions repeated (if results vary by chance), or with another factor at a different level (if they don't). Notices when a run disagrees. | Wildfire 25: other mountains, other heights. Wildfire 41: identical runs, on purpose. Wildfire 46: re-run a plan that worked. Flood 2: the duration effect at medium rain as well as heavy. |
| **`evidence.separate_causes`** | SEP 3 | When more than one factor could produce the same result, vary one while holding the other, and attribute each effect to its cause. | `evidence.compare_outcomes`, `ccc.multiple_causes`, plus domain knowledge of each candidate cause | Qualifying runs with the second cause off and on, the first unchanged. Says which cause produced which part of the effect. | Wildfire 25: slope vs. a difference in fuel or dryness between the zones (wind is the same in both zones, so it can't explain a difference between them). Flood 2: rain vs. starting water level. |
| **`argue.claim_from_evidence`** | SEP 7: engaging in argument from evidence | Make a claim that matches their own evidence, not what they expected. | `evidence.compare_outcomes` | A claim made after qualifying evidence exists and consistent with it. Points to that evidence. | Wildfire 25: LL2. Flood 2: LR2, LR3, SW1, SW2. Flood 5: FP3, FF2. |
| **`argue.explain_mechanism`** | SEP 6: constructing explanations | Explain why, with a causal chain from cause to effect. | `argue.claim_from_evidence`, plus the domain mechanism | An explanation with two or more causal links. Uses their own data to rule out a rival explanation. | Wildfire 25: LL3, SS4. Flood 2: WM3, WM4, TR3. Flood 5: FF4. |
| **`argue.uncertainty`** | SEP 7 | State how confident a claim or forecast is and why: what supports it, and what could change it. | `argue.claim_from_evidence` | Gives reasons for their level of confidence. Avoids both "the model proves it" and "nobody can know". | Wildfire 41: Q6, Q7 (the town whose outcome varied). Flood 5: FP4, PT1–PT3. |

## Design skills (NGSS Science and Engineering Practices: designing solutions)

| Skill | NGSS | What it means, in any model | Prerequisites | Evidence shape, in any model | Bound in |
|---|---|---|---|---|---|
| **`design.criteria_constraints`** | SEP 6: designing solutions; ETS1.A | Name what a solution must achieve and what limits it before building it. | `hazard.risk` (in hazard models) | Looks at what is at stake before acting. States a goal for the design. | Wildfire 46: run the baseline, choose a threatened town. Flood 5: protect the most people with 10 levees. |
| **`design.build_test_iterate`** | SEP 6; ETS1.C | Build a solution, test it against the criteria, and improve it. | `design.criteria_constraints`, `setup.fair_comparison` | Several runs with the design changed and conditions held the same. Says what they changed and why. | Wildfire 46: fire lines and helitack drops, trial and error. Flood 5: move levees between runs. |
| **`design.tradeoffs`** | SEP 6; ETS1.B | Every solution has costs and side effects. Protecting one place can put another at more risk. | `design.build_test_iterate` | Compares the outcome *elsewhere* with and without the design. Names a specific side effect. | Wildfire 46: line near the spark vs. near the town; one town saved, another burns. Flood 5: levees push water downstream or to the other bank. |

## Crosscutting skills (NGSS Crosscutting Concepts)

| Skill | NGSS | What it means, in any model | Prerequisites | Evidence shape, in any model | Bound in |
|---|---|---|---|---|---|
| **`ccc.patterns`** | CCC 1: patterns | A pattern in data suggests a link, but it may not hold everywhere and doesn't prove cause on its own. | none | Describes the pattern with specific data. Notices exceptions. | Flood 2: precipitation-change and flood-trend maps. Flood 5: temperature trend; regional decreases. |
| **`ccc.multiple_causes`** | CCC 2: cause and effect | An effect can have more than one cause, so a pattern alone doesn't show which cause produced it. | `evidence.compare_outcomes` | After finding a pattern, names another possible cause or changes a second factor on purpose. **Not yet:** takes the first explanation that fits as the only one. | Wildfire 25: slope, wind or fuel. Flood 2: rain or water table. Flood 5: climate, development and exposure. |
| **`ccc.interacting_causes`** | CCC 2; CCC 4: systems and system models | Causes can add up, amplify each other or cancel out, so the effect of one depends on the others. | `evidence.separate_causes` | Runs where two causes act with each other and against each other. Predicts or describes the combined effect. | Wildfire 25 (stretch): wind with or against the slope. Flood 2 (core): amount × duration; water table × storm. Flood 5: extreme rain × impermeable ground. |
| **`ccc.across_scales`** | CCC 3: scale, proportion and quantity | The same mechanism can work at very different scales, so a small experiment or model can explain a large system. | the domain mechanism, `argue.claim_from_evidence` | Maps the parts of the small system onto the large one, part by part. | Wildfire 25: matches ↔ mountain. Flood 2: Water Model ↔ Flood Explorer ↔ Turkey River. Flood 5: Metropolis ↔ Cedar Rapids ↔ the US. |
| **`ccc.model_limits`** | CCC 4: systems and system models | A model includes some causes and leaves others out. Know which before using it as evidence for or against an idea. | `model.read` | Asks whether the model includes a factor. Declines to conclude from the model about a factor it doesn't represent. | Wildfire 25: no sun or oxygen. Flood 2: no snowmelt or upstream rain. Wildfire 41: chance in the model stands for what a forecast can't measure. Flood 5: levees never fail; no drains or wetlands. |
| **`ccc.stability_change`** | CCC 7: stability and change | Systems change over time, so what was true in the past may not hold in the future. | `hazard.recurrence` (in hazard models) | Says a past-based measure (recurrence interval, hazard map) may shift. Gives the driver of change. | Flood 5: floodplains expand. |

## Geohazard skills (shared across hazard models; NGSS ESS3.B natural hazards)

| Skill | What it means | Prerequisites | Evidence shape | Bound in |
|---|---|---|---|---|
| **`hazard.risk`** | Risk is how likely a hazard is combined with how much harm it would do to people and property. | none (in each domain: where the hazard reaches) | Chooses or ranks places by *who and what is there*, not only by the size of the hazard. | Flood 2: gauge 3 near town. Flood 5: hospital, school, airport. Wildfire 41: likelihood from how often each town burned. Wildfire 46: which towns the baseline threatens. |
| **`hazard.recurrence`** | A "100-" or "500-year" event has that chance *each year*. It is a size defined by probability, not a schedule. | none | Says several can happen close together. Separates how likely an event is from how big it is. | Flood 2: the Turkey River. Flood 5: Cedar Rapids floodplains. |
| **`hazard.mitigation`** | Mitigation reduces risk but rarely removes it. It can move risk elsewhere. Strong plans combine structures with land use, monitoring and planning. | `hazard.risk`, `design.tradeoffs` | Proposes more than one kind of measure. Names what each can't do. | Flood 5: levees; Cedar Rapids recommendations. Wildfire 46: a helitack slows but doesn't stop; a line can be outflanked. |

## Domain skills

Defined in each matrix.
- **Wildfire** (Task 25): `terrain.read_topography`, `fire.triangle`, `fire.heat_rises`, `fire.preheat_dries_fuel`, `fire.wind_drives_spread`.
- **Flood** (activities 2 and 5): `flood.floodplain`, `flood.total_rain`, `flood.water_table`, `flood.saturation`, `flood.permeability`, `flood.levees`, `climate.more_vapor_more_rain`.

## Open questions

1. Does a skill shown in one task count as shown in the next, or only as "shown once, check again"? This needs deciding with the CogOS team. The flood matrices already assume skills carry over from activity 2 to activity 5.
2. Should the library double as a fallback prompt for a task that has no matrix yet? The generic evidence shapes would let CogOS make a reasonable attempt, but they can't name log events.
3. This library lives in the wildfire-model repo for now. It belongs somewhere shared across sims.
