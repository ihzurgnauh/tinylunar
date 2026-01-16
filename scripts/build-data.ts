import * as fs from 'node:fs';
import * as zlib from 'node:zlib';
import * as path from 'node:path';

/** 资产源路径与输出路径 */
const BIN_PATH = path.resolve(process.cwd(), './data/calendar.bin');
const OUT_PATH = path.resolve(process.cwd(), './src/data/index.ts');

/**
 * 执行数据压缩并生成嵌入式 TypeScript 源码文件
 */
function build(): void {
  if (!fs.existsSync(BIN_PATH)) {
    console.error('Error: Source file data/calendar.bin not found.');
    process.exit(1);
  }

  const bin = fs.readFileSync(BIN_PATH);

  /**
   * 压缩:使用 deflateRawSync 生成原始流，确保与 fflate 解压内核兼容
   * 采用最高压缩等级，最小化最终包体积
   */
  const compressed = zlib.deflateRawSync(bin, { level: 9 });
  const b64 = compressed.toString('base64');

  const content = `/** 
 * AUTO-GENERATED FILE - DO NOT MODIFY 
 */
export const D = "${b64}";\n`;

  const dir = path.dirname(OUT_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  fs.writeFileSync(OUT_PATH, content, 'utf8');
  console.log(`Build Success: ${(bin.length / 1024).toFixed(1)}KB -> ${(compressed.length / 1024).toFixed(1)}KB`);
}

build();
