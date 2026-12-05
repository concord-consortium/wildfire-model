# Scaffolding Skills Library (draft)

Practice and crosscutting skills have generic names, so CogOS can track the same skill across tasks and across sims. A student who separated two causes in Task 25 has shown `evidence.separate_causes`, and that counts when a later task asks for it again with different evidence.

Each task matrix *binds* a skill to its task. The skill name and its meaning stay the same, while three things change from task to task:
- the affordance the model offers for it;
- the evidence that shows it in that model's logs and that activity's questions;
- any domain knowledge it needs in that task.

Content skills are domain-specific. The `fire.*` and `terrain.*` skills are shared by the wildfire tasks, not across sims.

## Binding a skill to a new task

1. Name the affordance: what in this model lets a student do it?
2. Turn the evidence shape below into this model's log events and this activity's questions.
3. Add the domain prerequisites this task needs. For example, separating slope from wind requires knowing what wind does to a fire.
4. Leave out skills the task doesn't give students a way to do. Don't force a row.

## Practice skills (NGSS Science and Engineering Practices)

| Skill | NGSS | What it means, in any model | Prerequisites | Evidence shape, in any model | Bound in |
|---|---|---|---|---|---|
| **`model.read`** | SEP 2: developing and using models | Know what each representation stands for, and which one answers the question. | none | Uses the representation that answers the question. Says correctly what a color, line or mark means. | Task 25: fire colors, zones as side-by-side experiments, one graph line per zone. |
| **`setup.fair_comparison`** | SEP 3: planning and carrying out investigations | Make two conditions that differ only in the factor being tested. | `model.read` | A run whose logged setup differs in exactly that factor. The student can say what was held the same. | Task 25: spark at the top vs. the bottom of a slope, same vegetation and drought. |
| **`evidence.compare_outcomes`** | SEP 4: analyzing and interpreting data | Compare conditions with a measure that fits the question. | `setup.fair_comparison` | Views the data in the form that shows that measure. Their language uses the measure. The logged outcome supports how they read it. | Task 25: "faster" is a rate, not the final burned area. |
| **`evidence.replicate`** | SEP 3 | Check that a result holds across more cases before relying on it. | `evidence.compare_outcomes` | Two or more qualifying runs with the incidental conditions changed. Notices when a run disagrees. | Task 25: other mountains, other heights. |
| **`evidence.separate_causes`** | SEP 3 | When more than one factor could produce the same result, vary one while holding the other, and attribute each effect to its cause. | `evidence.compare_outcomes`, `ccc.multiple_causes`, plus domain knowledge of each candidate cause | Qualifying runs with the second cause off and on, the first unchanged. Says which cause produced which part of the effect. | Task 25: slope vs. wind. |
| **`argue.claim_from_evidence`** | SEP 7: engaging in argument from evidence | Make a claim that matches their own evidence, not what they expected. | `evidence.compare_outcomes` | A claim made after qualifying evidence exists and consistent with it. Points to that evidence. | Task 25: LL2. |
| **`argue.explain_mechanism`** | SEP 6: constructing explanations | Explain why, with a causal chain from cause to effect. | `argue.claim_from_evidence`, plus the domain mechanism | An explanation with two or more causal links. Uses their own data to rule out a rival explanation. | Task 25: LL3, SS4. |

## Crosscutting skills (NGSS Crosscutting Concepts)

| Skill | NGSS | What it means, in any model | Prerequisites | Evidence shape, in any model | Bound in |
|---|---|---|---|---|---|
| **`ccc.multiple_causes`** | CCC 2: cause and effect | An effect can have more than one cause, so a pattern alone doesn't show which cause produced it. | `evidence.compare_outcomes` | After finding a pattern, names another possible cause or changes a second factor on purpose. **Not yet:** takes the first explanation that fits as the only one. | Task 25: slope, wind or fuel could each make fire run uphill. |
| **`ccc.interacting_causes`** | CCC 2; CCC 4: systems and system models | Causes can add up, amplify each other or cancel out, so the effect of one depends on the others. | `evidence.separate_causes` | Runs where two causes act with each other and against each other. Predicts or describes the combined effect. | Task 25: wind up the slope adds to the slope effect; wind down the slope can cancel it. |
| **`ccc.across_scales`** | CCC 3: scale, proportion and quantity | The same mechanism can work at very different scales, so a small experiment can explain a large system. | the domain mechanism, `argue.claim_from_evidence` | Maps the parts of the small system onto the large one, part by part. | Task 25: matches on a board ↔ fire on a mountain (SS4). |
| **`ccc.model_limits`** | CCC 4: systems and system models | A model includes some causes and leaves others out. Know which before using it as evidence for or against an idea. | `model.read` | Asks whether the model includes a factor. Declines to conclude from the model about a factor it doesn't represent. | Task 25: no sun, temperature or oxygen; uphill effect shown without simulating preheating. |

## Wildfire domain skills (NGSS Disciplinary Core Ideas)

Shared by the wildfire tasks. Defined in the Task 25 matrix: `terrain.read_topography`, `fire.triangle`, `fire.heat_rises`, `fire.preheat_dries_fuel`, `fire.wind_drives_spread`.

## Open questions

1. Does a skill shown in one task count as shown in the next, or only as "shown once, check again"? This needs deciding with the CogOS team.
2. Should the library double as a fallback prompt for a task that has no matrix yet? The generic evidence shapes would let CogOS make a reasonable attempt, but they can't name log events.
