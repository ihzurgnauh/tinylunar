# tinylunar

tinylunar 是一个高性能、极致压缩的农历查询库，专为 JavaScript/TypeScript 环境设计。

本库通过 16 位位字段打包（Bit-packing）协议，将 1901 年至 2100 年的农历数据压缩至 143KB（Deflate 压缩后仅约 50KB）。数据内置于代码中，支持全同步查询，具备 $O(1)$ 时间复杂度的检索性能。

## 核心特性

- **极致体积**：采用二进制编码，包体积极大的减小。
- **零依赖**：自包含解压引擎，无需安装任何外部运行时依赖。
- **全同步API**：无需异步加载数据文件，引入即可直接调用。
- **高性能推算**：通过数学模型实时推算星期、生肖及干支年，减少内存占用。

## 数据来源

- **原始数据**：历法原始数据来源于 **[香港天文台 (Hong Kong Observatory)](https://www.hko.gov.hk/tc/index.html)**。
- **数据解析**：感谢 [traditional-chinese-calendar-database](https://github.com/hungtcs/traditional-chinese-calendar-database) 项目提供的 JSON 解析支持。
- **使用规范**：请在遵守香港天文台相关数据公开使用协议的前提下使用本库。

## 安装

```bash
npm install tinylunar
# 或
pnpm add tinylunar
```

### 浏览器 CDN 引入

```html
<script type="module">
  import { lunar } from 'https://unpkg.com/tinylunar/dist/index.js';
  const info = lunar.query('2026-02-17');
  console.log(info);
</script>
```

## API 文档

本库默认导出单例对象 `lunar`。

### `lunar.query()`

统一查询接口。支持查询特定日期或指定月份的全月数据。

#### 1. 单日查询

```typescript
lunar.query(date?: Date | string | number, lang?: 'SC' | 'TC'): LunarInfo | null
```

*   **date**: 可选。支持 `Date` 对象、ISO 字符串（如 `2025-01-29`）或时间戳。默认值为系统当前时间。
*   **lang**: 可选。输出语言，`'SC'` 为简体中文，`'TC'` 为繁体中文。默认值为 `'SC'`。
*   **返回值**: 成功返回 `LunarInfo` 对象，日期超出范围（1901-2100）或输入非法返回 `null`。

#### 2. 整月查询

```typescript
lunar.query(year: number, month: number, lang?: 'SC' | 'TC'): (LunarInfo | null)[]
```

*   **year**: 必选。公历年份（1901-2100）。
*   **month**: 必选。公历月份（1-12）。
*   **返回值**: 包含该月所有天数的 `LunarInfo` 数组。数组索引 `i` 对应公历 `i + 1` 日。

## 数据结构 (LunarInfo)

```typescript
interface LunarInfo {
  day: string;          // 星期。例："星期五"
  gregorian: {
    year: number;       // 公历年
    month: number;      // 公历月 (1-12)
    date: number;       // 公历日
  };
  lunar: {
    year: string;       // 农历干支年。例："戊寅"
    month: string;      // 农历月。例："正月" 或 "闰六月"
    date: string;       // 农历日。例："初八"
    leapMonth: boolean; // 是否为闰月
  };
  zodiac: string;       // 生肖。例："虎"
  solarTerm: string;    // 24节气。无节气则为空字符串 ""
}
```

## 存储协议 (Binary Layout)

数据以 12 字节 Header 开头，随后是每单元 2 字节（16-bit）的每日数据块。

```text
Bit | 15 | 14 13 12 11 10 | 9 |  8  7  6  5  4 |  3  2  1  0 |
    +----+----------------+---+----------------+-------------+
    |  R |     Solar      | L |      Date      |    Month    |
    +----+----------------+---+----------------+-------------+
```

| 位段 (Bits) | 缩写  | 含义      | 说明                             |
| :---------- | :---- | :-------- | :------------------------------- |
| **15**      | R     | Reserved  | 预留位，固定填充 0。             |
| **14 - 10** | Solar | 节气索引  | 取值 0-24。0 代表当天无节气。    |
| **9**       | L     | Leap Flag | 闰月标志。1 为闰月，0 为正常月。 |
| **8 - 4**   | Date  | 农历日期  | 取值 1-30。对应初一至三十。      |
| **3 - 0**   | Month | 农历月份  | 取值 1-12。对应正月至腊月。      |

## 算法纠偏 (Inference Logic)

本库不存储星期、生肖和干支年，通过以下逻辑在查询时实时推算：

1.  **跨年判定**：根据解包后的农历月份与查询公历月份的相对位置，自动识别春节分界点。若公历年初出现农历年尾月份，则农历年自动回退一年，确保干支年切换准确。
2.  **星期推算**：采用数学公式（Sakamoto 算法）直接计算，不依赖 JavaScript `Date` 对象的本地时区实现。
3.  **索引映射**：基于纠偏后的农历年份，通过 60 甲子和 12 生肖周期的模运算映射。

## 许可证

[MIT](./LICENSE)
