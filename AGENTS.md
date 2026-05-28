# TenCompass Agent Instructions

TenCompass is a standalone, local-first decision review system.

Project constraints:

- Do not integrate Paperclip or depend on Paperclip APIs, files, plugins, or runtime conventions.
- Treat `reports/DECISION_REPORT.json` as the source of truth.
- Keep outputs JSON-first and dashboard-friendly.
- Build collectors behind the `ConversationCollector` interface so Codex works now and Claude Code can be added later.
- Prefer deterministic extraction and explainable heuristics over LLM calls for V1.
- Keep session parsing tolerant: skip invalid JSONL lines, preserve raw entries, and avoid tight assumptions about Codex session formats.
- When adding report fields, keep them stable, explicit, and easy to map to cards, tables, badges, buttons, and detail views.

