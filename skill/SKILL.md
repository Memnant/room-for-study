---
name: study-room-access
display_name: Study room access
description: Read a fixed-format weekday schedule with local fill legends and produce text-based room guidance.
version: 1.0.0
metadata:
  sparkaceharness-executor: operations.json
---

# Room for Study

Use on a local workbook with the layout in the sample. Get the user's approval before processing a private timetable. Nothing needs a network connection at run time.

1. Use `extract` to bind workbook sheets, swatches, coordinates, times and legend sentences. Read only a copy of the intended .xlsx. Do not infer an action from color.
2. Have the local Spark model read each distinct sentence under both instructions in `app/interpret.mjs`. The Node runner does this between the two operations. Keep both outputs and match them to their source text, and never let a model set a file path.
3. Use `deliver` with the same workbook, extracted source, trace and local HTML template. The renderer checks that the workbook still matches. Missing, conflicting or uncertain evidence stays visible.
4. Use the upstream file check and the project verifier before handing off. Open the schedule and confirm the requested hours, room and quoted policy. This is a guide to entry conditions, not a booking.

Run through `node app/run.mjs` as described in the repository. The supplied Skill contract uses SparkACEHarness's structured executor, not a general shell agent.
