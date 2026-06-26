import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const { inputPath, outputDir } = parseArgs(process.argv.slice(2));

  if (!inputPath || !outputDir) {
    console.error("Usage: node scripts/screenshot-slides.mjs <html-file> --output <output-dir>");
    process.exit(2);
  }

  const htmlPath = resolve(process.cwd(), inputPath);
  const destination = resolve(process.cwd(), outputDir);
  const chromium = await loadChromium();
  const browser = await launchBrowser(chromium);

  try {
    await mkdir(destination, { recursive: true });

    const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
    await page.goto(pathToFileURL(htmlPath).href);

    const slides = await page.locator(".slide").all();

    if (slides.length === 0) {
      console.error("No .slide elements found");
      process.exitCode = 1;
      return;
    }

    for (const [index, slide] of slides.entries()) {
      await slide.screenshot({ path: join(destination, `slide${index + 1}.png`) });
    }

    console.log(`Screenshots written: ${destination}`);
  } finally {
    await browser.close();
  }
}

function parseArgs(args) {
  const result = { inputPath: null, outputDir: null };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--output") {
      result.outputDir = args[index + 1] ?? null;
      index += 1;
      continue;
    }

    if (!result.inputPath) {
      result.inputPath = arg;
    }
  }

  return result;
}

async function loadChromium() {
  try {
    const { chromium } = await import("playwright");
    return chromium;
  } catch {
    console.error("Missing Playwright dependency. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }
}

async function launchBrowser(chromium) {
  try {
    return await chromium.launch();
  } catch {
    console.error("Missing Playwright Chromium browser. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
