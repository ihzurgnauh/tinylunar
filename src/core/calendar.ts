import { inflateSync } from 'fflate';
import { D } from '../data/index';
import { DICTS, YEAR_OFFSETS } from '../constants/index';
import { LunarInfo, Language } from '../types/index';

/** 内部持久化内存映射视图 */
let _u16View: Uint16Array | null = null;
let _metaStartYear = 0;
let _metaEndYear = 0;

/**
 * @internal
 * 初始化核心二进制资产。
 * 采用单例懒加载模式，执行数据解码与同步解压。
 */
function _lazyInit(): void {
  if (_u16View) return;
  try {
    const bStr = atob(D);
    const u8 = new Uint8Array(bStr.length);
    for (let i = 0; i < bStr.length; i++) u8[i] = bStr.charCodeAt(i);

    const raw = inflateSync(u8);
    const buffer = raw.buffer;
    const hView = new DataView(buffer, raw.byteOffset, 12);

    _metaStartYear = hView.getUint32(0, true);
    _metaEndYear = hView.getUint32(4, true);

    // 映射 Uint16 数据视图实现内存直达，偏移量 12 字节符合 2 字节对齐要求
    _u16View = new Uint16Array(buffer, raw.byteOffset + 12);
  } catch (err) {
    throw new Error(`[tinylunar] 数据初始化失败: ${err}`);
  }
}

/**
 * @internal
 * 基于 Sakamoto 算法推算星期。
 * 纯数学实现，避免 Date 对象分配产生的 GC 压力。
 * @returns 0 表示周日，1-6 表示周一至周六
 */
const _calcW = (y: number, m: number, d: number): number => {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const adY = m < 3 ? y - 1 : y;
  return (adY + (adY >> 2) - (adY / 100 | 0) + (adY / 400 | 0) + t[m - 1] + d) % 7;
};

/**
 * @internal
 * 获取公历指定月份的天数。
 */
const _getMD = (y: number, m: number): number => {
  if (m === 2) return (y & 3) === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28;
  return 31 - ((m - 1) % 7 % 2);
};

/**
 * 农历查询核心类
 */
export class LunarCalendar {
  /**
   * 核心解析引擎：位域解包与历法逻辑推算
   * 
   * 位数据存储布局 (16-bit):
   * [0-3位]   (4 bits): 农历月份索引 (1-12)
   * [4-8位]   (5 bits): 农历日期索引 (1-30)
   * [9位]     (1 bit) : 闰月标志位 (0:平月, 1:闰月)
   * [10-14位] (5 bits): 节气索引 (0-24, 0代表无节气)
   * 
   * @private
   */
  #res(off: number, y: number, m: number, d: number, w: number, dict: any): LunarInfo {
    const bits = _u16View![off];

    // 位运算拆解：提取各字段索引
    const lM = bits & 0x0F;           // 农历月
    const lD = (bits >> 4) & 0x1F;    // 农历日
    const isLp = (bits >> 9) & 1;     // 闰月标志
    const sIdx = (bits >> 10) & 0x1F; // 节气索引

    /**
     * 逻辑推算：农历年首判定
     * 因春节日期波动，若公历年初（1-2月）解析出农历年尾月份（11-12月），
     * 说明春节尚未到来，农历年份应归属于公历前一年。
     */
    const gzYear = (lM >= 11 && m <= 2) ? y - 1 : y;

    /** 
     * 逻辑推算：干支与生肖索引
     * 以 1924年(甲子) 为基准 0 索引，进行周期模运算还原。
     */
    const gzIdx = ((gzYear - 1924) % 60 + 60) % 60;

    return {
      day: dict.WEEK[w],
      gregorian: { year: y, month: m, date: d },
      lunar: {
        year: dict.GZ[gzIdx],
        month: (isLp ? dict.LEAP : "") + dict.MONTHS[lM - 1],
        date: dict.DATES[lD - 1],
        leapMonth: isLp === 1
      },
      zodiac: dict.ZO[gzIdx % 12],
      solarTerm: dict.SOLAR[sIdx] || ""
    };
  }

  /**
   * 验证日期字符串合法性，拦截 JS Date 对象的自动进位穿透
   * @private
   */
  #isValid(dObj: Date, raw: string): boolean {
    const y = dObj.getFullYear(), m = dObj.getMonth() + 1, d = dObj.getDate();
    const fmt = (n: number) => n < 10 ? '0' + n : n;
    const s = `${y}-${fmt(m)}-${fmt(d)}`;
    const r = raw.replace(/\//g, '-');
    return r.includes(s) || r.includes(`${y}-${m}-${d}`);
  }

  /**
   * 内部单日查询实现
   * @private
   */
  #qDay(input: Date | string | number, lang: Language): LunarInfo | null {
    let dObj: Date;
    if (typeof input === 'string') {
      dObj = new Date(input);
      if (!this.#isValid(dObj, input)) return null;
    } else {
      dObj = input instanceof Date ? input : new Date(input);
    }

    const y = dObj.getFullYear(), m = dObj.getMonth() + 1, d = dObj.getDate();
    if (isNaN(y) || y < _metaStartYear || y > _metaEndYear) return null;

    let off = YEAR_OFFSETS[y - _metaStartYear];
    for (let i = 1; i < m; i++) off += _getMD(y, i);
    off += (d - 1);

    if (!_u16View![off] || (_u16View![off] & 0x0F) === 0) return null;
    return this.#res(off, y, m, d, dObj.getDay(), DICTS[lang]);
  }

  /**
   * 内部整月批量查询实现
   * @private
   */
  #qMonth(y: number, m: number, lang: Language): (LunarInfo | null)[] {
    if (y < _metaStartYear || y > _metaEndYear || m < 1 || m > 12) return [];

    const dict = DICTS[lang];
    const len = _getMD(y, m);
    let off = YEAR_OFFSETS[y - _metaStartYear];
    for (let i = 1; i < m; i++) off += _getMD(y, i);

    const res = new Array(len);
    for (let d = 1; d <= len; d++) {
      // 极致性能优化：利用数学算法计算星期，避免循环内分配 Date 对象
      res[d - 1] = this.#res(off + d - 1, y, m, d, _calcW(y, m, d), dict);
    }
    return res;
  }

  /**
   * 内部整年批量查询实现
   * @private
   */
  #qYear(y: number, lang: Language): (LunarInfo | null)[] {
    if (y < _metaStartYear || y > _metaEndYear) return [];

    const dict = DICTS[lang];
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
    const totalDays = isLeap ? 366 : 365;

    // 极致优化：一次性分配全年数组空间
    const results = new Array(totalDays);
    let cursor = 0;

    for (let m = 1; m <= 12; m++) {
      const len = _getMD(y, m);
      let off = YEAR_OFFSETS[y - _metaStartYear];
      for (let i = 1; i < m; i++) off += _getMD(y, i);

      for (let d = 1; d <= len; d++) {
        results[cursor++] = this.#res(off + d - 1, y, m, d, _calcW(y, m, d), dict);
      }
    }
    return results;
  }

  /**
   * 查询指定公历日期的详细农历信息
   * @param date - 公历日期（Date对象/日期字符串/时间戳）
   * @param lang - 输出语言编码 ('SC'|'TC')
   */
  public query(date: Date | string | number = new Date(), lang: Language = 'SC'): LunarInfo | null {
    _lazyInit();
    return this.#qDay(date, lang);
  }

  /**
   * 批量查询指定公历月份的整月农历数据
   * @param year - 公历年份 (1901-2100)
   * @param month - 公历月份 (1-12)
   * @param lang - 输出语言编码 ('SC'|'TC')
   */
  public queryMonth(year: number, month: number, lang: Language = 'SC'): (LunarInfo | null)[] {
    _lazyInit();
    return this.#qMonth(year, month, lang);
  }

  /**
   * 批量查询指定公历年份的整年农历数据
   * @param year - 公历年份 (1901-2100)
   * @param lang - 输出语言编码 ('SC'|'TC')
   */
  public queryYear(year: number, lang: Language = 'SC'): (LunarInfo | null)[] {
    _lazyInit();
    return this.#qYear(year, lang);
  }

  /**
   * 获取指定公历年份全年的 24 节气列表
   * @param year - 公历年份 (1901-2100)
   * @param lang - 输出语言编码 ('SC'|'TC')
   */
  public getSolarTerms(year: number, lang: Language = 'SC'): { name: string; date: { year: number; month: number; day: number }; lunar: string }[] {
    _lazyInit();
    // 显式调用私有批量方法，提高性能并解决类型推断告警
    const yearData = this.#qYear(year, lang);
    const terms = [];
    for (let i = 0; i < yearData.length; i++) {
      const d = yearData[i];
      if (d && d.solarTerm) {
        terms.push({
          name: d.solarTerm,
          date: { year: d.gregorian.year, month: d.gregorian.month, day: d.gregorian.date },
          lunar: `${d.lunar.month}${d.lunar.date}`
        });
      }
    }
    return terms;
  }

  /**
   * 获取当前二进制资产支持的年份范围
   */
  public getSupportRange(): { start: number; end: number } {
    _lazyInit();
    return { start: _metaStartYear, end: _metaEndYear };
  }
}

/** 导出的单例实例 */
export const lunisolar = new LunarCalendar();
