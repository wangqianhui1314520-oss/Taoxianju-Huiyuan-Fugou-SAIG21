// 统一构建：顾客端 → backend/web/m，店主端 → backend/web/admin。
import { build } from 'vite';
import { fileURLToPath } from 'node:url';

await build({ configFile: fileURLToPath(new URL('./customer/vite.config.js', import.meta.url)) });
await build({ configFile: fileURLToPath(new URL('./owner/vite.config.js', import.meta.url)) });
console.log('✓ 双端构建完成');