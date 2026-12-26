# Evaluation plan

A student has two free hours on Wednesday, 14:00–16:00, with no reservation. Which room can they use for the entire interval? The answer must survive a monochrome printout.

## Freeze before inference

- The fictional week is 4–8 January 2027. Each room has five weekdays and eight one-hour slots, from 09:00 to 17:00. Two sheets give 80 cells. The fill on E11 and E12 is identical in both rooms. The two local legends give it opposite meanings.
- A session counts as walk-in only if every hour is walk-in in the same room. North 203 must pass the Wednesday query. South 106 must fail. The timetable gives access rules, not live seat counts.
- The four labels are walk (direct entry), book (arrange a time in advance), closed (unavailable to a regular student), check (unclear or subject to human confirmation).
- Compare against a simple spreadsheet shortcut that reuses the first sheet’s legend across both rooms. Give the shortcut the correct reading of each first-sheet phrase. Separately report the two model readings, agreement and final result. Keep all time slots, including blank and unmatched fills, in the denominator.
- Score the 32 additional Chinese statements separately from the two-sheet workflow. Each label occurs eight times. The answer key was written with AI assistance before running the model. This is a designed test, not a sample of actual users. Inputs to Spark contain only the phrase and instructions. No colors, sheet names, answers or cell addresses are sent to Spark.
- Record exact label matches, false walk-ins, walk-ins found, and how many decisions are deferred. A check label in place of any known class counts as an error for accuracy. Six consecutive minutes of elapsed time is the cold-start budget on the test laptop for the sample, excluding software and model downloads.
- Show the original text and source location for every decision. Unmatched fills, absent fills, duplicate conflicting swatches, and disagreement must not be presented as walk-in. A mismatch must remain visible in the results even if a later check reduces its impact.
- Check that the unmodified input is preserved, all 80 statuses survive HTML and plain text export, and changing one status or dropping a cell is detected. Test keyboard-only controls, narrow screens and printing.
- Do not silently select a favorable run. Save the first complete measured run of the frozen prompts. Identify any later revisions and keep their results separate.
