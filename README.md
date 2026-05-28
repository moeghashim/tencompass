# TenCompass

TenCompass is a standalone, local-first decision review system. V1 reviews recent Codex conversations, groups them by inferred project, applies deterministic decision heuristics, and writes a JSON report that helps decide what to continue, delegate, defer, or archive.

TenCompass is not a Paperclip plugin and has no Paperclip dependency.

## Quick Start

```bash
npm install
npm run report
```

The main report is written to:

```text
reports/DECISION_REPORT.json
```

Project detail files are written to:

```text
reports/details/{project-slug}.json
```

## Commands

```bash
npm run dev
npm run build
npm run report
npm run view
npm run playground
npm test
```

`npm run dev` uses mocked Codex session fixtures for a deterministic sample report. `npm run report` uses the default Codex session path.

`npm run view` regenerates the real report, writes `reports/DECISION_REPORT.html`, writes `reports/JSON_RENDER_SPEC.json`, and opens the HTML report directly.

`npm run playground` is the optional public json-render.dev flow. It copies a playground prompt to your clipboard and opens `https://json-render.dev/playground`.

## Codex Collection

V1 supports Codex only. By default, TenCompass scans:

```text
~/.codex/sessions
```

You can override the path:

```bash
npm run report -- --sessions /path/to/codex/sessions
```

The collector recursively reads `.jsonl` files, skips invalid JSONL lines, preserves parsed raw entries, extracts timestamps when present, and infers project or repo from known fields or embedded working-directory context such as `<cwd>...</cwd>`.

Only sessions updated inside the selected time window are included. The default window is the last 24 hours.

```bash
npm run report -- --window-hours 12
npm run report -- --since 2026-05-28T00:00:00.000Z
```

## Git Context

For each inferred project path, TenCompass attempts to collect:

- `git status --short`
- `git diff --stat`
- the last 5 commits

If the path is missing or is not a git repo, TenCompass skips git context gracefully.

## Decision Heuristics

V1 does not call an LLM API. It uses deterministic extraction:

- Mentions of `error`, `failed`, `broken`, or `blocked` raise priority.
- Mentions of `TODO`, `next`, `continue`, `fix`, or `implement` mark action needed.
- Uncommitted git changes mark the project as continue/review.
- Activity with no clear next step is marked for review and may be listed as an archive candidate.

## JSON Output

`reports/DECISION_REPORT.json` is the source of truth. It is shaped for a dashboard UI with summary counts, a decision queue, suggested prompts, open questions, and recommended json-render components.

Generated report files are ignored by git because they may contain private local session data. The repository keeps placeholder `reports/` directories only.

For a clean report that is ready to view:

```bash
npm run view
```

That opens:

```text
reports/DECISION_REPORT.html
```

A json-render UI spec generator is included in `src/render/jsonRenderSpec.ts`. It writes the flat `root` + `elements` spec shape used by json-render's React renderer and uses the public playground catalog components such as `Card`, `Grid`, `Table`, `Badge`, `Accordion`, `Heading`, and `Text`.

To write a renderable spec:

```bash
npm run report -- --write-json-render-spec
```

To use the public playground separately:

```bash
npm run playground
```

That command opens `https://json-render.dev/playground` and copies `reports/JSON_RENDER_PLAYGROUND_PROMPT.txt` to your clipboard. Paste it into the playground prompt box to render the TenCompass dashboard.

The playground workflow is the only V1 workflow that leaves the local machine. Review the generated prompt/spec before pasting if your report contains sensitive project context.

## Claude Code

The collector layer is extensible through:

```ts
interface ConversationCollector {
  source: "codex" | "claude-code";
  collect(options: CollectOptions): Promise<ConversationSession[]>;
}
```

Claude Code support will be added later. The placeholder collector currently throws:

```text
Claude Code collector is not implemented yet.
```

## License

TenCompass is licensed under the Apache License 2.0.
