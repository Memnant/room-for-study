import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {imported,home,harness,readJson, fileHash} from './spark.mjs'

export async function executor(workspace) {
  const {StructuredSkillExecutor}=await imported('skills/structured-executor.js')
  const {childEnvironment}=await imported('harness/process.js')
  const {deliverableProblem}=await imported('policy/delivery-check.js')
  const python=process.env.SPARK_PYTHON
  if(!python || !path.isAbsolute(python)) throw new Error('Set SPARK_PYTHON to the absolute path to Python with jsonschema')
  const skill={id:'study-room-access',executor:'operations.json'}
  const baseDirectory=path.join(home,'skill')
  const engine=new StructuredSkillExecutor({directory:path.join(harness,'resources/python')})
  const directory=await fs.realpath(workspace)
  const contract=await readJson(path.join(baseDirectory,skill.executor))
  const env=childEnvironment()
  const permissions=[]
  async function doStep(name,files,hook) {
    const op=contract.operations[name]
    const allowed={
      read:new Set(op.reads.map(k=>path.resolve(directory,files[k]))),
      write:new Set(op.writes.map(k=>path.resolve(directory,files[k])))
    }
    for (const f of [...allowed.read,...allowed.write]) {
      if(path.dirname(f)!==directory) throw new Error('Only files in the isolated run directory may be used')
      const st=await fs.lstat(f).catch(e=>{if(e.code!=='ENOENT') throw e})
      if(st?.isSymbolicLink()) throw new Error('Links in the run directory are not supported')
    }
    const authorize=async ({tool,targets,operation})=>{
      if(operation!==name || !allowed[tool] || !targets.length ||
          targets.some(t=>!allowed[tool].has(path.resolve(t)))) throw new Error('Unexpected access')
      permissions.push({operation,tool,files:targets.map(t=>path.basename(t))})
      if(hook) await hook({tool,targets,operation})
    }
    const {result,receipt}=await engine.execute({skill,baseDirectory,operation:name,
        parameters:files,directory,authorize,python,environment:env,signal:AbortSignal.timeout(45000)})
    assert.equal(receipt.operation,name)
    const portable = {}
    for (const kind of ['inputs','outputs','executor']){
      portable[kind]=receipt[kind].map(({path:p,sha256})=>({file:path.basename(p),sha256}))
    }
    for (const item of receipt.outputs) {
      assert.equal(await fileHash(item.path),item.sha256)
    }
    const record={operation:name,version:receipt.version,parameters:receipt.parameters,
        ...portable,authorized:permissions.filter(x=>x.operation===name)}
    return {summary:result,record}
  }
  return {doStep,deliverableProblem}
}

export const sourceFiles = {book:'input.xlsx',source:'source.json'}
export const outputFiles = {...sourceFiles, trace:'trace.json',page:'template.html',data:'rooms.json',guide:'schedule.md',view:'index.html'}
