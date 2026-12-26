import path from 'node:path'
import assert from 'node:assert/strict'
import {home,fileHash,readJson} from '../app/spark.mjs'
import {verify} from '../app/verify.mjs'

const dir=path.resolve(process.argv[2]||'docs')
const read=name=>readJson(path.join(home,'evaluation',name))
const local=name=>readJson(path.join(dir,name))
const source=await local('source.json'), board=await local('rooms.json'), trace=await local('trace.json')
const key=await read('key.json')
const first=await read('first/trace.json'), frozen=await read('release/trace.json')
const records=await verify(dir,{published:path.relative(dir,path.join(home,'docs'))===''})
assert.equal(source.sha256,await fileHash(path.join(home,'sample/study-week.xlsx')))
assert.equal(key.week,source.week)
function score(pairs){
  const count=f=>pairs.filter(f).length
  return {
    total:pairs.length,
    exact:count(p=>p.expected===p.got),
    falseWalk:count(p=>p.got==='walk'&&p.expected!=='walk'),
    trueWalk:count(p=>p.got==='walk'&&p.expected==='walk'),
    expectedWalk:count(p=>p.expected==='walk'),
    deferred:count(p=>p.got==='check'),
    expectedCheck:count(p=>p.expected==='check'),
    errors:pairs.filter(p=>p.got!==p.expected)
  }
}
function readBoth(t,p){
  return t.prompts.map((q,i)=>{
    const r=p.readings[i]
    return r.prompt===q.id&&r.stop==='stop' ? q.labels[r.raw.trim()]??null : null
  })
}
function merged([a,b]){return a&&a===b?a:'check'}
function phrased(t,examples){
  assert.equal(t.predictions.length,examples.length)
  const pairs=t.predictions.map((p,i)=>{
    const entry=examples[i]
    assert.equal(entry.id,p.id)
    assert.equal(entry.phrase,p.text)
    const readings=readBoth(t,p)
    assert.equal(merged(readings),p.action)
    return {id:p.id,expected:entry.gold,got:p.action,readings}
  })
  return {...score(pairs),agree:pairs.filter(x=>x.readings[0]===x.readings[1]).length}
}
const old=await read('first/phrase-trace.json')
const chosen=await read('development/comparison.json')
const extra=await read('release/phrase-trace.json')
const phrases=await read('phrases.json')
const candidate=trace.prompts.map(p=>chosen.results.find(r=>r.prompt.id===p.id))
assert.deepEqual(candidate.map(q=>q.prompt),trace.prompts)
const dev={prompts:trace.prompts,predictions:phrases.map(({id,phrase},i)=>{
  const readings=candidate.map(c=>({prompt:c.prompt.id,...c.readings[i]}))
  return {id,text:phrase,readings,action:merged(readBoth(trace,{readings}))}
})}
const secondary=await read('extra.json')
assert.equal(extra.sourceHash,await fileHash(path.join(home,'evaluation/extra.json')))
for (const item of [old,chosen])assert.equal(item.sourceHash,await fileHash(path.join(home,'evaluation/phrases.json')))
for (const t of [first,frozen,trace])assert.equal(t.sourceHash,source.sha256)
for(const t of [first,frozen,old,extra,chosen])assert.deepEqual(t.info.model,trace.info.model)
const firstMap=new Map(source.rooms[0].legend.map((e,i)=>[e.fill,key.codes[key.rooms[0].legend[i][0]]]))
const slots=source.rooms.flatMap((room,index)=>{
  const truth=key.rooms[index]
  assert.equal(room.name,truth.name)
  assert.deepEqual(room.legend.map(e=>e.text),truth.legend.map(x=>x[1]))
  return room.slots.map(s=>{
    const expected=key.codes[truth.rows[s.hour-9][s.day]]
    const matches=room.legend.filter(e=>e.fill===s.fill)
    const from=t=>{
      if(matches.length!==1)return 'check'
      const p=t.predictions.find(p=>p.id===matches[0].id)
      return merged(readBoth(t,p))
    }
    const item=board.rooms[index].slots.find(x=>x.cell===s.cell)
    assert.equal(item.action,from(trace))
    return {id:'S'+(index+1)+'!'+s.cell,expected,global:firstMap.get(s.fill)??'check',
      first:from(first),frozen:from(frozen),delivered:item.action}
  })
})
const metrics=Object.fromEntries(['global','first','frozen','delivered'].map(k=>[k,score(slots.map(s=>({id:s.id,expected:s.expected,got:s[k]})))]))
const same=(a,b)=>JSON.stringify(a.predictions.map(p=>readBoth(a,p)))===JSON.stringify(b.predictions.map(p=>readBoth(b,p)))
const notices=trace.predictions.map(p=>({id:p.id,readings:readBoth(trace,p)}))
let setsExact=0,queries=0,hasWalk=0
for(let d=0;d<5;d++)for(let h=9;h<17;h++)for(let n=1;n<=17-h;n++){
  const expected=key.rooms.filter(r=>r.rows.slice(h-9,h-9+n).every(row=>row[d]==='D')).map(r=>r.name)
  const got=board.rooms.filter(r=>r.slots.filter(s=>s.day===d&&s.hour>=h&&s.hour<h+n&&s.action==='walk').length===n).map(r=>r.name)
  queries++
  setsExact+=JSON.stringify(got)===JSON.stringify(expected)
  hasWalk+=expected.length>0
}
const stats=await local('verified.json')
const result={mode:stats.mode,sourceHash:source.sha256,matchesFrozenReadings:same(frozen,trace),
  counts:records.counts,notices:noticeStats(),boards:metrics,
  sentences:{first:phrased(old,phrases),development:phrased(dev,phrases),heldOut:phrased(extra,secondary)},
  queries:{queries,hasWalk,setsExact},timingMs:stats.timingMs}
function noticeStats(){
  return {compared:notices.length,agree:notices.filter(x=>x.readings[0]===x.readings[1]).length,
    calls:2*new Set(trace.predictions.map(p=>p.text)).size,
    disagreement:notices.filter(x=>x.readings[0]!==x.readings[1]).map(x=>x.id)}
}
console.log(JSON.stringify(result,null,2))
