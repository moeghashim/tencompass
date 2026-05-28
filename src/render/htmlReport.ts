import type {
  ArchiveCandidate,
  DecisionListItem,
  DecisionQueueItem,
  DecisionReport,
  OpenQuestion,
  Priority,
  ProjectDetailReport,
} from "./decisionReportSchema";

export function createHtmlReport(
  report: DecisionReport,
  details: ProjectDetailReport[] = [],
): string {
  const generated = formatDate(report.metadata.generated_at);
  const detailMap = new Map(
    details.map((detail) => [detail.metadata.project, detail]),
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TenCompass Decision Report</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f6f7f9;
      --panel: #ffffff;
      --panel-soft: #f9fafb;
      --text: #15181d;
      --muted: #667085;
      --border: #d9dee7;
      --border-soft: #eaedf2;
      --high: #b42318;
      --high-bg: #fee4e2;
      --medium: #b54708;
      --medium-bg: #fef0c7;
      --low: #344054;
      --low-bg: #eef2f6;
      --accent: #1d4ed8;
      --accent-bg: #dbeafe;
      --shadow: 0 1px 2px rgba(16, 24, 40, 0.06);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .page {
      max-width: 1320px;
      margin: 0 auto;
      padding: 32px 24px 56px;
    }
    header {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 20px;
      align-items: start;
      margin-bottom: 20px;
    }
    h1, h2, h3 { margin: 0; line-height: 1.2; }
    h1 { font-size: 28px; letter-spacing: 0; }
    h2 { font-size: 18px; margin-bottom: 12px; }
    h3 { font-size: 15px; margin-bottom: 8px; }
    p { margin: 0; }
    .muted { color: var(--muted); }
    .meta {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .pill, .priority {
      display: inline-flex;
      align-items: center;
      height: 24px;
      padding: 0 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .pill {
      color: #344054;
      background: #eef2f6;
      border: 1px solid #d0d5dd;
    }
    .priority.high { color: var(--high); background: var(--high-bg); }
    .priority.medium { color: var(--medium); background: var(--medium-bg); }
    .priority.low { color: var(--low); background: var(--low-bg); }
    .hero {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      box-shadow: var(--shadow);
      padding: 18px;
      margin-bottom: 18px;
    }
    .hero-label {
      color: var(--muted);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    .hero-text { font-size: 17px; max-width: 980px; }
    .summary {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 22px;
    }
    .metric {
      background: var(--panel);
      border: 1px solid var(--border-soft);
      border-radius: 8px;
      box-shadow: var(--shadow);
      padding: 14px;
    }
    .metric-value { font-size: 26px; font-weight: 750; }
    .metric-label { color: var(--muted); font-size: 12px; }
    section {
      margin-top: 22px;
    }
    .panel {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    .panel-head {
      padding: 14px 16px;
      border-bottom: 1px solid var(--border-soft);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .panel-body { padding: 16px; }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    th, td {
      padding: 12px 10px;
      border-bottom: 1px solid var(--border-soft);
      text-align: left;
      vertical-align: top;
    }
    th {
      color: var(--muted);
      font-size: 12px;
      font-weight: 700;
      background: var(--panel-soft);
    }
    tr:last-child td { border-bottom: 0; }
    .col-priority { width: 92px; }
    .col-project { width: 150px; }
    .col-effort { width: 120px; }
    .col-status { width: 120px; }
    .recommendation { color: #1f2937; }
    .cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      box-shadow: var(--shadow);
      padding: 14px;
    }
    .card-row {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .list {
      display: grid;
      gap: 10px;
    }
    .list-item {
      border: 1px solid var(--border-soft);
      background: var(--panel-soft);
      border-radius: 8px;
      padding: 12px;
    }
    details {
      border: 1px solid var(--border-soft);
      border-radius: 8px;
      background: var(--panel);
      overflow: hidden;
    }
    details + details { margin-top: 10px; }
    summary {
      cursor: pointer;
      padding: 12px 14px;
      font-weight: 700;
      background: var(--panel-soft);
    }
    .details-body { padding: 14px; }
    .prompt {
      white-space: pre-wrap;
      background: #101828;
      color: #f9fafb;
      border-radius: 8px;
      padding: 12px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.55;
    }
    .copy {
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--accent);
      border-radius: 6px;
      padding: 6px 10px;
      font: inherit;
      font-weight: 650;
      cursor: pointer;
      margin-top: 10px;
    }
    .copy:hover { background: var(--accent-bg); }
    .project-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .kv {
      width: 100%;
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: 8px 12px;
      margin-top: 10px;
    }
    .kv dt { color: var(--muted); font-weight: 650; }
    .kv dd { margin: 0; overflow-wrap: anywhere; }
    .snippet {
      border-left: 3px solid var(--border);
      padding-left: 10px;
      color: #344054;
      margin-top: 8px;
    }
    .empty {
      color: var(--muted);
      background: var(--panel-soft);
      border: 1px dashed var(--border);
      border-radius: 8px;
      padding: 14px;
    }
    @media (max-width: 900px) {
      .page { padding: 20px 14px 40px; }
      header { grid-template-columns: 1fr; }
      .meta { justify-content: flex-start; }
      .summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .cards, .project-grid { grid-template-columns: 1fr; }
      table { table-layout: auto; }
      .table-wrap { overflow-x: auto; }
      .kv { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header>
      <div>
        <h1>TenCompass Decision Report</h1>
        <p class="muted">Generated ${escapeHtml(generated)} from ${escapeHtml(report.metadata.sources.join(", "))} sessions in the ${escapeHtml(report.metadata.window.replaceAll("_", " "))} window.</p>
      </div>
      <div class="meta">
        <span class="pill">Version ${escapeHtml(report.metadata.version)}</span>
        <span class="pill">${escapeHtml(String(report.executive_summary.sessions_reviewed))} sessions</span>
        <span class="pill">${escapeHtml(String(report.executive_summary.projects_reviewed))} projects</span>
      </div>
    </header>

    <div class="hero">
      <div class="hero-label">Top Recommendation</div>
      <p class="hero-text">${escapeHtml(report.executive_summary.top_recommendation)}</p>
    </div>

    ${renderSummary(report)}
    ${renderDecisionQueue(report.decision_queue)}
    ${renderActionSections(report)}
    ${renderPromptSection(report.decision_queue)}
    ${renderProjectDetails(details, detailMap)}
  </main>
  <script>
    document.querySelectorAll("[data-copy]").forEach((button) => {
      button.addEventListener("click", async () => {
        const id = button.getAttribute("data-copy");
        const target = id ? document.getElementById(id) : null;
        if (!target) return;
        await navigator.clipboard.writeText(target.textContent || "");
        const original = button.textContent;
        button.textContent = "Copied";
        setTimeout(() => { button.textContent = original; }, 1200);
      });
    });
  </script>
</body>
</html>
`;
}

function renderSummary(report: DecisionReport): string {
  const cards = [
    ["Projects", report.executive_summary.projects_reviewed],
    ["Sessions", report.executive_summary.sessions_reviewed],
    ["High Priority", report.executive_summary.high_priority_count],
    ["Medium Priority", report.executive_summary.medium_priority_count],
    ["Low Priority", report.executive_summary.low_priority_count],
  ];

  return `<div class="summary">
    ${cards
      .map(
        ([label, value]) => `<div class="metric">
          <div class="metric-value">${escapeHtml(String(value))}</div>
          <div class="metric-label">${escapeHtml(String(label))}</div>
        </div>`,
      )
      .join("")}
  </div>`;
}

function renderDecisionQueue(decisions: DecisionQueueItem[]): string {
  if (decisions.length === 0) {
    return `<section><h2>Decision Queue</h2><div class="empty">No decisions found in the selected window.</div></section>`;
  }

  return `<section>
    <div class="panel">
      <div class="panel-head">
        <h2>Decision Queue</h2>
        <span class="pill">${escapeHtml(String(decisions.length))} decisions</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th class="col-priority">Priority</th>
              <th class="col-project">Project</th>
              <th>Decision Needed</th>
              <th>Recommendation</th>
              <th class="col-status">Status</th>
              <th class="col-effort">Effort</th>
            </tr>
          </thead>
          <tbody>
            ${decisions.map(renderDecisionRow).join("")}
          </tbody>
        </table>
      </div>
    </div>
  </section>`;
}

function renderDecisionRow(decision: DecisionQueueItem): string {
  return `<tr>
    <td>${renderPriority(decision.priority)}</td>
    <td><strong>${escapeHtml(decision.project)}</strong><br><span class="muted">${escapeHtml(decision.action_type)} by ${escapeHtml(decision.suggested_executor)}</span></td>
    <td>${escapeHtml(decision.decision_needed)}<br><span class="muted">${escapeHtml(decision.why_now)}</span></td>
    <td class="recommendation">${escapeHtml(decision.recommendation)}<br><span class="muted">Risk: ${escapeHtml(decision.risk)}</span></td>
    <td>${escapeHtml(decision.status)}</td>
    <td>${escapeHtml(decision.estimated_effort)}</td>
  </tr>`;
}

function renderActionSections(report: DecisionReport): string {
  return `<section>
    <div class="cards">
      ${renderDecisionList("Do Today", report.do_today)}
      ${renderDecisionList("Delegate To Codex", report.delegate_to_codex)}
      ${renderDecisionList("Defer", report.defer)}
      ${renderArchiveCandidates(report.archive_candidates)}
      ${renderOpenQuestions(report.open_questions)}
    </div>
  </section>`;
}

function renderDecisionList(title: string, items: DecisionListItem[]): string {
  return `<div class="card">
    <div class="card-row">
      <h2>${escapeHtml(title)}</h2>
      <span class="pill">${escapeHtml(String(items.length))}</span>
    </div>
    ${
      items.length === 0
        ? `<div class="empty">Nothing here.</div>`
        : `<div class="list">${items
            .map(
              (item) => `<div class="list-item">
                <div>${renderPriority(item.priority)} <strong>${escapeHtml(item.project)}</strong></div>
                <p>${escapeHtml(item.action)}</p>
              </div>`,
            )
            .join("")}</div>`
    }
  </div>`;
}

function renderArchiveCandidates(items: ArchiveCandidate[]): string {
  return `<div class="card">
    <div class="card-row">
      <h2>Archive Candidates</h2>
      <span class="pill">${escapeHtml(String(items.length))}</span>
    </div>
    ${
      items.length === 0
        ? `<div class="empty">No archive candidates.</div>`
        : `<div class="list">${items
            .map(
              (item) => `<div class="list-item">
                <strong>${escapeHtml(item.project)}</strong>
                <p>${escapeHtml(item.reason)}</p>
              </div>`,
            )
            .join("")}</div>`
    }
  </div>`;
}

function renderOpenQuestions(items: OpenQuestion[]): string {
  return `<div class="card">
    <div class="card-row">
      <h2>Open Questions</h2>
      <span class="pill">${escapeHtml(String(items.length))}</span>
    </div>
    ${
      items.length === 0
        ? `<div class="empty">No open questions detected.</div>`
        : `<div class="list">${items
            .map(
              (item) => `<div class="list-item">
                <strong>${escapeHtml(item.project)}</strong>
                <p>${escapeHtml(item.question)}</p>
              </div>`,
            )
            .join("")}</div>`
    }
  </div>`;
}

function renderPromptSection(decisions: DecisionQueueItem[]): string {
  if (decisions.length === 0) {
    return "";
  }

  return `<section>
    <h2>Suggested Prompts</h2>
    ${decisions
      .map((decision, index) => {
        const id = `prompt-${index + 1}`;
        return `<details>
          <summary>${escapeHtml(decision.project)}: ${escapeHtml(decision.decision_needed)}</summary>
          <div class="details-body">
            <pre class="prompt" id="${id}">${escapeHtml(decision.suggested_prompt)}</pre>
            <button class="copy" data-copy="${id}" type="button">Copy prompt</button>
          </div>
        </details>`;
      })
      .join("")}
  </section>`;
}

function renderProjectDetails(
  details: ProjectDetailReport[],
  _detailMap: Map<string, ProjectDetailReport>,
): string {
  if (details.length === 0) {
    return "";
  }

  return `<section>
    <h2>Project Details</h2>
    <div class="project-grid">
      ${details.map(renderProjectDetail).join("")}
    </div>
  </section>`;
}

function renderProjectDetail(detail: ProjectDetailReport): string {
  return `<div class="card">
    <div class="card-row">
      <h2>${escapeHtml(detail.metadata.project)}</h2>
      ${renderPriority(detail.overview.priority)}
    </div>
    <p>${escapeHtml(detail.overview.recommended_action)}</p>
    <dl class="kv">
      <dt>Sessions</dt><dd>${escapeHtml(String(detail.overview.session_count))}</dd>
      <dt>Entries</dt><dd>${escapeHtml(String(detail.overview.entry_count))}</dd>
      <dt>Last Activity</dt><dd>${escapeHtml(detail.overview.last_activity_at ? formatDate(detail.overview.last_activity_at) : "unknown")}</dd>
      <dt>Git</dt><dd>${escapeHtml(gitSummary(detail))}</dd>
      <dt>Blockers</dt><dd>${escapeHtml(detail.signals.blocker_terms.join(", ") || "none")}</dd>
      <dt>Action Terms</dt><dd>${escapeHtml(detail.signals.action_terms.join(", ") || "none")}</dd>
    </dl>
    ${renderSnippets(detail)}
    ${renderGitDetails(detail)}
  </div>`;
}

function renderSnippets(detail: ProjectDetailReport): string {
  if (detail.signals.notable_snippets.length === 0) {
    return "";
  }

  return `<details style="margin-top:14px;">
    <summary>Session Snippets</summary>
    <div class="details-body">
      ${detail.signals.notable_snippets
        .map((snippet) => `<p class="snippet">${escapeHtml(snippet)}</p>`)
        .join("")}
    </div>
  </details>`;
}

function renderGitDetails(detail: ProjectDetailReport): string {
  const rows = [
    ...detail.git.status_short.map((line) => `status: ${line}`),
    ...detail.git.diff_stat.map((line) => `diff: ${line}`),
    ...detail.git.last_commits.map((line) => `commit: ${line}`),
  ];

  if (rows.length === 0) {
    return "";
  }

  return `<details style="margin-top:14px;">
    <summary>Git Context</summary>
    <div class="details-body">
      ${rows.map((line) => `<p class="snippet">${escapeHtml(line)}</p>`).join("")}
    </div>
  </details>`;
}

function renderPriority(priority: Priority): string {
  return `<span class="priority ${escapeHtml(priority)}">${escapeHtml(priority)}</span>`;
}

function gitSummary(detail: ProjectDetailReport): string {
  if (!detail.git.is_git_repo) {
    return detail.git.error ?? "not a git repo or unavailable";
  }

  return detail.git.has_uncommitted_changes
    ? `${detail.git.status_short.length} uncommitted change(s)`
    : "clean";
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
