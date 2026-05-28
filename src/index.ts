#!/usr/bin/env node

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { analyzeSessions } from "./analyzers/sessionAnalyzer";
import { buildDecisionReport } from "./analyzers/decisionEngine";
import { ClaudeCodeCollector } from "./collectors/claudeCodeCollector.placeholder";
import {
  CodexCollector,
  DEFAULT_CODEX_SESSIONS_PATH,
} from "./collectors/codexCollector";
import type {
  CollectOptions,
  ConversationCollector,
  ConversationSource,
} from "./collectors/types";
import { collectGitContextForProjects } from "./context/gitContext";
import {
  buildProjectDetailReports,
  stableJson,
  writeReport,
} from "./output/writeReport";
import { createJsonRenderSpec } from "./render/jsonRenderSpec";
import {
  createJsonRenderPlaygroundPrompt,
  JSON_RENDER_PLAYGROUND_URL,
} from "./render/jsonRenderSpec";
import { createHtmlReport } from "./render/htmlReport";
import { validateDecisionReportShape } from "./render/decisionReportSchema";

const execFileAsync = promisify(execFile);

interface CliOptions {
  source: ConversationSource;
  sessionsPath?: string;
  outputDir: string;
  windowHours: number;
  since?: Date;
  now?: Date;
  writeJsonRenderSpec: boolean;
  copyJsonRenderPrompt: boolean;
  openJsonRender: boolean;
  writeHtmlReport: boolean;
  openHtmlReport: boolean;
  help: boolean;
}

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));

  if (cli.help) {
    printHelp();
    return;
  }

  const collector = createCollector(cli.source);
  const collectOptions: CollectOptions = {
    rootPath: cli.sessionsPath,
    windowHours: cli.windowHours,
    since: cli.since,
    now: cli.now,
  };
  const sessions = await collector.collect(collectOptions);
  const analyses = analyzeSessions(sessions);
  const gitContexts = await collectGitContextForProjects(analyses);
  const report = buildDecisionReport(analyses, {
    generatedAt: cli.now,
    windowLabel: cli.since
      ? `since_${cli.since.toISOString()}`
      : `last_${cli.windowHours}_hours`,
    sources: [collector.source],
    gitContexts,
  });
  const validationErrors = validateDecisionReportShape(report);

  if (validationErrors.length > 0) {
    throw new Error(`Generated invalid report: ${validationErrors.join("; ")}`);
  }

  const details = buildProjectDetailReports(analyses, report, gitContexts);
  const writeResult = await writeReport({
    outputDir: cli.outputDir,
    report,
    details,
  });

  let jsonRenderSpecPath: string | undefined;
  let jsonRenderPromptPath: string | undefined;
  let copiedJsonRenderPrompt = false;
  let htmlReportPath: string | undefined;

  if (
    cli.writeJsonRenderSpec ||
    cli.copyJsonRenderPrompt ||
    cli.openJsonRender
  ) {
    const jsonRenderSpec = createJsonRenderSpec(report, details);
    jsonRenderSpecPath = path.join(
      path.resolve(cli.outputDir),
      "JSON_RENDER_SPEC.json",
    );
    await fs.writeFile(
      jsonRenderSpecPath,
      stableJson(jsonRenderSpec),
      "utf8",
    );

    if (cli.copyJsonRenderPrompt || cli.openJsonRender) {
      const playgroundPrompt = createJsonRenderPlaygroundPrompt(jsonRenderSpec);
      jsonRenderPromptPath = path.join(
        path.resolve(cli.outputDir),
        "JSON_RENDER_PLAYGROUND_PROMPT.txt",
      );
      await fs.writeFile(jsonRenderPromptPath, playgroundPrompt, "utf8");

      if (cli.copyJsonRenderPrompt) {
        copiedJsonRenderPrompt = await copyToClipboard(playgroundPrompt);
      }
    }

    if (cli.openJsonRender) {
      await openUrl(JSON_RENDER_PLAYGROUND_URL);
    }
  }

  if (cli.writeHtmlReport || cli.openHtmlReport) {
    htmlReportPath = path.join(
      path.resolve(cli.outputDir),
      "DECISION_REPORT.html",
    );
    await fs.writeFile(htmlReportPath, createHtmlReport(report, details), "utf8");

    if (cli.openHtmlReport) {
      await openUrl(htmlReportPath);
    }
  }

  process.stdout.write(
    stableJson({
      ok: true,
      source: collector.source,
      sessions_reviewed: sessions.length,
      projects_reviewed: analyses.length,
      report_path: writeResult.reportPath,
      detail_paths: writeResult.detailPaths,
      json_render_spec_path: jsonRenderSpecPath,
      json_render_prompt_path: jsonRenderPromptPath,
      copied_json_render_prompt: copiedJsonRenderPrompt,
      json_render_url: cli.openJsonRender
        ? JSON_RENDER_PLAYGROUND_URL
        : undefined,
      html_report_path: htmlReportPath,
    }),
  );
}

function createCollector(source: ConversationSource): ConversationCollector {
  if (source === "codex") {
    return new CodexCollector();
  }

  return new ClaudeCodeCollector();
}

function parseArgs(args: string[]): CliOptions {
  const normalized = args[0] === "report" ? args.slice(1) : args;
  const options: CliOptions = {
    source: "codex",
    outputDir: "reports",
    windowHours: 24,
    writeJsonRenderSpec: false,
    copyJsonRenderPrompt: false,
    openJsonRender: false,
    writeHtmlReport: false,
    openHtmlReport: false,
    help: false,
  };

  for (let index = 0; index < normalized.length; index += 1) {
    const arg = normalized[index];

    switch (arg) {
      case "--help":
      case "-h":
        options.help = true;
        break;
      case "--source":
        options.source = parseSource(readValue(normalized, index));
        index += 1;
        break;
      case "--sessions":
      case "--sessions-path":
        options.sessionsPath = readValue(normalized, index);
        index += 1;
        break;
      case "--output":
      case "--output-dir":
        options.outputDir = readValue(normalized, index);
        index += 1;
        break;
      case "--window-hours":
        options.windowHours = parsePositiveNumber(readValue(normalized, index), arg);
        index += 1;
        break;
      case "--since":
        options.since = parseDateArg(readValue(normalized, index), arg);
        index += 1;
        break;
      case "--now":
        options.now = parseDateArg(readValue(normalized, index), arg);
        index += 1;
        break;
      case "--write-json-render-spec":
        options.writeJsonRenderSpec = true;
        break;
      case "--copy-json-render-prompt":
        options.copyJsonRenderPrompt = true;
        options.writeJsonRenderSpec = true;
        break;
      case "--open-json-render":
        options.openJsonRender = true;
        options.writeJsonRenderSpec = true;
        options.copyJsonRenderPrompt = true;
        break;
      case "--write-html-report":
        options.writeHtmlReport = true;
        break;
      case "--open-html-report":
        options.openHtmlReport = true;
        options.writeHtmlReport = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function readValue(args: string[], index: number): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${args[index]}`);
  }

  return value;
}

function parseSource(value: string): ConversationSource {
  if (value === "codex" || value === "claude-code") {
    return value;
  }

  throw new Error(`Unsupported source: ${value}`);
}

function parsePositiveNumber(value: string, flag: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive number.`);
  }

  return parsed;
}

function parseDateArg(value: string, flag: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${flag} must be a valid date string.`);
  }

  return date;
}

function printHelp(): void {
  process.stdout.write(`TenCompass V1

Usage:
  npm run report -- [options]
  tsx src/index.ts [options]

Options:
  --source codex|claude-code       Source collector. Default: codex
  --sessions <path>                Session root. Default: ${DEFAULT_CODEX_SESSIONS_PATH}
  --output <path>                  Report output directory. Default: reports
  --window-hours <number>          Rolling collection window. Default: 24
  --since <ISO date>               Override rolling window start
  --now <ISO date>                 Override current time for deterministic runs
  --write-json-render-spec         Also write JSON_RENDER_SPEC.json
  --copy-json-render-prompt        Copy a playground prompt containing the spec
  --open-json-render               Open https://json-render.dev/playground
  --write-html-report              Also write DECISION_REPORT.html
  --open-html-report               Open DECISION_REPORT.html
  --help                           Show this help
`);
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    const child = execFile("pbcopy");
    child.stdin?.end(text);
    await new Promise<void>((resolve, reject) => {
      child.on("close", (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`pbcopy exited with code ${code}`));
        }
      });
      child.on("error", reject);
    });
    return true;
  } catch {
    return false;
  }
}

async function openUrl(url: string): Promise<void> {
  try {
    await execFileAsync("open", [url]);
  } catch {
    process.stderr.write(`Open this URL manually: ${url}\n`);
  }
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
