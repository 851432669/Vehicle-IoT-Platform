const fs=require('node:fs');
const {request}=require('C:/Users/wsd2026102001/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {c,captchaValue,origin}=require('./auth-helper.cjs');
/** 验证清理后登录页面、工作台和它们引用的本地静态资源仍可读取。 */
async function verifyPages(){
 const ctx=await request.newContext({baseURL:origin});
 const code=(await(await ctx.get('/api/gbos/auth/code')).json()).data;
 const response=await ctx.post('/api/gbos/auth/login',{data:{tenantId:'000000',username:'admin',password:c.adminPassword,code:await captchaValue(code.uuid),uuid:code.uuid,grantType:'password'}});
 if((await response.json()).code!==200)throw Error('登录失败');
 const pages=[],assets=new Set();
 for(const path of ['/','/login','/index','/screen']){
  const r=await ctx.get(path);if(r.status()!==200)throw Error('页面不可用 '+path+' '+r.status());
  const html=await r.text();pages.push({path,status:r.status()});
  for(const hit of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)){
   const url=hit[1].replaceAll('&amp;','&');
   if(['/portal/','/_next/static/','/brand/','/globe/'].some(p=>url.startsWith(p)))assets.add(url);
  }
 }
 const results=[];
 for(const path of assets){const r=await ctx.get(path);results.push({path,status:r.status()});if(!r.ok())throw Error('静态文件不可用 '+path+' '+r.status());}
 const out={pages,assetsChecked:results.length,assets:results};fs.writeFileSync('verification/cleanup055-pages.json',JSON.stringify(out,null,2));console.log(JSON.stringify({pages,assetsChecked:results.length}));await ctx.dispose();
}
verifyPages().catch(e=>{console.error(e.message);process.exit(1)});
