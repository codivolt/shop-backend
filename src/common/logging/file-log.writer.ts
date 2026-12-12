import {
  createWriteStream,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
  type WriteStream,
} from 'node:fs';
import { join } from 'node:path';

interface FileLogOptions {
  directory: string;
  retentionDays: number;
  enabled: boolean;
}

const FILE_PATTERN = /^app-(\d{4}-\d{2}-\d{2})\.log$/;

function currentDay(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Appends one JSON line per log entry to `app-YYYY-MM-DD.log`. The day file is
 * swapped at midnight (UTC) and files older than the retention window are
 * removed so the folder cannot grow forever.
 */
export class FileLogWriter {
  private stream: WriteStream | null = null;
  private currentFile = '';
  private disabled = false;

  constructor(private readonly options: FileLogOptions) {}

  get filePath(): string | null {
    if (!this.options.enabled) return null;
    return this.currentFile || this.fileFor(currentDay());
  }

  write(line: string): void {
    if (!this.options.enabled || this.disabled) return;

    try {
      const file = this.fileFor(currentDay());
      if (!this.stream || file !== this.currentFile) this.open(file);
      this.stream?.write(line.endsWith('\n') ? line : `${line}\n`);
    } catch (error) {
      this.fail(error);
    }
  }

  close(): void {
    this.stream?.end();
    this.stream = null;
  }

  private fileFor(day: string): string {
    return join(this.options.directory, `app-${day}.log`);
  }

  private open(file: string): void {
    mkdirSync(this.options.directory, { recursive: true });
    this.stream?.end();

    const stream = createWriteStream(file, { flags: 'a' });
    stream.on('error', (error) => this.fail(error));

    this.stream = stream;
    this.currentFile = file;
    this.cleanup();
  }

  private fail(error: unknown): void {
    if (this.disabled) return;
    this.disabled = true;
    this.stream = null;
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[logging] file logging disabled: ${reason}`);
  }

  private cleanup(): void {
    const cutoff = Date.now() - this.options.retentionDays * 86_400_000;

    try {
      for (const entry of readdirSync(this.options.directory)) {
        if (!FILE_PATTERN.test(entry)) continue;
        const fullPath = join(this.options.directory, entry);
        try {
          if (statSync(fullPath).mtimeMs < cutoff) unlinkSync(fullPath);
        } catch {
          // A file may vanish between readdir and unlink; nothing to do.
        }
      }
    } catch {
      // Missing or unreadable log directory must never break the API.
    }
  }
}
