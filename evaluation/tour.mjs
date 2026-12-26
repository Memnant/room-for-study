/** Generate a self-contained, readable view of the saved sample evidence. No inference here. */
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs/promises'
import {readJson,home,fileHash} from '../app/spark.mjs'
import {verify} from '../app/verify.mjs'
const dir=path.join(home,'docs')
const read=name=>readJson(path.join(dir,name+'.json'))
await verify(dir,{published:true})
const extract=await read('extract-receipt'), deliver=await read('deliver-receipt')
const trace=await read('trace'), source=await read('source')
const run=await read('verified'), scores=await read('summary'), browser=await read('browser')
const alternatives=await read('alternatives')
const reasons=await read('reasons')
assert.deepEqual(reasons.languages.zh,reasons.languages.en)
const more=await readJson(path.join(home,'evaluation/release/phrase-trace.json'))
const match=more.predictions.find(p=>p.id==='T23')
const miss=scores.sentences.heldOut.errors.find(r=>r.id===match.id)
assert.equal(match.action,miss.got)
assert.equal(scores.sourceHash,await fileHash(path.join(dir,'input.xlsx')))
assert.equal(source.sha256,run.sourceHash)
assert.equal(run.mode,'local')
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const tag=(ref,text)=>'<a href="'+esc(ref)+'">'+esc(text)+'</a>'
const short=v=>esc(v).slice(0,12)+'…'
const counter=(number,title)=>'<div class="stat"><strong>'+esc(number)+'</strong><span>'+esc(title)+'</span></div>'
const stage=(id,n,t,heading,p,inside,foot)=>'<section id="'+id+'"><div class="rule"><b>ROOM FOR STUDY</b><strong>'+n+' / 05 &nbsp; · &nbsp; '+t+'</strong></div><h2>'+heading+'</h2><p class="lede">'+p+'</p>'+inside+'<div class="foot">'+foot+'</div></section>'
const raw=(left,right)=>'<div class="duo"><div>'+left+'</div><div>'+right+'</div></div>'
const sourceView=(r,i)=>'<a class="source" href="images/source-'+i+'.png"><img src="images/source-'+i+'.png" alt="'+esc(r.name)+' timetable, five columns and eight rows. The local legend follows."/><span class="focus" aria-hidden="true"></span><span class="target" aria-hidden="true">E11–E12</span></a>'
const input=stage('input','01','INPUT','Same fill, opposite rules.',
  'Wednesday, 14:00–16:00. No reservation. Look at column E and the two local keys. Which room can a student use for both hours?',
  raw(...source.rooms.map(sourceView))+'<div class="pair">'+source.rooms.map(r=>'<div><b>'+esc(r.name)+'</b> &nbsp; '+esc(r.legend[0].text)+'</div>').join('')+'</div>',
  tag('input.xlsx','Download the fictional workbook')+'<span>Rendered from the .xlsx · dark outlines added for orientation</span>'+tag('source.json','80 extracted cells ↗'))
const pRow=p=>'<tr><td><strong>'+esc(p.id)+'</strong></td><td lang="zh-Hans">'+esc(p.text)+'</td>'+p.readings.map(r=>'<td class="reply">'+esc(r.raw)+'<small>'+r.durationMs+' ms</small></td>').join('')+'<td><b class="label '+p.action+'">'+esc(p.action)+'</b></td></tr>'
const info=trace.info
const prediction=stage('model','02','LOCAL SPARK','Nine sentences, two questions each.',
  'Only the Chinese notice goes to Spark. Sheet names, fills, coordinates and the evaluation key stay outside the prompt.',
  '<div class="hardware"><div><b>'+esc(info.model.repo)+'</b><br>'+esc(info.hardware)+'</div><div>Q8_0 · T = 0 · seed '+info.params.seed+'<br>Revision '+short(info.model.revision)+' · 4,096 context</div></div>'+
  '<div class="scroll"><table><thead><tr><th>Key</th><th>Original notice</th><th>desk</th><th>rights</th><th>Decision</th></tr></thead><tbody>'+
    trace.predictions.map(pRow).join('')+'</tbody></table></div>'+
  '<p class="note">S1:C17 &nbsp; “D” means book. “不可用” means closed. The nine slots using this meeting notice stay under review.</p>',
  tag('trace.json','Open both prompts and all replies')+'<span>Duration per call includes client overhead</span>'+tag('rooms.json','See mapped slots ↗'))
const manifest=r=>'<div class="receipt"><h3>'+esc(r.operation)+'</h3><p>READ</p>'+r.inputs.map(entry=>'<div class="file"><span>'+esc(entry.file)+'</span><code>'+short(entry.sha256)+'</code></div>').join('')+
  '<p>WRITE</p>'+r.outputs.map(entry=>'<div class="file"><span>'+tag(entry.file,entry.file)+'</span><code>'+short(entry.sha256)+'</code></div>').join('')+'</div>'
const timings=Object.entries(run.timingMs)
const harness=stage('harness','03','SPARKACEHARNESS','The file checks run on disk.',
  'StructuredSkillExecutor snapshots each input, checks the declared operations and records the output hashes. The runner rechecks the files before handoff.',
  '<div class="stats">'+timings.map(([k,v])=>counter((v/1000).toFixed(3)+' s',k)).join('')+'</div>'+
  raw(manifest(extract),manifest(deliver))+
  '<p class="note"><b>Change test passed.</b> An edit to a scratch copy between prepare and write caused the Harness to refuse extraction. No source.json was created.</p>',
  tag('extract-receipt.json','Extract receipt')+tag('deliver-receipt.json','Delivery receipt')+tag('verified.json','File checks')+tag('engine-tests.txt','Failure tests ↗'))
const answer=stage('answer','04','HANDOFF','North 203, both hours.',
  'The printed guide works without color. On the interactive board, choose English, use the arrow keys and press Enter to inspect a cell. This is a static timetable, with no live seat counts.',
  '<div class="actions">'+tag('index.html','Open the board →')+tag('print.pdf','One-page PDF')+tag('schedule.md','Text version')+'</div>'+
  '<div class="routing">'+source.rooms.map((r,i)=>'<div><h3>'+esc(r.name)+'</h3><code>E11 + E12 → B16 → C16</code><p lang="zh-Hans">'+esc(r.legend[0].text)+'</p><b class="big '+(i?'closed':'walk')+'">'+(i?'× Class only':'✓ Walk in')+'</b></div>').join('')+'</div>'+
  '<p class="note"><b>What if you need to start an hour earlier?</b> At 13:00 on Wednesday no single room covers both hours. The board offers 14:00 in North 203 or 09:00 on Thursday in South 106. Both options keep the full two hours. You can return to your first request. '+tag('images/alternatives.png','See the choices ↗')+'</p>'+
  '<p class="note"><b>Which rule prevents a four-hour visit?</b> Tuesday at 11:00 needs confirmation in both rooms. South requires a booking at 13:00 and North at 14:00. The cards take you to those rules even though 11:00 is still unresolved. '+tag('images/reasons.png','See the booking rules ↗')+' '+tag('reasons.json',reasons.languages.en.cards+' card checks in each language ↗')+'</p>'+
  '<p>Try South D8 for a conflict. Or open the nine disagreements and mark the meeting notice closed. The choices reflect your edits immediately. Reload to restore the original rules.</p>',
  '<span>Tested offline in Edge '+esc(browser.browser)+'</span>'+tag('browser.json','Keyboard, print and screens ↗')+tag('alternatives.json',alternatives.original.switchedAndRestored+' selection and return checks ↗'))
const scoreRow=(n,r)=>'<tr><td>'+n+'</td><td><strong>'+r.exact+' / '+r.total+'</strong></td><td>'+r.trueWalk+' / '+r.expectedWalk+'</td><td>'+r.falseWalk+'</td><td>'+r.deferred+'</td></tr>'
const check=stage('check','05','VERIFICATION','What the board missed.',
  'The final pair deferred a nine-cell meeting block. Both prompts also made the same mistake on a separate cancellation notice.',
  '<div class="scroll"><table><thead><tr><th>Designed sample</th><th>Exact</th><th>Walk-ins found</th><th>False walk-ins</th><th>Check</th></tr></thead><tbody>'+
  scoreRow('Reuse first key everywhere',scores.boards.global)+scoreRow('Sheet keys · first prompts',scores.boards.first)+scoreRow('Sheet keys · final prompts',scores.boards.delivered)+
  scoreRow('40 held-out sentences',scores.sentences.heldOut)+'</tbody></table></div>'+
  '<div class="miss"><b>Shared error · '+esc(match.id)+'</b><p lang="zh-Hans">'+esc(match.text)+'</p><span>Raw '+esc(match.readings[0].raw)+' / '+esc(match.readings[1].raw)+' → '+esc(miss.got)+'. Expected '+esc(miss.expected)+'. Existing reservations were cancelled.</span></div>'+
  '<p class="note"><b>'+scores.queries.setsExact+' / '+scores.queries.queries+' walk-in queries matched.</b> Only '+scores.queries.hasWalk+' had a qualifying room. A closure and a deferral both exclude a room, so this check alone would miss the nine mistakes.</p>',
  tag('summary.json','Exact counts and errors')+'<span>One synthetic week, no population estimate</span>'+tag('browser.json','Browser test ↗'))
const css=await fs.readFile(path.join(home,'evaluation/tour.css'),'utf8')
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Room for Study · Follow a cell</title><style>'+css+'</style></head><body>'+
  '<nav>'+tag('#input','01 Input')+tag('#model','02 Spark')+tag('#harness','03 Harness')+tag('#answer','04 Handoff')+tag('#check','05 Checks')+tag('index.html','Try it →')+'</nav>'+
  '<main>'+[input,prediction,harness,answer,check].join('')+'</main></body></html>'
await fs.writeFile(path.join(dir,'tour.html'),html+'\n')
