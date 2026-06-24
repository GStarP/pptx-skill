import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ALLOWED_ELEMENTS = new Set([
  "html",
  "head",
  "meta",
  "title",
  "link",
  "style",
  "body",
  "section",
  "div",
  "p",
  "span",
  "br",
  "svg",
  "g",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "img",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
]);

const ALLOWED_ELEMENTS_TEXT = [...ALLOWED_ELEMENTS].join(", ");

async function main() {
  const target = process.argv[2];

  if (!target) {
    console.error("Usage: node scripts/check-html.mjs <html-file>");
    process.exit(2);
  }

  const htmlPath = resolve(process.cwd(), target);
  const html = await readFile(htmlPath, "utf8");
  const errors = [];

  errors.push(...checkElementWhitelist(html));
  errors.push(...checkTableCellChildren(html));
  errors.push(...(await checkSlideOverflow(htmlPath)));

  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }

  console.log("HTML check passed");
}

function checkTableCellChildren(html) {
  const errors = [];
  const tagPattern = /<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*)>/g;
  const stack = [];
  let match;
  let slideIndex = 0;
  let currentSlide = null;

  while ((match = tagPattern.exec(html)) !== null) {
    const isClosing = Boolean(match[1]);
    const tagName = match[2].toLowerCase();
    const attributes = match[3] ?? "";

    if (!isClosing) {
      if (tagName === "section" && /\bclass\s*=\s*(["'])[^"']*\bslide\b[^"']*\1/i.test(attributes)) {
        slideIndex += 1;
        currentSlide = slideIndex;
      }

      const cellTag = [...stack].reverse().find((tag) => tag === "td" || tag === "th");

      if (cellTag && !["td", "th", "br"].includes(tagName)) {
        const location = currentSlide === null ? "Document" : `Slide ${currentSlide}`;
        errors.push(`${location}: table cells only allow text and br, found ${tagName}`);
      }

      stack.push(tagName);
      continue;
    }

    const index = stack.lastIndexOf(tagName);

    if (index >= 0) {
      stack.splice(index);
    }

    if (tagName === "section") {
      currentSlide = null;
    }
  }

  return [...new Set(errors)];
}

function checkElementWhitelist(html) {
  const disallowedBySlide = new Map();
  const tagPattern = /<\s*(\/)?\s*([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*)>/g;
  let match;
  let slideIndex = 0;
  let currentSlide = null;

  while ((match = tagPattern.exec(html)) !== null) {
    const isClosing = Boolean(match[1]);
    const tagName = match[2].toLowerCase();
    const attributes = match[3] ?? "";

    if (!ALLOWED_ELEMENTS.has(tagName)) {
      const key = currentSlide ?? "Document";
      const disallowed = disallowedBySlide.get(key) ?? new Set();
      disallowed.add(tagName);
      disallowedBySlide.set(key, disallowed);
    }

    if (tagName === "section" && !isClosing && /\bclass\s*=\s*(["'])[^"']*\bslide\b[^"']*\1/i.test(attributes)) {
      slideIndex += 1;
      currentSlide = slideIndex;
    }

    if (tagName === "section" && isClosing && currentSlide !== null) {
      currentSlide = null;
    }
  }

  return [...disallowedBySlide.entries()].map(([slide, disallowed]) => {
    const names = [...disallowed].sort();
    const location = slide === "Document" ? "Document" : `Slide ${slide}`;

    if (names.length > 5) {
      return `${location}: disallowed elements found. Allowed elements are: ${ALLOWED_ELEMENTS_TEXT}. See references/html-generation-rules.md for HTML output rules.`;
    }

    return `${location}: disallowed elements: ${names.join(", ")}`;
  });
}

async function checkSlideOverflow(htmlPath) {
  let chromium;

  try {
    ({ chromium } = await import("playwright"));
  } catch {
    console.error("Missing Playwright dependency. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }

  let browser;

  try {
    browser = await chromium.launch();
  } catch {
    console.error("Missing Playwright Chromium browser. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }

  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(pathToFileURL(htmlPath).href);

    return await page.evaluate(() => {
      const slides = [...document.querySelectorAll(".slide")];

      return slides.flatMap((slide, index) => {
        const style = getComputedStyle(slide);
        const rect = slide.getBoundingClientRect();
        const contentLeft = rect.left + parseFloat(style.paddingLeft);
        const contentRight = rect.right - parseFloat(style.paddingRight);
        const contentTop = rect.top + parseFloat(style.paddingTop);
        const contentBottom = rect.bottom - parseFloat(style.paddingBottom);
        const descendants = [...slide.querySelectorAll("*")]
          .filter((element) => {
            const elementStyle = getComputedStyle(element);
            return elementStyle.display !== "none" && elementStyle.visibility !== "hidden";
          })
          .map((element) => element.getBoundingClientRect())
          .filter((box) => box.width > 0 || box.height > 0);

        if (descendants.length === 0) {
          return [];
        }

        const minLeft = Math.min(...descendants.map((box) => box.left));
        const maxRight = Math.max(...descendants.map((box) => box.right));
        const minTop = Math.min(...descendants.map((box) => box.top));
        const maxBottom = Math.max(...descendants.map((box) => box.bottom));
        const horizontalOverflow = Math.ceil(Math.max(0, contentLeft - minLeft, maxRight - contentRight));
        const verticalOverflow = Math.ceil(Math.max(0, contentTop - minTop, maxBottom - contentBottom));
        const parts = [];

        if (horizontalOverflow > 0) {
          parts.push(`horizontal overflow: ${horizontalOverflow}px`);
        }

        if (verticalOverflow > 0) {
          parts.push(`vertical overflow: ${verticalOverflow}px`);
        }

        if (parts.length === 0) {
          return [];
        }

        return [`Slide ${index + 1}: content overflow (${parts.join(", ")})`];
      });
    });
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
