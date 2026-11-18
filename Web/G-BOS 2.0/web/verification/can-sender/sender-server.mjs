import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connection, fleet, runSender } from './run.mjs';

const port = 5186;
const host = '127.0.0.1';
const origin = `http://${host}:${port}`;
const files = new Map([
  ['/', ['sender.html', 'text/html']],
  ['/sender.css', ['sender.css', 'text/css']],
  ['/sender.js', ['sender.js', 'text/javascript']],
]);
let job;

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  if (request.headers.host !== `${host}:${port}`) return send(response, 403, { error: '请使用 127.0.0.1 打开工具。' });
  if (request.method === 'POST' && request.headers.origin !== origin) return send(response, 403, { error: '请从本工具的页面操作。' });
  const path = new URL(request.url, origin).pathname;
  const file = files.get(path);
  try {
    if (request.method === 'GET' && file) {
      const content = await readFile(new URL(file[0], import.meta.url));
      response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8' });
      return response.end(content);
    }
    const token = request.headers.cookie?.match(/(?:^|;\s*)gbos2-session=([^;]+)/)?.[1];
    if (!token) return send(response, 401, { error: '请先在同一浏览器登录本地 G-BOS，再点「刷新连接」。' });
    if (request.method === 'GET' && path === '/status') {
      return send(response, 200, job?.token === token ? {
        running: job.running, stopping: job.stop, report: job.report, error: job.error,
      } : { running: false });
    }
    if (request.method === 'POST' && path === '/stop') {
      if (job?.token === token && job.running) job.stop = true;
      return send(response, 200, {});
    }
    const call = await connection({ 'via-web': true, token });
    if (request.method === 'GET' && path === '/fleet') return send(response, 200, await fleet(call));
    if (request.method === 'POST' && path === '/start') {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 256_000) return send(response, 413, { error: '选车配置太大。' });
      }
      if (job?.running) return send(response, 409, { error: '已有发送任务，请等它结束。' });
      const { vehicles, protocol, rounds, scenario, location } = JSON.parse(body);
      if (!Array.isArray(vehicles) || !vehicles.length || vehicles.some(id => typeof id !== 'string') || typeof protocol !== 'string' || !protocol) {
        return send(response, 400, { error: '请选协议和至少一辆模拟车。' });
      }
      const task = { token, running: true, stop: false };
      job = task;
      runSender({ call, 'protocol-id': protocol, vehicle: vehicles, rounds, scenario, location, execute: true },
        report => { task.report = report; }, () => task.stop)
        .catch(error => { task.error = error.message; })
        .finally(() => { task.running = false; });
      return send(response, 202, {});
    }
    return send(response, 404, { error: '没有这个页面。' });
  } catch (error) {
    return send(response, 400, { error: error.message });
  }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.log(`端口已被使用。如果工具已打开，请访问 ${origin}/`);
    if (process.argv.includes('--open') && process.platform === 'win32') execFile('explorer.exe', [origin + '/']);
    return;
  }
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`CAN 模拟发送工具：${origin}/`);
  if (process.argv.includes('--open') && process.platform === 'win32') execFile('explorer.exe', [origin + '/']);
});
