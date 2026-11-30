import {ensureBackend} from './backend-runtime.mjs';
import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
/** 统一服务使用5175，网站和大屏均从本项目的构建产物加载。 */
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
process.env.GBOS2_AVATAR_DIR=process.env.GBOS2_AVATAR_DIR||path.join(root,'.local/avatars');
process.env.GBOS2_SIMULATION_DIR=process.env.GBOS2_SIMULATION_DIR||path.join(root,'.local/simulation-v1');
process.env.GBOS2_AI_DIR=process.env.GBOS2_AI_DIR||path.join(root,'.local/ai-sessions');
process.env.GBOS2_AI_OLLAMA_URL ||= 'http://127.0.0.1:11434/v1';
await ensureBackend(root);
process.env.PORT=process.env.PORT||'5175';process.chdir(path.join(root,'workspace'));
await import(pathToFileURL(path.join(root,'workspace/scripts/start.mjs')).href);
