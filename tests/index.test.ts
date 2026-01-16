import { describe, it, expect } from 'vitest';
import { lunisolar } from '@tinylunar';

describe('tinylunar 核心逻辑与历法一致性测试', () => {

  describe('1. 基础解析与关键节点验证', () => {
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
        lunar: {
          year: '甲辰',
          month: '正月',
          date: '初一'
        },
        zodiac: '龙'
      });
    });
  });

  describe('2. 跨年纠偏逻辑 (农历年首自动判定)', () => {
    it('处理公历 1/2 月份中属于农历旧年的日期', () => {
      const res = lunisolar.query('2025-01-20');
      // 2025-01-20 对应的农历是 2024年(甲辰)十二月廿一
      expect(res?.lunar.year).toBe('甲辰');
      expect(res?.zodiac).toBe('龙');
    });

    it('处理公历 1/2 月份中已进入农历新年的日期', () => {
      const res = lunisolar.query('2023-01-22');
      // 2023-01-22 是癸卯年正月初一
      expect(res?.lunar.year).toBe('癸卯');
      expect(res?.zodiac).toBe('兔');
    });
  });

  describe('3. 闰月处理准确性', () => {
    it('解析 2023 年闰二月的最后一天 (闰二月廿九)', () => {
      const res = lunisolar.query('2023-04-19');
      expect(res?.lunar).toMatchObject({
        month: '闰二月',
        date: '廿九',
        leapMonth: true
      });
    });

    it('正确执行闰月到次月的平滑过渡', () => {
      const res = lunisolar.query('2023-04-20');
      expect(res?.lunar).toMatchObject({
        month: '三月',
        date: '初一',
        leapMonth: false
      });
    });

    it('解析 2025 年闰六月期间的日期', () => {
      const res = lunisolar.query('2025-08-13');
      expect(res?.lunar).toMatchObject({
        month: '闰六月',
        date: '二十',
        leapMonth: true
      });
    });
  });

  describe('4. 公历日期合法性校验', () => {
    it('非闰年的 2月29日 应返回 null', () => {
      expect(lunisolar.query('2023-02-29')).toBeNull();
    });

    it('闰年的 2月29日 应能返回正确数据', () => {
      const res = lunisolar.query('2024-02-29');
      expect(res?.gregorian.date).toBe(29);
    });

    it('无效的月份或日期应返回 null', () => {
      expect(lunisolar.query('2023-04-31')).toBeNull();
      expect(lunisolar.query('2023-13-01')).toBeNull();
    });
  });

  describe('5. 批量整月查询', () => {
    it('应返回正确长度且顺序对齐的数组', () => {
      const res = lunisolar.query(2026, 1);
      expect(res).toBeInstanceOf(Array);
      expect(res).toHaveLength(31);

      // 验证首尾日期的一致性
      expect(res[0]?.lunar.date).toBe('十三');  // 2026-01-01
      expect(res[30]?.lunar.date).toBe('十三'); // 2026-01-31
      expect(res[0]?.gregorian.date).toBe(1);
    });
  });

  describe('6. 多语言字典映射 (简繁切换)', () => {
    const testDate = '1998-03-06';

    it('默认应输出简体中文 (SC)', () => {
      const res = lunisolar.query(testDate);
      expect(res?.solarTerm).toBe('惊蛰');
    });

    it('指定参数后应输出繁体中文 (TC)', () => {
      const res = lunisolar.query(testDate, 'TC');
      expect(res?.solarTerm).toBe('驚蟄');
      expect(res?.zodiac).toBe('虎');
    });
  });

  describe('7. 极端边界与范围检查', () => {
    it('支持的最小公历边界: 1901-01-01', () => {
      const res = lunisolar.query('1901-01-01');
      expect(res?.lunar).toMatchObject({
        month: '十一月',
        date: '十一'
      });
    });

    it('支持的最大公历边界: 2100-12-31', () => {
      const res = lunisolar.query('2100-12-31');
      expect(res?.lunar).toMatchObject({
        year: '庚申',
        month: '十二月',
        date: '初一'
      });
    });

    it('超出 1901-2100 范围时应返回 null', () => {
      expect(lunisolar.query('1900-12-31')).toBeNull();
      expect(lunisolar.query('2101-01-01')).toBeNull();
    });
  });
});
