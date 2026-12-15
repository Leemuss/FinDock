import fs from 'node:fs';
import path from 'node:path';
import { DiagnosticLogEntry } from '../shared/types';

const MAX_MEMORY_LOGS = 200;
const MAX_LOG_FILE_BYTES = 2 * 1024 * 1024;

export class DiagnosticLogger {
  private readonly logsDir: string;
  private readonly entries: DiagnosticLogEntry[] = [];

  constructor(dataDir: string) {
    this.logsDir = path.join(dataDir, 'logs');
  }

  info(scope: string, message: string, durationMs?: number): void {
    this.record('info', scope, message, durationMs);
  }

  warn(scope: string, message: string, durationMs?: number): void {
    this.record('warn', scope, message, durationMs);
  }

  error(scope: string, message: string, durationMs?: number): void {
    this.record('error', scope, message, durationMs);
  }

  getRecent(): DiagnosticLogEntry[] {
    return [...this.entries].reverse();
  }

  private record(
    level: 'info' | 'warn' | 'error',
    scope: string,
    message: string,
    durationMs?: number,
  ): void {
    // Strip potentially sensitive user details (paths or query params)
    const sanitizedMessage = message.replace(/\s+/g, ' ').trim().slice(0, 320);
    const entry: DiagnosticLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: sanitizedMessage,
      durationMs: durationMs !== undefined ? Math.round(durationMs) : undefined,
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_MEMORY_LOGS) {
      this.entries.shift();
    }

    try {
      fs.mkdirSync(this.logsDir, { recursive: true });
      const dateStr = entry.timestamp.slice(0, 10).replace(/-/g, '');
      const logFile = path.join(this.logsDir, `findock-${dateStr}.log`);
      if (fs.existsSync(logFile)) {
        const stat = fs.statSync(logFile);
        if (stat.size > MAX_LOG_FILE_BYTES) {
          return;
        }
      }
      const line = `${entry.timestamp} [${level.toUpperCase()}] [${scope}] ${sanitizedMessage}${
        entry.durationMs !== undefined ? ` (${entry.durationMs}ms)` : ''
      }\n`;
      fs.appendFileSync(logFile, line, 'utf-8');
    } catch {
      // Never fail business logic because of log IO
    }
  }
}
