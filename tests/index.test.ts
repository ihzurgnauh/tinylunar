import { describe, it, expect } from 'vitest';
import { lunisolar } from '@tinylunar';

describe('tinylunar 核心逻辑与历法一致性测试', () => {

  describe('1. 单日查询接口验证 (query)', () => {
    it('应能正确解析 1998-03-06 (惊蛰/戊寅虎年)', () => {
      const res = lunisolar.query('1998-03-06');
      expect(res).toMatchObject({
        lunar: {
          year: '戊寅',
          month: '二月',
          date: '初八'
        },
        solarTerm: '惊蛰',
        zodiac: '虎',
        day: '星期五'
      });
    });

    it('应能正确解析 2024-02-10 (春节/甲辰龙年起点)', () => {
      const res = lunisolar.query('2024-02-10');
      expect(res).toMatchObject({
        lunar: { year: '甲辰', month: '正月', date: '初一' },
        zodiac: '龙'
      });
    });

    it('跨年纠偏：处理公历1/2月属于农历旧年的日期 (2025-01-20)', () => {
      const res = lunisolar.query('2025-01-20');
      // 2025-01-20 农历为甲辰年十二月廿一
      expect(res?.lunar.year).toBe('甲辰');
    });

    it('多语言字典映射检查 (简体 vs 繁体)', () => {
      const resSC = lunisolar.query('1998-03-06', 'SC');
      const resTC = lunisolar.query('1998-03-06', 'TC');
      expect(resSC?.solarTerm).toBe('惊蛰');
      expect(resTC?.solarTerm).toBe('驚蟄');
      expect(resTC?.zodiac).toBe('虎');
    });
  });

  describe('2. 整月批量查询接口验证 (queryMonth)', () => {
    it('应返回正确长度且顺序对齐的数组 (2026年1月)', () => {
      const res = lunisolar.queryMonth(2026, 1);
      expect(res).toBeInstanceOf(Array);
      expect(res).toHaveLength(31);
      // 2026-01-01 为十一月十三
      expect(res[0]?.lunar.date).toBe('十三');
      expect(res[0]?.gregorian).toMatchObject({ month: 1, date: 1 });
    });

    it('应正确处理闰年2月天数 (2024年2月)', () => {
      const res = lunisolar.queryMonth(2024, 2);
      expect(res).toHaveLength(29);
      expect(res[28]?.gregorian.date).toBe(29);
    });
  });

  describe('3. 整年批量查询接口验证 (queryYear)', () => {
    it('平年应返回 365 天数据 (2025年)', () => {
      const res = lunisolar.queryYear(2025);
      expect(res).toHaveLength(365);
    });

    it('闰年应返回 366 天数据 (2024年)', () => {
      const res = lunisolar.queryYear(2024);
      expect(res).toHaveLength(366);
    });
  });

  describe('4. 节气汇总接口验证 (getSolarTerms)', () => {
    it('应精准提取全年 24 个节气节点 (2025年)', () => {
      const terms = lunisolar.getSolarTerms(2025);
      expect(terms).toHaveLength(24);
      // 验证立春：2025-02-03
      const lichun = terms.find(t => t.name === '立春');
      expect(lichun?.date).toMatchObject({ year: 2025, month: 2, day: 3 });
    });

    it('应支持繁体节气名称提取', () => {
      const terms = lunisolar.getSolarTerms(1998, 'TC');
      expect(terms.some(t => t.name === '驚蟄')).toBe(true);
    });
  });

  describe('5. 异常输入与边界判定', () => {
    it('公历合法性：拦截非闰年2月29日', () => {
      expect(lunisolar.query('2023-02-29')).toBeNull();
    });

    it('公历合法性：拦截小月31日', () => {
      expect(lunisolar.query('2023-04-31')).toBeNull();
    });

    it('范围判定：超出 1901-2100 范围应返回 null', () => {
      expect(lunisolar.query('1900-12-31')).toBeNull();
      expect(lunisolar.query('2101-01-01')).toBeNull();
    });

    it('元数据验证：正确读取支持范围', () => {
      const range = lunisolar.getSupportRange();
      expect(range).toMatchObject({ start: 1901, end: 2100 });
    });
  });

  describe('6. 闰月处理准确性验证', () => {
    it('解析 2023 年闰二月 (2023-04-19)', () => {
      const res = lunisolar.query('2023-04-19');
      expect(res?.lunar).toMatchObject({
        month: '闰二月',
        leapMonth: true
      });
    });

    it('解析 2025 年闰六月 (2025-08-13)', () => {
      const res = lunisolar.query('2025-08-13');
      expect(res?.lunar).toMatchObject({
        month: '闰六月',
        leapMonth: true
      });
    });
  });

});
