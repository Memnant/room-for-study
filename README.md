# 空教室 · Room for Study

**周三下午两点到四点，没预约，能在哪间教室连续自习？**

Two rooms. Same green cells. Opposite rules. North 203 allows walk-ins. South 106 is in use by a seminar. This local workflow turns a color-only Excel timetable into a searchable board, a text schedule and a file of cell-level evidence. All data is fictional.

[Interactive board](https://memnant.github.io/room-for-study/) · [Follow one run](https://memnant.github.io/room-for-study/tour.html) · [One-page printout](docs/print.pdf) · [Plain text](docs/schedule.md) · [中文使用说明](使用说明.md)

![Two rooms on Wednesday, with identical source fills translated into different rules. North is a walk-in, South is closed.](docs/images/04-board.png)

## Try the result without installing a model

Download [index.html](https://raw.githubusercontent.com/Memnant/room-for-study/main/docs/index.html) and open the saved file in a modern browser. Or open `docs/index.html` from the repository. All its data and code live inside that one file. English switches the controls and labels. Names and quotes remain in the original language.

1. Choose **Fills** to see the same green at E11 and E12 in both rooms. **Gray** simulates printing just the fills. **Labels** or **B&W** adds a distinct symbol and word to every cell.
2. On Wednesday, 14:00, 2 hr, open North E11. Its fill links to B16 and the sentence in C16. Open South E11 and compare the notice. Move through a room with the arrow keys and press Enter to read a cell.
3. Try South D8. Two different sentences share that color. Both remain visible and the board declines to pick one. A blank and an unlisted shade also stay unresolved.
4. Open **Disagreement 9**. The notice says a department has borrowed the room for a meeting. A reviewer can mark that one instruction **Closed** for its nine North slots. The change is marked and reversible. It affects this tab and its printout. Reloading restores the original. A review cannot create a new walk-in.
5. Choose another interval. Only a room that allows walk-ins for **every selected hour** qualifies. Check the original notice before traveling. There are no live vacancy data, reservations or guarantees here.

### Keep both hours

Try Wednesday at **13:00 for 2 hours**. South works at 13:00 and North works at 14:00. Neither covers the whole request. The board offers Wednesday 14:00–16:00 in North 203 and Thursday 09:00–11:00 in South 106. Select one, inspect its source and return to the original request. Restrict a notice and the choices are calculated again.

![Two same-length alternatives for a Wednesday request with no single room available throughout](docs/images/alternatives.png)

The board shows up to two alternatives. It prefers a later start that day, otherwise the nearest earlier start, plus the earliest available slot on a later date that week. A two-hour request at 16:00 stays two hours even though the timetable stops at 17:00. The earlier version silently shortened that request.

### When the first unknown hides a later booking rule

Try **Tuesday at 11:00 for one hour**. Both rooms need clarification at D8. Keep the start time and select **four hours**. Even if both rooms opened at 11:00, North requires a booking at 14:00 (D11) and South at 13:00 (D10). The room cards now lead to those notices. Select a citation to inspect its exact cell and local legend. D8 stays marked for review.

![For a four-hour visit, the cards identify later booking requirements in North and South](docs/images/reasons.png)

Of the 142 in-range requests with no walk-in match, 84 had a known restriction in every room. For the other 58, the board names the rooms where confirming the uncertain hours could still help. Showing the first known restriction ahead of an earlier question changed 46 cards across 43 searches. All 38 successful searches kept the same rooms. The [offline checks](docs/reasons.json) cover 180 queries and 360 cards in each language. They assess how the board explains its saved decisions.

## What ran locally

This is an **Office files you can check** entry for [HER Hack-Astron #10](https://github.com/XHToken/spark-ace-harness/issues/7). A small Node.js runner uses the unmodified SparkACEHarness core at [241b2d5](https://github.com/XHToken/spark-ace-harness/tree/241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6). It imports the pinned internal modules directly. There is no second model, cloud endpoint or workbench requirement.

| Step | Responsible component | Evidence |
| --- | --- | --- |
| Inventory | Harness `StructuredSkillExecutor` invokes the [read-only extractor](skill/room.py) on a fresh copy, with declared paths and snapshot checks | [Workbook](sample/study-week.xlsx) · [Source](docs/source.json) · [Receipt](docs/extract-receipt.json) |
| Interpretation | Harness `LlamaRuntime` starts the local Spark server. The runner sends each distinct legend sentence twice using [two different label systems](app/interpret.mjs). The grammar restricts syntax. Spark supplies the meanings. | [Exact prompts and raw replies](docs/trace.json) |
| Mapping | The Python delivery operation re-reads the workbook, checks the trace, derives the answers again and joins a fill to its own sheet only. Missing, conflicting, unsupported or disputed evidence leads to review. | [Contract](skill/operations.json) · [Resolved cells](docs/rooms.json) |
| Delivery | The Harness checks the prepared files at execution and issues a second receipt. Its delivery and date checks run on Markdown. A separate JS verifier recomputes all slots from the inventory, compares the output hashes, HTML payload and 80 text rows. | [Receipt](docs/deliver-receipt.json) · [Verification](docs/verified.json) · [Negative tests](docs/engine-tests.txt) |

Only the prompt and the notice text are sent to Spark. The model cannot choose tools, files or room IDs. Each run uses a new directory. The embedded record supports inspection offline. The receipts are local integrity checks. They are not independent certification of a model run.

## Reproduce on Windows

Tested on Windows 11 Pro for Workstations (10.0.26100, x64), an NVIDIA GeForce RTX 5070 Ti Laptop GPU (Vulkan0), Node 24.24.0, pnpm 11.5.2 and Python 3.12.16 with jsonschema 4.26.0. Commands below are PowerShell. Use Git, Node, pnpm and Python on PATH. Start in an empty parent directory. The two repos sit side by side.

```powershell
git clone https://github.com/Memnant/room-for-study.git
git clone https://github.com/XHToken/spark-ace-harness.git
Set-Location spark-ace-harness
git checkout --detach 241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6
pnpm --filter @sparkaceharness/core install --frozen-lockfile --ignore-scripts
$env:SPARK_ROOT = (Get-Location).Path
Set-Location ../room-for-study
python -m venv .venv
$env:SPARK_PYTHON = (Resolve-Path .venv/Scripts/python.exe).Path
& $env:SPARK_PYTHON -m pip install jsonschema==4.26.0
```

**Check the saved run with Node alone.** Once you have the project checkout, this needs neither Harness dependencies nor weights. It checks the stored artifacts and recomputes the evaluation.

```powershell
node evaluation/report.mjs docs
```

**Replay the saved decisions** through the actual Harness executor. This needs the dependencies above but does not load a model. The input must be byte-identical to the traced workbook. This path is explicitly marked `replay`.

```powershell
node app/run.mjs sample/study-week.xlsx runs/replay --replay evaluation/release/trace.json
node --test tests/engine.test.mjs
```

**Run a fresh local inference.** Fetch the release runtime using the Harness script below (no GGUF included). Use a cached compatible model if available. Otherwise, review the [official Q8_0 file](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/blob/547ea7e236a6021ff027eab8e393f1bc38b6de81/Spark-X2.6-1.7B-Q8_0.gguf) and its [model card](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF). Get the device owner's approval before the first download. It is **1,820,113,440 bytes**. The project does not auto-download it. Set `SPARK_MODEL` to the full local path.

```powershell
Push-Location $env:SPARK_ROOT
node scripts/fetch-local-model.mjs
Pop-Location
$env:SPARK_MODEL = (Resolve-Path "$HOME/Downloads/Spark-X2.6-1.7B-Q8_0.gguf").Path
$env:SPARK_DEVICE = "Vulkan0"
$env:NO_PROXY = "localhost,127.0.0.1,::1"
$env:NODE_USE_ENV_PROXY = "0"
node app/run.mjs sample/study-week.xlsx runs/new
node evaluation/report.mjs runs/new
```

Use a **new** run directory every time. Output includes `index.html`, `schedule.md`, `rooms.json`, the inventory, trace, receipts and `verified.json`. Check the last file before using the board. Use `SPARK_DEVICE=none` to request CPU if the adapter is unavailable. Settings, timings and labels can vary by backend. The reported measurements are for the Windows GPU above.

- Official [XHToken/Spark-X2.6-1.7B-GGUF](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/tree/547ea7e236a6021ff027eab8e393f1bc38b6de81) downloaded from Hugging Face after approval. Q8_0 SHA-256 `8d96279c95ae2be111576f3f599880598be0922efee15069b4d7e4dd96ef6ed4`.
- Harness Windows runtime `runtime-v1`, commit `f0a99aabf082d42a7eb5cb3a605e8909a60cb547`. Pinned archive SHA-256 `ffee0456cdedf496a567ec07362069dc31032588b11d207207915b26d38159cf`.
- 4,096 context, 6 threads, 99 requested GPU layers, one slot, 128 MiB cache, prompt caching on, reasoning off, temperature 0, seed 20270104. Runner output limit 128, each constrained request capped at eight tokens.
- [The current sample run](docs/verified.json) took **6.769 s** from the start of extraction to the final check with a fresh local server. The [prior run](https://github.com/Memnant/room-for-study/blob/86ab1726dc8e6b1b825ce9434c7a1af4b9b84f38/docs/verified.json) took 9.227 s. Two earlier runs took [6.584 s](https://github.com/Memnant/room-for-study/blob/1cb3f1690ef66e8255ff8ea45816cbec4d17d363/docs/verified.json) and [6.411 s](https://github.com/Memnant/room-for-study/blob/5559a68f97aaa15c47e5c5cad967c8a976c6059a/docs/verified.json). All 18 model replies repeated. Inference includes verifying the model file and starting and stopping the server. Downloads, Node startup, optional browser checks and demo generation are excluded. The OS file cache may be warm. Each phase is rounded separately. These are individual observations.

## Results and limits

[Plan fixed before inference](evaluation/plan.md) · [Revision history](evaluation/rounds.md) · [Recomputed scores and error IDs](docs/summary.json) · [Evaluation code](evaluation/report.mjs)

| Test | Exact | Walk-ins found | False walk-ins | Deferred |
| --- | ---: | ---: | ---: | ---: |
| Reuse North’s correctly interpreted key for both rooms | 52/80 | 16/32 | 12 | 7 |
| Separate sheet keys, first prompts | 59/80 | 32/32 | 0 | 28 |
| Separate sheet keys, final pair | 71/80 | 32/32 | 0 | 16 |
| Original 32 phrases, first prompts | 18/32 | 8/8 | 0 | 22 |
| Same 32, used for prompt selection | 30/32 | 8/8 | 0 | 10 |
| Further 40 phrases held apart from prompt selection | 32/40 | 7/10 | 0 | 17 |

The first comparison deliberately gives a spreadsheet shortcut a perfect reading of North’s legend. **Sheet scoping** accounts for the difference between the meanings of the same fill. Spark is needed here to turn previously unmapped Chinese notices into actions. If a publisher already supplies reliable labels, use those directly.

Seven of the 80 cells really require confirmation. The final pair also deferred a block of nine known closures. All [180 intervals within posted hours](docs/browser.json) returned the expected set of walk-in rooms. Only 38 had any match. Both a closure and a deferral exclude a room, so correct recommendations alone can hide classification errors. These 80 cells share nine notices.

Of the 142 requests with no match, 49 had a same-length alternative on the same day, including 28 with a later start. Another 46 had one on a later date that week, with some overlap. The [alternative checks](docs/alternatives.json) cover those 180 intervals and 140 requests extending beyond 17:00, before and after restricting a notice. They also exercise 114 selection-and-return paths in the original state, plus a two-step return after a review.

Both prompts can be wrong together. For T23 (a private event displaced prior bookings), both said to book. The correct instruction was to go elsewhere. Seven other errors in the 40-case set were excess deferrals. All fixtures and expected answers are synthetic and AI-assisted. A future test should use unseen, consented notices with independent readers, especially reversals and cancellations.

For layout assumptions, adaptation and optional tests see [Reproduction details](REPRODUCE.md). This reader only supports the supplied static layout. It is unsuitable for arbitrary spreadsheets, live availability or unattended decisions. Open only workbooks you trust, in a local folder you control. The executor checks are not an OS sandbox.

## Contributors and sources

**[Memnant](https://github.com/Memnant)** is the sole human entrant. Memnant chose to enter, approved the local model download, local testing and publication and provided the account access for submission. **OpenAI Codex** designed the example and workflow, wrote the implementation and synthetic fixtures, ran the checks and prepared the documentation and illustrated demo. **Local Spark** performed the recorded notice classifications. No independent human scoring or user study is claimed.

The workbook, diagrams in the UI and screenshots were produced for this example. The sample was exported and rendered with @oai/artifact-tool. Browser checks and screenshots use Playwright and Edge. [SparkACEHarness](https://github.com/XHToken/spark-ace-harness) and [the model](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF) identify Apache-2.0 licensing. Get each dependency and the weights from its original publisher. This repository contains neither third-party runtime binaries nor model weights.
