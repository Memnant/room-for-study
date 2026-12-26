import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
import {home} from '../app/spark.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const dir=path.join(home,'docs')
const br=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,headless:true})
try {
  const page=await br.newPage({offline:true,viewport:{width:1280,height:970},deviceScaleFactor:1.25})
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  const image=async(name,target)=>{
    const file=path.join(dir,'images',name+'.png')
    await target.screenshot({path:file,animations:'disabled'})
    console.log(name,(await fs.stat(file)).size,'bytes')
  }
  await page.goto(pathToFileURL(path.join(dir,'tour.html')).href)
  for (const [name,id] of [['01-input','input'],['02-spark-updated','model'],['03-harness-updated','harness'],['06-checks','check']]){
    await image(name,page.locator('#'+id))
  }
  await page.goto(pathToFileURL(path.join(dir,'index.html')).href)
  await page.click('#language')
  await image('04-board',page)
  await page.locator('#b1-D8').click()
  await image('05-conflict',page)
  await page.keyboard.press('Escape')
  await page.locator('button[data-reason="disagree"]').click()
  await image('review',page)
  await page.keyboard.press('Escape')
  await page.click('#language')
  await image('board-zh',page)
  await page.selectOption('#hour','13')
  assert.equal(await page.locator('#alternatives button').count(),2)
  await image('alternatives-zh',page.locator('.hero'))
  await page.click('#language')
  await image('alternatives',page.locator('.hero'))
  await page.selectOption('#day','1')
  await page.selectOption('#hour','11')
  await page.selectOption('#length','4')
  await page.evaluate(()=>{document.activeElement.blur();scrollTo(0,0)})
  const cites=await page.locator('#boards .cite button').allTextContents()
  assert.deepEqual(cites.map(text=>text.split(' ')[0]),['D11','D10'])
  await image('reasons',page)
  await page.click('#language')
  await image('reasons-zh',page)
  assert.deepEqual(errors,[])
} finally {await br.close()}
