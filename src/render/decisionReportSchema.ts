import type { ConversationSource } from "../collectors/types";

export const REPORT_VERSION = "0.1.0";

export type Priority = "high" | "medium" | "low";
export type ActionType = "continue" | "fix" | "review" | "archive";
export type DecisionStatus = "ready" | "needs_context" | "deferred";
export type SuggestedExecutor = "codex" | "manual" | "claude-code";

export interface DecisionReport {
  metadata: {
    project: "TenCompass";
    generated_at: string;
    window: string;
    sources: ConversationSource[];
    version: string;
  };
  executive_summary: {
    projects_reviewed: number;
    sessions_reviewed: number;
    high_priority_count: number;
    medium_priority_count: number;
    low_priority_count: number;
    top_recommendation: string;
  };
  decision_queue: DecisionQueueItem[];
  do_today: DecisionListItem[];
  delegate_to_codex: DecisionListItem[];
  defer: DecisionListItem[];
  archive_candidates: ArchiveCandidate[];
  open_questions: OpenQuestion[];
  json_render: {
    recommended_components: string[];
  };
}

export interface DecisionQueueItem {
  id: string;
  priority: Priority;
  project: string;
  decision_needed: string;
  recommendation: string;
  why_now: string;
  owner: string;
  suggested_executor: SuggestedExecutor;
  action_type: ActionType;
  status: DecisionStatus;
  estimated_effort: string;
  risk: string;
  detail_file: string;
  suggested_prompt: string;
}

export interface DecisionListItem {
  id: string;
  project: string;
  priority: Priority;
  action: string;
  detail_file: string;
  suggested_prompt?: string;
}

export interface ArchiveCandidate {
  project: string;
  reason: string;
  detail_file: string;
}

export interface OpenQuestion {
  project: string;
  question: string;
  detail_file: string;
}

export interface ProjectDetailReport {
  metadata: {
    project: string;
    project_slug: string;
    generated_at: string;
    source: ConversationSource[];
    version: string;
  };
  overview: {
    session_count: number;
    entry_count: number;
    last_activity_at?: string;
    priority: Priority;
    recommended_action: string;
  };
  signals: {
    blocker_terms: string[];
    action_terms: string[];
    question_count: number;
    notable_snippets: string[];
  };
  git: {
    repo_path?: string;
    is_git_repo: boolean;
    has_uncommitted_changes: boolean;
    status_short: string[];
    diff_stat: string[];
    last_commits: string[];
    error?: string;
  };
  sessions: ProjectDetailSession[];
}

export interface ProjectDetailSession {
  id: string;
  source: ConversationSource;
  file_path: string;
  started_at?: string;
  updated_at?: string;
  raw_line_count: number;
  invalid_line_count: number;
  entries: ProjectDetailEntry[];
}

export interface ProjectDetailEntry {
  timestamp?: string;
  role?: string;
  kind?: string;
  text_preview?: string;
  line_number: number;
  raw: unknown;
}

export function validateDecisionReportShape(report: unknown): string[] {
  const errors: string[] = [];
  const record = asRecord(report);

  if (!record) {
    return ["Report must be a JSON object."];
  }

  for (const key of [
    "metadata",
    "executive_summary",
    "decision_queue",
    "do_today",
    "delegate_to_codex",
    "defer",
    "archive_candidates",
    "open_questions",
    "json_render",
  ]) {
    if (!(key in record)) {
      errors.push(`Missing top-level key: ${key}`);
    }
  }

  if (!Array.isArray(record.decision_queue)) {
    errors.push("decision_queue must be an array.");
  }

  const metadata = asRecord(record.metadata);
  if (metadata?.project !== "TenCompass") {
    errors.push("metadata.project must be TenCompass.");
  }

  if (typeof metadata?.generated_at !== "string") {
    errors.push("metadata.generated_at must be a string.");
  }

  if (!Array.isArray(metadata?.sources)) {
    errors.push("metadata.sources must be an array.");
  }

  const summary = asRecord(record.executive_summary);
  for (const countKey of [
    "projects_reviewed",
    "sessions_reviewed",
    "high_priority_count",
    "medium_priority_count",
    "low_priority_count",
  ]) {
    if (typeof summary?.[countKey] !== "number") {
      errors.push(`executive_summary.${countKey} must be a number.`);
    }
  }

  const jsonRender = asRecord(record.json_render);
  if (!Array.isArray(jsonRender?.recommended_components)) {
    errors.push("json_render.recommended_components must be an array.");
  }

  return errors;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return undefined;
}

