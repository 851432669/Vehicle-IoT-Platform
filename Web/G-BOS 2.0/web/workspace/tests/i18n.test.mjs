import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLocale, setLocale, subscribeLocale, t, tv, shortText, LOCALE_KEY } from '../src/lib/i18n/core.ts';

test('server rendering has a stable Chinese snapshot', () => {
  assert.equal(getLocale(), 'zh-CN');
  assert.equal(t('监控中心'), '监控中心');
});

/** 使用公开语言状态验证真实转换；内部字段、标识及用户文字不参与枚举翻译。 */
test('browser locale translates display text, preserves data and synchronizes tabs', () => {
  const values = new Map([[LOCALE_KEY, 'en']]), handlers = new Map();
  globalThis.window = { location: { search: '' }, addEventListener: (name, fn) => handlers.set(name, fn) };
  window.parent = window;
  globalThis.location = { protocol: 'https:' };
  globalThis.document = { documentElement: { dataset: {} }, cookie: '' };
  globalThis.localStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  try {
    assert.equal(getLocale(), 'en');
    assert.equal(document.documentElement.lang, 'en');
    assert.match(document.cookie, /gbos2-language=en; Path=\/; SameSite=Lax/);
    assert.equal(t('  监控中心 '), '  Monitoring ');
    assert.equal(t('请求未完成（503）'), 'Request incomplete (503)');
    assert.equal(t('CN-(1)：2.5公里'), 'CN-(1): 2.5 km');
    assert.equal(t('选择开始日期'), 'Select Start date');
    assert.equal(t('匹配到 2 个产品系列'), 'Found 2 product families');
    assert.equal(t('ABC-演示Xcsv'), 'ABC-演示Xcsv');
    assert.equal(tv('在线'), 'Online');
    assert.equal(shortText('组织名称'), 'Org');
    assert.equal(shortText('报警管理'), 'Alarm');
    assert.equal(t('报警管理'), 'Alarm');
    assert.equal(t('组织名称'), 'Organization name');
    assert.equal(shortText('平均车速(km/h)'), 'Avg. speed (km/h)');
    assert.equal(shortText('单体最高温度'), 'Max. cell temp.');
    assert.equal(shortText('SIM-16c92e31'), 'SIM-16c92e31');

    for (const value of ['SIM-16c92e31', '王先生的车', '备注：正常', '/gbos2/rules/platform/超速', 'Monitoring']) assert.equal(tv(value), value);
    const node = { type: 'button' }; assert.equal(t(node), node);
    let changes = 0; const unsubscribe = subscribeLocale(() => changes++);
    setLocale('zh-CN'); assert.equal(t('监控中心'), '监控中心');
    assert.equal(values.get(LOCALE_KEY), 'zh-CN');
    handlers.get('storage')({ key: LOCALE_KEY, newValue: 'en' });
    assert.equal(t('监控中心'), 'Monitoring');
    assert.equal(changes, 2);
    handlers.get('storage')({ key: LOCALE_KEY, newValue: '<script>' });
    assert.equal(getLocale(), 'en');
    unsubscribe();
    // 受限iframe或禁用存储时，当前界面仍能切换且不写宿主Cookie。
    window.parent = {}; document.cookie = '';
    localStorage.setItem = () => { throw new Error('storage blocked'); };
    setLocale('zh-CN'); assert.equal(getLocale(), 'zh-CN'); assert.equal(document.cookie, '');
  } finally {
    for (const key of ['window', 'location', 'document', 'localStorage']) delete globalThis[key];
  }
});
