# Wildfire Scaffolding Matrix — Task 41, Estimating risk (draft)

Jump to: [Evidence generation](#evidence-generation) · [Evidence transformation](#evidence-transformation) · [Argumentation](#argumentation) · [Student alternative ideas](#student-alternative-ideas) · [Design notes](#design-notes)

**Scope:** *Risky Business*, page *Estimating risk* (Task 41).

**Model:** preset `defaultTwoZoneFixedTerrain`.
- Two foothills zones: Zone 1 is grass with medium drought, Zone 2 is shrub with mild drought.
- Wind blows from the west, and there is one fixed spark.
- Three towns: Hillsboro, Rolling Rock and Sunrise.
- Fire line, helitack, severe drought and burn index are off.
- Hazbot rule set 41.

**Student work:** run the model three times without changing the setup, and take a snapshot after each fire burns out (Q2, Q3). Then:
- Q4: did it give the same results all three times? (No ✓)
- Q5: which town is at the highest risk? (Sunrise ✓)
- Q6: which town is hardest to predict? (Rolling Rock ✓)
- Q7: explain why that town is hard to predict.

## How the AI should use this matrix

This is forecasting, not causal inquiry. The student doesn't change a factor; they hold every setting fixed and repeat the run. The model includes chance, from unburned islands and from cells that survive the fire, so identical runs burn differently. That variation stands for the uncertainty in a real forecast. The question moves from "what causes this?" to "how often does this happen, and how sure can I be?"

The rows are grouped by where they happen in the task, following Hee-Sun's suggestion on the Task 25 tab:
- evidence generation: running the model;
- evidence transformation: turning several runs into something to compare;
- argumentation: the answers.

Each skill keeps its generic name from `skills-library.md`.

**Judge answers against the student's own runs, not the answer key.** Three runs is a small sample. If Rolling Rock burned in all three of a student's runs, the data doesn't support "Rolling Rock is hardest to predict". The right move is to suggest more runs, not to steer them to the keyed answer.

## Evidence generation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`model.read`**<br>Know what each representation stands for and which one answers the question. *In Task 41:* which towns the fire reached, and when the fire is done burning. | Town labels on the terrain; burned and unburned colors; Start and Restart. The fire burns out on its own. | Tasks 23–25 (the Setup controls and sparks) | Each snapshot follows a `SimulationEnded` with reason `ByItself`. That run's `outcome.towns` lists whether each town burned. | Says which towns the fire reached in a run. **Not yet:** takes the snapshot mid-burn (Q2 asks for after the fire is done); talks about the size of the fire but not the towns. |
| **`evidence.replicate`**<br>Check that a result holds across more cases before relying on it. *In Task 41:* re-run with exactly the same setup. This model includes chance, so repeating identical runs is the point. That is the opposite of Task 25, where replicating meant moving the sparks. | Restart, which keeps the setup. | `model.read` | Three or more `SimulationStarted` with identical zones, wind and sparks (no `ZoneUpdated` or `WindUpdated` between them), each ending `ByItself`. More than three runs makes the counts more trustworthy. | Says they kept everything the same. Runs again when unsure. **Not yet:** changes wind, vegetation or drought between runs, so differences can no longer be put down to chance; stops after one run. |

## Evidence transformation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`evidence.frequency`** (new)<br>When outcomes vary, summarize them as how often each one happened, out of how many runs. *In Task 41:* for each town, the number of runs in which the fire reached it. | The student's snapshots (Q2, Q3) and the run on screen. The model doesn't count across runs; the student has to. | `evidence.replicate` | CogOS counts `outcome.towns[].burned` across the student's runs. The usual pattern is Sunrise in every run, Hillsboro in none and Rolling Rock in some, but a student's own counts can differ. | Uses counts or words like "every time", "never" or "2 out of 3". Q4 = No when their runs differed, or Yes, correctly, if their three runs happened to match. **Not yet:** describes only the last run; compares burned area instead of which towns burned. |
| **`ccc.model_limits`**<br>A model includes some causes and leaves others out. *In Task 41:* the chance in the model is deliberate. It stands for what a forecaster can't measure exactly, such as gusts or patches of fuel. | Restart with nothing changed. | `model.read` | n/a | Asks why the result changed when nothing was changed, and accepts or explains the answer as uncertainty. **Not yet:** says the model glitched; restarts until it gets the result they expected. |

## Argumentation

| Skill | Wildfire Model Affordance | Prerequisites | Wildfire Model Evidence | Behavior/actions Evidence |
|---|---|---|---|---|
| **`argue.claim_from_evidence`**<br>Make a claim that matches their own evidence. *In Task 41:* Q4 and Q5 agree with their own snapshots. First make the claim and evidence agree; then, if the evidence is thin, check it by running more. | Their snapshots; Q4, Q5. | `evidence.frequency` | Q4 matches whether their runs' `outcome.towns` differed. Q5 matches their counts. | Points to their snapshots. **Not yet:** answers Q4 or Q5 before running three times. |
| **`hazard.risk`**<br>Risk combines how likely a hazard is with the harm it would do. *In Task 41:* the likelihood part, read from how often the fire reached each town. | Q5. | `evidence.frequency`; in this task also `fire.wind_drives_spread` | Q5 names the town with the highest count in their own runs. | Explains Sunrise's risk with how often it burned and, if they go further, with the wind. **Not yet:** picks by distance alone (all three towns are about equally far from the spark); "all equally likely" when their counts differ; treats 0 out of 3 as no risk. |
| **`argue.uncertainty`**<br>Say how confident a claim or forecast is and why. *In Task 41:* the hardest town to predict is the one whose outcome changed from run to run. | Q6, Q7. | `evidence.frequency`, `ccc.model_limits` | Q6 names a town whose burned status varied across their runs. If none varied, they need more runs. | Q7 says the town burned in some runs and not others, and links that to conditions nobody can know exactly. **Not yet:** confuses "hardest to predict" with "highest risk"; says the model is random so nothing can be known. |

## Student alternative ideas

Use these during argumentation feedback, when a claim or explanation shows the idea, not while the student is still running the model.

| Alternative idea | How to detect | Undermines | Probing question |
|---|---|---|---|
| The model is broken because the results changed. | Chat or Q7 says glitch, bug or "it's random". | `ccc.model_limits` | "Two real fires in the same weather don't burn the same way either. What might differ in a real fire that a forecaster can't measure?" |
| One run is enough, or the last run is the answer. | Fewer than three runs; Q5 matches only the last run. | `evidence.replicate` | "Would you bet on that after one run? What did your other snapshots show?" |
| The closest town has the highest risk. | Q5 or chat reasons from distance. | `hazard.risk` | "All three towns are about the same distance from the spark. What else is different about where Sunrise is?" |
| Never burned means safe. | Says Hillsboro "can't burn" or has no risk. | `hazard.risk`, `argue.uncertainty` | "Hillsboro didn't burn in your runs. What would have to change for it to burn?" (This sets up Task 42's wind shift.) |
| Highest risk is the same as hardest to predict. | Q6 = Sunrise. | `argue.uncertainty` | "Which town were you most sure about, whether it would burn or not?" |
| Changing the setup to test something, a habit from Tasks 23–25. | `ZoneUpdated` or `WindUpdated` between runs. | `evidence.replicate` | "In a forecast the land and weather are already set. If you change them, can you still say what this fire will do to these towns?" |

## Design notes

1. Hazbot rule set 41 still runs on this page and coaches step by step, the same conflict noted for Task 25.
2. No new logging is needed to judge this task. `SimulationEnded` already logs `outcome.towns` for each run; CogOS has to count across runs itself.
3. Snapshot state again (Task 25 design note 2): Q2 and Q3 are only good evidence if the fire had burned out, and the model logs nothing at the moment of the snapshot.
4. Is the variation strong enough? If Rolling Rock burns in, say, 90% of runs, many students won't see it vary in three runs. The keyed Q4 and Q6 answers would then mark them wrong for reading their own data correctly. Saved runs from classrooms would show how often this happens.
5. The intro text says "Hillsborough"; Q5, Q6 and the model say "Hillsboro".
