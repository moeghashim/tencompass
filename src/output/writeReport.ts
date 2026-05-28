import { promises as fs } from "node:fs";
import path from "node:path";
import type { ProjectAnalysis } from "../analyzers/sessionAnalyzer";
import type { GitContext } from "../context/gitContext";
import type {
  DecisionQueueItem,
  DecisionReport,
  ProjectDetailReport,
} from "../render/decisionReportSchema";
import { REPORT_VERSION } from "../render/decisionReportSchema";

export interface WriteReportOptions {
  outputDir?: string;
  report: DecisionReport;
  details: ProjectDetailReport[];
}

export interface WriteReportResult {
  reportPath: string;
  detailPaths: string[];
}

export function buildProjectDetailReports(
  analyses: ProjectAnalysis[],
  report: DecisionReport,
  gitContexts: Map<string, GitContext>,
): ProjectDetailReport[] {
  const decisionsByProject = new Map<string, DecisionQueueItem>();
  for (const decision of report.decision_queue) {
    decisionsByProject.set(decision.project, decision);
  }

  return analyses.map((analysis) => {
    const decision = decisionsByProject.get(analysis.project);
    const git = gitContexts.get(analysis.projectSlug);

    return {
      metadata: {
        project: analysis.project,
        project_slug: analysis.projectSlug,
        generated_at: report.metadata.generated_at,
        source: report.metadata.sources,
        version: REPORT_VERSION,
      },
      overview: {
        session_count: analysis.sessionCount,
        entry_count: analysis.entryCount,
        last_activity_at: analysis.lastActivityAt,
        priority: decision?.priority ?? "low",
        recommended_action:
          decision?.recommendation ?? "Review recent session activity manually.",
      },
      signals: {
        blocker_terms: analysis.blockerTerms,
        action_terms: analysis.actionTerms,
        question_count: analysis.questionCount,
        notable_snippets: analysis.notableSnippets,
      },
      git: {
        repo_path: git?.repoPath,
        is_git_repo: git?.isGitRepo ?? false,
        has_uncommitted_changes: git?.hasUncommittedChanges ?? false,
        status_short: git?.statusShort ?? [],
        diff_stat: git?.diffStat ?? [],
        last_commits: git?.lastCommits ?? [],
        error: git?.error,
      },
      sessions: analysis.sessions.map((session) => ({
        id: session.id,
        source: session.source,
        file_path: session.filePath,
        started_at: session.startedAt,
        updated_at: session.updatedAt,
        raw_line_count: session.rawLineCount,
        invalid_line_count: session.invalidLineCount,
        entries: session.entries.map((entry) => ({
          timestamp: entry.timestamp,
          role: entry.role,
          kind: entry.kind,
          text_preview: entry.text ? truncate(entry.text, 500) : undefined,
          line_number: entry.lineNumber,
          raw: entry.raw,
        })),
      })),
    };
  });
}

export async function writeReport(
  options: WriteReportOptions,
): Promise<WriteReportResult> {
  const outputDir = path.resolve(options.outputDir ?? "reports");
  const detailsDir = path.join(outputDir, "details");
  const reportPath = path.join(outputDir, "DECISION_REPORT.json");

  await fs.mkdir(detailsDir, { recursive: true });
  await removeStaleDetailFiles(
    detailsDir,
    new Set(
      options.details.map((detail) => `${detail.metadata.project_slug}.json`),
    ),
  );
  await fs.writeFile(reportPath, stableJson(options.report), "utf8");

  const detailPaths: string[] = [];
  for (const detail of options.details) {
    const detailPath = path.join(
      detailsDir,
      `${detail.metadata.project_slug}.json`,
    );
    await fs.writeFile(detailPath, stableJson(detail), "utf8");
    detailPaths.push(detailPath);
  }

  return { reportPath, detailPaths };
}

export function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function removeStaleDetailFiles(
  detailsDir: string,
  currentFileNames: Set<string>,
): Promise<void> {
  const entries = await fs.readdir(detailsDir, { withFileTypes: true });

  await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .filter((entry) => entry.name.endsWith(".json"))
      .filter((entry) => !currentFileNames.has(entry.name))
      .map((entry) => fs.unlink(path.join(detailsDir, entry.name))),
  );
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3)}...`;
}
