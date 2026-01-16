export type Language = 'SC' | 'TC';

export interface LunarInfo {
  /** 星期 (如: 星期五) */
  day: string;
  /** 公历日期 */
  gregorian: { year: number; month: number; date: number };
  /** 农历详细数据 */
  lunar: {
    /** 农历干支年 (如: 戊寅) */
    year: string;
    /** 农历月份 (如: 正月 / 闰六月) */
    month: string;
    /** 农历日期 (如: 初八) */
    date: string;
    /** 是否为闰月 */
    leapMonth: boolean;
  };
  /** 生肖 (如: 虎) */
  zodiac: string;
  /** 节气名称 (如: 惊蛰)，无节气时为空字符串 */
  solarTerm: string;
}
