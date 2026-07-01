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
  "script",
  "g",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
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
  errors.push(...(await checkSlideOverflow(htmlPath)));
  errors.push(...(await checkCharts(htmlPath)));

  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }

  console.log("HTML check passed");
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
      return `disallowed elements | ${location} | Allowed elements are: ${ALLOWED_ELEMENTS_TEXT}. See references/html-generation-rules.md for HTML output rules.`;
    }

    return `disallowed elements | ${location} | ${names.join(", ")}`;
  });
}

async function launchChromium() {
  let chromium;

  try {
    ({ chromium } = await import("playwright"));
  } catch {
    console.error("Missing Playwright dependency. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }

  try {
    return await chromium.launch();
  } catch {
    console.error("Missing Playwright Chromium browser. Run:\n  npm install\n  npx playwright install chromium");
    process.exit(2);
  }
}

async function checkSlideOverflow(htmlPath) {
  const browser = await launchChromium();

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
            return (
              elementStyle.display !== "none" &&
              elementStyle.visibility !== "hidden" &&
              !element.closest(".slide-header, .slide-footer")
            );
          })
          .map((element) => ({ element, box: element.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 || box.height > 0);

        const slideOverflowErrors = descendants.flatMap(({ element, box }) => {
          const horizontalOverflow = Math.ceil(Math.max(0, contentLeft - box.left, box.right - contentRight));
          const verticalOverflow = Math.ceil(Math.max(0, contentTop - box.top, box.bottom - contentBottom));

          if (horizontalOverflow === 0 && verticalOverflow === 0) {
            return [];
          }

          return [
            `content overflow | Slide ${index + 1} | slide overflow; selector="${elementSelector(element, slide)}"; ${overflowDetails(horizontalOverflow, verticalOverflow)}`,
          ];
        });

        const paragraphParentOverflowErrors = descendants.flatMap(({ element, box }) => {
          const parent = element.parentElement;

          if (element.tagName.toLowerCase() !== "p" || !parent || parent.classList.contains("slide")) {
            return [];
          }

          const parentBox = parent.getBoundingClientRect();

          if (parentBox.width === 0 && parentBox.height === 0) {
            return [];
          }

          const horizontalOverflow = Math.ceil(Math.max(0, parentBox.left - box.left, box.right - parentBox.right));
          const verticalOverflow = Math.ceil(Math.max(0, parentBox.top - box.top, box.bottom - parentBox.bottom));

          if (horizontalOverflow === 0 && verticalOverflow === 0) {
            return [];
          }

          return [
            `content overflow | Slide ${index + 1} | p overflow container; selector="${elementSelector(element, slide)}"; ${overflowDetails(horizontalOverflow, verticalOverflow)}`,
          ];
        });

        return [...slideOverflowErrors, ...paragraphParentOverflowErrors];
      });

      function elementSelector(element, root) {
        const segments = [];
        let current = element;

        while (current && current !== root) {
          segments.unshift(selectorSegment(current));
          current = current.parentElement;
        }

        return segments.join(" > ");
      }

      function selectorSegment(element) {
        if (element.id) {
          return `#${cssEscape(element.id)}`;
        }

        const tag = element.tagName.toLowerCase();
        const classes = [...element.classList].map((className) => `.${cssEscape(className)}`).join("");
        const sameTagSiblings = [...element.parentElement.children].filter((sibling) => sibling.tagName === element.tagName);
        const index = sameTagSiblings.indexOf(element) + 1;

        return `${tag}${classes}:nth-of-type(${index})`;
      }

      function cssEscape(value) {
        return CSS.escape(value);
      }

      function overflowDetails(horizontalOverflow, verticalOverflow) {
        const parts = [];

        if (horizontalOverflow > 0) {
          parts.push(`horizontal=${horizontalOverflow}px`);
        }

        if (verticalOverflow > 0) {
          parts.push(`vertical=${verticalOverflow}px`);
        }

        return parts.join("; ");
      }
    });
  } finally {
    await browser.close();
  }
}

async function checkCharts(htmlPath) {
  const browser = await launchChromium();

  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(pathToFileURL(htmlPath).href);

    return await page.evaluate(() => {
      const VALID_TYPES = new Set(["bar", "line", "pie", "doughnut"]);
      const errors = [];
      const slides = [...document.querySelectorAll(".slide")];

      for (const [i, slide] of slides.entries()) {
        const slideNum = i + 1;

        for (const script of slide.querySelectorAll("script")) {
          if (script.getAttribute("type") !== "application/json") {
            errors.push(`invalid chart | Slide ${slideNum} | script must have type="application/json"`);
          }
          if (!script.closest("[data-pptx-chart]")) {
            errors.push(`invalid chart | Slide ${slideNum} | script must be inside a [data-pptx-chart] element`);
          }
        }

        for (const chart of slide.querySelectorAll("[data-pptx-chart]")) {
          const script = chart.querySelector('script[type="application/json"]');
          if (!script) {
            errors.push(`invalid chart | Slide ${slideNum} | chart placeholder missing <script type="application/json">`);
            continue;
          }

          let config;
          try {
            config = JSON.parse(script.textContent);
          } catch {
            errors.push(`invalid chart | Slide ${slideNum} | chart JSON is not valid`);
            continue;
          }

          if (!config.type || !VALID_TYPES.has(config.type)) {
            errors.push(`invalid chart | Slide ${slideNum} | type must be one of bar/line/pie/doughnut`);
            continue;
          }

          if (!Array.isArray(config.data) || config.data.length === 0) {
            errors.push(`invalid chart | Slide ${slideNum} | data must be a non-empty array`);
            continue;
          }

          for (const [si, series] of config.data.entries()) {
            if (!series.name || !Array.isArray(series.labels) || !Array.isArray(series.values)) {
              errors.push(`invalid chart | Slide ${slideNum} | series ${si + 1} must have name, labels, values`);
            }
          }
        }
      }

      return errors;
    });
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
