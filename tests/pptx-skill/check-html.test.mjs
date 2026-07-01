import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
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

test("deck template passes all checks", async () => {
  const result = await runChecker("assets/deck-template.html");

  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /HTML check passed/);
});

test("deck template uses absolute page chrome outside body layout", async () => {
  const html = await readFile(join(skillDir, "assets", "deck-template.html"), "utf8");

  assert.match(html, /\.slide\s*\{[\s\S]*position:\s*relative;/);
  assert.match(html, /\.slide-header\s*\{[\s\S]*position:\s*absolute;/);
  assert.match(html, /\.slide-footer\s*\{[\s\S]*position:\s*absolute;/);
  assert.match(html, /\.slide-title-area\s*\{/);
  assert.doesNotMatch(html, /<div class="slide-header">\s*<p class="slide-title">/);

  const slideMatches = [...html.matchAll(/<section class="slide[^"]*">([\s\S]*?)<\/section>/g)];
  const slides = slideMatches.map((match) => match[0]);

  assert.equal(slides.length, 8);
  assert.equal((html.match(/<img class="slide-logo" src="\.\/logo\.png" alt="" \/>/g) ?? []).length, 5);

  assert.equal(slides[0].includes("slide-logo"), false, "cover slide should not have a logo header");
  assert.equal(slides[1].includes("slide-logo"), true, "agenda slide should have a logo header");
  assert.equal(slides[2].includes("slide-logo"), false, "section slide should not have a logo header");
  assert.equal(slides[7].includes("slide-logo"), false, "closing slide should not have a logo header");
});

test("reports disallowed elements with slide number", async () => {
  const result = await runChecker(join(fixtureDir, "invalid-element.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /^disallowed elements \| Slide 1 \| article$/m);
});

test("reports content overflow direction and pixels", async () => {
  const result = await runChecker(join(fixtureDir, "overflow.html"));

  assert.equal(result.code, 1);
  assert.match(
    result.output,
    /^content overflow \| Slide 1 \| slide overflow; selector="div\.wide-box:nth-of-type\(1\)"; horizontal=\d+px; vertical=\d+px$/m,
  );
});

test("reports paragraph overflow beyond its parent container", async () => {
  const result = await runChecker(join(fixtureDir, "paragraph-parent-overflow.html"));

  assert.equal(result.code, 1);
  assert.match(
    result.output,
    /^content overflow \| Slide 1 \| p overflow container; selector="div\.text-card:nth-of-type\(1\) > p:nth-of-type\(1\)"; vertical=\d+px$/m,
  );
  assert.doesNotMatch(result.output, /horizontal=0px/);
});

test("summarizes whitelist guidance when many disallowed elements appear", async () => {
  const result = await runChecker(join(fixtureDir, "many-invalid-elements.html"));

  assert.equal(result.code, 1);
  assert.match(result.output, /^disallowed elements \| Slide 1 \| Allowed elements are:/m);
  assert.doesNotMatch(result.output, /disallowed elements found/i);
  assert.match(result.output, /references\/html-generation-rules\.md/);
});

test("valid chart placeholder passes checks", async () => {
  const result = await runChecker(join(fixtureDir, "chart-valid.html"));
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /HTML check passed/);
});

test("reports chart placeholder missing script", async () => {
  const result = await runChecker(join(fixtureDir, "chart-missing-script.html"));
  assert.equal(result.code, 1);
  assert.match(result.output, /^invalid chart \| Slide 1 \| chart placeholder missing .*script/m);
});

test("reports chart with invalid JSON", async () => {
  const result = await runChecker(join(fixtureDir, "chart-invalid-json.html"));
  assert.equal(result.code, 1);
  assert.match(result.output, /^invalid chart \| Slide 1 \| chart JSON is not valid/m);
});

test("reports chart with unsupported type", async () => {
  const result = await runChecker(join(fixtureDir, "chart-bad-type.html"));
  assert.equal(result.code, 1);
  assert.match(result.output, /^invalid chart \| Slide 1 \| type must be one of bar\/line\/pie\/doughnut/m);
});

test("reports script outside chart placeholder", async () => {
  const result = await runChecker(join(fixtureDir, "chart-script-outside.html"));
  assert.equal(result.code, 1);
  assert.match(result.output, /invalid chart \| Slide 1 \| script must be inside a \[data-pptx-chart\]/);
});
