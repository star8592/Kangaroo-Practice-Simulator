import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {chromium} from 'playwright'
import fs from 'node:fs'

const port=3098
const server=spawn('node_modules/.bin/next',['start','-H','127.0.0.1','-p',String(port)],{
  cwd:process.cwd(),env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1'},
  stdio:['ignore',fs.openSync('/tmp/wuhan-free-trial-next-server.log','w'),fs.openSync('/tmp/wuhan-free-trial-next-server.err','w')],
})
let browser
try {
  let ready=false
  for(let i=0;i<60;i++){
    if(server.exitCode!==null) throw new Error('Next candidate exited before ready')
    try {
      const response=await fetch(`http://127.0.0.1:${port}/api/release`)
      if(response.ok){ready=true;break}
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,500))
  }
  assert(ready,'Next candidate did not become ready')
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']})
  const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1})
  const response=await page.goto(`http://127.0.0.1:${port}/assessments/english-speaking/wuhan-buyout`,{waitUntil:'domcontentloaded',timeout:45000})
  assert.equal(response.status(),200)
  const cta=page.locator('a[href="/english/pronunciation/app/exam-trial-wuhan"]')
  await cta.waitFor({state:'visible'})
  assert.match(await cta.innerText(),/免费测试/)
  const desktop=await page.evaluate(()=>{
    const a=document.querySelector('a[href="/english/pronunciation/app/exam-trial-wuhan"]')
    const b=a.getBoundingClientRect()
    return {text:a.innerText,top:b.top,bottom:b.bottom,width:b.width,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth}
  })
  assert(desktop.width>100 && desktop.bottom>desktop.top,desktop)
  assert(desktop.scrollWidth<=desktop.viewport+1,desktop)
  await page.screenshot({path:'/tmp/wuhan-free-trial-buyout-desktop.png',fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.reload({waitUntil:'domcontentloaded',timeout:45000})
  await cta.waitFor({state:'visible'})
  const mobile=await page.evaluate(()=>{
    const a=document.querySelector('a[href="/english/pronunciation/app/exam-trial-wuhan"]')
    const b=a.getBoundingClientRect()
    return {top:b.top,bottom:b.bottom,width:b.width,left:b.left,right:b.right,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,parent:a.parentElement?.getBoundingClientRect().width,display:getComputedStyle(a).display,cssWidth:getComputedStyle(a).width}
  })
  assert(mobile.scrollWidth<=mobile.viewport+1,mobile)
  console.log('MOBILE_LAYOUT',JSON.stringify(mobile))
  assert(mobile.width>=mobile.parent-42 && mobile.left>=0 && mobile.right<=390,mobile)
  await page.screenshot({path:'/tmp/wuhan-free-trial-buyout-mobile.png',fullPage:true})
  console.log('WUHAN_FREE_TRIAL_BROWSER_PASS',JSON.stringify({desktop,mobile}))
} finally {
  if(browser) await browser.close()
  server.kill('SIGTERM')
  await new Promise(resolve=>setTimeout(resolve,500))
}
