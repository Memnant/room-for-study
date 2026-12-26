import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {withSpark,home,readJson,fileHash} from './spark.mjs'
import {prompts,interpret} from './interpret.mjs'
import {executor,sourceFiles} from './harness.mjs'

export async function setup(input, work) {
  if(path.extname(input).toLowerCase()!=='.xlsx') throw new Error('Use .xlsx input')
  const st=await fs.stat(input)
  if(!st.isFile() || st.size>8_000_000) throw new Error('Expected an .xlsx below 8 MB')
  await fs.mkdir(path.dirname(work),{recursive:true})
  // Never reuse a run directory. Receipts and approvals cannot overwrite previous work.
  await fs.mkdir(work)
  const excel=path.join(work,sourceFiles.book)
  await fs.copyFile(input,excel,fs.constants.COPYFILE_EXCL)
  const api=await executor(work)
  const problem=api.deliverableProblem(excel)
  if(problem) throw new Error(problem)
  const {record}=await api.doStep('extract',sourceFiles)
  const source=await readJson(path.join(work,'source.json'))
  assert.equal(source.sha256,await fileHash(input))
  await write(work,'extract-receipt.json',record)
  return {api,source}
}
export async function write(dir,name,v) {
  await fs.writeFile(path.join(dir,name),JSON.stringify(v,null,2)+'\n',{flag:'wx'})
}
export async function predict(source,dir) {
  const entries=source.rooms.flatMap(room=>room.legend.map(({id,text})=>({id,text})))
  const warm=performance.now()
  return withSpark(async(ask,info)=>{
    const startupMs=Math.round(performance.now()-warm)
    const predictions=await interpret(ask,entries)
    const trace={sourceHash:source.sha256,info,prompts, predictions, startupMs}
    await write(dir,'trace.json',trace)
    return trace
  })
}
