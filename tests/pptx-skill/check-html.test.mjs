import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const testDir = dirname(fileURLToPath(import.meta.url));
const workspaceDir = dirname(dirname(testDir));
const skillDir = join(workspaceDir, "pptx-skill");
const scriptPath = join(skillDir, "scripts", "check-html.mjs");
const fixtureDir = join(testDir, "fixtures", "check-errors");

function runChecker(relativePath) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [scriptPath, relativePath],
      { cwd: skillDir },
      (error, stdout, stderr) => {
        resolve({
          code: error?.code ?? 0,
          output: `${stdout}${stderr}`,
        });
      },
    );
  });
}

test("reports disallowed elements with slide number", async () => {
  const result = await runChecker(join(fixtureDir, "invalid-element.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /Slide 1/);
  assert.match(result.output, /disallowed elements/i);
  assert.match(result.output, /article/);
});

test("reports content overflow direction and pixels", async () => {
  const result = await runChecker(join(fixtureDir, "overflow.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /Slide 1/);
  assert.match(result.output, /horizontal overflow: \d+px/i);
});

test("summarizes whitelist guidance when many disallowed elements appear", async () => {
  const result = await runChecker(join(fixtureDir, "many-invalid-elements.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /Slide 1/);
  assert.match(result.output, /Allowed elements are:/);
  assert.match(result.output, /references\/html-generation-rules\.md/);
});

test("reports element children inside table cells", async () => {
  const result = await runChecker(join(fixtureDir, "table-child.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /Slide 1/);
  assert.match(result.output, /table cells only allow text and br/i);
});

test("deck template passes all checks", async () => {
  const result = await runChecker("assets/deck-template.html");

  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /HTML check passed/);
});
