# Wildfire Scaffolding Matrix — Task 46, The Concord Wildfire (draft)

Jump to: [Evidence generation](#evidence-generation) · [Evidence transformation](#evidence-transformation) · [Argumentation](#argumentation) · [Student alternative ideas](#student-alternative-ideas) · [Design notes](#design-notes)

**Scope:** *Risky Business*, page *The Concord Wildfire* (Task 46).

**Model:** preset `dryTownsThreeZone`.
- Zones: mountains (forest, mild drought), then foothills and plains (shrub, medium drought).
- One fixed spark in Zone 1, and wind from the west.
- Three towns: Peaksburg, Hillsboro and Meadowland.
- Fire line and helitack are on.
- Hazbot rule set 46.

**Student work:**
- A baseline run.
- Q26: which towns are at risk? (Hillsboro, Meadowland ✓)
- Q27: pick a town to protect.
- Runs with firelines and helitacks.
- Q28: was the town protected?
- Q29: a snapshot; the graph marks when the tools were used.
- Q30: explain why the plan worked or didn't.

## How the AI should use this matrix

Mitigation inquiry is design. Trial and error is the method, so don't expect one change at a time. What stays fixed is the environment (vegetation, drought, wind), because the scenario is one particular fire. Failing to protect the town is a valid result: Q30 asks the student to explain either outcome. Don't hint at a best plan.

What the model does with the tools:
- Only one fire line exists at a time. It is at most 15,000 ft long, and the next one can't start until a model day later.
- Fire can't cross a fire line, but it can go around the ends.
- A helitack drop wets a half-mile circle and slows the fire there without stopping it. It reloads every four model hours.
- The fire includes chance, so the same plan can work in one run and fail in the next.

Rows are grouped by where they happen in the task, as in Task 41.

## Evidence generation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`design.criteria_constraints`**<br>Name what a solution must achieve and what limits it before building it. *In Task 46:* run without tools first, see which towns are at risk, choose one, and learn what the tools can and can't do. | Start with no tools; town labels; Fire Line and Helitack buttons. | `model.read`, `hazard.risk` | A baseline run: `SimulationStarted` with empty `fireLineMarkers` and no `Helitack` before `SimulationEnded` with reason `ByItself`. Q26 matches that run's `outcome.towns`. The Q27 town burned in the baseline. | Says which town they are protecting and which way the fire is coming from. **Not yet:** goes straight to the tools with no baseline; picks Peaksburg, which the baseline doesn't threaten. Ask whether it is at risk rather than correcting. |
| **`setup.fair_comparison`**<br>Make two conditions that differ only in the factor being tested. *In Task 46:* keep the environment fixed, so each run tests the plan, not the weather. | Setup panel (left alone). | `model.read` | No `ZoneUpdated` or `WindUpdated` across the runs. | **Not yet:** lowers the wind or drought to save the town. That changes the scenario, not the plan. |
| **`design.build_test_iterate`**<br>Build a solution, test it against the criteria, and improve it. *In Task 46:* place a fire line and helitack drops, run, check whether the town survived, and change the plan. Trial and error is expected. | Fire Line, Helitack, Restart, Speed control, Stop to place tools. | `design.criteria_constraints` | Several runs with `FireLineAdded`, `FireLineUpdated` or `Helitack` events; `fireLineMarkers` in `SimulationStarted`. Each run's `outcome.towns` for the chosen town, and what changed in the plan between runs. | Says what they changed and why ("I moved the line closer to the spark because the fire went around the end"). **Not yet:** repeats the same plan; stops after the first failure. |

## Evidence transformation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`evidence.compare_outcomes_qualitative`**<br>Compare conditions with a descriptive measure that fits the question. *In Task 46:* compare a run with tools against the baseline: where the fire went and whether the town burned. | 3D view; the graph's marks for fire lines and helitacks (Q29). | `design.build_test_iterate` | The Q29 snapshot comes after a run with tools, ideally one where the chosen town's result differs from the baseline. | Points to where the fire line stopped or turned the fire. **Not yet:** the snapshot shows the baseline, or a moment before the outcome is decided. |
| **`evidence.replicate`**<br>Check that a result holds across more cases before relying on it. *In Task 46:* the model includes chance, so a plan that worked once might fail next time. Stretch: the task doesn't ask for this. | Restart. | `design.build_test_iterate` | Two or more runs with roughly the same tool placements and the same outcome for the chosen town. | "It worked twice." **Not yet:** calls one success a solution. |

## Argumentation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`argue.explain_mechanism`**<br>Explain why, with a causal chain from cause to effect. *In Task 46:* Q30. A fire line removes fuel; a helitack's water cools and wets the fuel; wind pushes the fire around the ends of a line. | Q30; chat. | `argue.claim_from_evidence`; in this task also `fire.triangle`, `fire.wind_drives_spread` | Q28 agrees with `outcome.towns` for their most recent run with tools. | The Q30 explanation links a tool to a side of the fire triangle and that to the spread. **Not yet:** "the helicopter put out the fire"; no link to their runs. |
| **`design.tradeoffs`**<br>Every solution has costs and side effects. *In Task 46:* where to put the line (near the spark or near the town), protecting one town while another burns, and the time and money the tools cost. | Q30; chat. | `design.build_test_iterate` | Runs where the chosen town survived but another baseline town still burned. | Names what the plan didn't protect, or a limit it ran into, such as one line per day. **Not yet:** says the plan "stopped the fire" when it only saved one town. |
| **`hazard.mitigation`**<br>Mitigation reduces risk but rarely removes it. *In Task 46:* Q30 when the plan failed. | Q30. | `design.tradeoffs` | n/a | Says what the tools can't do: a helitack slows the fire but doesn't stop it, and a line can be outflanked. **Not yet:** decides a failure means they did it wrong rather than that the tools have limits. |

## Student alternative ideas

Use these during argumentation feedback, when a claim or explanation shows the idea.

| Alternative idea | How to detect | Undermines | Probing question |
|---|---|---|---|
| The helitack puts the fire out. | Q30 or chat says the water "stopped" or "put out" the fire. | `fire.triangle`, `hazard.mitigation` | "Watch a spot where the helitack dropped water. What happened there a few hours later?" |
| The fire jumped the line. In the model it can't; it goes around an end, or the line went in after the fire had passed. | Q30 says "jumped". | `model.read`, `design.build_test_iterate` | "Run it again more slowly and watch the ends of your line. Where did the fire get past?" |
| More tools are always better. | Many helitack clicks with little effect; frustration in chat. | `design.criteria_constraints` | "How often can the helicopter drop water? Where would one drop do the most?" |
| Change the weather to save the town. | `WindUpdated` or `ZoneUpdated` after the baseline. | `setup.fair_comparison` | "Can firefighters change the wind? What can they change?" |
| One success means it's solved. | Q28 = Yes after a single run with tools. | `evidence.replicate`, `hazard.mitigation` | "Would it work the same way next time? Try it again." |

## Design notes

1. Hazbot rule set 46, category 3, tells students to "Add both a Fireline and a Helitack". This matrix lets them choose and asks what each tool did.
2. The wind is described inconsistently. The page says "blowing to the east". The model URL has `windSpeed=6`, `windDirection=265`. The teacher notes say 30 mph in the text and 20 in the table. Which is intended?
3. `outcome.towns` only records whether each town burned. CogOS can't tell a near miss from a town that burned early. Logging the time each town burned would help feedback while the student iterates.
4. Snapshot state again (Task 25 design note 2).
5. The teacher notes say lines near the source work better than lines around the town. The AI should let students find that out, not tell them.
6. Because of chance, Q28 can be true for one run and false for the next. Judge it against the student's most recent run with tools.
