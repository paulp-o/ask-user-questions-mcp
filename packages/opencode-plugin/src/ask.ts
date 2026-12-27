import { spawn } from "child_process";
import { statSync } from "fs";
import { isAbsolute, join } from "path";

/** Question type for OpenCode plugin */
export interface Question {
  title: string;
  prompt: string;
  options: Array<{ label: string; description?: string }>;
  multiSelect?: boolean;
}

/**
 * Generate a summary title for the question set
 * Format: "Questions: [Q0] Language, [Q1] Framework"
 */
export function generateQuestionSummary(questions: Question[]): string {
  const questionLabels = questions
    .map((q, i) => `[Q${i}] ${q.title}`)
    .join(", ");
  return `Questions: ${questionLabels}`;
}

function resolveWindowsAuq(): string {
  const pathValue = process.env.PATH ?? process.env.Path ?? "";
  for (const rawDirectory of pathValue.split(";")) {
    const directory = rawDirectory.trim().replace(/^"(.*)"$/, "$1");
    if (!directory || !isAbsolute(directory)) continue;

    for (const extension of [".cmd", ".exe", ".bat"]) {
      const candidate = join(directory, `auq${extension}`);
      try {
        if (statSync(candidate).isFile()) return candidate;
      } catch {
        // Try the next executable or absolute PATH entry.
      }
    }
  }
  throw new Error(
    'Could not find "auq" in an absolute PATH directory. Is the auq CLI installed globally?',
  );
}

export const runAuqAsk = async (payload: {
  questions: Question[];
  workingDirectory?: string;
}): Promise<string> =>
  new Promise((resolve, reject) => {
    const isWindows = process.platform === "win32";
    // cmd.exe prefers the current directory. Resolve only absolute PATH
    // entries and quote the resulting path before invoking the npm shim.
    const command = isWindows ? `"${resolveWindowsAuq()}"` : "auq";
    const child = spawn(command, ["ask"], {
      stdio: ["pipe", "pipe", "pipe"],
      // npm exposes `auq` as a .cmd shim on Windows. Node cannot spawn that
      // shim directly, while POSIX should retain the direct, no-shell path.
      shell: isWindows,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `Failed to run "auq ask": ${error.message}. Is the auq CLI installed globally?`,
        ),
      );
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim());
        return;
      }
      const detail = stderr.trim() || stdout.trim();
      reject(new Error(detail || `auq ask exited with code ${code}`));
    });

    child.stdin.on("error", (error) => {
      reject(new Error(`Failed to write to "auq ask": ${error.message}`));
    });

    try {
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    } catch (error) {
      reject(error);
    }
  });
