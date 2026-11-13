import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReportCache,reportCacheKey,reportCacheTtl} from '../src/components/sites/gbos/report-cache.ts';

/** 相同筛选复用，但页码、日期或报表类型不同不能混用。 */
test('report keys isolate filters, pages and endpoints',()=>{
  const query={page:1,pageSize:10,filters:{车辆:'A',日期:'2026-11-05'}};
  const key=reportCacheKey('/gbos2/reports/energy',query);
  assert.equal(key,reportCacheKey('/gbos2/reports/energy',{...query,filters:{日期:'2026-11-05',车辆:'A'}}));
  assert.notEqual(key,reportCacheKey('/gbos2/reports/energy',{...query,page:2}));
  assert.notEqual(key,reportCacheKey('/gbos2/reports/charge',query));
  assert.notEqual(key,reportCacheKey('/gbos2/reports/energy',{...query,filters:{车辆:'B'}}));
  for(const path of ['/accounts','/system/user','/gbos2/events','/gbos2/monitor','/gbos2/telemetry/signals/Air']) assert.equal(reportCacheKey(path,query),undefined);
  for(const path of ['/gbos2/assets/vehicles','/gbos2/maintenance/maintain','/gbos2/protocols/version','/gbos2/rules/platform/超速','/gbos2/media/PHOTO','/gbos2/commands?type=MESSAGE']) assert.ok(reportCacheKey(path,query));
});

/** 不同领域使用独立TTL，实时与身份权限数据始终不进入缓存。 */
test('cache policies follow data stability',()=>{
  assert.equal(reportCacheTtl('/gbos2/reports/energy'),30_000);
  assert.equal(reportCacheTtl('/gbos2/assets/vehicles'),300_000);
  assert.equal(reportCacheTtl('/gbos2/protocols/version'),600_000);
  assert.equal(reportCacheTtl('/gbos2/maintenance/maintain'),120_000);
  assert.equal(reportCacheTtl('/gbos2/commands?type=MESSAGE'),60_000);
  assert.equal(reportCacheTtl('/system/dept'),undefined);
  assert.equal(reportCacheTtl('/gbos2/events'),undefined);
});

/** 浏览报表不会不断延长旧数据寿命。 */
test('cached pages expire even after repeated reads',()=>{
  let now=0;const cache=createReportCache(20,30_000,()=>now);
  cache.write('a',{rows:[1]},cache.generation);
  now=29_999;assert.deepEqual(cache.read('a'),{rows:[1]});
  now=30_000;assert.equal(cache.read('a'),undefined);
});

/** SWR可以读取过期快照避免空白，但普通命中检查仍视为失效。 */
test('stale snapshots are explicit and per-entry TTL is respected',()=>{
  let now=0;const cache=createReportCache(20,30_000,()=>now);
  cache.write('short',{rows:[1]},cache.generation,100);
  cache.write('long',{rows:[2]},cache.generation,1_000);
  now=100;
  assert.equal(cache.read('short'),undefined);
  assert.deepEqual(cache.read('long'),{rows:[2]});
  assert.deepEqual(cache.readStale('short'),{rows:[1]});
  now=101;assert.equal(cache.read('short'),undefined);
});

/** 离开账号或写操作发生后，晚到的旧请求也不能恢复已清理缓存。 */
test('clearing a session rejects late responses',()=>{
  const cache=createReportCache(); const old=cache.generation;
  cache.write('a','old',old);cache.clear();cache.write('a','late',old);
  assert.equal(cache.read('a'),undefined);assert.equal(cache.readStale('a'),undefined);
  cache.write('a','new',cache.generation);assert.equal(cache.read('a'),'new');
});

/** 限制缓存数量，并按最近访问淘汰，避免频繁切页无限占用内存。 */
test('LRU capacity is bounded and recently read pages survive',()=>{
  const cache=createReportCache(2);
  cache.write('a',1,0);cache.write('b',2,0);cache.read('a');cache.write('c',3,0);
  assert.equal(cache.read('b'),undefined);assert.equal(cache.read('a'),1);assert.equal(cache.read('c'),3);
});

/** 编辑页面里的行对象不应污染下一次复用的快照。 */
test('stored and returned values do not share mutable row objects',()=>{
  const cache=createReportCache(); const page={rows:[{value:1}]};
  cache.write('a',page,0);page.rows[0].value=2;
  const read=cache.read('a');assert.equal(read.rows[0].value,1);read.rows[0].value=3;
  assert.equal(cache.read('a').rows[0].value,1);
});
