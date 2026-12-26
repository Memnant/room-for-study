// Independently rank every in-range room interval by the recorded slot states.
// This tests the displayed explanation, not the model's classification accuracy.
import assert from 'node:assert/strict'
import path from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {readJson} from '../app/spark.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const root=path.resolve(process.argv[2]||'docs')
const board=await readJson(path.join(root,'rooms.json'))
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||undefined})
const issues=[]
const results={browser:browser.version(),offline:true,languages:{}}
try{
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:900}})
  page.on('pageerror',e=>issues.push(e.message))
  page.on('request',req=>{if(!req.url().startsWith('file:'))issues.push('unexpected request')})
  await page.goto(pathToFileURL(path.join(root,'index.html')).href)
  for(const lang of ['zh','en']){
    if(lang==='en')await page.click('#language')
    const view=await page.evaluate(()=>{
      const q=s=>document.querySelector(s)
      const rows=[]
      for(let d=0;d<5;d++)for(let h=9;h<17;h++)for(let n=1;n<=17-h;n++){
        for(const [id,v] of [['day',d],['hour',h],['length',n]])q('#'+id).value=String(v)
        q('#length').dispatchEvent(new Event('change',{bubbles:true}))
        rows.push({d,h,n,answer:q('#result').textContent,tip:q('#exp').textContent,
          rooms:[...document.querySelectorAll('#boards article')].map(a=>({
            cite:a.querySelector('.cite button').textContent.split(' ')[0],
            status:a.querySelector('.badge').classList[1]
          }))})
      }
      return rows
    })
    const stats={queries:view.length,cards:0,knownBlockInEveryRoom:0,needsConfirmation:0,walkIn:0,prioritisedCards:0,affectedQueries:0}
    for(const {d,h,n,answer,tip,rooms} of view){
      const prior=stats.prioritisedCards
      const walk=[],uncertain=[]
      for(const [i,room] of board.rooms.entries()){
        const slots=room.slots.filter(s=>s.day===d&&s.hour>=h&&s.hour<h+n)
        assert.equal(slots.length,n)
        const rank={walk:2,check:1,book:0,closed:0}
        const first=slots.toSorted((a,b)=>rank[a.action]-rank[b.action]||a.hour-b.hour)[0]
        const initial=slots.find(s=>s.action!=='walk')
        if(initial?.action==='check'&&rank[first.action]===0)stats.prioritisedCards++
        if(first.action==='walk')walk.push(room.name)
        if(first.action==='check')uncertain.push(room.name)
        const at=lang+' '+d+' '+h+' '+n+' '+room.name
        assert.equal(rooms[i].cite,first.cell,at)
        assert.equal(rooms[i].status,first.action,at)
        stats.cards++
      }
      if(walk.length){stats.walkIn++;assert.equal(answer,walk.join(' / '));continue}
      if(prior!==stats.prioritisedCards)stats.affectedQueries++
      assert.equal(answer,lang==='zh'?'暂无匹配教室':'No match')
      if(uncertain.length)stats.needsConfirmation++
      else stats.knownBlockInEveryRoom++
      for(const {name} of board.rooms)assert.equal(tip.includes(name),uncertain.includes(name))
    }
    assert.equal(stats.queries,180)
    assert.equal(stats.cards,360)
    assert.equal(stats.walkIn,38)
    assert.equal(stats.knownBlockInEveryRoom,84)
    assert.equal(stats.needsConfirmation,58)
    assert.equal(stats.affectedQueries,43)
    assert.equal(stats.prioritisedCards,46)
    results.languages[lang]=stats
    for(const [n,north,south] of [[1,'D8','D8'],[4,'D11','D10']]){
      await page.selectOption('#day','1')
      await page.selectOption('#hour','11')
      await page.selectOption('#length',String(n))
      for(const [i,ref] of [north,south].entries()){
        const btn=page.locator('#boards .cite button').nth(i)
        assert.ok((await btn.innerText()).startsWith(ref))
        await btn.click()
        assert.match(await page.locator('#dialogLabel').innerText(),new RegExp(ref))
        await page.click('#dismiss')
        assert.equal(await btn.evaluate(el=>document.activeElement===el),true)
      }
      if(process.argv[3]&&n===4){
        await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)})
        await page.screenshot({path:path.join(process.argv[3],lang+'-reasons.png')})
      }
    }
  }
  assert.deepEqual(issues,[])
  console.log(JSON.stringify(results,null,2))
}finally{await browser.close()}
