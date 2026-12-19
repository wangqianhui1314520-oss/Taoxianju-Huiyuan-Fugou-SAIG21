import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// 密钥只从环境变量或项目外当前用户的 DPAPI 文件读取，永不进前端或仓库。
export function deepseekKey() {
  const env = process.env.DEEPSEEK_API_KEY?.trim();
  if (env) return env;
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return '';
  const path = join(process.env.LOCALAPPDATA, 'SAIG', 'Taoxianju', 'deepseek.dpapi');
  if (!existsSync(path)) return '';
  const ps = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $v=ConvertTo-SecureString ([IO.File]::ReadAllText($env:DS_CRED_PATH)); try {[Console]::Write([Net.NetworkCredential]::new('', $v).Password)} finally {$v.Dispose()}"],
    { env: { SystemRoot: process.env.SystemRoot, USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, DS_CRED_PATH: path, PSModulePath: join(ps, '..', 'Modules') }, encoding: 'utf8', windowsHide: true, timeout: 5000 });
  return result.status === 0 ? result.stdout.trim() : '';
}
