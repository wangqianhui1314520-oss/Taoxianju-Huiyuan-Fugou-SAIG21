// #21 产品版 · SQLite 持久化（Node 22 内置 node:sqlite，零原生依赖）。
// 键值快照：member 核心全量状态 + LIP 引擎状态 + 元信息。重启恢复，重置清空。
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function createStore(file) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  const getStmt = db.prepare('SELECT v FROM kv WHERE k = ?');
  const setStmt = db.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
  const delStmt = db.prepare('DELETE FROM kv WHERE k = ?');
  return {
    get(k) { const row = getStmt.get(k); return row ? JSON.parse(row.v) : null; },
    set(k, val) { setStmt.run(k, JSON.stringify(val)); },
    del(k) { delStmt.run(k); },
    close() { db.close(); },
  };
}