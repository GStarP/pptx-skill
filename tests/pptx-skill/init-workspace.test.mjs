import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const testDir = dirname(fileURLToPath(import.meta.url));
const workspaceDir = dirname(dirname(testDir));
const skillDir = join(workspaceDir, "pptx-skill");

function runInitWorkspace(args, cwd) {
  return new Promise((resolve) => {
    execFile(
      "node",
      [join(skillDir, "scripts", "init-workspace.mjs"), ...args],
      { cwd },
      (error, stdout, stderr) => {
        resolve({
          code: error?.code ?? 0,
          output: `${stdout}${stderr}`,
        });
      },
    );
  });
}

test("缺少 task_name 时失败", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "init-workspace-"));

  try {
    const result = await runInitWorkspace([], tempDir);

    assert.equal(result.code, 2);
    assert.match(result.output, /Usage: node <skill_dir>\/scripts\/init-workspace\.mjs --task_name <letters-and-numbers>/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("task_name 只能包含字母和数字", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "init-workspace-"));

  try {
    const result = await runInitWorkspace(["--task_name", "Report-2025"], tempDir);

    assert.equal(result.code, 2);
    assert.match(result.output, /Invalid --task_name/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("创建任务工作目录并复制 design.css", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "init-workspace-"));

  try {
    const result = await runInitWorkspace(["--task_name", "Report2025"], tempDir);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Workspace ready:/);
    assert.match(result.output, /pptx-workspace\/Report2025_\d{8}T\d{9}Z/);

    const [taskName] = await readdir(join(tempDir, "pptx-workspace"));
    const taskDir = join(tempDir, "pptx-workspace", taskName);
    const copiedCss = join(taskDir, "assets", "design.css");
    const copiedLogo = join(taskDir, "assets", "logo.png");

    const taskStats = await stat(taskDir);
    const assetsStats = await stat(join(taskDir, "assets"));
    const logsStats = await stat(join(taskDir, "logs"));
    const sourceCss = await readFile(join(skillDir, "assets", "design.css"), "utf8");
    const targetCss = await readFile(copiedCss, "utf8");
    const sourceLogo = await readFile(join(skillDir, "assets", "logo.png"));
    const targetLogo = await readFile(copiedLogo);

    assert.equal(taskStats.isDirectory(), true);
    assert.equal(assetsStats.isDirectory(), true);
    assert.equal(logsStats.isDirectory(), true);
    assert.equal(targetCss, sourceCss);
    assert.deepEqual(targetLogo, sourceLogo);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
