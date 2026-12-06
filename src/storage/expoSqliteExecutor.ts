import type { SqlExecutor, SqlParam } from "./types.ts";

/**
 * Minimal structural subset of `expo-sqlite`'s `SQLiteDatabase` so this adapter
 * stays type-safe and testable without requiring native bindings at test time.
 */
export interface ExpoSqliteDatabaseLike {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SqlParam[]): Promise<unknown>;
  getFirstAsync<T>(source: string, ...params: SqlParam[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: SqlParam[]): Promise<T[]>;
}

export function createExpoSqliteExecutor(
  db: ExpoSqliteDatabaseLike
): SqlExecutor {
  return {
    async exec(sql: string): Promise<void> {
      await db.execAsync(sql);
    },

    async run(sql: string, params: SqlParam[] = []): Promise<void> {
      await db.runAsync(sql, ...params);
    },

    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      return db.getFirstAsync<T>(sql, ...params);
    },

    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      return db.getAllAsync<T>(sql, ...params);
    },
  };
}
