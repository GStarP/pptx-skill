import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_NAME_PATTERN = /^[A-Za-z0-9]+$/;

async function main() {
  const { taskName } = parseArgs(process.argv.slice(2));

  if (!taskName) {
    printUsage();
    process.exit(2);
  }

  if (!TASK_NAME_PATTERN.test(taskName)) {
    console.error("Invalid --task_name. Use letters and numbers only.");
    printUsage();
    process.exit(2);
  }

  const skillDir = dirname(dirname(fileURLToPath(import.meta.url)));
  const workspaceRoot = resolve(process.cwd(), "pptx-workspace");
  const taskDir = resolve(workspaceRoot, `${taskName}_${timestampForDirectory()}`);
  const assetsDir = resolve(taskDir, "assets");
  const logsDir = resolve(taskDir, "logs");
  const sourceCss = resolve(skillDir, "assets", "design.css");
  const targetCss = resolve(assetsDir, "design.css");
  const sourceLogo = resolve(skillDir, "assets", "logo.png");
  const targetLogo = resolve(assetsDir, "logo.png");

  await mkdir(assetsDir, { recursive: true });
  await mkdir(logsDir, { recursive: true });
  await copyFile(sourceCss, targetCss);
  await copyFile(sourceLogo, targetLogo);

  console.log(`Workspace ready: ${taskDir}`);
}

function timestampForDirectory(date = new Date()) {
  const milliseconds = String(date.getUTCMilliseconds()).padStart(3, "0");
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, `${milliseconds}Z`);
}

function parseArgs(args) {
  const result = { taskName: null };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--task_name") {
      result.taskName = args[index + 1] ?? null;
      index += 1;
    }
  }

  return result;
}

function printUsage() {
  console.error("Usage: node <skill_dir>/scripts/init-workspace.mjs --task_name <letters-and-numbers>");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
