import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {checkTrace,checkBoard,verify} from '../app/verify.mjs'
import {decide,interpret,prompts} from '../app/interpret.mjs'
import {home,fileHash,readJson,imported} from '../app/spark.mjs'
import {setup,write} from '../app/probe.mjs'
import {executor,sourceFiles,outputFiles} from '../app/harness.mjs'

const sample=path.join(home,'sample/study-week.xlsx')
const json=path.join(home,'evaluation/release/trace.json')
const file=(dir,f)=>path.join(dir,f)
const trace=await readJson(json)
const sandbox=async t=>{
  const dir=await fs.mkdtemp(path.join(tmpdir(),'room-check-'))
  t.after(async()=>fs.rm(dir,{recursive:true,force:true}))
  return dir
}
test('Two valid readings are needed, including a matching prompt and normal stop',async()=>{
  const pair=structuredClone(trace.predictions[0].readings)
  assert.deepEqual(decide(pair),{action:'walk',reason:'agreed'})
  for (const bad of [[],null,[pair[0]],pair.toReversed(),[pair[0],{...pair[1],stop:'length'}],
    [null,pair[1]],[{...pair[0],raw:'toString'},pair[1]]]){
    assert.deepEqual(decide(bad),{action:'check',reason:'invalid'})
  }
  pair[0].raw='A'
  assert.deepEqual(decide(pair),{action:'check',reason:'disagree'})
})
test('Two calls per distinct sentence. The model cannot see locations or fills',async()=>{
  const calls=[]
  const stub=async (...args)=>{
    calls.push(args)
    return {raw:args[0]===prompts[0].system?'B':'可用',stop:'stop'}
  }
  const values=await interpret(stub,[{id:'S1:C16',text:'example',fill:'#f1ffff'},{id:'S2:C17',text:'example'}])
  assert.deepEqual(calls,prompts.map(p=>[p.system,'example',p.grammar]))
  assert.equal(values[0].action,'walk')
  assert.deepEqual(values[0].readings,values[1].readings)
})
test('Harness refuses a changed input after preparation, before write',async t=>{
  const dir=await sandbox(t)
  const api=await executor(dir)
  const copy=file(dir,sourceFiles.book)
  const before=await fileHash(sample)
  await fs.copyFile(sample,copy)
  let mutated=false
  await assert.rejects(api.doStep('extract',sourceFiles,async({tool})=>{
    if(tool==='write'){
      await fs.appendFile(copy,'test change to scratch copy only')
      mutated=true
    }
  }),/changed while awaiting approval/)
  assert.ok(mutated)
  await assert.rejects(fs.access(file(dir,'source.json')),{code:'ENOENT'})
  assert.equal(await fileHash(sample),before)
})
test('Real delivery checks reject empty notes and ungrounded dates',async t=>{
  const dir=await sandbox(t)
  const {deliverableProblem,extractDates,ungroundedDateProblem}=await imported('policy/delivery-check.js')
  const md=file(dir,'schedule.md')
  await fs.writeFile(md,'')
  assert.match(deliverableProblem(md),/empty/)
  await fs.writeFile(md,'Read this on 2034-10-01.')
  assert.match(ungroundedDateProblem(md,extractDates('2027-01-04'),new Date(2027,0,1)),/2034-10-01/)
})
test('Fresh replay → 80 slots, conflicting legends, a blank and an unusual fill',async t=>{
  const root=await sandbox(t)
  const dir=file(root,'run')
  const {source,api}=await setup(sample,dir)
  await assert.rejects(setup(sample,dir),{code:'EEXIST'})
  for (const op of [r=>{r.sourceHash='bad'},r=>r.predictions.pop(),
    r=>r.predictions[0].text='modified',r=>r.predictions[0].action='closed',
    r=>r.info.params.temperature=1,r=>r.prompts[0].labels.A='walk']){
    const altered=structuredClone(trace)
    op(altered)
    assert.throws(()=>checkTrace(altered,source))
  }
  await write(dir,'trace.json',trace)
  await fs.copyFile(file(home,'app/template.html'),file(dir,'template.html'))
  const {record}=await api.doStep('deliver',outputFiles)
  await write(dir,'deliver-receipt.json',record)
  const report=await verify(dir)
  assert.equal(report.checked,80)
  assert.equal(record.outputs.length,3)
  // Keep the delivered files intact. The two receipts must describe them all.
  for(const [op,issue] of [
    [r=>r.outputs.pop(),/outputs inventory/],
    [r=>r.inputs.push(r.inputs[0]),/inputs inventory/],
    [r=>r.authorized.pop(),/write authorizations/],
    [r=>r.parameters.view='elsewhere.html',/parameter list/]
  ]){
    const incomplete=structuredClone(record)
    op(incomplete)
    await fs.writeFile(file(dir,'deliver-receipt.json'),JSON.stringify(incomplete))
    await assert.rejects(verify(dir),issue)
  }
  await fs.writeFile(file(dir,'deliver-receipt.json'),JSON.stringify(record))
  assert.deepEqual(await verify(dir),report)
  const board=await readJson(file(dir,'rooms.json'))
  const md=await fs.readFile(file(dir,'schedule.md'),'utf8')
  const get=(i,addr)=>board.rooms[i].slots.find(x=>x.cell===addr)
  for(const cell of ['E11','E12']){
    assert.equal(get(0,cell).fill,get(1,cell).fill)
    assert.equal(get(0,cell).action,'walk')
    assert.equal(get(1,cell).action,'closed')
  }
  for (const [room,addr,why] of [[0,'F11','unknown'],[0,'C13','missing'],[1,'D8','conflict'],[1,'F13','conflict'],[0,'E6','disagree']]){
    assert.equal(get(room,addr).action,'check')
    assert.equal(get(room,addr).reason,why)
  }
  for (const op of [x=>x.rooms[0].slots.pop(), x=>x.rooms[0].slots[0].action='check',
      x=>x.rooms[1].legend[0].text='changed',x=>x.rooms[0].slots[1].refs=[]]){
    const edited=structuredClone(board)
    op(edited)
    assert.throws(()=>checkBoard(source,trace,edited,md))
  }
  assert.throws(()=>checkBoard(source,trace,board,md.replace(/^- \d\d:00.*$/m,'')),/Lost or extra/)
  await fs.appendFile(file(dir,'index.html'),'modified')
  await assert.rejects(verify(dir),/Changed template/)
})
test('The renderer re-reads the workbook, even if an inventory is edited before the next prepare',async t=>{
  const root=await sandbox(t)
  const dir=file(root,'run')
  const {source,api}=await setup(sample,dir)
  await write(dir,'trace.json',trace)
  await fs.copyFile(file(home,'app/template.html'),file(dir,'template.html'))
  source.rooms[0].slots[0].fill='#FFFFFF'
  await fs.writeFile(file(dir,'source.json'),JSON.stringify(source))
  await assert.rejects(api.doStep('deliver',outputFiles),/inventory is stale or modified/)
  for (const f of ['rooms.json','index.html','schedule.md']) await assert.rejects(fs.access(file(dir,f)),{code:'ENOENT'})
})
