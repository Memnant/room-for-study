import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {home,fileHash,readJson,imported} from './spark.mjs'
import {write,setup,predict} from './probe.mjs'
import {outputFiles} from './harness.mjs'
import {verify,checkTrace} from './verify.mjs'

const args=process.argv.slice(2)
if(args.length!==2 && !(args.length===4 && args[2]==='--replay')){
  console.error('Usage: node app/run.mjs input.xlsx NEW_RUN_DIR [--replay saved-trace.json]')
  process.exit(2)
}
const [input,dir]=args.slice(0,2).map(f=>path.resolve(f))
const start=performance.now()
const file=f=>path.join(dir,f)
const {api,source}=await setup(input,dir)
const extracted=performance.now()
console.log('1 · SparkACEHarness extracted',source.slots,'slots in',source.rooms.length,'rooms')
const replay=args.length===4
const trace=replay?await readJson(args[3]):await predict(source,dir)
checkTrace(trace,source)
if(replay) await write(dir,'trace.json',trace)
const inferred=performance.now()
console.log('2 ·',replay?'REPLAY, no inference':trace.info.hardware)
for (const p of trace.predictions) console.log('   ',p.id,p.readings.map(r=>r.raw).join(' / '),'→',p.action,p.reason)
await fs.copyFile(path.join(home,'app/template.html'),file('template.html'),fs.constants.COPYFILE_EXCL)
const {record}=await api.doStep('deliver',outputFiles)
await write(dir,'deliver-receipt.json',record)
const delivered=performance.now()
console.log('3 · SparkACEHarness checked files and recorded',record.outputs.length,'outputs')
const {extractDates,ungroundedDateProblem}=await imported('policy/delivery-check.js')
const md=file('schedule.md')
for(const problem of [api.deliverableProblem(md),
      ungroundedDateProblem(md,extractDates(JSON.stringify(source)))]) if(problem) throw new Error(problem)
const report=await verify(dir)
assert.equal(await fileHash(input),source.sha256,'Original workbook changed during run')
const end=performance.now()
const timingMs={extract:Math.round(extracted-start),[replay?'replay':'inference']:Math.round(inferred-extracted),
  deliver:Math.round(delivered-inferred),verify:Math.round(end-delivered),total:Math.round(end-start)}
const stats={version:1,mode:replay?'replay':'local',sourceHash:source.sha256,timingMs,
  originalUnchanged:true,markdownPassed:true,datesGrounded:true,...report}
await write(dir,'verified.json',stats)
console.log('4 ·',stats)
console.log('Open',file('index.html'))
