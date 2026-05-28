import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  CollectOptions,
  ConversationCollector,
  ConversationEntry,
  ConversationSession,
} from "./types";

export const DEFAULT_CODEX_SESSIONS_PATH = "~/.codex/sessions";
const DEFAULT_WINDOW_HOURS = 24;

const TIMESTAMP_KEYS = new Set([
  "timestamp",
  "time",
  "created_at",
  "createdAt",
  "updated_at",
  "updatedAt",
  "ts",
  "date",
]);

const ROLE_KEYS = new Set(["role", "speaker", "author"]);
const KIND_KEYS = new Set(["type", "kind", "event", "eventType"]);
const PATH_KEYS = new Set([
  "cwd",
  "workdir",
  "workingDirectory",
  "repo",
  "repoPath",
  "repository",
  "projectPath",
  "workspace",
  "workspacePath",
]);
const PROJECT_KEYS = new Set([
  "project",
  "projectName",
  "repoName",
  "repositoryName",
  "workspaceName",
]);
const TEXT_KEYS = new Set([
  "content",
  "message",
  "text",
  "prompt",
  "response",
  "input",
  "output",
  "body",
  "summary",
]);

interface ParsedJsonl {
  entries: ConversationEntry[];
  rawLineCount: number;
  invalidLineCount: number;
}

interface ProjectInference {
  project: string;
  projectSlug: string;
  repoPath?: string;
}

export class CodexCollector implements ConversationCollector {
  source = "codex" as const;

  async collect(options: CollectOptions = {}): Promise<ConversationSession[]> {
    const rootPath = expandHome(options.rootPath ?? DEFAULT_CODEX_SESSIONS_PATH);
    const now = options.now ?? new Date();
    const windowHours = options.windowHours ?? DEFAULT_WINDOW_HOURS;
    const since =
      options.since ??
      new Date(now.getTime() - windowHours * 60 * 60 * 1000);

    const files = await findJsonlFiles(rootPath);
    const sessions: ConversationSession[] = [];

    for (const filePath of files) {
      const stat = await safeStat(filePath);
      if (!stat) {
        continue;
      }

      const content = await fs.readFile(filePath, "utf8");
      const parsed = parseCodexJsonlContent(content, filePath);
      const timestampDates = parsed.entries
        .map((entry) => parseDate(entry.timestamp))
        .filter((date): date is Date => Boolean(date));
      const startedAt = minDate(timestampDates)?.toISOString();
      const updatedAt =
        maxDate(timestampDates)?.toISOString() ?? stat.mtime.toISOString();

      if (new Date(updatedAt).getTime() < since.getTime()) {
        continue;
      }

      const inference = inferProject(parsed.entries, filePath);
      sessions.push({
        id: createSessionId(filePath, parsed.entries),
        source: this.source,
        project: inference.project,
        projectSlug: inference.projectSlug,
        repoPath: inference.repoPath,
        filePath,
        startedAt,
        updatedAt,
        entries: parsed.entries,
        rawLineCount: parsed.rawLineCount,
        invalidLineCount: parsed.invalidLineCount,
      });
    }

    return sessions.sort((a, b) => {
      const left = parseDate(a.updatedAt)?.getTime() ?? 0;
      const right = parseDate(b.updatedAt)?.getTime() ?? 0;
      return right - left;
    });
  }
}

export function parseCodexJsonlContent(
  content: string,
  filePath = "inline.jsonl",
): ParsedJsonl {
  const entries: ConversationEntry[] = [];
  let invalidLineCount = 0;
  let rawLineCount = 0;

  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (!line.trim()) {
      return;
    }

    rawLineCount += 1;
    try {
      const raw = JSON.parse(line) as unknown;
      entries.push({
        timestamp: extractTimestamp(raw),
        role: extractFirstStringByKeys(raw, ROLE_KEYS),
        kind: extractFirstStringByKeys(raw, KIND_KEYS),
        text: extractText(raw),
        raw,
        lineNumber: index + 1,
        filePath,
      });
    } catch {
      invalidLineCount += 1;
    }
  });

  return { entries, rawLineCount, invalidLineCount };
}

export function expandHome(inputPath: string): string {
  if (inputPath === "~") {
    return os.homedir();
  }

  if (inputPath.startsWith("~/")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }

  return path.resolve(inputPath);
}

export function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "unknown-project";
}

async function findJsonlFiles(rootPath: string): Promise<string[]> {
  const rootStat = await safeStat(rootPath);
  if (!rootStat) {
    return [];
  }

  if (rootStat.isFile()) {
    return rootPath.endsWith(".jsonl") ? [rootPath] : [];
  }

  const files: string[] = [];
  const entries = await fs.readdir(rootPath, { withFileTypes: true });

  for (const entry of entries) {
    const childPath = path.join(rootPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findJsonlFiles(childPath)));
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      files.push(childPath);
    }
  }

  return files.sort();
}

async function safeStat(filePath: string) {
  try {
    return await fs.stat(filePath);
  } catch {
    return undefined;
  }
}

function createSessionId(filePath: string, entries: ConversationEntry[]): string {
  const hash = createHash("sha1")
    .update(filePath)
    .update(entries[0]?.timestamp ?? "")
    .digest("hex")
    .slice(0, 12);
  return `codex_${hash}`;
}

function inferProject(
  entries: ConversationEntry[],
  filePath: string,
): ProjectInference {
  const repoPath =
    entries
      .map((entry) => extractPathCandidate(entry.raw) ?? extractPathFromText(entry.text))
      .find(Boolean) ?? undefined;
  const projectFromPath = repoPath ? path.basename(repoPath) : undefined;
  const projectFromRaw = entries
    .map((entry) => extractFirstStringByKeys(entry.raw, PROJECT_KEYS))
    .find((value) => value && value.length < 120);
  const fallbackProject = projectFromRaw ?? projectFromPath ?? "Unknown Project";

  return {
    project: titleFromSlug(fallbackProject),
    projectSlug: slugify(fallbackProject),
    repoPath,
  };
}

function extractTimestamp(raw: unknown): string | undefined {
  const value = extractFirstStringByKeys(raw, TIMESTAMP_KEYS);
  const date = parseDate(value);
  return date?.toISOString();
}

function extractPathCandidate(raw: unknown): string | undefined {
  const direct = extractFirstStringByKeys(raw, PATH_KEYS);
  if (direct && looksLikePath(direct)) {
    return direct;
  }
  return undefined;
}

function extractPathFromText(text?: string): string | undefined {
  if (!text) {
    return undefined;
  }

  const cwdTag = text.match(/<cwd>([^<]+)<\/cwd>/i);
  if (cwdTag?.[1] && looksLikePath(cwdTag[1])) {
    return cwdTag[1].trim();
  }

  const labelMatch = text.match(
    /(?:cwd|workdir|working directory|repo|repository)\s*[:=]\s*([/~][^\s<>"']+)/i,
  );
  if (labelMatch?.[1] && looksLikePath(labelMatch[1])) {
    return labelMatch[1].trim();
  }

  return undefined;
}

function looksLikePath(value: string): boolean {
  return value.startsWith("/") || value.startsWith("~/");
}

function extractText(raw: unknown): string | undefined {
  const chunks: string[] = [];
  collectTextChunks(raw, chunks, 0, false);
  const joined = chunks
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .join("\n")
    .trim();

  return joined || undefined;
}

function collectTextChunks(
  value: unknown,
  chunks: string[],
  depth: number,
  textContext: boolean,
): void {
  if (depth > 8 || value === null || value === undefined) {
    return;
  }

  if (typeof value === "string") {
    if (textContext && value.length <= 20000) {
      chunks.push(value);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectTextChunks(item, chunks, depth + 1, textContext);
    }
    return;
  }

  if (typeof value !== "object") {
    return;
  }

  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const nextTextContext = textContext || TEXT_KEYS.has(key);
    collectTextChunks(child, chunks, depth + 1, nextTextContext);
  }
}

function extractFirstStringByKeys(
  value: unknown,
  keys: Set<string>,
  depth = 0,
): string | undefined {
  if (depth > 6 || value === null || value === undefined) {
    return undefined;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractFirstStringByKeys(item, keys, depth + 1);
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  if (typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  for (const [key, child] of Object.entries(record)) {
    if (keys.has(key) && typeof child === "string" && child.trim()) {
      return child.trim();
    }

    const found = extractFirstStringByKeys(child, keys, depth + 1);
    if (found) {
      return found;
    }
  }

  return undefined;
}

function parseDate(value?: string): Date | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function minDate(dates: Date[]): Date | undefined {
  if (dates.length === 0) {
    return undefined;
  }

  return new Date(Math.min(...dates.map((date) => date.getTime())));
}

function maxDate(dates: Date[]): Date | undefined {
  if (dates.length === 0) {
    return undefined;
  }

  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

function titleFromSlug(value: string): string {
  const baseName = value.includes(path.sep) ? path.basename(value) : value;
  if (slugify(baseName) === "tencompass") {
    return "TenCompass";
  }

  return baseName
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
