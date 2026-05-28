import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSessions } from "../src/analyzers/sessionAnalyzer";
import { buildDecisionReport } from "../src/analyzers/decisionEngine";
import type { ConversationSession } from "../src/collectors/types";
import { validateDecisionReportShape } from "../src/render/decisionReportSchema";
import { createJsonRenderSpec } from "../src/render/jsonRenderSpec";

test("decision priority heuristic marks blocker language as high priority", () => {
  const sessions: ConversationSession[] = [
    {
      id: "codex_test",
      source: "codex",
      project: "TenCompass",
      projectSlug: "tencompass",
      filePath: "inline.jsonl",
      startedAt: "2026-05-28T10:00:00.000Z",
      updatedAt: "2026-05-28T10:10:00.000Z",
      rawLineCount: 1,
      invalidLineCount: 0,
      entries: [
        {
          timestamp: "2026-05-28T10:00:00.000Z",
          text: "The report writer is broken and failed tests. TODO fix it next.",
          raw: {},
          lineNumber: 1,
          filePath: "inline.jsonl",
        },
      ],
    },
  ];

  const analyses = analyzeSessions(sessions);
  const report = buildDecisionReport(analyses, {
    generatedAt: new Date("2026-05-28T12:00:00.000Z"),
  });

  assert.equal(report.decision_queue.length, 1);
  assert.equal(report.decision_queue[0].priority, "high");
  assert.equal(report.decision_queue[0].action_type, "fix");
  assert.equal(report.executive_summary.high_priority_count, 1);
});

test("DECISION_REPORT schema shape validates", () => {
  const report = buildDecisionReport([], {
    generatedAt: new Date("2026-05-28T12:00:00.000Z"),
  });

  assert.deepEqual(validateDecisionReportShape(report), []);
  assert.equal(report.metadata.project, "TenCompass");
  assert.equal(report.metadata.window, "last_24_hours");
  assert.ok(Array.isArray(report.decision_queue));
  assert.ok(Array.isArray(report.do_today));
  assert.ok(Array.isArray(report.delegate_to_codex));
  assert.ok(Array.isArray(report.defer));
  assert.ok(Array.isArray(report.archive_candidates));
  assert.ok(Array.isArray(report.open_questions));
  assert.ok(Array.isArray(report.json_render.recommended_components));
});

test("json-render spec uses root and flat elements", () => {
  const report = buildDecisionReport([], {
    generatedAt: new Date("2026-05-28T12:00:00.000Z"),
  });
  const spec = createJsonRenderSpec(report);

  assert.equal(spec.root, "root");
  assert.equal(spec.elements.root.type, "Stack");
  assert.ok(spec.elements["decision-table"]);
  assert.equal(spec.elements["decision-table"].type, "Table");
});
