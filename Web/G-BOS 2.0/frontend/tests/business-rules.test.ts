import { describe, expect, it } from 'vitest';
import { allowedHandling, canAccess, toInstant, displayTime } from '../src/shared/gbos/business';

describe('报警状态与界面权限契约', () => {
  it('未处理只能认领、忽略或误报，不能直接结案', () => {
    expect(allowedHandling('UNPROCESSED')).toEqual(['PROCESSING', 'IGNORED', 'FALSE_POSITIVE']);
    expect(allowedHandling('PROCESSING')).toEqual(['HANDLED']);
  });
  it.each(['HANDLED', 'IGNORED', 'FALSE_POSITIVE'] as const)('终态%s没有写入入口', (state) => {
    expect(allowedHandling(state)).toEqual([]);
  });
  it('不按角色猜权限，并支持框架管理员通配符', () => {
    expect(canAccess([], 'gbos2:alarm:handle')).toBe(false);
    expect(canAccess(['gbos2:alarm:query'], 'gbos2:alarm:handle')).toBe(false);
    expect(canAccess(['*:*:*'], 'gbos2:alarm:handle')).toBe(true);
  });
  it('本地日期转换为UTC，拒绝空值和无效时间', () => {
    const input = '2026-10-28T14:35:00';
    expect(toInstant(input)).toBe(new Date(input).toISOString());
    expect(() => toInstant('')).toThrow();
    expect(() => toInstant('not-a-date')).toThrow();
  });
  it('结束时间为空时不伪造当前时间', () => {
    expect(displayTime(null)).toBe('尚无结束时间');
  });
});
