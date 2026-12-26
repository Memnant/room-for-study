import path from 'node:path'
import fs from 'node:fs/promises'
import {withSpark,home,readJson,fileHash} from '../app/spark.mjs'
import {prompts,interpret} from '../app/interpret.mjs'
import {write} from '../app/probe.mjs'

const extra=path.join(home,process.argv[3]==='extra'?'evaluation/extra.json':'evaluation/phrases.json')
const entries=(await readJson(extra)).map(({id,phrase})=>({id,text:phrase}))
const dir=path.resolve(process.argv[2] || 'runs/phrases-01')
await fs.mkdir(path.dirname(dir),{recursive:true})
await fs.mkdir(dir)
await withSpark(async (ask,info)=>{
  const predictions=await interpret(ask,entries)
  await write(dir,'phrase-trace.json',{info,prompts,sourceHash:await fileHash(extra),predictions})
  console.log('Stored',predictions.length,'pairs of readings')
})
