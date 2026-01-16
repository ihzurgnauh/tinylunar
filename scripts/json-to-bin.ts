import * as fs from 'node:fs';
import * as path from 'node:path';
import { DICTS, YEAR_OFFSETS } from '../src/constants/index';

/**
 * @file json-to-bin.ts
 * @description 农历数据转换：将原始JSON数据打包为16-bit二进制
 * 
 * 存储协议定义 (必须与读取端 src/core/calendar.ts 严格一致)
 * -------------------------------------------------------------------------
 * 文件头 Header (12 字节):
 * [0-3字节]  : startYear (Uint32LE) - 数据起始年份
 * [4-7字节]  : endYear   (Uint32LE) - 数据结束年份
 * [8-11字节] : totalDays (Uint32LE) - 文件包含的总记录天数
 * 
 * 数据块 Data Block (从 12 字节开始):
 * 每一天占用 2 字节 (Uint16LE)，位域 (Bit-field) 分配如下：
 * [位 0-3]   (4位): 农历月份索引 (1-12)
 * [位 4-8]   (5位): 农历日期索引 (1-30)
 * [位 9]     (1位): 闰月标志位 (0:否, 1:是)
 * [位 10-14] (5位): 节气索引 (0-24, 0 代表无节气)
 * [位 15]    (1位): 预留填充位
 * -------------------------------------------------------------------------
 */

const CONFIG = {
  // 可修改开始与结束年份以调整数据范围
  START_YEAR: 1901,
  END_YEAR: 2100,
  HEADER_SIZE: 12, // 协议头部长度
  DATA_SIZE: 2,    // 步长：2 字节/天
  SOURCE: path.resolve(process.cwd(), './data/source.json'),
  OUTPUT: path.resolve(process.cwd(), './data/calendar.bin'),
};

/**
 * 判定公历闰年
 * 逻辑：四年一闰，百年不闰，四百年再闰
 */
const isLeapYear = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);

/** 
 * 计算偏移索引 (数学对齐逻辑)
 * @description 计算指定日期相对于 START_YEAR 1月1日的绝对天数偏移，用于二进制物理寻址。
 */
function getOffsetIndex(y: number, m: number, d: number, startYear: number): number {
  if (y < startYear) return -1;
  let days = 0;
  // 预计算表累加整年天数偏移，实现 O(1) 定位年份基准
  days += YEAR_OFFSETS[y - startYear];

  // 累加目标年份中当月之前的月份总天数
  const mDays = [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  for (let i = 0; i < m - 1; i++) days += mDays[i];

  // 加上当日偏移
  return days + (d - 1);
}

/**
 * 执行转换与打包
 */
async function convert(): Promise<void> {
  // 环境检查
  if (!fs.existsSync(CONFIG.SOURCE)) {
    console.error(`[Fatal] Source JSON missing: ${CONFIG.SOURCE}`);
    process.exit(1);
  }

  console.log('Loading source JSON...');
  const rawData = JSON.parse(fs.readFileSync(CONFIG.SOURCE, 'utf8'));

  // 初始化 Buffer。计算公式：Header + 总天数 * 2 字节
  // 使用 2100-12-31 作为计算终点
  const totalDays = getOffsetIndex(CONFIG.END_YEAR, 12, 31, CONFIG.START_YEAR) + 1;
  const buffer = new ArrayBuffer(CONFIG.HEADER_SIZE + totalDays * CONFIG.DATA_SIZE);
  const view = new DataView(buffer);

  /**
   * 第一阶段：写入文件头 (Header)
   * 记录文件的坐标系元数据
   */
  view.setUint32(0, CONFIG.START_YEAR, true);
  view.setUint32(4, CONFIG.END_YEAR, true);
  view.setUint32(8, totalDays, true);

  // 提取字典用于源数据匹配
  const { MONTHS, DATES, SOLAR } = DICTS.TC;
  const safe = (v: any) => (v || "").toString().trim();

  console.log(`执行位打包: ${CONFIG.START_YEAR} - ${CONFIG.END_YEAR}`);

  /**
   * 位打包 (Bit-packing)
   * 将字符串映射为索引并打包进 Uint16
   */
  rawData.forEach((item: any) => {
    const { year, month, date } = item.gregorian;
    const idx = getOffsetIndex(year, month, date, CONFIG.START_YEAR);

    // 过滤范围外数据
    if (idx < 0 || idx >= totalDays) return;

    let bits = 0;

    // 处理农历月份 (4 bits): 过滤繁体“閏”字前缀
    const mStr = safe(item.lunar.month).replace("閏", "");
    const mIdx = MONTHS.indexOf(mStr) + 1; // 1-12，0代表缺失

    // 处理农历日期 (5 bits)
    const dIdx = DATES.indexOf(safe(item.lunar.date)) + 1; // 1-30

    // 处理闰月标志位 (1 bit)
    const isLeap = item.lunar.leapMonth ? 1 : 0;

    // 处理节气索引 (5 bits)
    const sStr = safe(item.solarTerm);
    const sIdx = SOLAR.indexOf(sStr); // 若无节气 indexOf 返回 -1

    bits |= (mIdx & 0x0F);                          // 位 0-3
    bits |= ((dIdx & 0x1F) << 4);                   // 位 4-8
    bits |= (isLeap << 9);                          // 位 9
    bits |= (((sIdx === -1 ? 0 : sIdx) & 0x1F) << 10); // 位 10-14

    // 将打包好的 16 位整数写入 Buffer 的对应物理地址
    view.setUint16(CONFIG.HEADER_SIZE + idx * CONFIG.DATA_SIZE, bits, true);
  });

  const dir = path.dirname(CONFIG.OUTPUT);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CONFIG.OUTPUT, Buffer.from(buffer));

  // 输出构建统计
  console.log('\n-------------------------------------------');
  console.log('Build Status: Success');
  console.log(`Range:        ${CONFIG.START_YEAR}-${CONFIG.END_YEAR}`);
  console.log(`Total Days:   ${totalDays}`);
  console.log(`Bundle Size:  ${(buffer.byteLength / 1024).toFixed(2)} KB`);
  console.log(`Output Path:  ${CONFIG.OUTPUT}`);
  console.log('-------------------------------------------\n');
}

convert();
