// #21 前端截图：真实点击流程，输出到 ../验收素材/截图-新前端/
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/Vibe coding/SAIG/赛道3/.workbuddy/node_modules/playwright-core');
const chrome = 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe';
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', '验收素材', '截图-新前端');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:8718/', { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '重置' }).click();
await page.waitForTimeout(200);

// 顾客端：未入会
await page.screenshot({ path: join(outDir, '01-顾客端-未入会.png') });

// 入会 → 领券 → 截「入会后提醒仍关闭」
await page.getByRole('button', { name: '一键入会' }).click();
await page.waitForTimeout(250);
await page.screenshot({ path: join(outDir, '02-顾客端-入会后提醒仍关闭.png') });

// 领生日券 + 订阅 + 问一次助手
await page.getByRole('button', { name: '领取' }).click();
await page.waitForTimeout(200);
await page.getByRole('button', { name: '订阅站内提醒' }).click();
await page.waitForTimeout(200);
await page.getByPlaceholder('问点什么…').fill('我的券能用吗？');
await page.getByRole('button', { name: '发送' }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: join(outDir, '03-顾客端-已订阅+助手回答.png') });

// 店主端：基线 35% / 7-20
await page.locator('#tabOwner').click();
await page.waitForTimeout(250);
await page.screenshot({ path: join(outDir, '04-店主端-复购率基线.png') });

// 核销 18-3=15，再退款 0.50
await page.getByRole('button', { name: '用生日券核销 ¥18' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: join(outDir, '05-店主端-核销成功.png') });
await page.getByRole('button', { name: '退款 ¥0.50' }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: join(outDir, '06-店主端-退款冲回积分.png') });

// 排队后退订演示（红线和审计）
await page.getByRole('button', { name: '演示：排队后退订' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: join(outDir, '07-店主端-排队后退订拦截.png') });

// 店主端助手
await page.getByPlaceholder('问点什么…').fill('复购率怎么算？');
await page.getByRole('button', { name: '发送' }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: join(outDir, '08-店主端-助手回答.png') });

// 展开复购率明细
await page.locator('summary').click();
await page.waitForTimeout(150);
await page.screenshot({ path: join(outDir, '09-店主端-复购明细展开.png') });

// 手机视口（顾客端）
const mobile = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
await mobile.goto('http://127.0.0.1:8718/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(300);
await mobile.screenshot({ path: join(outDir, '10-手机-顾客端.png'), fullPage: true });

console.log(JSON.stringify({ outDir, errors }, null, 2));
await browser.close();
