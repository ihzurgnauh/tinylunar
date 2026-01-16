/**
 * tinylunar
 * 基于 16-bit 二进制压缩协议的农历查询工具库
 */

// 导出公共类型定义
export * from './types/index';

// 导出核心类及单例实例
export { LunarCalendar, lunisolar } from './core/calendar';

// 默认导出单例实例
import { lunisolar } from './core/calendar';
export default lunisolar;
