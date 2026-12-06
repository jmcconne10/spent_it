import { DatabaseSync } from "node:sqlite";
import type { SqlExecutor, SqlParam } from "./types.ts";

export function createNodeSqliteExecutor(path = ":memory:"): SqlExecutor {
  const db = new DatabaseSync(path);

  return {
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },

    async run(sql: string, params: SqlParam[] = []): Promise<void> {
      db.prepare(sql).run(...params);
    },

    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      const row = db.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    },

    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      return db.prepare(sql).all(...params) as T[];
    },
  };
}
