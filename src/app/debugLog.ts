export interface LogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  message: string;
}

const MAX_LOG_ENTRIES = 60;
const entries: LogEntry[] = [];

export function appLog(
  message: string,
  level: "info" | "warn" | "error" = "info"
): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString().slice(11, 19),
    level,
    message,
  };
  entries.unshift(entry);
  if (entries.length > MAX_LOG_ENTRIES) {
    entries.length = MAX_LOG_ENTRIES;
  }

  const line = `[SpentIt ${entry.timestamp}] ${message}`;
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function getAppLogs(): LogEntry[] {
  return [...entries];
}

export function clearAppLogs(): void {
  entries.length = 0;
}
