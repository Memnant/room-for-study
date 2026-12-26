// Local inference goes through the pinned SparkACEHarness runtime. No external model endpoint.
import fs from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import os from 'node:os'

export const model = {
  repo: 'XHToken/Spark-X2.6-1.7B-GGUF', revision: '547ea7e236a6021ff027eab8e393f1bc38b6de81',
  file: 'Spark-X2.6-1.7B-Q8_0.gguf', sha256: '8d96279c95ae2be111576f3f599880598be0922efee15069b4d7e4dd96ef6ed4',
  bytes: 1820113440
}
export const harnessRef = '241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6'
export const home = fileURLToPath(new URL('../', import.meta.url))
export const harness = path.resolve(process.env.SPARK_ROOT || path.resolve(home, '../spark-ace-harness'))
export const imported = file => import(pathToFileURL(path.join(harness, 'packages/core/src', file)).href)
export const readJson = async f => JSON.parse(await fs.readFile(f,'utf8'))
export async function fileHash(f) {
  const h = createHash('sha256')
  for await (const bytes of createReadStream(f)) h.update(bytes)
  return h.digest('hex')
}
export const params = {temperature:0, seed:20270104, max_tokens:8, stream:false,
  chat_template_kwargs: {enable_thinking:false}, cache_prompt:true}
const id = 'spark-x2.6-1.7b-q8'

export async function withSpark(fn) {
  const filename = path.resolve(process.env.SPARK_MODEL || path.join(home, 'work', model.file))
  if ((await fs.stat(filename)).size!==model.bytes || (await fileHash(filename))!==model.sha256)
    throw new Error('Expected the pinned official 1.7B Q8_0 GGUF. Check the filename and checksum.')
  const {LlamaRuntime} = await imported('model/llama-runtime.js')
  const platform = process.platform+'-'+process.arch
  const base = path.join(harness, 'resources/local-model')
  const pin = await readJson(path.join(base, 'runtime.json'))
  const directory = path.join(base, 'runtime', platform)
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'study-local-'))
  const runner = new LlamaRuntime({directory, root, pin})
  const device = process.env.SPARK_DEVICE || (platform==='win32-x64'?'Vulkan0':'none')
  const settings = {device, gpuLayers:device==='none'?0:99, threads:6,
    contextWindow:4096, outputTokenLimit:128, idleSeconds:120}
  try {
    const devices = await runner.devices()
    const hardware = devices.split('\n').find(s=>s.trim().startsWith(device+':'))?.split('(')[0].trim()
    if(device!=='none' && !hardware) throw new Error('Device missing. Try SPARK_DEVICE=none (CPU).')
    const rt = await runner.start({model:{id}, filename, settings, cacheRamMiB:128,
      extra:['--jinja','--reasoning','off'], signal:AbortSignal.timeout(150000)})
    const info = {model, platform, harnessRef, runtime:(await readJson(path.join(directory,'runtime-manifest.json'))).commit,
      runtimeArchive:pin.targets[platform].sha256, device:rt.device, hardware: hardware || os.cpus()[0].model,
      node:process.version, settings, params, reasoning:'off', slots:1, cacheRamMiB:128}
    // The bearer value is created and destroyed by the local runtime. It never enters a file.
    const origin = new URL(rt.baseURL)
    if (origin.hostname!=='127.0.0.1' || origin.protocol!=='http:') throw new Error('Expected loopback')
    async function ask(system,phrase,grammar) {
      const messages = [{role:'system',content:system},{role:'user',content:JSON.stringify({text:phrase})}]
      const start = performance.now()
      const res = await fetch(rt.baseURL+'/chat/completions', {
        method:'POST', signal:AbortSignal.timeout(60000), redirect:'error',
        headers:{'content-type':'application/json',authorization:'Bearer '+rt.token},
        body:JSON.stringify({model:id,messages,grammar,...params})
      })
      if(!res.ok) throw new Error('Local inference returned HTTP '+res.status+' '+(await res.text()).slice(0,240))
      const result=await res.json()
      const choice=result.choices?.[0]
      return {raw:choice?.message?.content??'',stop:choice?.finish_reason??'missing',
        promptTokens:result.usage?.prompt_tokens??null,completionTokens:result.usage?.completion_tokens??null,
        durationMs:Math.round(performance.now()-start)}
    }
    return await fn(ask,info)
  } finally {
    await runner.stop()
    await fs.rmdir(root).catch(()=>{})
  }
}
