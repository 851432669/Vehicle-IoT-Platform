import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTileService, tileHeaders, tileKey } from '../src/server/maps/tiles.ts';

/** 只接受有效 XYZ，不把服务变成任意 URL 或文件代理。 */
test('tile coordinates reject invalid bounds and traversal', () => {
  assert.equal(tileKey('0', '0', '0.png'), '0/0/0.png');
  assert.equal(tileKey('19', '524287', '524287.png'), '19/524287/524287.png');
  for (const args of [['20','0','0.png'],['2','4','0.png'],['2','0','4.png'],['2','-1','0.png'],['2','0','../0.png'],['2','0','0.jpg']]) assert.equal(tileKey(...args), null);
});

/** 同一可见瓦片的并发只回源一次，缓存年龄不随重复查看归零。 */
test('concurrent requests coalesce and fresh tiles are reused', async () => {
  let calls = 0;
  const get = createTileService(async () => {
    calls++; await new Promise(resolve => setTimeout(resolve, 10));
    return { status: 200, body: Buffer.from('png'), headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600', age: '60' } };
  });
  const results = await Promise.all(Array.from({ length: 20 }, () => get('0/0/0.png', 'https://example.test')));
  assert.equal(calls, 1);
  assert.equal(await get('0/0/0.png', 'https://example.test'), results[0]);
  assert.equal(tileHeaders(results[0]).age, '60');
});

/** 过期后条件请求收到304，复用图像并更新有效期，不下载第二份图片。 */
test('expired cached tile is conditionally revalidated', async () => {
  let calls = 0;
  const get = createTileService(async (_key, _origin, previous) => {
    if (++calls === 1) return { status: 200, body: Buffer.from('png'), headers: { 'content-type': 'image/png', 'cache-control': 'max-age=1', age: '0', etag: 'tile-v1' } };
    assert.equal(previous.headers.etag, 'tile-v1');
    return { status: 304, body: Buffer.alloc(0), headers: { 'cache-control': 'max-age=3600' } };
  });
  const first = await get('0/0/0.png', 'https://example.test');
  first.expires = 0;
  const next = await get('0/0/0.png', 'https://example.test');
  assert.equal(next.body.toString(), 'png');
  assert(next.expires > Date.now());
  await get('0/0/0.png', 'https://example.test');
  assert.equal(calls, 2);
});

/** 内存容量有上限；错误和no-store响应不能污染成功缓存。 */
test('LRU capacity is bounded and upstream failures can recover', async () => {
  const calls = new Map();
  let fail = true;
  const get = createTileService(async key => {
    calls.set(key, (calls.get(key) || 0) + 1);
    if (key === 'bad' && fail) return { status: 503, body: Buffer.alloc(0), headers: {} };
    return { status: 200, body: Buffer.from('1234'), headers: { 'content-type': 'image/png', 'cache-control': key === 'private' ? 'no-store' : 'max-age=3600' } };
  }, 4);
  await get('a', 'https://example.test'); await get('b', 'https://example.test'); await get('a', 'https://example.test');
  assert.equal(calls.get('a'), 2);
  await assert.rejects(() => get('bad', 'https://example.test'), /503/);
  fail = false; await get('bad', 'https://example.test');
  await get('private', 'https://example.test'); await get('private', 'https://example.test');
  assert.equal(calls.get('private'), 2);
});

/** 并发重验证时旧条目可能已被淘汰，不能重复扣减缓存容量。 */
test('concurrent revalidation and eviction keep the memory bound', async () => {
  const calls = new Map();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const get = createTileService(async key => {
    const count = (calls.get(key) || 0) + 1; calls.set(key, count);
    if (key === 'a' && count === 2) await gate;
    return { status: 200, body: Buffer.from('1234'), headers: { 'content-type': 'image/png', 'cache-control': 'max-age=3600' } };
  }, 4);
  const first = await get('a','https://example.test'); first.expires = 0;
  const pending = get('a','https://example.test');
  await get('b','https://example.test');
  release(); await pending;
  await get('b','https://example.test');
  assert.equal(calls.get('b'), 2);
});
