import type {
  CollectOptions,
  ConversationCollector,
  ConversationSession,
} from "./types";

export class ClaudeCodeCollector implements ConversationCollector {
  source = "claude-code" as const;

  async collect(_options: CollectOptions): Promise<ConversationSession[]> {
    throw new Error("Claude Code collector is not implemented yet.");
  }
}

