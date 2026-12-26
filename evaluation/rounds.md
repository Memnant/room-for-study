# Why a second evaluation exists

The first frozen pair of prompts deferred both a room reserved for a class and a room borrowed for a meeting. See the original responses under first/. Both are unavailable to a student. An uncertain answer is preferable to a false opening, but it sends the student to the desk unnecessarily.

After seeing the first run, we treat the 32 phrases as a development set. We will compare direct Chinese labels, short action phrases and code choices with balanced instructions. The release uses two prompts and retains the same decision rule as round one. We report both rounds; the original score is not replaced.

A further 40 sentences (10 per class) are fixed separately before trying the revised prompts. These sentences are not included in the prompts. They test the chosen pair once, after it is fixed, and the result is reported separately. These are synthetic examples written with Codex, not an external blind study or a population estimate. The full first run, the development comparison and raw responses are retained to identify which decisions changed.

## Release selection

On the 32 development examples, six wordings were compared on the same machine, runtime, settings and model. First prefer zero false walk-ins and then the highest exact score for a pair of different prompts. Ties favor more recovered walk-ins. See development/scores.json (same-name rows are single prompts). The chosen desk and rights pair gives 30/32 correct and recovers all 8 walk-ins. Each alone scored 31/32. The pair defers both disagreements, one on a closure and one on a reservation. A correct deferral on an intrinsically unclear notice counts as correct.

The two prompts are two questions for the same small model. They can make the same mistake. Agreement is not a probability, an independent vote or a guarantee. This pair and the original agreement rule are frozen before running extra.json.
