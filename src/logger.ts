import { appendFileSync, mkdirSync, existsSync, statSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";

/**
 * Log levels ordered by severity.
 */
export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  SILENT = 4,
}

/**
 * Logger configuration options.
 */
export interface LoggerOptions {
  /** Minimum log level to output. Default: from LOG_LEVEL env or INFO */
  level?: LogLevel;
  /** Output format: "text" for human-readable, "json" for structured. Default: from LOG_FORMAT env or "text" */
  format?: "text" | "json";
  /** Enable color coding in text mode. Default: true (auto-detects TTY) */
  colors?: boolean;
  /** File path to write logs to. Default: from LOG_FILE env or undefined (no file) */
  filePath?: string;
  /** Max file size in bytes before rotation. Default: 10MB */
  maxFileSize?: number;
  /** Number of rotated files to keep. Default: 5 */
  maxFiles?: number;
}

/**
 * ANSI color codes for terminal output.
 */
const Colors = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
  white: "\x1b[37m",
} as const;

/**
 * Logger utility for MCP servers.
 *
 * Features:
 * - Log level filtering via LOG_LEVEL env var
 * - JSON structured logging via LOG_FORMAT=json
 * - Color-coded terminal output
 * - File output with size-based rotation
 *
 * All terminal output goes to stderr by convention, keeping stdout
 * clean for application output or future transport compatibility.
 */
export class Logger {
  private context: string;
  private level: LogLevel;
  private format: "text" | "json";
  private colors: boolean;
  private filePath?: string;
  private maxFileSize: number;
  private maxFiles: number;

  constructor(context: string, options?: LoggerOptions) {
    this.context = context;
    this.level = options?.level ?? Logger.parseLevelFromEnv();
    this.format = options?.format ?? Logger.parseFormatFromEnv();
    this.colors = options?.colors ?? process.stderr.isTTY === true;
    this.filePath = options?.filePath ?? process.env.LOG_FILE;
    this.maxFileSize = options?.maxFileSize ?? 10 * 1024 * 1024; // 10MB
    this.maxFiles = options?.maxFiles ?? 5;
  }

  public debug(message: string, data?: unknown): void {
    this.write(LogLevel.DEBUG, message, data);
  }

  public info(message: string, data?: unknown): void {
    this.write(LogLevel.INFO, message, data);
  }

  public warn(message: string, data?: unknown): void {
    this.write(LogLevel.WARN, message, data);
  }

  public error(message: string, data?: unknown): void {
    this.write(LogLevel.ERROR, message, data);
  }

  /**
   * Create a child logger with a sub-context.
   */
  public child(subContext: string): Logger {
    return new Logger(`${this.context}:${subContext}`, {
      level: this.level,
      format: this.format,
      colors: this.colors,
      filePath: this.filePath,
      maxFileSize: this.maxFileSize,
      maxFiles: this.maxFiles,
    });
  }

  private write(level: LogLevel, message: string, data?: unknown): void {
    if (level < this.level) return;

    const timestamp = new Date().toISOString();
    const levelName = LogLevel[level] as string;

    if (this.format === "json") {
      this.writeJson(timestamp, levelName, message, data);
    } else {
      this.writeText(timestamp, levelName, level, message, data);
    }
  }

  private writeJson(
    timestamp: string,
    level: string,
    message: string,
    data?: unknown
  ): void {
    const entry: Record<string, unknown> = {
      timestamp,
      level: level.toLowerCase(),
      context: this.context,
      message,
    };

    if (data !== undefined) {
      if (data instanceof Error) {
        entry.error = {
          name: data.name,
          message: data.message,
          stack: data.stack,
        };
      } else {
        entry.data = data;
      }
    }

    const line = JSON.stringify(entry);
    console.error(line);
    this.writeToFile(line);
  }

  private writeText(
    timestamp: string,
    levelName: string,
    level: LogLevel,
    message: string,
    data?: unknown
  ): void {
    const paddedLevel = levelName.padEnd(5);
    let line: string;

    if (this.colors) {
      const levelColor = this.getLevelColor(level);
      const ts = `${Colors.dim}${timestamp}${Colors.reset}`;
      const lvl = `${levelColor}${Colors.bold}${paddedLevel}${Colors.reset}`;
      const ctx = `${Colors.cyan}[${this.context}]${Colors.reset}`;
      line = `${ts} ${lvl} ${ctx} ${message}`;
    } else {
      line = `[${timestamp}] [${paddedLevel}] [${this.context}] ${message}`;
    }

    if (data !== undefined) {
      const dataStr =
        data instanceof Error
          ? `${data.message}\n${data.stack}`
          : typeof data === "object"
            ? JSON.stringify(data, null, 2)
            : String(data);
      console.error(line, dataStr);
    } else {
      console.error(line);
    }

    // File output is always plain text (no ANSI codes)
    const plainLine = `[${timestamp}] [${paddedLevel}] [${this.context}] ${message}`;
    const fileContent = data !== undefined
      ? `${plainLine} ${data instanceof Error ? data.stack : JSON.stringify(data)}`
      : plainLine;
    this.writeToFile(fileContent);
  }

  private writeToFile(line: string): void {
    if (!this.filePath) return;

    try {
      const dir = dirname(this.filePath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }

      this.rotateIfNeeded();
      appendFileSync(this.filePath, line + "\n");
    } catch {
      // Silently fail file writes — don't crash the server over logging
    }
  }

  private rotateIfNeeded(): void {
    if (!this.filePath || !existsSync(this.filePath)) return;

    try {
      const stats = statSync(this.filePath);
      if (stats.size < this.maxFileSize) return;

      // Rotate: log.4 → deleted, log.3 → log.4, ... log → log.1
      for (let i = this.maxFiles - 1; i >= 1; i--) {
        const older = `${this.filePath}.${i + 1}`;
        const newer = `${this.filePath}.${i}`;
        if (existsSync(newer)) {
          renameSync(newer, older);
        }
      }
      renameSync(this.filePath, `${this.filePath}.1`);
    } catch {
      // Silently fail rotation
    }
  }

  private getLevelColor(level: LogLevel): string {
    switch (level) {
      case LogLevel.DEBUG:
        return Colors.gray;
      case LogLevel.INFO:
        return Colors.blue;
      case LogLevel.WARN:
        return Colors.yellow;
      case LogLevel.ERROR:
        return Colors.red;
      default:
        return Colors.white;
    }
  }

  private static parseLevelFromEnv(): LogLevel {
    const env = process.env.LOG_LEVEL?.toUpperCase();
    switch (env) {
      case "DEBUG":
        return LogLevel.DEBUG;
      case "INFO":
        return LogLevel.INFO;
      case "WARN":
        return LogLevel.WARN;
      case "ERROR":
        return LogLevel.ERROR;
      case "SILENT":
        return LogLevel.SILENT;
      default:
        return LogLevel.INFO;
    }
  }

  private static parseFormatFromEnv(): "text" | "json" {
    return process.env.LOG_FORMAT === "json" ? "json" : "text";
  }
}
