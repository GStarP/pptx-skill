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
    │   └── logo.png
    ├── logs/
    ├── deck.html
    └── deck.pptx
```

- `--task_name` 必填，标识本次 PPT 制作的任务名称，只允许英文字母和数字。
- 脚本会自动追加时间戳，创建 `pptx-workspace/<task_name>_<timestamp>` 目录，称为“制作目录”
- 生成的 HTML 和 PPTX 文件放在 `制作目录`；css/图片等静态资源放在 `制作目录/assets`
- 生成 PPTX 的日志文件放在制作目录的 logs 子目录中
- `design.css` 和 `logo.png` 会被复制到制作目录的 `assets` 子目录中，HTML 中使用相对路径引用

### 3. 规划布局

- 首先，阅读并充分理解以下文件：
  - HTML 生成规范 `<skill_dir>/references/html-generation-rules.md`
  - 设计规范 `<skill_dir>/references/design.md`
  - HTML 示例 `<skill_dir>/assets/deck-template.html`
- 然后，结合内容、美观性、布局多样性进行考虑，规划布局，写入 `<制作目录>/layout_plan.md`

### 4. 生成 HTML

根据布局规划，生成 `<制作目录>/deck.html`

- HTML 分为多个页面，**禁止一次性生成全部页面**，**每次仅允许生成/修改单个页面**
  - 先使用 write 工具生成仅包含第一页的 HTML，再使用 write/edit/patch 工具修改 HTML 文件
  - 每次生成/修改，都要进行“检查 HTML”步骤

#### 4.1 检查 HTML

首先，连续运行两个脚本：

```bash
node <skill_dir>/scripts/screenshot-slides.mjs <制作目录>/deck.html --output <制作目录>/logs/screenshots
node <skill_dir>/scripts/check-html.mjs <制作目录>/deck.html
```

- `check-html` 会检查所有 slide，输出硬性错误
- `screenshot-slides` 会截图所有 slide，图片保存在 `output` 目录下
- 如果当前使用的模型具备视觉能力，必须读取截图
  - 根据截图评估 slide 是否美观，是否存在拥挤、空旷、重叠、截断等问题，给出修改建议
  - 修复硬性错误时也应该结合截图考虑
- 如果存在硬性错误，必须通过调整内容/布局/样式尝试解决，然后重复“检查 HTML 步骤”，直到没有硬性错误为止

### 5. 生成 PPTX

```bash
node <skill_dir>/scripts/generate-pptx.mjs <制作目录>/deck.html --output <制作目录>/deck.pptx
```

当你自己发现 PPTX 内容有问题，或用户反馈 PPT 有问题时，可以查看制作目录中的 `logs/generate-pptx_<timestamp>.log`，结合日志分析问题
