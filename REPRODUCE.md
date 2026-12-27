# Reproduction notes

See [the main setup](README.md#reproduce-on-windows) first. The reader consumes a fixed-format copy of the supplied workbook. Readable, explicit labels from the publisher are preferable when available.

## Template contract

| Location | Meaning |
| --- | --- |
| One to eight visible worksheets | One sheet per room, with identical dates in every sheet |
| B3 | Room name, exactly matching the sheet name |
| C3 | The text 虚构样表 marks a demo. Remove it for a real schedule. |
| C5:G5 | Excel serial dates, Monday through Friday in the 1900 system, year 2000 or later |
| B6:B13 | Hour labels from 09:00–10:00 to 16:00–17:00 |
| C6:G13 | Empty cells with static solid RGB fills. Missing or unsupported fills are flagged. |
| B14 and H5 | Leave both blank. A ninth hour or a sixth day starting there would fall outside the supported grid. |
| B16:B23, C16:C23 | Local swatch and a one-line Chinese instruction up to 240 characters. Both must be present for a used row. |

Edit a **copy** in Excel and keep the layout intact. Use explicit RGB, not theme swatches. Avoid inherited formatting. Conditional formats, merged cells, table parts, hidden rows or columns and drawings are rejected. Formulas at data coordinates are rejected. Other notes outside the defined coordinates are not interpreted. The parser targets ordinary trusted workbooks under 8 MB, not full Excel semantics. If a different editor changes how fills or rows are serialized, inspect the inventory before relying on it.

Each public file under `docs` describes the supplied sample only. Keep private runs in a separate local folder. The report script expects exactly this sample and its answer key. Do not use the sample evaluation as a quality guarantee on another workbook.

Use a single meaning for every cell linked to one swatch on a sheet. A notice that means walk-in at 14:00 but booking at 15:00 needs two distinct swatches and instructions, or one instruction to check with the publisher. One pair of answers applies to the whole notice. Identical sentences across sheets share the two model calls, but the swatch lookup stays local to each sheet.

## How to inspect the checks

- [Plan](evaluation/plan.md), [development set](evaluation/phrases.json) and [workbook key](evaluation/key.json) were committed in `798e208`, before the first inference.
- [First readings](evaluation/first) were retained, including deferrals. [Additional statements](evaluation/extra.json) were committed in `62a9abc`. The six prompt alternatives and chosen pair were committed in `09fb97d`. [First locked readings](evaluation/release) were then committed in `e3d13c6`. The final complete workflow run records a fresh invocation with identical decoded answers.
- [The comparison](evaluation/compare.mjs) tries six wordings on 32 development sentences. It saves the raw responses before calculating scores. Choose the highest exact score for two different prompts after minimizing false walk-ins. [Scores](evaluation/development/scores.json) also include each single prompt paired with itself. [The held-out run](evaluation/release/phrase-trace.json) has no role in selection. The same AI tool authored the fixtures and the code. Treat it as a designed challenge set.
- A cell is a false walk-in if it is labeled walk when any other class was expected. A deferral is correct only if check was expected. The global shortcut gives the North key its correct meanings, then deliberately reuses it on South. Read disagreements from the trace even if a later conflict rule overrides a prediction.
- Only the runner uses the language model. [The Python skill](skill/room.py) extracts static inputs and reproduces decisions from the raw replies. [The Node verifier](app/verify.mjs) recomputes cell bindings and compares the text rows and HTML payload with the separate JSON schedule. Both use the extracted inventory. This is a cross-check of mapping and delivery, not a second independent Excel parser.
- [Executor tests](tests/engine.test.mjs) include a mid-approval edit to a scratch copy, a stale inventory, changed output labels, a missing cell, a missing line, an altered HTML file, invalid responses, an empty Markdown file and a date without a source. [Browser tests](tests/browser.mjs) check DOM labels and query results separately against the supplied key.
- `docs/source.json` retains the exact Windows newlines of the Harness executor. The published copy omits the duplicated blank template. Its receipt is checked against `app/template.html`. A fresh run stores its own template.

- For each receipt the verifier checks that the named inputs, outputs and authorized reads and writes cover exactly the operation defined in the local contract. It checks each input and output against the saved files.

## Optional commands

These commands use the same environment as the main run. New inference writes new runs and does not update the published measurements.

```powershell
node evaluation/compare.mjs runs/development-new
node evaluation/measure.mjs runs/held-out-new extra
node evaluation/report.mjs docs
```

The first two commands rerun the model. The final one scores the preserved evaluation records and the specified sample board. It requires only Node and the repository files. Its output can be compared with `docs/summary.json`.

To exercise the web UI locally, use Playwright 1.62.1 and an installed Edge browser. Playwright is optional and unnecessary for normal use. The test opens only the saved page in an isolated offline context. Use a new output filename to keep earlier prints.

To check browser history, open the tour and choose **Try it**. Select Tuesday at 11:00 for four hours. Go back to the tour, then forward to the board. Some browsers restore the controls, others reset them. In either case, compare the displayed interval with the controls. If Tuesday has been restored, the answer should still show no match with D11 in North and D10 in South. Manual rulings live only in the current page instance. A page kept in the back/forward cache can keep them. A new load starts from the original board.

The [offline browser test](tests/browser.mjs) also reproduces a silent change to all three controls before each history event. It checks the updated result and both notices, keyboard focus after a manual review, and selected slots under forced colors in all four display modes.

```powershell
npm install --no-save --package-lock=false --ignore-scripts playwright@1.62.1
$env:BROWSER_CHANNEL = "msedge"
node tests/browser.mjs docs print-check.pdf
node tests/alternatives.mjs docs
node tests/reasons.mjs docs
& $env:SPARK_PYTHON -I -B -X utf8 tests/layout.py
```

The second command compares the actual board with the pre-inference sample key across 5 days, 8 start times and 8 requested durations. It repeats that sweep after marking one notice for review. After a manual override, the originally suggested room can become unavailable. The nested return check then selects a different option and confirms that the first request is still recoverable. The checked-in [result](docs/alternatives.json) describes this synthetic sample.

The first release and this update share the same input, extracted inventory and slot decisions. The original model and Harness panels linked by the contest post are retained as `02-spark.png` and `03-harness.png`. Fresh panels use the suffix `-updated`.

The optional tour renders the saved run, original worksheet previews and measured scores as static HTML. It does not perform a new inference. The screenshot script captures the report and actual board, including the conflict dialog. These two commands overwrite the local tour and screenshot copies.

```powershell
node evaluation/tour.mjs
node evaluation/screenshots.mjs
```

The reasons check ranks the saved states independently, compares each card and opens the evidence for two Tuesday intervals. The Python layout tests edit temporary copies. They check B14 and H5 on each sheet and confirm that a note outside the grid still works.

## Review an error

Look up T23 in `evaluation/extra.json` and `evaluation/release/phrase-trace.json`. It cancels previously booked places. Both questions suggest another booking. A better validation set should include more reversals such as notices that cancel a requirement, a booking, or opening hours. Avoid turning one observed error into a hard-coded keyword.
