// 同步本版生产静态资源，启动Next.js独立服务。
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),standalone=path.join(root,'.next/standalone');
if(!fs.existsSync(standalone+'/server.js'))throw Error('请先运行 npm run build');
if(fs.existsSync(root+'/.env.local'))process.loadEnvFile(root+'/.env.local');
for(const name of ['public','.next/static'])fs.cpSync(path.join(root,name),path.join(standalone,name),{recursive:true});
process.env.PORT=process.env.PORT||'5175';process.env.HOSTNAME='127.0.0.1';
await import(pathToFileURL(standalone+'/server.js').href);
