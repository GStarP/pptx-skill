import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const testDir = dirname(fileURLToPath(import.meta.url));
const workspaceDir = dirname(dirname(testDir));
const skillDir = join(workspaceDir, "pptx-skill");
const scriptPath = join(skillDir, "scripts", "screenshot-slides.mjs");
const fixtureDir = join(testDir, "fixtures", "generate-pptx");

function runScreenshots(args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [scriptPath, ...args], { cwd: skillDir }, (error, stdout, stderr) => {
      resolve({
        code: error?.code ?? 0,
        output: `${stdout}${stderr}`,
      });
    });
  });
}

test("screenshots each slide into the output directory", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "screenshot-slides-"));
  const outputDir = join(tempDir, "logs", "screenshots");
  const htmlPath = join(tempDir, "deck.html");

  try {
    await writeFile(
      htmlPath,
      `<!doctype html>
<html><head><meta charset="utf-8"><style>
body { margin: 0; }
.slide { width: 320px; height: 180px; }
.a { background: #ff0000; }
.b { background: #0000ff; }
</style></head><body>
<section class="slide a"></section>
<section class="slide b"></section>
</body></html>`,
    );

    const result = await runScreenshots([htmlPath, "--output", outputDir]);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Screenshots written:/);
    assert.deepEqual((await readdir(outputDir)).sort(), ["slide1.png", "slide2.png"]);

    for (const name of ["slide1.png", "slide2.png"]) {
      const image = await readFile(join(outputDir, name));
      assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.equal((await stat(join(outputDir, name))).size > 0, true);
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("overwrites existing slide screenshots", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "screenshot-slides-"));
  const outputDir = join(tempDir, "screenshots");
  const outputPath = join(outputDir, "slide1.png");

  try {
    await mkdir(outputDir, { recursive: true });
    await writeFile(outputPath, "old screenshot");

    const before = await readFile(outputPath, "utf8");
    assert.equal(before, "old screenshot");

    const result = await runScreenshots([join(fixtureDir, "direct-html.html"), "--output", outputDir]);

    assert.equal(result.code, 0, result.output);
    const image = await readFile(outputPath);
    assert.equal(image.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("fails when no slides are found", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "screenshot-slides-"));

  try {
    const result = await runScreenshots([join(fixtureDir, "no-slide.html"), "--output", join(tempDir, "screenshots")]);

    assert.equal(result.code, 1);
    assert.match(result.output, /No \.slide elements found/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
