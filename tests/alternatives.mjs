// Exercises only the submitted fictional week. Requires Playwright and a local browser.
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {home,readJson} from '../app/spark.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const url=pathToFileURL(path.resolve(process.argv[2]||'docs','index.html')).href
const gold=await readJson(path.join(home,'evaluation/key.json'))
const shots=process.argv[3]
const br=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||undefined})
try{
  const page=await br.newPage({offline:true,viewport:{width:1240,height:850}})
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url())})
  await page.goto(url)
  if(shots)await fs.mkdir(shots,{recursive:true})
  const snap=name=>shots?page.screenshot({path:path.join(shots,name+'.png')}):null
  const pick=(id,n)=>page.selectOption('#'+id,String(n))
  const text=id=>page.locator('#'+id).innerText()
  const focus=()=>page.evaluate(()=>document.activeElement.id)
  const filters=()=>page.evaluate(()=>['day','hour','length'].map(id=>+document.getElementById(id).value))
  const current=async(d,h,n,label)=>{
    assert.deepEqual(await filters(),[d,h,n])
    assert.equal(await text('result'),label)
  }

  // Regression: a two-hour query starting at 16:00 must never become a one-hour match.
  await pick('day',1)
  await pick('hour',12)
  await current(1,12,2,'北楼 203')
  await pick('hour',16)
  await current(1,16,2,'超出时段表范围')
  assert.match(await text('exp'),/17:00/)
  assert.equal(await page.locator('.picked,article .badge.walk').count(),0)
  await page.setViewportSize({width:320,height:720})
  await snap('tuesday-1600')
  await page.getByRole('button',{name:/同日较早/}).click()
  await current(1,12,2,'北楼 203')
  assert.equal(await focus(),'back')
  await page.keyboard.press('Enter')
  await current(1,16,2,'超出时段表范围')
  assert.equal(await focus(),'hour')

  // The 13:00 slot is walk-in only in South. The 14:00 slot is walk-in only in North.
  await pick('day',2)
  await pick('hour',13)
  await current(2,13,2,'暂无匹配教室')
  const options=page.locator('#alternatives button')
  assert.equal(await options.count(),2)
  assert.match(await options.first().innerText(),/同日稍后.*14:00–16:00.*北楼 203/s)
  assert.match(await options.last().innerText(),/本周稍后.*周四.*09:00–11:00.*南楼 106/s)
  await page.locator('#length').focus()
  await page.keyboard.press('Tab')
  assert.equal(await options.first().evaluate(b=>b===document.activeElement),true)
  await page.keyboard.press('Enter')
  await current(2,14,2,'北楼 203')
  await page.locator('article').first().locator('.cite button').click()
  assert.match(await text('body'),/C16.*不用提前登记/s)
  await page.keyboard.press('Escape')
  await page.click('#back')
  await page.locator('#length').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await current(3,9,2,'南楼 106')
  await page.click('#back')
  await current(2,13,2,'暂无匹配教室')

  // A reviewer can rule out the suggested room and follow a second option.
  // Back must still restore the user's first request.
  await options.first().click()
  await current(2,14,2,'北楼 203')
  await page.click('#b0-E11')
  await page.selectOption('#override','check')
  await page.click('#apply')
  await options.last().click()
  await current(3,9,2,'南楼 106')
  await page.click('#back')
  await current(2,13,2,'暂无匹配教室')
  await page.click('#reset')
  await current(2,13,2,'暂无匹配教室')

  // Drive the real selectors and each suggested start. Compare outside the page
  // against the pre-inference key, including equal-length and single-room constraints.
  async function sweep(edited=false){
    const rows=await page.evaluate(activate=>{
      const e=id=>document.getElementById(id)
      const choose=(id,v)=>{
        e(id).value=String(v)
        e(id).dispatchEvent(new Event('change'))
      }
      const options=()=>[...e('alternatives').querySelectorAll('button')]
      const state=()=>[+e('day').value,+e('hour').value,+e('length').value,e('result').textContent]
      const records=[]
      for(let d=0;d<5;d++){
        choose('day',d)
        for(let n=1;n<=8;n++){
          choose('length',n)
          for(let h=9;h<17;h++){
            choose('hour',h)
            const offered=options().map(b=>[+b.dataset.day,+b.dataset.hour,b.textContent])
            const row={d,h,n,shown:state(),offered,opened:[],selected:document.querySelectorAll('.picked').length}
            if(activate)for(const i of offered.keys()){
              options()[i].click()
              row.opened.push(state())
              e('back').click()
              if(JSON.stringify(state())!==JSON.stringify(row.shown))throw Error('Back lost the original query')
            }
            records.push(row)
          }
        }
      }
      return records
    },!edited)
    assert.equal(rows.length,320)
    const at=(d,h,n)=>gold.rooms.filter((r,i)=>
      (!edited||i!==0)&&r.rows.map(row=>row[d]).join('').slice(h-9,h-9+n)==='D'.repeat(n)
    ).map(r=>r.name)
    const candidates=rows.filter(({d,h,n})=>at(d,h,n).length)
    const counts={valid:0,matches:0,empty:0,overrun:0,sameDay:0,sameDayLater:0,laterDates:0,switchedAndRestored:0}
    for(const {d,h,n,shown,selected,offered,opened} of rows){
      const hits=at(d,h,n),outside=h+n>17
      const label=outside?'超出时段表范围':hits.join(' / ')||'暂无匹配教室'
      assert.deepEqual(shown,[d,h,n,label])
      assert.equal(selected,outside?0:n*gold.rooms.length)
      if(outside)counts.overrun++
      else{
        counts.valid++
        if(hits.length)counts.matches++
        else counts.empty++
      }
      if(hits.length){assert.deepEqual(offered,[]);continue}
      const equal=candidates.filter(x=>x.n===n)
      const same=equal.filter(x=>x.d===d)
      const later=same.find(x=>x.h>h)
      const next=equal.find(x=>x.d>d)
      if(!outside){
        counts.sameDay+=Number(same.length>0)
        counts.sameDayLater+=Number(!!later)
        counts.laterDates+=Number(!!next)
      }
      const expected=[later||same.at(-1),next].filter(Boolean)
      assert.deepEqual(offered.map(item=>item.slice(0,2)),expected.map(x=>[x.d,x.h]))
      for(const [i,x] of expected.entries()){
        const result=at(x.d,x.h,n).join(' / ')
        assert.ok(offered[i][2].endsWith(result))
        if(!edited){
          assert.deepEqual(opened[i],[x.d,x.h,n,result])
          counts.switchedAndRestored++
        }
      }
    }
    return counts
  }
  const original=await sweep()
  assert.equal(original.matches,38)
  assert.equal(original.empty,142)
  assert.equal(original.sameDay,49)
  assert.equal(original.sameDayLater,28)
  assert.equal(original.overrun,140)
  // Mark the North walk-in instruction as uncertain. No old North suggestion may survive.
  await page.click('#b0-E11')
  await page.selectOption('#override','check')
  await page.click('#apply')
  assert.ok(await page.locator('.touched').count()>0)
  const afterReview=await sweep(true)
  assert.ok(afterReview.matches<original.matches)
  await pick('day',2)
  await pick('hour',13)
  await pick('length',2)
  assert.doesNotMatch(await text('alternatives'),/北楼/)
  await page.click('#reset')
  assert.match(await text('alternatives'),/北楼/)
  await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)})
  const widths=[320,360,390,430,600,830,840,1024,1240]
  for(const lang of ['zh','en']){
    if(lang==='en')await page.click('#language')
    for(const width of widths){
      await page.setViewportSize({width,height:width<600?750:875})
      await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)})
      const sizes=await page.evaluate(()=>{
        const cards=[...document.querySelectorAll('.choice')]
        const crowded=cards.some(b=>b.clientHeight<44||b.scrollWidth>b.clientWidth+1)
        const color=getComputedStyle(cards[0].querySelector('.where')).color
        return {wide:document.documentElement.scrollWidth>innerWidth,crowded,color}
      })
      assert.deepEqual(sizes,{wide:false,crowded:false,color:'rgb(22, 37, 57)'})
      if([320,390,1240].includes(width))await snap(lang+'-options-'+width)
    }
  }
  await page.click('#modes [data-mode=mono]')
  assert.match(await text('alternatives'),/Later that day/)
  await page.emulateMedia({forcedColors:'active'})
  assert.equal(await options.first().isVisible(),true)
  await page.emulateMedia({media:'print',forcedColors:'none'})
  assert.equal(await page.locator('#alternatives').isVisible(),false)
  assert.match(await text('printNote'),/Alternatives.*Wed 01\/06 14:00–16:00 · 北楼 203.*Thu 01\/07 09:00–11:00 · 南楼 106/)
  const pdf=await page.pdf({preferCSSPageSize:true})
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log(JSON.stringify({browser:br.version(),offline:true,original,afterReview,
    originalRestored:true,nestedReturn:true,keyboard:true,widths,languages:['zh','en'],onePagePrint:true,requests,errors},null,2))
}finally{await br.close()}
