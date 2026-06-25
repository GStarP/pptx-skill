---
name: pptx-skill
description: Use when the user wants to create a PPT, create an editable PPT, create a PPTX file.
---

# PPTX Skill

用于制作可编辑 PPT，产出 `.pptx` 文件。

## 工作流程

### 1. 安装依赖

依赖安装到 `<skill_dir>/node_modules`，不同会话和任务会复用这份依赖。

```bash
npm install --prefix <skill_dir>
npx --prefix <skill_dir> playwright install chromium
```

- 如果没有 node/npm，提示用户并结束流程，**不要帮用户安装 node 环境**
- 如果遇到网络问题，尝试使用淘宝镜像

### 2. 初始化工作目录

每次制作 PPT 前必须先初始化任务工作目录。

```bash
node <skill_dir>/scripts/init-workspace.mjs --task_name <task_name>
```

脚本会在命令运行时所在目录创建如下结构：

```text
pptx-workspace/
└── <task_name>_<timestamp>/
    ├── assets/
    │   ├── design.css
    │   └── decoration.png
    ├── logs/
    ├── deck.html
    └── deck.pptx
```

- `--task_name` 必填，标识本次 PPT 制作的任务名称，只允许英文字母和数字。
- 脚本会自动追加时间戳，创建 `pptx-workspace/<task_name>_<timestamp>` 目录，称为“制作目录”
- 生成的 HTML 和 PPTX 文件放在制作目录中；css/图片等静态资源放在制作目录的 assets 子目录中
- 生成 PPTX 的日志文件放在制作目录的 logs 子目录中
- 基础样式文件 `design.css` 会被复制到制作目录的 `assets` 子目录中，HTML 中使用相对路径 `assets/design.css` 引入

### 3. 生成 HTML

阅读并理解 HTML 生成规范 `<skill_dir>/references/html-generation-rules.md`，遵守设计规范 `<skill_dir>/references/design.md`，参考 `<skill_dir>/assets/deck-template.html`，结合用户提供的内容，在制作目录中生成 `deck.html` 文件。

- HTML 分为多个页面，**禁止一次性生成全部页面**
  - 先使用 write 工具生成仅包含第一页的 HTML，再使用 write/edit/patch 工具修改 HTML 文件
  - 每生成一页，都要检查 HTML

#### 3.1 检查 HTML

```bash
node <skill_dir>/scripts/check-html.mjs <制作目录>/deck.html
```

脚本会打印检查出的错误，请你按照提示修改 HTML，直到没有错误为止。

### 5. 生成 PPTX

```bash
node <skill_dir>/scripts/generate-pptx.mjs <制作目录>/deck.html --output <制作目录>/deck.pptx
```

脚本会在制作目录的 `logs/` 子目录中生成 `generate-pptx_<timestamp>.log`。终端只输出日志路径和最终结果，详细转换过程写入日志文件。

当你自己发现 PPTX 内容有问题，或用户反馈 PPT 有问题时，先查看制作目录中的 `logs/generate-pptx_*.log`，结合日志中的 slide 和 element 信息定位 HTML 或转换问题。
