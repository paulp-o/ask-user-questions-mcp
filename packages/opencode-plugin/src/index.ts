import { type Plugin } from "@opencode-ai/plugin";
import { tool } from "@opencode-ai/plugin/tool";

import { generateQuestionSummary, runAuqAsk, type Question } from "./ask.js";

// Schemas are auto-generated from src/shared/schemas.ts
// Run "npm run sync-plugin-schemas" to regenerate
import { AskUserQuestionsArgs, TOOL_DESCRIPTION } from "./generated-schemas.js";

// Map tool callID -> derived title (used by tool.execute.after)
const titleByCallId = new Map<string, string>();

function safeSummaryFromArgs(args: unknown): string | null {
  if (!args || typeof args !== "object") return null;
  const maybeQuestions = (args as { questions?: unknown }).questions;
  if (!Array.isArray(maybeQuestions)) return null;
  const questions = maybeQuestions as Array<Partial<Question>>;
  const labels = questions
    .map((q, i) => {
      const title = (q.title || q.prompt || "").toString().trim();
      return `[Q${i}] ${title || "(untitled)"}`;
    })
    .join(", ");
  return `Questions: ${labels}`;
}

export const AskUserQuestionsPlugin: Plugin = async () => ({
  tool: {
    ask_user_questions: tool({
      description: TOOL_DESCRIPTION,
      args: AskUserQuestionsArgs,
      async execute(args, context) {
        // Best-effort: set call metadata (some OpenCode UIs won't render this title).
        const questions = args.questions as Question[];
        const summary = generateQuestionSummary(questions);
        context.metadata({
          title: summary,
          metadata: { auqQuestionSummary: summary },
        });

        try {
          // Get working directory from OpenCode context
          const workingDirectory = context.directory || context.worktree;

          // Build payload explicitly
          const payload: { questions: Question[]; workingDirectory?: string } =
            {
              questions,
            };
          if (workingDirectory) {
            payload.workingDirectory = workingDirectory;
          }

          return await runAuqAsk(payload);
        } catch (error) {
          return `Error in session: ${String(error)}`;
        }
      },
    }),
  },
  // Force the tool call title in OpenCode UI.
  "tool.execute.before": async (input, output) => {
    if (input.tool !== "ask_user_questions") return;
    const summary = safeSummaryFromArgs(output.args);
    if (summary) titleByCallId.set(input.callID, summary);
  },
  "tool.execute.after": async (input, output) => {
    if (input.tool !== "ask_user_questions") return;
    const summary = titleByCallId.get(input.callID);
    if (summary) {
      output.title = summary;
    }
    titleByCallId.delete(input.callID);
  },
});

export default AskUserQuestionsPlugin;
