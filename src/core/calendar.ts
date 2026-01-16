import { inflateSync } from 'fflate';
import { D } from '../data';
import { DICTS, YEAR_OFFSETS } from '../constants';
import { LunarInfo, Language } from '../types';

/** 内部全局状态缓存 */
let calendarDataView: Uint16Array | null = null;
let calendarMetadata = { startYear: 0, endYear: 0 };

/**
 * @internal 
 * 数据初始化：执行 Base64 解码、同步解压并建立内存映射
 */
function initializeData(): void {
  if (calendarDataView) return;
  try {
    const binaryString = atob(D);
    const uint8Array = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      uint8Array[i] = binaryString.charCodeAt(i);
    }

    const decompressed = inflateSync(uint8Array);
    const rawBuffer = decompressed.buffer;
    const headerView = new DataView(rawBuffer, decompressed.byteOffset, 12);

    calendarMetadata.startYear = headerView.getUint32(0, true);
    calendarMetadata.endYear = headerView.getUint32(4, true);

    // 数据区紧随 12 字节的文件头之后
    calendarDataView = new Uint16Array(rawBuffer, decompressed.byteOffset + 12);
  } catch (error) {
    throw new Error(`[tinylunar] 数据初始化失败: ${error}`);
  }
}

/** 
 * @internal 
 * Sakamoto 算法推算星期：纯数学实现，避免频繁创建 Date 对象
 */
const calculateWeekday = (year: number, month: number, day: number): number => {
  const monthOffsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const adjustedYear = month < 3 ? year - 1 : year;
  return (adjustedYear + (adjustedYear >> 2) - Math.floor(adjustedYear / 100) + Math.floor(adjustedYear / 400) + monthOffsets[month - 1] + day) % 7;
};

/** 
 * @internal 
 * 获取公历月份天数
 */
const getGregorianMonthDays = (year: number, month: number): number => {
  if (month === 2) {
    const isLeap = (year & 3) === 0 && (year % 100 !== 0 || year % 400 === 0);
    return isLeap ? 29 : 28;
  }
  return 31 - ((month - 1) % 7 % 2);
};

export class LunarCalendar {
  /**
   * 核心解析引擎：拆解 16-bit 位数据并执行逻辑推算
   * 
   * 位数据布局 (Uint16):
   * [0-3位]   (4 bits): 农历月份索引 (1-12)
   * [4-8位]   (5 bits): 农历日期索引 (1-30)
   * [9位]     (1 bit) : 闰月标志 (0:平月, 1:闰月)
   * [10-14位] (5 bits): 节气索引 (0-24, 0代表无)
   */
  private parseBinaryData(
    offset: number,
    year: number,
    month: number,
    day: number,
    weekday: number,
    dictionary: any
  ): LunarInfo {
    const packedBits = calendarDataView![offset];

    const lunarMonthIndex = packedBits & 0x0F;
    const lunarDateIndex = (packedBits >> 4) & 0x1F;
    const isLeapMonth = (packedBits >> 9) & 1;
    const solarTermIndex = (packedBits >> 10) & 0x1F;

    // 跨年纠偏：根据农历月与公历月相对位置判定农历年份
    const ganZhiYear = (lunarMonthIndex >= 11 && month <= 2) ? year - 1 : year;
    // 以 1924年(甲子)为基准进行 60 甲子与 12 生肖的周期模运算
    const ganZhiIndex = (ganZhiYear - 1924) >= 0
      ? (ganZhiYear - 1924) % 60
      : (ganZhiYear - 1924) % 60 + 60;

    return {
      day: dictionary.WEEK[weekday],
      gregorian: { year, month, date: day },
      lunar: {
        year: dictionary.GZ[ganZhiIndex],
        month: (isLeapMonth ? dictionary.LEAP : "") + dictionary.MONTHS[lunarMonthIndex - 1],
        date: dictionary.DATES[lunarDateIndex - 1],
        leapMonth: isLeapMonth === 1
      },
      zodiac: dictionary.ZO[ganZhiIndex % 12],
      solarTerm: dictionary.SOLAR[solarTermIndex] || ""
    };
  }

  /**
   * 内部方法：执行单日查询
   */
  private querySingleDay(input: Date | string | number, lang: Language): LunarInfo | null {
    let dateObject: Date;
    let validator: { y: number; m: number; d: number } | null = null;

    if (typeof input === 'string') {
      const parts = input.split(/[-/]/).map(Number);
      if (parts.length >= 3) validator = { y: parts[0], m: parts[1], d: parts[2] };
      dateObject = new Date(input);
    } else {
      dateObject = input instanceof Date ? input : new Date(input);
    }

    if (isNaN(dateObject.getTime())) return null;

    const year = dateObject.getFullYear();
    const month = dateObject.getMonth() + 1;
    const day = dateObject.getDate();

    if (validator && (year !== validator.y || month !== validator.m || day !== validator.d)) return null;
    if (year < calendarMetadata.startYear || year > calendarMetadata.endYear) return null;

    let offset = YEAR_OFFSETS[year - calendarMetadata.startYear];
    for (let i = 1; i < month; i++) offset += getGregorianMonthDays(year, i);
    offset += (day - 1);

    if (!calendarDataView![offset] || (calendarDataView![offset] & 0x0F) === 0) return null;
    return this.parseBinaryData(offset, year, month, day, dateObject.getDay(), DICTS[lang]);
  }

  /**
   * 内部方法：执行整月查询
   */
  private queryFullMonth(year: number, month: number, lang: Language): (LunarInfo | null)[] {
    if (year < calendarMetadata.startYear || year > calendarMetadata.endYear || month < 1 || month > 12) return [];

    const dictionary = DICTS[lang];
    const monthDays = getGregorianMonthDays(year, month);
    let startOffset = YEAR_OFFSETS[year - calendarMetadata.startYear];
    for (let i = 1; i < month; i++) startOffset += getGregorianMonthDays(year, i);

    const monthResults = new Array(monthDays);
    for (let day = 1; day <= monthDays; day++) {
      const weekday = calculateWeekday(year, month, day);
      monthResults[day - 1] = this.parseBinaryData(startOffset + day - 1, year, month, day, weekday, dictionary);
    }
    return monthResults;
  }

  /**
   * 统一查询接口
   * 
   * @param dateOrYear - 单日查询提供 Date/字符串/时间戳；整月查询提供年份数字
   * @param langOrMonth - 单日查询提供语言('SC'|'TC')；整月查询提供月份数字
   * @param lang - 仅在整月查询时作为第三个参数提供语言('SC'|'TC')
   */
  public query(date?: Date | string | number, lang?: Language): LunarInfo | null;
  public query(year: number, month: number, lang?: Language): (LunarInfo | null)[];
  public query(arg1: any = new Date(), arg2?: any, arg3: Language = 'SC'): any {
    initializeData();

    if (typeof arg1 === 'number' && typeof arg2 === 'number') {
      return this.queryFullMonth(arg1, arg2, (arg3 || 'SC') as Language);
    }

    return this.querySingleDay(arg1, (arg2 || 'SC') as Language);
  }
}

export const lunar = new LunarCalendar();
export default lunar;
