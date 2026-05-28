import type {
  DecisionReport,
  ProjectDetailReport,
  Priority,
} from "./decisionReportSchema";

export const JSON_RENDER_PLAYGROUND_URL = "https://json-render.dev/playground";

export interface JsonRenderSpec {
  root: string;
  elements: Record<string, JsonRenderElement>;
  state?: Record<string, unknown>;
}

export interface JsonRenderElement {
  type: string;
  props: Record<string, unknown>;
  children: string[];
}

export function createJsonRenderSpec(
  report: DecisionReport,
  details: ProjectDetailReport[] = [],
): JsonRenderSpec {
  const elements: Record<string, JsonRenderElement> = {};
  const add = (
    id: string,
    type: string,
    props: Record<string, unknown>,
    children: string[] = [],
  ) => {
    elements[id] = { type, props, children };
    return id;
  };

  const rootChildren: string[] = [
    add("title", "Heading", {
      text: "TenCompass Decision Review",
      level: "h1",
    }),
    add("metadata", "Text", {
      text: `Generated ${report.metadata.generated_at} from ${report.metadata.sources.join(", ")} sessions.`,
      variant: "muted",
    }),
    add("top-recommendation", "Alert", {
      title: "Top Recommendation",
      message: report.executive_summary.top_recommendation,
      type:
        report.executive_summary.high_priority_count > 0 ? "warning" : "info",
    }),
    createSummaryGrid(add, report),
    createDecisionTable(add, report),
    createPromptSection(add, report),
  ];

  if (details.length > 0) {
    rootChildren.push(createProjectDetails(add, details));
  }

  add(
    "root",
    "Stack",
    {
      direction: "vertical",
      gap: "lg",
      align: "stretch",
      justify: null,
    },
    rootChildren,
  );

  return {
    root: "root",
    elements,
  };
}

export function createJsonRenderPlaygroundPrompt(spec: JsonRenderSpec): string {
  return [
    "Render this exact json-render UI spec in the playground.",
    "Preserve the text and structure. Return only a valid json-render spec using the existing catalog components.",
    "",
    "```json",
    JSON.stringify(spec, null, 2),
    "```",
  ].join("\n");
}

type AddElement = (
  id: string,
  type: string,
  props: Record<string, unknown>,
  children?: string[],
) => string;

function createSummaryGrid(add: AddElement, report: DecisionReport): string {
  const cards = [
    ["summary-projects", "Projects", report.executive_summary.projects_reviewed],
    ["summary-sessions", "Sessions", report.executive_summary.sessions_reviewed],
    ["summary-high", "High Priority", report.executive_summary.high_priority_count],
    [
      "summary-medium",
      "Medium Priority",
      report.executive_summary.medium_priority_count,
    ],
    ["summary-low", "Low Priority", report.executive_summary.low_priority_count],
  ] as const;

  return add(
    "summary-grid",
    "Grid",
    { columns: 5, gap: "md" },
    cards.map(([id, label, value]) =>
      add(
        id,
        "Card",
        { title: label, description: null, maxWidth: "full", centered: false },
        [
          add(`${id}-value`, "Heading", {
            text: String(value),
            level: "h2",
          }),
        ],
      ),
    ),
  );
}

function createDecisionTable(add: AddElement, report: DecisionReport): string {
  return add(
    "decision-card",
    "Card",
    {
      title: "Decision Queue",
      description: "Prioritized work generated from recent Codex sessions.",
      maxWidth: "full",
      centered: false,
    },
    [
      add("decision-table", "Table", {
        columns: [
          "Priority",
          "Project",
          "Decision Needed",
          "Recommendation",
          "Executor",
          "Effort",
        ],
        rows: report.decision_queue.map((decision) => [
          decision.priority,
          decision.project,
          decision.decision_needed,
          decision.recommendation,
          decision.suggested_executor,
          decision.estimated_effort,
        ]),
        caption: "TenCompass decision queue",
      }),
    ],
  );
}

function createPromptSection(add: AddElement, report: DecisionReport): string {
  return add(
    "prompt-card",
    "Card",
    {
      title: "Suggested Prompts",
      description: "Copy a prompt into Codex to continue a specific decision.",
      maxWidth: "full",
      centered: false,
    },
    [
      add("prompt-accordion", "Accordion", {
        type: "single",
        items: report.decision_queue.map((decision) => ({
          title: `${priorityLabel(decision.priority)}: ${decision.project}`,
          content: decision.suggested_prompt,
        })),
      }),
    ],
  );
}

function createProjectDetails(
  add: AddElement,
  details: ProjectDetailReport[],
): string {
  return add(
    "project-details",
    "Grid",
    { columns: Math.min(Math.max(details.length, 1), 3), gap: "md" },
    details.map((detail) =>
      add(
        `project-${detail.metadata.project_slug}`,
        "Card",
        {
          title: detail.metadata.project,
          description: detail.overview.recommended_action,
          maxWidth: "full",
          centered: false,
        },
        [
          add(`project-${detail.metadata.project_slug}-badges`, "Stack", {
            direction: "horizontal",
            gap: "sm",
            align: "start",
            justify: "start",
          }, [
            add(`project-${detail.metadata.project_slug}-priority`, "Badge", {
              text: priorityLabel(detail.overview.priority),
              variant: priorityVariant(detail.overview.priority),
            }),
            add(`project-${detail.metadata.project_slug}-git`, "Badge", {
              text: detail.git.has_uncommitted_changes
                ? "Git changes"
                : "No git changes",
              variant: detail.git.has_uncommitted_changes
                ? "warning"
                : "default",
            }),
          ]),
          add(`project-${detail.metadata.project_slug}-table`, "Table", {
            columns: ["Signal", "Value"],
            rows: [
              ["Sessions", String(detail.overview.session_count)],
              ["Entries", String(detail.overview.entry_count)],
              ["Last Activity", detail.overview.last_activity_at ?? "unknown"],
              ["Blockers", detail.signals.blocker_terms.join(", ") || "none"],
              ["Actions", detail.signals.action_terms.join(", ") || "none"],
              [
                "Git Status",
                detail.git.status_short.slice(0, 4).join("; ") || "clean or unavailable",
              ],
            ],
            caption: `${detail.metadata.project} detail summary`,
          }),
        ],
      ),
    ),
  );
}

function priorityLabel(priority: Priority): string {
  return `${priority[0].toUpperCase()}${priority.slice(1)} priority`;
}

function priorityVariant(priority: Priority): string {
  if (priority === "high") {
    return "danger";
  }

  if (priority === "medium") {
    return "warning";
  }

  return "default";
}
