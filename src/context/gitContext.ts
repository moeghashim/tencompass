import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { ProjectAnalysis } from "../analyzers/sessionAnalyzer";
import { expandHome } from "../collectors/codexCollector";

const execFileAsync = promisify(execFile);

export interface GitContext {
  project: string;
  projectSlug: string;
  repoPath?: string;
  isGitRepo: boolean;
  hasUncommittedChanges: boolean;
  statusShort: string[];
  diffStat: string[];
  lastCommits: string[];
  error?: string;
}

export async function collectGitContextForProjects(
  analyses: ProjectAnalysis[],
): Promise<Map<string, GitContext>> {
  const contexts = new Map<string, GitContext>();

  for (const analysis of analyses) {
    contexts.set(analysis.projectSlug, await collectGitContext(analysis));
  }

  return contexts;
}

export async function collectGitContext(
  analysis: ProjectAnalysis,
): Promise<GitContext> {
  const base: GitContext = {
    project: analysis.project,
    projectSlug: analysis.projectSlug,
    repoPath: analysis.repoPath,
    isGitRepo: false,
    hasUncommittedChanges: false,
    statusShort: [],
    diffStat: [],
    lastCommits: [],
  };

  if (!analysis.repoPath) {
    return base;
  }

  const cwd = await normalizeDirectory(analysis.repoPath);
  if (!cwd) {
    return { ...base, error: "Inferred repo path does not exist." };
  }

  try {
    const repoRoot = await runGit(cwd, ["rev-parse", "--show-toplevel"]);
    const repoPath = repoRoot.trim();
    const [statusShort, diffStat, lastCommits] = await Promise.all([
      runGit(repoPath, ["status", "--short"]),
      runGit(repoPath, ["diff", "--stat"]),
      runGit(repoPath, [
        "log",
        "-5",
        "--pretty=format:%h %ad %s",
        "--date=short",
      ]),
    ]);

    const statusLines = splitLines(statusShort);

    return {
      ...base,
      repoPath,
      isGitRepo: true,
      hasUncommittedChanges: statusLines.length > 0,
      statusShort: statusLines,
      diffStat: splitLines(diffStat),
      lastCommits: splitLines(lastCommits),
    };
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function normalizeDirectory(inputPath: string): Promise<string | undefined> {
  const expanded = expandHome(inputPath);
  try {
    const stat = await fs.stat(expanded);
    return stat.isDirectory() ? expanded : path.dirname(expanded);
  } catch {
    return undefined;
  }
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    timeout: 5000,
    maxBuffer: 1024 * 1024,
  });

  return stdout;
}

function splitLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);
}

