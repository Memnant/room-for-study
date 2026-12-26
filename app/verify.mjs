import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {fileHash,readJson,params,model,harnessRef,home} from './spark.mjs'
import {prompts,decide} from './interpret.mjs'
import {sourceFiles,outputFiles} from './harness.mjs'

const names={walk:'可直接去',book:'须预约',closed:'不开放',check:'待确认'}
const reason={agreed:'两次判断一致',unclear:'原文未给出确定安排',disagree:'模型两次判断有分歧',
  invalid:'模型输出不完整',missing:'原格没有填色',unsupported:'不支持这种填色',unknown:'本表图例没有这种填色',conflict:'同色对应多条不同说明'}
export function checkTrace(trace,source){
  assert.equal(trace.sourceHash,source.sha256,'Trace and workbook differ')
  assert.deepEqual(trace.prompts,prompts,'Prompt mismatch')
  assert.deepEqual(trace.info.model,model,'Model mismatch')
  assert.deepEqual(trace.info.params,params,'Sampling settings mismatch')
  assert.equal(trace.info.harnessRef,harnessRef)
  const legends=source.rooms.flatMap(r=>r.legend)
  assert.equal(trace.predictions.length,legends.length)
  const cache=new Map()
  for (const [i,p] of trace.predictions.entries()){
    const e=legends[i]
    assert.equal(p.id,e.id)
    assert.equal(p.text,e.text)
    assert.deepEqual(decide(p.readings),{action:p.action,reason:p.reason},'Invalid prediction')
    if(cache.has(p.text)) assert.deepEqual(cache.get(p.text),p.readings,'Repeated text changed')
    else cache.set(p.text,p.readings)
  }
}
// Independently rebuild every slot in JS. No key or expected answer file is used here.
export function checkBoard(source,trace,board,text){
  checkTrace(trace,source)
  assert.equal(board.sha256,source.sha256)
  assert.equal(board.week,source.week)
  assert.equal(board.demo,source.rooms.some(r=>r.demo))
  assert.equal(board.slots,source.slots)
  assert.equal(board.rooms.length,source.rooms.length)
  assert.deepEqual(board.info,trace.info)
  assert.deepEqual(board.prompts,Object.fromEntries(prompts.map(p=>[p.id,p.labels])))
  const lines=text.split(/\r?\n/).filter(s=>/^- \d\d:00–/.test(s))
  assert.equal(lines.length,source.slots,'Lost or extra lines in text schedule')
  const answers=new Map(trace.predictions.map(p=>[p.id,p]))
  const counts={walk:0,book:0,closed:0,check:0}
  let checked=0
  for (const [index,sheet] of source.rooms.entries()) {
    const room=board.rooms[index]
    assert.equal(room.name,sheet.name)
    assert.deepEqual(room.dates,sheet.dates)
    assert.deepEqual(room.legend,sheet.legend.map(l=>({...l,...answers.get(l.id)})))
    assert.equal(room.slots.length,40)
    assert.equal(sheet.slots.length,40)
    const byCell=new Map(sheet.slots.map(slot=>[slot.cell,slot]))
    const exported=new Map(room.slots.map(slot=>[slot.cell,slot]))
    for (let day=0;day<5;day++) for (let hour=9;hour<17;hour++) {
      const cell='CDEFG'[day]+(hour-3)
      const slot=byCell.get(cell)
      assert.equal(slot.day,day)
      assert.equal(slot.hour,hour)
      const links=sheet.legend.filter(e=>e.fill===slot.fill)
      const refs=links.map(e=>e.id)
      let result={action:'check',reason:'unknown'}
      if(slot.fill==null) result.reason='missing'
      else if(slot.fill==='?') result.reason='unsupported'
      else if(links.length && links.some(e=>e.text!==links[0].text)) result.reason='conflict'
      else if(links.length) result=decide(answers.get(links[0].id).readings)
      assert.deepEqual(exported.get(cell),{...slot,refs,...result},'Inconsistent slot '+room.name+'!'+cell)
      const label=String(hour).padStart(2,'0')+':00–'+(hour+1)+':00'
      const cite='S'+(index+1)+'!'+cell
      const notes=links.map(e=>e.cell).join('、')||'无'
      assert.equal(lines[checked],'- '+label+' · '+names[result.action]+' · '+cite+' · 本表图例 '+notes+' · '+reason[result.reason])
      counts[result.action]++
      checked++
    }
  }
  assert.equal(checked,source.slots)
  assert.equal(board.review,counts.check)
  return {checked,counts,textRows:lines.length}
}
// Compare the complete inventory with the operation contract. A subset of
// correct files does not account for the whole delivery.
function checkInventory(receipt,step,contract) {
  const files=step==='extract'?sourceFiles:outputFiles
  assert.equal(receipt.operation,step)
  assert.equal(receipt.version,contract.version)
  assert.deepEqual(receipt.parameters,files,step+' parameter list')
  const permitted=receipt.authorized
  assert.ok(permitted.every(p=>p.operation===step&&['read','write'].includes(p.tool)))
  for(const [tool,list] of [['read','inputs'],['write','outputs']]){
    const expected=contract.operations[step][tool+'s'].map(k=>files[k]).sort()
    const recorded=receipt[list].map(e=>e.file).sort()
    const allowed=permitted.filter(p=>p.tool===tool).flatMap(p=>p.files).sort()
    assert.deepEqual(recorded,expected,step+' '+list+' inventory')
    assert.deepEqual(allowed,expected,step+' '+tool+' authorizations')
  }
}
export async function verify(dir,{published=false}={}) {
  const file=f=>path.join(dir,f)
  const [source,trace,board]=await Promise.all(['source.json','trace.json','rooms.json'].map(f=>readJson(file(f))))
  assert.equal(await fileHash(file('input.xlsx')),source.sha256)
  const text=await fs.readFile(file('schedule.md'),'utf8')
  const page=await fs.readFile(file('index.html'),'utf8')
  const template=await fs.readFile(path.join(home,'app/template.html'),'utf8')
  const found=page.match(/<script id="board" type="application\/json">([^\r\n]*)<\/script>/)
  assert.ok(found,'Missing board data')
  assert.deepEqual(JSON.parse(found[1]),board,'Embedded data mismatch')
  assert.ok(!found[1].includes('<'))
  assert.ok(page===template.replace('@@BOARD@@',()=>found[1]),'Changed template')
  const contract=await readJson(path.join(home,'skill/operations.json'))
  for (const step of ['extract','deliver']) {
    const receipt=await readJson(file(step+'-receipt.json'))
    checkInventory(receipt,step,contract)
    for (const entry of [...receipt.inputs,...receipt.outputs]) {
      assert.equal(path.basename(entry.file),entry.file)
      const location=published && entry.file==='template.html'?path.join(home,'app/template.html'):file(entry.file)
      assert.equal(await fileHash(location),entry.sha256,'Receipt mismatch for '+entry.file)
    }
  }
  return {...checkBoard(source,trace,board,text),embeddedBoard:true,receiptsVerified:true}
}
