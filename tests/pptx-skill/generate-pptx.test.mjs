import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const testDir = dirname(fileURLToPath(import.meta.url));
const workspaceDir = dirname(dirname(testDir));
const skillDir = join(workspaceDir, "pptx-skill");
const fixtureDir = join(testDir, "fixtures", "generate-pptx");
const requireFromSkill = createRequire(join(skillDir, "package.json"));

function runGenerate(args) {
  return new Promise((resolve) => {
    execFile(
      "npm",
      ["run", "generate:pptx", "--", ...args],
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

async function readZipEntries(filePath) {
  const JSZip = requireFromSkill("jszip");
  return JSZip.loadAsync(await readFile(filePath));
}

async function readZipText(zip, path) {
  const file = zip.file(path);
  assert.ok(file, `Missing ${path}`);
  return file.async("text");
}

test("转换示例模板", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "generate-pptx-"));
  const outputPath = join(tempDir, "deck.pptx");

  try {
    const result = await runGenerate(["assets/deck-template.html", "--output", outputPath]);

    assert.equal(result.code, 0, result.output);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("直接把 HTML 转成 PPTX", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "generate-pptx-"));
  const outputPath = join(tempDir, "deck.pptx");

  try {
    const result = await runGenerate([join(fixtureDir, "direct-html.html"), "--output", outputPath]);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Log file:/);
    assert.match(result.output, /PPTX written:/);
    assert.doesNotMatch(result.output, /Slide 1: /);
    assert.doesNotMatch(result.output, /Extracted layout:/);

    const outputStats = await stat(outputPath);
    assert.equal(outputStats.size > 0, true);

    const logDir = join(tempDir, "logs");
    const logFiles = (await readdir(logDir)).filter((name) => /^generate-pptx_\d{8}T\d{6}Z\.log$/.test(name));
    assert.equal(logFiles.length, 1);

    const logText = await readFile(join(logDir, logFiles[0]), "utf8");
    assert.match(logText, /Input HTML:/);
    assert.match(logText, /Extracted layout: 1 slide/);
    assert.match(logText, /Slide 1: /);
    assert.match(logText, /PPTX written:/);

    const zip = await readZipEntries(outputPath);
    const slideXml = await readZipText(zip, "ppt/slides/slide1.xml");
    const mediaFiles = Object.keys(zip.files).filter((path) => path.startsWith("ppt/media/"));

    assert.match(slideXml, /HTML 直转/);
    assert.match(slideXml, /128\.6/);
    assert.match(slideXml, /指标/);
    assert.match(slideXml, /现金流/);
    assert.match(slideXml, /EAF1F8/);
    assert.match(slideXml, /1B3A5C/);
    assert.match(slideXml, /D4D8DC/);
    assert.match(slideXml, /spc="75"/);
    assert.match(slideXml, /<a:tbl>/);
    assert.match(slideXml, /prst="rect"/);
    assert.match(slideXml, /straightConnector1|prst="line"/);
    assert.equal(mediaFiles.length > 0, true);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("没有 slide 时失败", async () => {
  const result = await runGenerate([join(fixtureDir, "no-slide.html")]);

  assert.equal(result.code, 1);
  assert.match(result.output, /No \.slide elements found/);
});

test("富文本转换时折叠 HTML 缩进空白但保留 run 间空格", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "generate-pptx-"));
  const outputPath = join(tempDir, "deck.pptx");

  try {
    const result = await runGenerate([join(fixtureDir, "rich-text-whitespace.html"), "--output", outputPath]);

    assert.equal(result.code, 0, result.output);

    const zip = await readZipEntries(outputPath);
    const slideXml = await readZipText(zip, "ppt/slides/slide1.xml");

    assert.match(slideXml, /<a:t>• <\/a:t>/);
    assert.match(slideXml, /<a:t>圆点后应有空格<\/a:t>/);
    assert.match(slideXml, /<a:t>4,000\+<\/a:t>/);
    assert.doesNotMatch(slideXml, /<a:t>\s+4,000\+/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("把图表占位转成 PPTX 原生图表", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "generate-pptx-"));
  const outputPath = join(tempDir, "deck.pptx");

  try {
    const result = await runGenerate([join(fixtureDir, "chart.html"), "--output", outputPath]);

    assert.equal(result.code, 0, result.output);

    const zip = await readZipEntries(outputPath);
    const chartFiles = Object.keys(zip.files).filter((p) => /^ppt\/charts\/chart\d+\.xml$/.test(p));
    assert.equal(chartFiles.length, 1, "应生成一个图表部件");

    const chartXml = await readZipText(zip, chartFiles[0]);
    assert.match(chartXml, /核心业务/);
    assert.match(chartXml, /72\.4/);
    assert.match(chartXml, /1B3A5C/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
