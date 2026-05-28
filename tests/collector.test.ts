import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  CodexCollector,
  parseCodexJsonlContent,
} from "../src/collectors/codexCollector";

test("parseCodexJsonlContent skips invalid lines and preserves raw entries", () => {
  const parsed = parseCodexJsonlContent(
    [
      '{"timestamp":"2026-05-28T10:00:00.000Z","role":"user","content":"TODO fix the broken flow"}',
      "not-json",
      '{"timestamp":"2026-05-28T10:02:00.000Z","message":{"content":[{"type":"text","text":"next step"}]}}',
    ].join("\n"),
  );

  assert.equal(parsed.rawLineCount, 3);
  assert.equal(parsed.invalidLineCount, 1);
  assert.equal(parsed.entries.length, 2);
  assert.equal(parsed.entries[0].timestamp, "2026-05-28T10:00:00.000Z");
  assert.match(parsed.entries[0].text ?? "", /TODO fix/);
  assert.deepEqual(parsed.entries[0].raw, {
    timestamp: "2026-05-28T10:00:00.000Z",
    role: "user",
    content: "TODO fix the broken flow",
  });
});

test("CodexCollector filters sessions to the last 24 hours", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "tencompass-collector-"));
  await writeFile(
    path.join(dir, "recent.jsonl"),
    '{"timestamp":"2026-05-28T10:00:00.000Z","content":"<cwd>/tmp/recent-project</cwd> continue"}\n',
    "utf8",
  );
  await writeFile(
    path.join(dir, "old.jsonl"),
    '{"timestamp":"2026-05-26T10:00:00.000Z","content":"<cwd>/tmp/old-project</cwd> continue"}\n',
    "utf8",
  );

  const collector = new CodexCollector();
  const sessions = await collector.collect({
    rootPath: dir,
    now: new Date("2026-05-28T12:00:00.000Z"),
  });

  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].projectSlug, "recent-project");
});

