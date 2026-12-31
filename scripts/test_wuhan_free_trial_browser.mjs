import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {chromium} from 'playwright'
import fs from 'node:fs'

const port=3098
const server=spawn('node_modules/.bin/next',['start','-H','127.0.0.1','-p',String(port)],{
  cwd:process.cwd(),env:{...process.env,PORT:String(port),HOSTNAME:'127.0.0.1',SOCTHINK_WUHAN_FULL_TRIAL_ENABLED:'1'},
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
  let page
  let launchError
  for(let attempt=0;attempt<3&&!page;attempt++){
    try{
      browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',timeout:60000,
        args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-vulkan','--use-gl=swiftshader']})
      page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1})
    }catch(error){
      launchError=error
      if(browser)await browser.close().catch(()=>{})
      browser=undefined
      await new Promise(resolve=>setTimeout(resolve,750*(attempt+1)))
    }
  }
  if(!page)throw launchError||new Error('isolated Chrome page unavailable after retries')
  const response=await page.goto(`http://127.0.0.1:${port}/assessments/english-speaking/wuhan-buyout`,{waitUntil:'domcontentloaded',timeout:45000})
  assert.equal(response.status(),200)
  const full=page.locator('a[data-testid="wuhan-full-free-exam"]')
  const quick=page.locator('a[data-testid="wuhan-four-type-trial"]')
  const activation=page.locator('a[data-testid="wuhan-activation-link"]')
  await full.waitFor({state:'visible'})
  await quick.waitFor({state:'visible'})
  await activation.waitFor({state:'visible'})
  assert.match(await full.innerText(),/免费完整模拟/)
  assert.match(await quick.innerText(),/四种题型/)
  assert.match(await activation.innerText(),/卡密并激活/)
  const hrefs={full:await full.getAttribute('href'),quick:await quick.getAttribute('href'),activation:await activation.getAttribute('href')}
  assert.match(hrefs.full,/access=full-trial/)
  assert.equal(hrefs.quick,'/english/pronunciation/app/exam-trial-wuhan')
  assert.equal(hrefs.activation,'/activation')
  const desktop=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,
    freeCards:document.querySelector('[data-testid="wuhan-free-entry-choices"]')?.getBoundingClientRect().height,
    activation:document.querySelector('[data-testid="wuhan-activation-entry"]')?.getBoundingClientRect().height}))
  assert(desktop.freeCards>100&&desktop.activation>40,desktop)
  assert(desktop.scrollWidth<=desktop.viewport+1,desktop)
  await page.screenshot({path:'/tmp/wuhan-free-trial-buyout-desktop.png',fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.reload({waitUntil:'domcontentloaded',timeout:45000})
  await full.waitFor({state:'visible'});await quick.waitFor({state:'visible'});await activation.waitFor({state:'visible'})
  const mobile=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,
    free:document.querySelector('[data-testid="wuhan-free-entry-choices"]')?.getBoundingClientRect().toJSON(),
    activation:document.querySelector('[data-testid="wuhan-activation-entry"]')?.getBoundingClientRect().toJSON()}))
  assert(mobile.scrollWidth<=mobile.viewport+1,mobile)
  assert(mobile.free.width<=390&&mobile.free.height>100,mobile)
  assert(mobile.activation.width<=390&&mobile.activation.height>40,mobile)
  await page.screenshot({path:'/tmp/wuhan-free-trial-buyout-mobile.png',fullPage:true})
  await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded',timeout:45000})
  for(const testid of ['home-wuhan-full-free','home-wuhan-four-type','home-wuhan-product'])
    await page.locator(`[data-testid="${testid}"]`).waitFor({state:'visible'})
  console.log('WUHAN_FREE_TRIAL_BROWSER_PASS',JSON.stringify({hrefs,desktop,mobile,home:'three_entry_links_visible'}))
} finally {
  if(browser)await browser.close().catch(()=>{})
  server.kill('SIGTERM')
  await new Promise(resolve=>setTimeout(resolve,500))
}
