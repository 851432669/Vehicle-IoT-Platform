// Usage: node render-preview.cjs <absolute-playwright-module> <browser-executable>
// This renders only the isolated local design preview, in a fresh browser profile.
const {chromium}=require(process.argv[2]||'playwright');
const fs=require('node:fs'),path=require('node:path');
const base='http://127.0.0.1:5175',out=path.join(__dirname,'previews');
let activeBrowser;
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.argv[3]||undefined,headless:true,args:['--disable-background-networking']});
 activeBrowser=browser;
 const context=await browser.newContext({viewport:{width:1400,height:900},deviceScaleFactor:1});
 const errors=[],external=[],requests=[];let screens=0,interactions=0,mobileScreens=0,tabletChecks=0,reducedMotionChecks=0,parallaxScreens=0;
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==base){external.push(u.origin);return route.abort();}return route.continue();});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 page.on('request',r=>requests.push({method:r.method(),url:r.url()}));
 for(let style=1;style<=8;style++)for(const site of ['total','gbos'])for(const screen of ['dashboard','login']){
  await page.setViewportSize({width:1400,height:900});
  await page.goto(`${base}/sample.html?style=${style}&site=${site}&screen=${screen}`,{waitUntil:'networkidle'});
  await page.screenshot({path:path.join(out,`${style}-${site}-${screen}.png`)});screens++;
  const overflow=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  if(overflow.width>overflow.viewport+1)errors.push(`desktop overflow: ${style}/${site}/${screen}: ${JSON.stringify(overflow)}`);
  if(style===6){
   const sections=page.locator('.depth-section'),count=await sections.count();
   if(count!==(screen==='dashboard'?3:2))errors.push('parallax sections missing');
   const rhythm=await sections.evaluateAll(elements=>elements.every(e=>e.offsetHeight>=innerHeight&&getComputedStyle(e).backgroundAttachment.split(',').every(layer=>layer.trim()==='fixed')));
   if(!rhythm)errors.push('parallax desktop depth or section rhythm incorrect');
   for(let i=1;i<count;i++){await sections.nth(i).evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await page.waitForTimeout(700);await page.screenshot({path:path.join(out,`${style}-${site}-${screen}-section-${i+1}.png`)});parallaxScreens++;}
   await page.evaluate(()=>scrollTo(0,0));
  }
  if(screen==='dashboard'){
   await page.locator('[data-nav]').nth(1).click();
   if(style===6)await page.waitForTimeout(900);
   if(!await page.locator('[data-nav]').nth(1).evaluate(e=>e.classList.contains('active')))errors.push('nav not selected');
   interactions++;
   if(site==='gbos'){
    await page.locator('[data-vehicle="4"]').first().click();
    if(await page.locator('[data-vehicle-name]').textContent()!=='DEMO-004')errors.push('vehicle selection not reflected');
    await page.locator('[data-zoom="1"]').click();
    if(!await page.locator('.mock-map>svg').evaluate(e=>e.style.transform.includes('1.2')))errors.push('map zoom not reflected');
    interactions+=2;
   }
  }else{
   const count=requests.length;
   await page.locator('.login-submit').click();
   if(!await page.locator('#toast').evaluate(e=>e.classList.contains('show')))errors.push('login demo toast missing');
   if(requests.length!==count)errors.push('login generated a request');
   const storage=await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length,cookie:document.cookie}));
   if(storage.local||storage.session||storage.cookie)errors.push('login wrote browser identity state');
   interactions++;
  }
  await page.setViewportSize({width:768,height:1024});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))errors.push(`tablet overflow: ${style}/${site}/${screen}`);
  tabletChecks++;
  await page.setViewportSize({width:390,height:844});
  await page.goto(`${base}/sample.html?style=${style}&site=${site}&screen=${screen}`,{waitUntil:'networkidle'});
  const mobile=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  if(mobile.width>mobile.viewport+1)errors.push(`mobile overflow: ${style}/${site}/${screen}: ${JSON.stringify(mobile)}`);
  if(style===6&&await page.locator('.depth-section').first().evaluate(e=>getComputedStyle(e).backgroundAttachment.split(',').some(layer=>layer.trim()==='fixed')))errors.push('mobile parallax not degraded');
  if(site==='gbos'){await page.screenshot({path:path.join(out,`${style}-${site}-${screen}-mobile.png`),fullPage:true});mobileScreens++;}
  if(style>=6){
   await page.setViewportSize({width:1400,height:900});
   await page.emulateMedia({reducedMotion:'reduce'});
   if(await page.locator('button').first().evaluate(e=>getComputedStyle(e).transitionDuration.split(',').some(s=>parseFloat(s)>0)))errors.push('reduced motion still transitions');
   if(style===6&&await page.locator('.depth-section').first().evaluate(e=>getComputedStyle(e).backgroundAttachment.split(',').some(layer=>layer.trim()==='fixed')))errors.push('reduced motion parallax still fixed');
   const focus=page.locator(screen==='login'?'.login-submit':'[data-nav]').first();await focus.focus();
   if(await focus.evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth)<2||parseFloat(getComputedStyle(e).outlineOffset)<2))errors.push('new direction focus ring missing');
   reducedMotionChecks++;
   await page.emulateMedia({reducedMotion:'no-preference'});
  }
 }
 await page.setViewportSize({width:1400,height:900});
 await page.goto(base,{waitUntil:'networkidle'});
 if(await page.locator('[data-style]').count()!==4||await page.locator('[data-style="3"]').getAttribute('aria-pressed')!=='true')errors.push('retained direction not default');
 await page.locator('#history').check();
 if(await page.locator('[data-style]').count()!==8)errors.push('history directions missing');
 for(let style=1;style<=8;style++){
  await page.locator(`[data-style="${style}"]`).click();
  await page.locator('[data-site="total"]').click();await page.locator('[data-screen="login"]').click();
  if(!await page.locator('#openSample').getAttribute('href').then(u=>u.includes(`style=${style}&site=total&screen=login`)))errors.push('gallery link mismatch');
  await page.locator('[data-site="gbos"]').click();await page.locator('[data-screen="dashboard"]').click();
  interactions+=5;
 }
 await page.locator('#compare').check();
 if(await page.locator('#comparison article').count()!==8||!await page.locator('#comparison').isVisible())errors.push('history comparison not displayed');
 await page.locator('#history').uncheck();
 if(await page.locator('#comparison article').count()!==4)errors.push('featured comparison not displayed');
 await page.locator('[data-style="7"]').focus();await page.keyboard.press('Enter');
 if(await page.locator('[data-style="7"]').getAttribute('aria-pressed')!=='true')errors.push('keyboard choice not selected');
 await page.screenshot({path:path.join(out,'gallery.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))errors.push('gallery mobile overflow');
 if(external.length)errors.push(`nonlocal requests: ${external.join(',')}`);
 if(requests.some(r=>r.method!=='GET'))errors.push('non-GET request');
 const result={screens,mobileScreens,parallaxScreens,tabletChecks,reducedMotionChecks,interactions,externalRequests:external.length,errors};
 fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
 await browser.close();if(errors.length)process.exitCode=1;
}
run().catch(async e=>{console.error(e.message);await activeBrowser?.close();process.exitCode=1;});
