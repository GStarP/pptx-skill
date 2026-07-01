import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pptxgen from "pptxgenjs";

const PX_PER_IN = 96;
const PT_PER_PX = 0.75;

async function main() {
  const { inputPath, outputPath } = parseArgs(process.argv.slice(2));

  if (!inputPath) {
    console.error("Usage: node scripts/generate-pptx.mjs <deck.html> [--output deck.pptx]");
    process.exit(2);
  }

  const htmlPath = resolve(process.cwd(), inputPath);
  const destination = resolve(process.cwd(), outputPath ?? "deck.pptx");
  const logger = await createLogger(inferLogDir(htmlPath, destination, outputPath));

  console.log(`Log file: ${logger.path}`);

  try {
    logger.write(`Input HTML: ${htmlPath}`);
    logger.write("Extracting layout from HTML...");

    const layout = await extractLayoutFromHtml(htmlPath);

    logLayoutSummary(layout, logger);
    logger.write("Writing PPTX...");
    await writePptx(layout, destination);
    logger.write(`PPTX written: ${destination}`);
    console.log(`PPTX written: ${destination}`);
  } catch (error) {
    logger.write(error instanceof Error ? (error.stack ?? error.message) : String(error));
    console.error(`Failed to generate PPTX. See log: ${logger.path}`);
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await logger.close();
  }
}

async function writePptx(layout, destination) {
  const pptx = new pptxgen();
  pptx.defineLayout({
    name: "HTML_LAYOUT",
    width: layout.slideSize.width / PX_PER_IN,
    height: layout.slideSize.height / PX_PER_IN,
  });
  pptx.layout = "HTML_LAYOUT";
  pptx.author = "pptx-skill";
  pptx.subject = layout.source ?? "";
  pptx.title = "Generated deck";
  pptx.company = "pptx-skill";
  pptx.lang = "zh-CN";
  pptx.theme = {
    headFontFace: "Microsoft YaHei",
    bodyFontFace: "Microsoft YaHei",
    lang: "zh-CN",
  };

  for (const slideLayout of layout.slides) {
    const slide = pptx.addSlide();

    if (slideLayout.background) {
      slide.background = { color: toPptxColor(slideLayout.background) };
    }

    for (const [elementIndex, element] of slideLayout.elements.entries()) {
      try {
        if (element.type === "container") {
          addContainer(pptx, slide, element);
          continue;
        }

        if (element.type === "text") {
          slide.addText(textValueFor(element), {
            ...boxOptions(element),
            ...textOptions(element.style ?? {}),
            fit: "shrink",
          });
          continue;
        }

        if (element.type === "image") {
          const imageOptions = element.src?.startsWith("data:")
            ? { data: element.src }
            : { path: element.src };

          slide.addImage({
            ...imageOptions,
            ...boxOptions(element),
          });
          continue;
        }

        if (element.type === "table") {
          slide.addTable(tableRowsFor(element), {
            ...boxOptions(element),
            colW: element.colWidths?.map((width) => width / PX_PER_IN),
            rowH: element.rowHeights?.map((height) => height / PX_PER_IN),
            margin: 0,
            border: { color: "D4D8DC", width: 0.5 },
          });
          continue;
        }

        if (element.type === "chart") {
          addChart(pptx, slide, element);
          continue;
        }

        if (element.type === "shape") {
          addShape(pptx, slide, element);
          continue;
        }

        throw new Error(`Unsupported element type: ${element.type}`);
      } catch (error) {
        throw new Error(
          `Slide ${slideLayout.index}, element ${elementIndex + 1} (${element.type}, ${boxDescription(element)}): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  await pptx.writeFile({ fileName: destination });
}

async function extractLayoutFromHtml(htmlPath) {
  const chromium = await loadChromium();
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
    await page.goto(pathToFileURL(htmlPath).href);

    const extraction = await page.evaluate(() => {
      function round(value) {
        return Math.round(value * 1000) / 1000;
      }

      function boxFor(element, slide) {
        const rect = element.getBoundingClientRect();
        const slideRect = slide.getBoundingClientRect();

        return {
          x: round(rect.left - slideRect.left),
          y: round(rect.top - slideRect.top),
          w: round(rect.width),
          h: round(rect.height),
        };
      }

      function colorToHex(color) {
        if (!color || color === "none" || color === "transparent") return null;

        const match = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/i);

        if (!match) return color;
        if (match[4] !== undefined && Number(match[4]) === 0) return null;

        return `#${[match[1], match[2], match[3]]
          .map((part) => Number(part).toString(16).padStart(2, "0"))
          .join("")}`;
      }

      function lineHeightFor(style) {
        const lineHeight = parseFloat(style.lineHeight);
        return Number.isNaN(lineHeight) ? undefined : lineHeight;
      }

      function normalizeAlign(align) {
        if (align === "start") return "left";
        if (align === "end") return "right";
        if (["left", "center", "right", "justify"].includes(align)) return align;
        return "left";
      }

      function normalizeFontWeight(weight) {
        if (weight === "normal") return 400;
        if (weight === "bold") return 700;

        const numeric = Number.parseInt(weight, 10);
        return Number.isNaN(numeric) ? 400 : numeric;
      }

      function paddingFor(style) {
        const padding = {
          top: parseFloat(style.paddingTop) || 0,
          right: parseFloat(style.paddingRight) || 0,
          bottom: parseFloat(style.paddingBottom) || 0,
          left: parseFloat(style.paddingLeft) || 0,
        };

        if (padding.top === 0 && padding.right === 0 && padding.bottom === 0 && padding.left === 0) {
          return null;
        }

        return padding;
      }

      function borderSideFor(style, side) {
        const width = parseFloat(style[`border${side}Width`]) || 0;
        const lineStyle = style[`border${side}Style`];
        const color = colorToHex(style[`border${side}Color`]);

        if (width === 0 || lineStyle === "none" || !color) return null;
        return { color, width };
      }

      function borderFor(style) {
        const sides = {
          top: borderSideFor(style, "Top"),
          right: borderSideFor(style, "Right"),
          bottom: borderSideFor(style, "Bottom"),
          left: borderSideFor(style, "Left"),
        };

        if (!Object.values(sides).some(Boolean)) return null;
        return sides;
      }

      function textStyleFor(element, colorProperty = "color", includeBoxStyles = false) {
        const style = getComputedStyle(element);
        const result = {
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize) || 16,
          lineHeight: lineHeightFor(style),
          fontWeight: normalizeFontWeight(style.fontWeight),
          color: colorToHex(style[colorProperty]) ?? "#000000",
          align: normalizeAlign(style.textAlign),
          letterSpacing: parseFloat(style.letterSpacing) || 0,
          underline: style.textDecorationLine.includes("underline"),
        };

        if (includeBoxStyles) {
          const fill = colorToHex(style.backgroundColor);
          const padding = paddingFor(style);
          const border = borderFor(style);

          if (fill) result.fill = fill;
          if (padding) result.padding = padding;
          if (border) result.border = border;
        }

        return result;
      }

      function containerStyleFor(element) {
        const style = getComputedStyle(element);
        const fill = colorToHex(style.backgroundColor);
        const border = borderFor(style);

        if (!fill && !border) return null;

        return {
          ...(fill ? { fill } : {}),
          ...(border ? { border } : {}),
        };
      }

      function runsFor(element) {
        const runs = [];

        for (const node of element.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            appendTextRun(runs, node.textContent ?? "", { type: "text" });
            continue;
          }

          if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toLowerCase() === "span") {
            appendTextRun(runs, node.textContent ?? "", {
              type: "span",
              style: textStyleFor(node),
            });
            continue;
          }

          if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toLowerCase() === "br") {
            runs.push({ type: "break" });
          }
        }

        return runs;
      }

      function appendTextRun(runs, rawText, run) {
        const text = rawText.replace(/\s+/g, " ").trim();

        if (!text) {
          return;
        }

        if (/^\s/.test(rawText) && runs.length > 0 && runs[runs.length - 1].text !== undefined) {
          runs[runs.length - 1].text += " ";
        }

        runs.push({ ...run, text });
      }

      function visible(element) {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && (rect.width > 0 || rect.height > 0);
      }

      function shapeStyleFor(element) {
        const style = getComputedStyle(element);
        const tag = element.tagName.toLowerCase();
        const stroke = colorToHex(style.stroke);

        return {
          fill: tag === "line" ? null : colorToHex(style.fill),
          stroke,
          strokeWidth: stroke ? parseFloat(style.strokeWidth) || 0 : 0,
        };
      }

      function svgPointToSlide(element, slide, x, y) {
        const svg = element.ownerSVGElement;
        const point = svg.createSVGPoint();
        point.x = x;
        point.y = y;

        const transformed = point.matrixTransform(element.getScreenCTM());
        const slideRect = slide.getBoundingClientRect();

        return {
          x: round(transformed.x - slideRect.left),
          y: round(transformed.y - slideRect.top),
        };
      }

      function pointsFor(element, slide) {
        const tag = element.tagName.toLowerCase();

        if (tag === "line") {
          return [
            svgPointToSlide(element, slide, parseFloat(element.getAttribute("x1") ?? "0"), parseFloat(element.getAttribute("y1") ?? "0")),
            svgPointToSlide(element, slide, parseFloat(element.getAttribute("x2") ?? "0"), parseFloat(element.getAttribute("y2") ?? "0")),
          ];
        }

        if (tag === "polyline" || tag === "polygon") {
          return [...element.points].map((point) => svgPointToSlide(element, slide, point.x, point.y));
        }

        return null;
      }

      function svgTextAlignFor(element) {
        const style = getComputedStyle(element);
        const anchor = element.getAttribute("text-anchor") || style.textAnchor || "start";

        if (anchor === "middle") return "center";
        if (anchor === "end") return "right";
        return "left";
      }

      function svgTextBoxFor(element, slide) {
        const box = boxFor(element, slide);
        const style = getComputedStyle(element);
        const text = (element.textContent ?? "").trim();
        const fontSize = parseFloat(style.fontSize) || 16;
        const minWidth = Math.max(box.w, text.length * fontSize * 1.25, fontSize * 3);
        const minHeight = Math.max(box.h, fontSize * 1.5);

        if (minWidth === box.w && minHeight === box.h) return box;

        const anchor = style.textAnchor || element.getAttribute("text-anchor") || "start";
        let x = box.x;

        if (anchor === "middle") {
          x = box.x + box.w / 2 - minWidth / 2;
        } else if (anchor === "end") {
          x = box.x + box.w - minWidth;
        }

        return {
          x: round(x),
          y: round(box.y - Math.max(0, minHeight - box.h) / 2),
          w: round(minWidth),
          h: round(minHeight),
        };
      }

      function tableFor(table, slide) {
        const rows = [...table.rows].map((row) => ({
          height: row.getBoundingClientRect().height,
          cells: [...row.cells].map((cell) => ({
            text: cell.innerText,
            w: cell.getBoundingClientRect().width,
            options: {
              ...textStyleFor(cell, "color", true),
              bold: cell.tagName.toLowerCase() === "th" || normalizeFontWeight(getComputedStyle(cell).fontWeight) >= 600,
            },
          })),
        }));

        return {
          type: "table",
          ...boxFor(table, slide),
          rows: rows.map((row) => row.cells),
          rowHeights: rows.map((row) => round(row.height)),
          colWidths: rows[0]?.cells.map((cell) => round(cell.w)) ?? [],
        };
      }

      function resolveCssVar(color) {
        if (typeof color === "string" && color.startsWith("--")) {
          const value = getComputedStyle(document.documentElement).getPropertyValue(color).trim();
          return value || color;
        }
        return color;
      }

      function chartFor(element, slide) {
        const script = element.querySelector('script[type="application/json"]');
        if (!script) {
          throw new Error('chart placeholder missing <script type="application/json">');
        }

        const config = JSON.parse(script.textContent);

        if (Array.isArray(config.options?.chartColors)) {
          config.options.chartColors = config.options.chartColors.map(resolveCssVar);
        }

        return {
          type: "chart",
          ...boxFor(element, slide),
          chartType: config.type,
          chartData: config.data,
          chartOptions: config.options ?? {},
        };
      }

      function elementFor(element, slide) {
        const tag = element.tagName.toLowerCase();

        if (tag === "div" && element.hasAttribute("data-pptx-chart")) {
          return chartFor(element, slide);
        }

        if (tag === "div") {
          const style = containerStyleFor(element);
          if (!style) return null;
          return { type: "container", ...boxFor(element, slide), style };
        }

        if (tag === "p") {
          return {
            type: "text",
            ...boxFor(element, slide),
            text: element.innerText,
            style: textStyleFor(element, "color", true),
            runs: runsFor(element),
          };
        }

        if (tag === "img") {
          return {
            type: "image",
            ...boxFor(element, slide),
            src: element.getAttribute("src") ?? "",
          };
        }

        if (tag === "table") {
          return tableFor(element, slide);
        }

        if (tag === "text") {
          const style = textStyleFor(element, "fill");
          style.align = svgTextAlignFor(element);

          return {
            type: "text",
            ...svgTextBoxFor(element, slide),
            text: (element.textContent ?? "").trim(),
            style,
            runs: [],
          };
        }

        const points = pointsFor(element, slide);

        return {
          type: "shape",
          shape: tag,
          ...boxFor(element, slide),
          ...(points ? { points } : {}),
          style: shapeStyleFor(element),
        };
      }

      const slides = [...document.querySelectorAll(".slide")].map((slide, index) => {
        const slideRect = slide.getBoundingClientRect();
        const background = colorToHex(getComputedStyle(slide).backgroundColor);
        const selector = "div, p, img, table, svg rect, svg circle, svg ellipse, svg line, svg polyline, svg polygon, svg text";
        const elements = [...slide.querySelectorAll(selector)]
          .filter(visible)
          .filter((element) => {
            const tag = element.tagName.toLowerCase();
            if (tag === "table") return true;
            if (element.closest("table")) return false;
            if (element.hasAttribute("data-pptx-chart")) return true;
            if (element.closest("[data-pptx-chart]")) return false;
            return true;
          })
          .map((element) => elementFor(element, slide))
          .filter(Boolean);

        return {
          index: index + 1,
          width: round(slideRect.width),
          height: round(slideRect.height),
          ...(background ? { background } : {}),
          elements,
        };
      });

      return {
        slideSize: slides[0] ? { width: slides[0].width, height: slides[0].height } : { width: 1536, height: 864 },
        slides: slides.map(({ width, height, ...slide }) => slide),
      };
    });

    if (extraction.slides.length === 0) {
      throw new Error("No .slide elements found");
    }

    return {
      slideSize: extraction.slideSize,
      slides: resolveImageSources(extraction.slides, dirname(htmlPath)),
    };
  } finally {
    await browser.close();
  }
}

function parseArgs(args) {
  const result = { inputPath: null, outputPath: null };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--output") {
      result.outputPath = args[index + 1];
      index += 1;
      continue;
    }

    if (!result.inputPath) {
      result.inputPath = arg;
    }
  }

  return result;
}

function timestampForLogFile(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function inferLogDir(htmlPath, destination, outputPath) {
  return resolve(outputPath ? dirname(destination) : dirname(htmlPath), "logs");
}

async function createLogger(logDir) {
  await mkdir(logDir, { recursive: true });

  const logPath = resolve(logDir, `generate-pptx_${timestampForLogFile()}.log`);
  const stream = createWriteStream(logPath, { flags: "a" });

  return {
    path: logPath,
    write(message) {
      stream.write(`${new Date().toISOString()} ${message}\n`);
    },
    close() {
      return new Promise((resolveClose, rejectClose) => {
        stream.end((error) => {
          if (error) rejectClose(error);
          else resolveClose();
        });
      });
    },
  };
}

function logLayoutSummary(layout, logger) {
  const slideWord = layout.slides.length === 1 ? "slide" : "slides";
  logger.write(
    `Extracted layout: ${layout.slides.length} ${slideWord}, ${layout.slideSize.width}px x ${layout.slideSize.height}px`,
  );

  for (const slide of layout.slides) {
    logger.write(`Slide ${slide.index}: ${formatElementCounts(slide.elements)}`);
  }
}

function formatElementCounts(elements) {
  if (elements.length === 0) return "0 elements";

  const counts = new Map();

  for (const element of elements) {
    counts.set(element.type, (counts.get(element.type) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([type, count]) => `${type}=${count}`)
    .join(", ");
}

function boxOptions(element) {
  return {
    x: element.x / PX_PER_IN,
    y: element.y / PX_PER_IN,
    w: element.w / PX_PER_IN,
    h: element.h / PX_PER_IN,
  };
}

function boxDescription(element) {
  return `x=${element.x}, y=${element.y}, w=${element.w}, h=${element.h}`;
}

function textOptions(style) {
  const options = {
    fontFace: cleanFontFace(style.fontFamily),
    fontSize: (style.fontSize ?? 16) * PT_PER_PX,
    ...(style.lineHeight ? { lineSpacing: style.lineHeight * PT_PER_PX } : {}),
    ...(style.letterSpacing ? { charSpacing: style.letterSpacing * PT_PER_PX } : {}),
    ...(style.underline ? { underline: { style: "sng" } } : {}),
    bold: Number(style.fontWeight ?? 400) >= 600,
    color: toPptxColor(style.color ?? "#000000"),
    align: toPptxAlign(style.align),
    valign: "top",
  };

  if (style.fill) {
    options.fill = { color: toPptxColor(style.fill) };
  }

  const line = lineFromBorder(style.border);

  if (line) {
    options.line = line;
  }

  if (style.padding) {
    options.margin = [
      style.padding.left * PT_PER_PX,
      style.padding.right * PT_PER_PX,
      style.padding.bottom * PT_PER_PX,
      style.padding.top * PT_PER_PX,
    ];
  } else {
    options.margin = 0;
  }

  return options;
}

function tableRowsFor(element) {
  return element.rows.map((row) =>
    row.map((cell) => ({
      text: cell.text ?? "",
      options: tableCellOptions(cell.options ?? {}),
    })),
  );
}

function tableCellOptions(style) {
  const options = {
    fontFace: cleanFontFace(style.fontFamily),
    fontSize: (style.fontSize ?? 16) * PT_PER_PX,
    ...(style.lineHeight ? { breakLine: false } : {}),
    ...(style.letterSpacing ? { charSpacing: style.letterSpacing * PT_PER_PX } : {}),
    ...(style.underline ? { underline: { style: "sng" } } : {}),
    bold: Boolean(style.bold) || Number(style.fontWeight ?? 400) >= 600,
    color: toPptxColor(style.color ?? "#000000"),
    align: toPptxAlign(style.align),
    valign: "mid",
  };

  if (style.fill) {
    options.fill = { color: toPptxColor(style.fill) };
  }

  const border = tableBorderFromCss(style.border);

  if (border) {
    options.border = border;
  }

  if (style.padding) {
    options.margin = [
      style.padding.top * PT_PER_PX,
      style.padding.right * PT_PER_PX,
      style.padding.bottom * PT_PER_PX,
      style.padding.left * PT_PER_PX,
    ];
  }

  return options;
}

function toPptxAlign(align) {
  if (align === "right") return "right";
  if (align === "center") return "center";
  if (align === "justify") return "justify";
  return "left";
}

function textValueFor(element) {
  if (!element.runs?.length) {
    return element.text ?? "";
  }

  return richTextRuns(element);
}

function richTextRuns(element) {
  const baseStyle = element.style ?? {};
  const richRuns = [];

  for (const run of element.runs) {
    if (run.type === "text") {
      richRuns.push({
        text: run.text,
        options: textOptions(baseStyle),
      });
      continue;
    }

    if (run.type === "span") {
      const runStyle = {
        ...baseStyle,
        ...(run.style ?? {}),
        lineHeight: baseStyle.lineHeight ?? run.style?.lineHeight,
        align: baseStyle.align,
      };

      richRuns.push({
        text: run.text,
        options: textOptions(runStyle),
      });
      continue;
    }

    if (run.type === "break") {
      if (richRuns.length === 0) {
        richRuns.push({ text: "", options: { ...textOptions(baseStyle), breakLine: true } });
      } else {
        richRuns[richRuns.length - 1].options.breakLine = true;
      }

    }
  }

  return richRuns;
}

function cleanFontFace(fontFamily) {
  if (!fontFamily) return "Microsoft YaHei";
  return fontFamily.split(",")[0].trim().replace(/^"|"$/g, "");
}

function toPptxColor(color) {
  return color.replace(/^#/, "").toUpperCase();
}

function addContainer(pptx, slide, element) {
  slide.addShape(pptx.ShapeType.rect, {
    ...boxOptions(element),
    ...containerOptions(element.style ?? {}),
  });
}

function containerOptions(style) {
  const options = {};

  if (style.fill) {
    options.fill = { color: toPptxColor(style.fill) };
  } else {
    options.fill = { color: "FFFFFF", transparency: 100 };
  }

  const line = lineFromBorder(style.border);

  if (line) {
    options.line = line;
  } else {
    options.line = { color: "FFFFFF", transparency: 100 };
  }

  return options;
}

function lineFromBorder(border) {
  if (!border) return null;

  const side = border.top ?? border.right ?? border.bottom ?? border.left;
  if (!side) return null;

  return {
    color: toPptxColor(side.color),
    width: (side.width ?? 1) * PT_PER_PX,
  };
}

function tableBorderFromCss(border) {
  if (!border) return undefined;

  return ["top", "right", "bottom", "left"].map((side) => {
    const value = border[side];

    if (!value) {
      return { color: "FFFFFF", transparency: 100, width: 0 };
    }

    return {
      color: toPptxColor(value.color),
      width: value.width * PT_PER_PX,
    };
  });
}

function addChart(pptx, slide, element) {
  const chartType = pptx.charts[element.chartType.toUpperCase()];
  if (!chartType) {
    throw new Error(`Unsupported chart type: ${element.chartType}`);
  }

  const options = { ...element.chartOptions, ...boxOptions(element) };

  if (Array.isArray(element.chartOptions?.chartColors)) {
    options.chartColors = element.chartOptions.chartColors.map(toPptxColor);
  }

  slide.addChart(chartType, element.chartData, options);
}

function addShape(pptx, slide, element) {
  if (element.shape === "rect") {
    slide.addShape(pptx.ShapeType.rect, {
      ...boxOptions(element),
      ...shapeOptions(element.style ?? {}),
    });
    return;
  }

  if (element.shape === "circle" || element.shape === "ellipse") {
    slide.addShape(pptx.ShapeType.ellipse, {
      ...boxOptions(element),
      ...shapeOptions(element.style ?? {}),
    });
    return;
  }

  if (element.shape === "line") {
    const [start, end] = element.points ?? [];

    if (!start || !end) {
      throw new Error("Line shape requires two points");
    }

    slide.addShape(pptx.ShapeType.line, {
      x: start.x / PX_PER_IN,
      y: start.y / PX_PER_IN,
      w: (end.x - start.x) / PX_PER_IN,
      h: (end.y - start.y) / PX_PER_IN,
      ...shapeOptions(element.style ?? {}),
    });
    return;
  }

  if (element.shape === "polygon" || element.shape === "polyline") {
    const points = customGeometryPoints(element);

    slide.addShape(pptx.ShapeType.custGeom, {
      ...boxOptions(element),
      ...shapeOptions(element.style ?? {}),
      points,
    });
    return;
  }

  throw new Error(`Unsupported shape: ${element.shape}`);
}

function customGeometryPoints(element) {
  const points = (element.points ?? []).map((point) => ({
    x: (point.x - element.x) / PX_PER_IN,
    y: (point.y - element.y) / PX_PER_IN,
  }));

  if (element.shape === "polygon") {
    points.push({ close: true });
  }

  return points;
}

function shapeOptions(style) {
  const options = {};

  if (style.fill) {
    options.fill = { color: toPptxColor(style.fill) };
  }

  if (style.stroke) {
    options.line = {
      color: toPptxColor(style.stroke),
      width: (style.strokeWidth ?? 1) * PT_PER_PX,
    };
  }

  return options;
}

function resolveImageSources(slides, htmlDir) {
  return slides.map((slide) => ({
    ...slide,
    elements: slide.elements.map((element) => {
      if (element.type !== "image") return element;
      if (element.src.startsWith("data:")) return element;
      if (/^https?:\/\//i.test(element.src)) {
        throw new Error(`Remote image URLs are not supported: ${element.src}`);
      }

      return {
        ...element,
        src: resolve(htmlDir, element.src),
      };
    }),
  }));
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

if (isMainModule()) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

function isMainModule() {
  return process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
}
