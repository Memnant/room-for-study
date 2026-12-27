import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {readJson,home} from '../app/spark.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const dir=path.resolve(process.argv[2]||'docs')
const br=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,headless:true})
try{
  const page=await br.newPage({viewport:{width:1340,height:970},offline:true})
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('request',r=>{if (!r.url().startsWith('file:')) requests.push(r.url())})
  const url=pathToFileURL(path.join(dir,'index.html')).href
  const board=await readJson(path.join(dir,'rooms.json'))
  await page.goto(url)
  assert.equal(await page.locator('button.cell').count(),80)
  const cell=(room,addr)=>page.locator('#b'+room+'-'+addr)
  const result=()=>page.locator('#result').textContent()
  assert.equal(await result(),'北楼 203')
  assert.equal(await page.locator('.picked').count(),4)
  // The DOM must show all 80 labels exactly as delivered in the separate JSON file.
  const exported=board.rooms.flatMap((r,i)=>r.slots.map(s=>[i,s.cell,s.action]))
  assert.deepEqual(await page.locator('article').evaluateAll(items=>items.flatMap((r,i)=>
    [...r.querySelectorAll('.cell')].map(b=>[i,b.dataset.cell,b.dataset.status]))),exported)
  await cell(0,'E11').focus()
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'b0-E12')
  await page.keyboard.press('Enter')
  assert.match(await page.locator('#body').innerText(),/不用提前登记/)
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'b0-E12')
  await cell(1,'D8').click()
  assert.equal(await page.locator('#body .plaque').count(),2)
  assert.equal(await page.locator('#override').count(),0)
  await page.keyboard.press('Escape')
  for (const addr of ['F11','C13']){
    await cell(0,addr).click()
    assert.equal(await page.locator('#override').count(),0)
    assert.match(await page.locator('#body').innerText(),/请问值班员/)
    await page.keyboard.press('Escape')
  }
  const selectMode=name=>page.locator('#modes [data-mode="'+name+'"]').click()
  await selectMode('raw')
  const paints=await page.locator('.picked').evaluateAll(nodes=>nodes.map(x=>getComputedStyle(x).backgroundColor))
  assert.equal(new Set(paints).size,1)
  await selectMode('gray')
  assert.equal(await cell(1,'E12').evaluate(n=>getComputedStyle(n).filter),'grayscale(1)')
  await selectMode('mono')
  assert.equal(await cell(0,'E11').innerText(),'直接去')
  assert.equal(await cell(1,'E11').innerText(),'不开放')
  await selectMode('words')
  await page.locator('#issues [data-reason="disagree"]').click()
  assert.match(await page.locator('#body').innerText(),/系里借去开会/)
  await page.selectOption('#override','closed')
  await page.click('#apply')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'reviewTitle')
  assert.ok(await page.locator('#reviewTitle').evaluate(el=>{
    const r=el.getBoundingClientRect()
    return r.top>=0&&r.bottom<=innerHeight
  }))
  assert.equal(await page.locator('.touched').count(),9)
  assert.equal(await page.locator('button.cell.check').count(),7)
  assert.equal(await page.locator('article').last().locator('.touched').count(),0)
  assert.equal(await result(),'北楼 203')
  await page.click('#reset')
  assert.equal(await page.locator('button.cell.check').count(),16)
  assert.equal(await page.locator('.touched').count(),0)
  // Let the selectors trigger the actual handlers and compare all combinations with rooms.json.
  const queries=await page.evaluate(()=>{
    const select=(id,value)=>{
      const f=document.getElementById(id)
      f.value=String(value)
      f.dispatchEvent(new Event('change'))
    }
    const queries=[]
    for(let d=0;d<5;d++){
      select('day',d)
      for(let h=9;h<17;h++){
        select('hour',h)
        for(let n=1;n<=17-h;n++){
          select('length',n)
          queries.push([d,h,n,document.getElementById('result').innerText,document.querySelectorAll('.picked').length])
        }
      }
    }
    return queries
  })
  assert.equal(queries.length,180)
  const gold=await readJson(path.join(home,'evaluation/key.json'))
  let mismatch=0
  for(const [d,h,n,shown,count] of queries) {
    const name=items=>items.map(x=>x.name).join(' / ')||'暂无匹配教室'
    const derived=name(board.rooms.filter(r=>r.slots.filter(s=>s.day===d&&s.hour>=h&&s.hour<h+n&&s.action==='walk').length===n))
    const expected=name(gold.rooms.filter(r=>r.rows.slice(h-9,h-9+n).every(row=>row[d]==='D')))
    if(expected!==shown)mismatch++
    assert.equal(derived,shown)
    assert.equal(count,n*board.rooms.length)
  }
  await page.goto(url)
  await page.reload()
  // History can restore form controls without dispatching change. Recreate
  // that ordering independent of a browser's back/forward cache policy.
  for(const event of ['pageshow','popstate']){
    await page.evaluate(async name=>{
      const values=name==='pageshow' ? [1,11,4] : [2,14,2]
      for(const [i,id] of ['day','hour','length'].entries())
        document.getElementById(id).value=String(values[i])
      window.dispatchEvent(new Event(name))
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    },event)
    if(event==='pageshow'){
      assert.match(await page.locator('#summary').innerText(),/周二 11:00–15:00/)
      assert.equal(await result(),'暂无匹配教室')
      assert.equal(await page.locator('.picked').count(),8)
      const cites=await page.locator('.cite button').allTextContents()
      assert.deepEqual(cites.map(t=>t.split(' ')[0]),['D11','D10'])
    }else{
      assert.equal(await result(),'北楼 203')
      assert.equal(await page.locator('.picked').count(),4)
    }
  }
  await page.emulateMedia({forcedColors:'active'})
  for(const mode of ['raw','gray','mono','words']){
    await selectMode(mode)
    const widths=await page.locator('.cell.picked').evaluateAll(nodes=>
      nodes.map(n=>getComputedStyle(n).borderTopWidth))
    assert.deepEqual(widths,['3px','3px','3px','3px'])
  }
  await page.emulateMedia({forcedColors:'none'})
  const sizes=[320,360,390,540,768,840,1024,1100,1340]
  for(const lang of ['zh','en']){
    if(lang==='en')await page.click('#language')
    for(const width of sizes){
      await page.setViewportSize({width,height:840})
      const problem=await page.evaluate(()=>({
        horizontal:document.documentElement.scrollWidth>innerWidth,
        overflow:[...document.querySelectorAll('.cell')].filter(x=>x.scrollWidth>x.clientWidth+1||x.scrollHeight>x.clientHeight+1).length
      }))
      assert.deepEqual(problem,{horizontal:false,overflow:0},lang+' viewport '+width+' '+JSON.stringify(problem))
    }
  }
  await page.click('#language')
  await selectMode('gray')
  await page.emulateMedia({media:'print'})
  assert.equal(await page.locator('.cell span:visible').count(),80)
  assert.equal(await page.locator('.cell span').evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).visibility!=='visible').length),0)
  const pdf=await page.pdf({preferCSSPageSize:true})
  const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length
  assert.equal(pages,1)
  if (process.argv[3]) await fs.writeFile(process.argv[3],pdf)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log(JSON.stringify({browser:br.version(),offline:true,cells:exported.length,queryChecks:queries.length,
    queryMismatchesAgainstSample:mismatch,manualReviewChanged:9,restored:true,keyboard:true,languages:['zh','en'],
    historyEvents:['pageshow','popstate'],focusAfterEdit:true,forcedColorModes:4,
    widths:sizes,externalRequests:requests.length,pageErrors:errors.length,printPages:pages},null,2))
}finally{await br.close()}
