export type ConversationSource = "codex" | "claude-code";

export interface CollectOptions {
  rootPath?: string;
  since?: Date;
  now?: Date;
  windowHours?: number;
}

export interface ConversationEntry {
  timestamp?: string;
  role?: string;
  kind?: string;
  text?: string;
  raw: unknown;
  lineNumber: number;
  filePath: string;
}

export interface ConversationSession {
  id: string;
  source: ConversationSource;
  project: string;
  projectSlug: string;
  repoPath?: string;
  filePath: string;
  startedAt?: string;
  updatedAt?: string;
  entries: ConversationEntry[];
  rawLineCount: number;
  invalidLineCount: number;
}

export interface ConversationCollector {
  source: ConversationSource;
  collect(options: CollectOptions): Promise<ConversationSession[]>;
}

