# tinylunar

![Node Support](https://img.shields.io/badge/node-%3E%3D16-blue.svg)![Browser Support](https://img.shields.io/badge/browser-ESM-blue.svg)![TypeScript](https://img.shields.io/badge/language-TypeScript-blue.svg)![License](https://img.shields.io/badge/license-MIT-green.svg)

本库采用 16 位位字段打包（Bit-packing）协议，将 1901 年至 2100 年的农历数据存储为 143KB 的二进制格式（经 Deflate 压缩嵌入代码后约 50KB）。数据内置于包内，提供同步查询接口，具备 $O(1)$ 时间复杂度的检索性能。

## 核心特性

- **数据压缩**：采用二进制位域编码，显著减小数据体积。
- **零运行时依赖**：自包含解压逻辑，无需安装额外的运行库。
- **同步 API**：数据随代码加载，无需执行异步网络请求，引入即可调用。

## 数据来源

- **原始数据**：历法原始数据来源于 **[香港天文台 (Hong Kong Observatory)](https://www.hko.gov.hk/tc/index.html)**。
- **数据解析**：本项目采用了由 [traditional-chinese-calendar-database](https://github.com/hungtcs/traditional-chinese-calendar-database) 项目提供的 JSON 数据作为构建源，在此表示感谢。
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
  import { lunisolar } from 'https://unpkg.com/tinylunar/dist/index.js';
  const info = lunisolar.query('2026-02-17');
  console.log(info);
</script>
```

## 接口说明

本库默认导出单例对象 `lunisolar`。

### `lunisolar.query()`

统一查询接口，支持单日查询或指定月份的全月批量查询。

#### 1. 查询模式

| 模式         | 方法签名                              | 返回类型                |
| :----------- | :------------------------------------ | :---------------------- |
| **单日查询** | `lunisolar.query(date?, lang?)`       | `LunarInfo \| null`     |
| **整月查询** | `lunisolar.query(year, month, lang?)` | `(LunarInfo \| null)[]` |

#### 2. 参数详情

| 参数    | 类型                       | 默认值       | 说明                                                         |
| :------ | :------------------------- | :----------- | :----------------------------------------------------------- |
| `date`  | `Date \| string \| number` | `new Date()` | 公历日期。支持 Date 对象、ISO 字符串 (YYYY-MM-DD) 或时间戳。 |
| `year`  | `number`                   | -            | 公历年份，范围：1901 - 2100。                                |
| `month` | `number`                   | -            | 公历月份，范围：1 - 12。                                     |
| `lang`  | `'SC' \| 'TC'`             | `'SC'`       | 输出语言。`'SC'`: 简体中文, `'TC'`: 繁体中文。               |

---

### 3. 示例

#### 单日查询

```typescript
import { lunisolar } from 'tinylunar';

// 1. 当前日期
const result = lunisolar.query();

// 2. 指定日期字符串 (支持严格格式校验)
const result = lunisolar.query('2026-02-17');

// 3. 指定繁体输出
const result = lunisolar.query('2026-02-17', 'TC');
```

#### 整月查询

返回包含该月所有天数的数组，数组索引 `i` 对应公历 `i + 1` 号。

```typescript
import { lunisolar } from 'tinylunar';

// 获取 2026 年 1 月全月数据
const monthData = lunisolar.query(2026, 1);

console.log(monthData.length);    // 31
console.log(monthData[0].lunar);  // 1号的农历数据
```

## 返回对象结构 (LunarInfo)

| 属性              | 类型      | 说明                                      |
| :---------------- | :-------- | :---------------------------------------- |
| `day`             | `string`  | 星期。例：`星期五`                        |
| `gregorian`       | `object`  | 公历对象，含 `year`, `month`, `date` 属性 |
| `lunar.year`      | `string`  | 农历干支年。例：`戊寅`                    |
| `lunar.month`     | `string`  | 农历月份。例：`正月` 或 `闰六月`          |
| `lunar.date`      | `string`  | 农历日期。例：`初八`                      |
| `lunar.leapMonth` | `boolean` | 是否为闰月                                |
| `zodiac`          | `string`  | 生肖。例：`虎`                            |
| `solarTerm`       | `string`  | 24 节气名称。无节气则为空字符串           |

## 存储协议 (Binary Layout)

数据由 12 字节 Header 开头，随后是每单元 2 字节（16-bit）的每日数据块。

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

## 算法推算 (Inference Logic)

本库不直接存储星期、生肖和干支年，通过以下逻辑在查询时生成：

1.  **跨年判定**：根据农历月份与公历月份的相对位置，自动识别春节分界点并纠偏农历年份，确保干支年切换准确。
2.  **星期推算**：采用数学公式（Sakamoto 算法）实现，不依赖宿主环境的本地时区偏移。
3.  **索引映射**：基于纠偏后的农历年份，通过 60 甲子和 12 生肖周期的模运算完成映射。

## 许可证

[MIT](./LICENSE)
