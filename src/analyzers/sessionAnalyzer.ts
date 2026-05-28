import type { ConversationSession } from "../collectors/types";

export interface ProjectAnalysis {
  project: string;
  projectSlug: string;
  repoPath?: string;
  sessions: ConversationSession[];
  sessionCount: number;
  entryCount: number;
  lastActivityAt?: string;
  blockerTerms: string[];
  actionTerms: string[];
  questionCount: number;
  questionSnippets: string[];
  notableSnippets: string[];
}

export const BLOCKER_TERMS = ["error", "failed", "broken", "blocked"];
export const ACTION_TERMS = ["TODO", "next", "continue", "fix", "implement"];

export function analyzeSessions(
  sessions: ConversationSession[],
): ProjectAnalysis[] {
  const grouped = new Map<string, ConversationSession[]>();

  for (const session of sessions) {
    const bucket = grouped.get(session.projectSlug) ?? [];
    bucket.push(session);
    grouped.set(session.projectSlug, bucket);
  }

  return Array.from(grouped.entries())
    .map(([projectSlug, projectSessions]) => analyzeProject(projectSlug, projectSessions))
    .sort((a, b) => {
      const left = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
      const right = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
      return right - left;
    });
}

function analyzeProject(
  projectSlug: string,
  sessions: ConversationSession[],
): ProjectAnalysis {
  const entries = sessions.flatMap((session) => session.entries);
  const conversationalEntries = entries.filter(
    (entry) => entry.role === "user" || entry.role === "assistant",
  );
  const relevantEntries =
    conversationalEntries.length > 0 ? conversationalEntries : entries;
  const combinedText = relevantEntries
    .map((entry) => entry.text)
    .filter((text): text is string => Boolean(text))
    .join("\n");
  const lowerText = combinedText.toLowerCase();
  const lastActivityAt = maxIso(
    sessions
      .map((session) => session.updatedAt)
      .filter((value): value is string => Boolean(value)),
  );
  const repoPath = mostCommon(
    sessions
      .map((session) => session.repoPath)
      .filter((value): value is string => Boolean(value)),
  );

  const questionSnippets = collectQuestionSnippets(combinedText);

  return {
    project: sessions[0]?.project ?? "Unknown Project",
    projectSlug,
    repoPath,
    sessions,
    sessionCount: sessions.length,
    entryCount: entries.length,
    lastActivityAt,
    blockerTerms: BLOCKER_TERMS.filter((term) => lowerText.includes(term)),
    actionTerms: ACTION_TERMS.filter((term) => lowerText.includes(term.toLowerCase())),
    questionCount: questionSnippets.length,
    questionSnippets,
    notableSnippets: collectNotableSnippets(combinedText),
  };
}

function maxIso(values: string[]): string | undefined {
  if (values.length === 0) {
    return undefined;
  }

  return new Date(
    Math.max(...values.map((value) => new Date(value).getTime())),
  ).toISOString();
}

function mostCommon(values: string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
}

function collectNotableSnippets(text: string): string[] {
  const interestingTerms = [...BLOCKER_TERMS, ...ACTION_TERMS.map((term) => term.toLowerCase())];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const snippets: string[] = [];

  for (const line of lines) {
    const lowerLine = line.toLowerCase();
    if (interestingTerms.some((term) => lowerLine.includes(term))) {
      snippets.push(truncate(line, 220));
    }

    if (snippets.length >= 6) {
      break;
    }
  }

  return snippets;
}

function collectQuestionSnippets(text: string): string[] {
  const snippets: string[] = [];
  const seen = new Set<string>();

  for (const line of text.split(/\r?\n/)) {
    const normalized = line.trim().replace(/\s+/g, " ");
    if (!looksLikeHumanQuestion(normalized) || seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    snippets.push(truncate(normalized, 220));

    if (snippets.length >= 5) {
      break;
    }
  }

  return snippets;
}

function looksLikeHumanQuestion(line: string): boolean {
  if (line.length < 12 || line.length > 260) {
    return false;
  }

  if (!line.includes("?")) {
    return false;
  }

  if (line.includes("://") || line.startsWith("- ") || line.startsWith("* ")) {
    return false;
  }

  if (looksLikeCodeQuestion(line)) {
    return false;
  }

  return /^(what|why|how|when|where|who|which|can|could|should|would|do|does|did|is|are|am|will|won't|let's|we're|i|you)\b/i.test(
    line,
  );
}

function looksLikeCodeQuestion(line: string): boolean {
  if (!line.includes(":")) {
    return false;
  }

  if (/[{}[\]`";=<>]/.test(line)) {
    return true;
  }

  return /^[a-zA-Z_$][\w$.\s()[\]=!<>|&+-]*\?\s*[\w"'`{[]/.test(line);
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3)}...`;
}
