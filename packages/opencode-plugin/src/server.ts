import type { Plugin } from "@opencode/plugin";
import { tool } from "@opencode-ai/plugin/tool";

import { generateQuestionSummary, runAuqAsk, type Question } from "./ask.js";
import { AskUserQuestionsArgs, TOOL_DESCRIPTION } from "./generated-schemas.js";
import { AskUserQuestionsPlugin } from "./index.js";

const parameters = tool.schema.object(AskUserQuestionsArgs);

// Recent V1 hosts also resolve ./server, but call server() instead of setup().
export default {
  id: "opencode-auq",
  server: AskUserQuestionsPlugin,
  async setup(ctx: Plugin.Context) {
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "ask_user_questions",
        description: TOOL_DESCRIPTION,
        input: tool.schema.toJSONSchema(parameters, { io: "input" }),
        async execute(input) {
          const questions = parameters.parse(input).questions as Question[];
          const title = generateQuestionSummary(questions);
          const metadata = { title, auqQuestionSummary: title };
          const content = await runAuqAsk({
            questions,
            workingDirectory: ctx.location.directory,
          });
          return { content, metadata };
        },
      });
    });
  },
};
