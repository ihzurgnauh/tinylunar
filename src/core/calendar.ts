import { inflateSync } from 'fflate';
import { D } from '../data/index';
import { DICTS, YEAR_OFFSETS } from '../constants/index';
import { LunarInfo, Language } from '../types/index';

/** 内部持久化内存映射 */
let _u16View: Uint16Array | null = null;
let _metaStartYear = 0;
let _metaEndYear = 0;

/**
 * @internal
 * 初始化核心二进制资产。
 * 采用单例懒加载模式，执行 Base64 解码与同步解压。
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
   * 位域解包与历法逻辑推算。
   * 16-bit 协议布局：农历月(4b) | 农历日(5b) | 闰(1b) | 节气(5b) | 预留(1b)。
   */
  #res(off: number, y: number, m: number, d: number, w: number, dict: any): LunarInfo {
    const bits = _u16View![off];
    const lM = bits & 0x0F;
    const lD = (bits >> 4) & 0x1F;
    const isLp = (bits >> 9) & 1;
    const sIdx = (bits >> 10) & 0x1F;

    /**
     * 农历年首判定：
     * 春节为农历年分界点。若公历年初（1-2月）解析出农历年尾月份（11-12月），
     * 则判定春节未到，农历年份归属于公历前一年。
     */
    const gzY = (lM >= 11 && m <= 2) ? y - 1 : y;

    /** 
     * 基于 1924年（甲子）的循环模运算，还原干支与生肖索引。
     */
    const gzIdx = ((gzY - 1924) % 60 + 60) % 60;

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
   * 验证日期字符串是否由于 Date 对象自动进位导致非法。
   */
  #isValid(dObj: Date, raw: string): boolean {
    const y = dObj.getFullYear(), m = dObj.getMonth() + 1, d = dObj.getDate();
    const fmt = (n: number) => n < 10 ? '0' + n : n;
    const s = `${y}-${fmt(m)}-${fmt(d)}`;
    const r = raw.replace(/\//g, '-');
    return r.includes(s) || r.includes(`${y}-${m}-${d}`);
  }

  /** 单日查询实现 */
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

  /** 整月批量查询实现 */
  #qMonth(y: number, m: number, lang: Language): (LunarInfo | null)[] {
    if (y < _metaStartYear || y > _metaEndYear || m < 1 || m > 12) return [];

    const dict = DICTS[lang];
    const len = _getMD(y, m);
    let off = YEAR_OFFSETS[y - _metaStartYear];
    for (let i = 1; i < m; i++) off += _getMD(y, i);

    const res = new Array(len);
    for (let d = 1; d <= len; d++) {
      res[d - 1] = this.#res(off + d - 1, y, m, d, _calcW(y, m, d), dict);
    }
    return res;
  }

  /**
   * 查询农历信息
   * 
   * @param dateOrYear - 公历日期（Date/String/Number）或年份（Number）
   * @param langOrMonth - 语言编码（'SC'|'TC'）或月份（Number）
   * @param lang - 在月份查询模式下指定语言编码（'SC'|'TC'）
   * 
   * @example
   * lunisolar.query('2025-01-29') // 查询单日
   * lunisolar.query(2025, 1)      // 查询整月
   */
  public query(date?: Date | string | number, lang?: Language): LunarInfo | null;
  public query(year: number, month: number, lang?: Language): (LunarInfo | null)[];
  public query(a1: any = new Date(), a2?: any, a3: Language = 'SC'): any {
    _lazyInit();
    if (typeof a1 === 'number' && typeof a2 === 'number') {
      return this.#qMonth(a1, a2, (a3 || 'SC') as Language);
    }
    return this.#qDay(a1, (a2 || 'SC') as Language);
  }
}

/**
 * 导出的单例实例
 */
export const lunisolar = new LunarCalendar();
