import type { ConversationSource } from "../collectors/types";
import type { GitContext } from "../context/gitContext";
import type {
  DecisionListItem,
  DecisionQueueItem,
  DecisionReport,
  Priority,
} from "../render/decisionReportSchema";
import { REPORT_VERSION } from "../render/decisionReportSchema";
import type { ProjectAnalysis } from "./sessionAnalyzer";

export interface DecisionEngineOptions {
  generatedAt?: Date;
  windowLabel?: string;
  sources?: ConversationSource[];
  owner?: string;
  gitContexts?: Map<string, GitContext>;
}

interface DecisionDraft {
  projectSlug: string;
  item: Omit<DecisionQueueItem, "id">;
}

const RECOMMENDED_COMPONENTS = [
  "SummaryCards",
  "DecisionTable",
  "PriorityBadge",
  "ProjectDetailDrawer",
  "SuggestedPromptCard",
];

export function buildDecisionReport(
  analyses: ProjectAnalysis[],
  options: DecisionEngineOptions = {},
): DecisionReport {
  const generatedAt = options.generatedAt ?? new Date();
  const owner = options.owner ?? "Moe";
  const gitContexts = options.gitContexts ?? new Map<string, GitContext>();
  const drafts = analyses.map((analysis) =>
    createDecisionDraft(analysis, gitContexts.get(analysis.projectSlug), owner),
  );
  const decisions = drafts
    .sort(compareDecisionDrafts)
    .map((draft, index) => ({
      id: `decision_${String(index + 1).padStart(3, "0")}`,
      ...draft.item,
    }));

  const byProject = new Map<string, DecisionQueueItem>();
  for (const draft of drafts) {
    const decision = decisions.find((item) => item.project === draft.item.project);
    if (decision) {
      byProject.set(draft.projectSlug, decision);
    }
  }

  const priorityCounts = countPriorities(decisions);

  return {
    metadata: {
      project: "TenCompass",
      generated_at: generatedAt.toISOString(),
      window: options.windowLabel ?? "last_24_hours",
      sources: options.sources ?? ["codex"],
      version: REPORT_VERSION,
    },
    executive_summary: {
      projects_reviewed: analyses.length,
      sessions_reviewed: analyses.reduce(
        (total, analysis) => total + analysis.sessionCount,
        0,
      ),
      high_priority_count: priorityCounts.high,
      medium_priority_count: priorityCounts.medium,
      low_priority_count: priorityCounts.low,
      top_recommendation: topRecommendation(decisions),
    },
    decision_queue: decisions,
    do_today: decisions
      .filter((decision) => decision.priority === "high")
      .map(toDecisionListItem),
    delegate_to_codex: decisions
      .filter((decision) => decision.suggested_executor === "codex")
      .filter((decision) => decision.action_type === "continue" || decision.action_type === "fix")
      .map(toDecisionListItem),
    defer: decisions
      .filter((decision) => decision.priority === "low")
      .map(toDecisionListItem),
    archive_candidates: decisions
      .filter((decision) => decision.priority === "low")
      .filter((decision) => decision.action_type === "review")
      .map((decision) => ({
        project: decision.project,
        reason: "Recent activity has no clear blocker, next step, or git change.",
        detail_file: decision.detail_file,
      })),
    open_questions: analyses.flatMap((analysis) => {
      const decision = byProject.get(analysis.projectSlug);
      if (!decision || analysis.questionSnippets.length === 0) {
        return [];
      }

      return analysis.questionSnippets.map((question) => ({
          project: analysis.project,
          question,
          detail_file: decision.detail_file,
      }));
    }),
    json_render: {
      recommended_components: RECOMMENDED_COMPONENTS,
    },
  };
}

function createDecisionDraft(
  analysis: ProjectAnalysis,
  gitContext: GitContext | undefined,
  owner: string,
): DecisionDraft {
  const priority = determinePriority(analysis, gitContext);
  const actionType = determineActionType(analysis, gitContext, priority);
  const detailFile = `details/${analysis.projectSlug}.json`;
  const hasGitChanges = Boolean(gitContext?.hasUncommittedChanges);

  return {
    projectSlug: analysis.projectSlug,
    item: {
      priority,
      project: analysis.project,
      decision_needed: decisionNeeded(analysis, hasGitChanges, priority),
      recommendation: recommendation(analysis, hasGitChanges, actionType),
      why_now: whyNow(analysis, gitContext),
      owner,
      suggested_executor:
        actionType === "archive" || actionType === "review" ? "manual" : "codex",
      action_type: actionType,
      status: "ready",
      estimated_effort: estimatedEffort(priority),
      risk: riskText(priority, hasGitChanges),
      detail_file: detailFile,
      suggested_prompt: suggestedPrompt(analysis, actionType, detailFile),
    },
  };
}

function determinePriority(
  analysis: ProjectAnalysis,
  gitContext?: GitContext,
): Priority {
  if (analysis.blockerTerms.length > 0) {
    return "high";
  }

  if (gitContext?.hasUncommittedChanges || analysis.actionTerms.length > 0) {
    return "medium";
  }

  return "low";
}

function determineActionType(
  analysis: ProjectAnalysis,
  gitContext: GitContext | undefined,
  priority: Priority,
): DecisionQueueItem["action_type"] {
  if (priority === "high") {
    return "fix";
  }

  if (gitContext?.hasUncommittedChanges || analysis.actionTerms.length > 0) {
    return "continue";
  }

  return "review";
}

function decisionNeeded(
  analysis: ProjectAnalysis,
  hasGitChanges: boolean,
  priority: Priority,
): string {
  if (priority === "high") {
    return `Resolve blocked or failing work in ${analysis.project}.`;
  }

  if (hasGitChanges) {
    return `Decide whether to continue, commit, or discard uncommitted work in ${analysis.project}.`;
  }

  if (analysis.actionTerms.length > 0) {
    return `Choose the next concrete action for ${analysis.project}.`;
  }

  return `Decide whether ${analysis.project} still needs attention.`;
}

function recommendation(
  analysis: ProjectAnalysis,
  hasGitChanges: boolean,
  actionType: DecisionQueueItem["action_type"],
): string {
  if (actionType === "fix") {
    return "Continue with Codex and ask it to isolate the failure, propose the smallest fix, and run verification.";
  }

  if (hasGitChanges) {
    return "Review the git changes, finish the active thread, then commit or explicitly defer the work.";
  }

  if (analysis.actionTerms.length > 0) {
    return "Continue with Codex using the suggested prompt and ask for a concrete completion checkpoint.";
  }

  return "Review the detail report, then archive unless this project is strategically important today.";
}

function whyNow(analysis: ProjectAnalysis, gitContext?: GitContext): string {
  const reasons: string[] = [];

  if (analysis.blockerTerms.length > 0) {
    reasons.push(`blocking language detected: ${analysis.blockerTerms.join(", ")}`);
  }

  if (analysis.actionTerms.length > 0) {
    reasons.push(`next-action language detected: ${analysis.actionTerms.join(", ")}`);
  }

  if (gitContext?.hasUncommittedChanges) {
    reasons.push("git has uncommitted changes");
  }

  if (analysis.lastActivityAt) {
    reasons.push(`last activity at ${analysis.lastActivityAt}`);
  }

  return reasons.join("; ") || "recent activity has no clear next step";
}

function estimatedEffort(priority: Priority): string {
  if (priority === "high") {
    return "30-90 minutes";
  }

  if (priority === "medium") {
    return "15-45 minutes";
  }

  return "5-15 minutes";
}

function riskText(priority: Priority, hasGitChanges: boolean): string {
  if (priority === "high") {
    return "High risk of stalled or broken work if ignored.";
  }

  if (hasGitChanges) {
    return "Medium risk of losing context around uncommitted local changes.";
  }

  if (priority === "medium") {
    return "Medium risk of losing momentum on an active next step.";
  }

  return "Low risk; mostly a context hygiene decision.";
}

function suggestedPrompt(
  analysis: ProjectAnalysis,
  actionType: DecisionQueueItem["action_type"],
  detailFile: string,
): string {
  if (actionType === "archive") {
    return `Review ${detailFile} for ${analysis.project}. Decide whether this can be archived or needs a new next action.`;
  }

  if (actionType === "review") {
    return `Review ${detailFile} for ${analysis.project}. Decide whether it needs a new next action or can be archived.`;
  }

  if (actionType === "fix") {
    return `Use ${detailFile} to continue ${analysis.project}. Identify the failing or blocked point, make the smallest corrective change, and run verification.`;
  }

  return `Use ${detailFile} to continue ${analysis.project}. Summarize the current state, choose the next concrete task, implement it, and verify the result.`;
}

function compareDecisionDrafts(a: DecisionDraft, b: DecisionDraft): number {
  const priorityRank: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  const priorityDiff = priorityRank[a.item.priority] - priorityRank[b.item.priority];
  if (priorityDiff !== 0) {
    return priorityDiff;
  }

  return a.item.project.localeCompare(b.item.project);
}

function countPriorities(decisions: DecisionQueueItem[]): Record<Priority, number> {
  return {
    high: decisions.filter((decision) => decision.priority === "high").length,
    medium: decisions.filter((decision) => decision.priority === "medium").length,
    low: decisions.filter((decision) => decision.priority === "low").length,
  };
}

function topRecommendation(decisions: DecisionQueueItem[]): string {
  const first = decisions[0];
  if (!first) {
    return "No Codex sessions found in the selected window. Review manually if expected activity is missing.";
  }

  return `${first.project}: ${first.recommendation}`;
}

function toDecisionListItem(decision: DecisionQueueItem): DecisionListItem {
  return {
    id: decision.id,
    project: decision.project,
    priority: decision.priority,
    action: decision.recommendation,
    detail_file: decision.detail_file,
    suggested_prompt: decision.suggested_prompt,
  };
}
