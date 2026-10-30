// 使用专用模拟环境和私有Cookie文件验证页面与真实API，不操作用户浏览器。
const fs=require('node:fs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const root=process.cwd(),r=process.env.GBOS2_TEST_OUTPUT||root+'/.local/task043-browser';
 if(process.env.GBOS2_TEST_ALLOW_SIMULATION!=='1')throw new Error('仅允许专用模拟环境');
 fs.mkdirSync(r,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
 const context=await browser.newContext({viewport:{width:1440,height:900}});
 const cookies=JSON.parse(fs.readFileSync(process.env.GBOS2_TEST_COOKIE_FILE,'utf8'));await context.addCookies(cookies.map(c=>({name:c.name,value:c.value,url:'http://127.0.0.1:3008',httpOnly:true,sameSite:'Strict'})));
 const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push({type:'page',message:error.message}));
 page.on('response',async res=>{if(res.url().includes('/api/gbos/')){try{const content=res.headers()['content-type']||'';if(content.includes('json')){const value=await res.json();if(res.status()>=400||value.code!==200)errors.push({type:'api',url:new URL(res.url()).pathname,code:value.code,message:value.message||value.msg});}}catch{}}});
 await page.goto('http://127.0.0.1:3008/#/index');await page.waitForSelector('.vehicle-row',{timeout:30000});await page.screenshot({path:r+'/monitor.png',fullPage:true});
 const pages=JSON.parse(fs.readFileSync(root+'/Web/G-BOS 2.0/docs/3008-entry-coverage.json','utf8'));
 for(const entry of pages){await page.evaluate(route=>{location.hash=route;},entry.path);await page.waitForLoadState('networkidle');await page.waitForTimeout(120);if(await page.getByText('页面未找到',{exact:true}).count())errors.push({type:'route',route:entry.path});}
 await page.evaluate(()=>{location.hash='/info/habit'});await page.waitForSelector('input[name="positionRefresh"]');await page.locator('input[name="positionRefresh"]').fill('20');await page.getByRole('button',{name:'保存',exact:true}).click();await page.getByText('使用习惯已保存',{exact:true}).waitFor();
 await page.screenshot({path:r+'/habit.png',fullPage:true});
 fs.writeFileSync(r+'/browser-result.json',JSON.stringify({routes:pages.length,habitSave:true,errors},null,2));console.log(JSON.stringify({routes:pages.length,errors}));await browser.close();if(errors.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exit(1)});
