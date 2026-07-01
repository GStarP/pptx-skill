# HTML 生成规范

为了确保 HTML 到 PPTX 的可还原性，生成 HTML 时应严格遵守此规范。

## 1. 输出文件

本阶段输出单个 HTML 文件，包含 PPTX 的全部页面。

每页都是一个 `<body>` 的直接子元素 `<section class="slide">`，尺寸固定为 `1536 × 864 px`

## 2. HTML 元素

本章介绍所有可用的 HTML 元素及使用规范，未提及的元素一律禁止使用。

### 2.1 文档元素

```text
html head meta title link style body
```

它们用于构成标准的 HTML 文档。

### 2.2 容器元素

`section`：仅用于代表 PPTX 页面，必须有 `slide` 类名。

`div`：用于布局，或矩形装饰。

- 仅允许 block、flex 和 grid 布局
- 仅允许纯色背景，禁止其它视觉样式
  - 有视觉样式的 `div` 将被转为 PPTX 原生形状，没有的则不会在 PPTX 中体现
- 用作矩形装饰时允许 `position: absolute`，但禁止承担布局职责
  - 仅允许相对于父容器使用绝对定位，父容器必须添加 `position: relative`

### 2.3 文本元素

`p`：用于显示文字。

- `p` 内仅允许文字、`span` 和 `br`
- 仅允许设置文字相关样式：字体、字号、行高、字重、颜色、对齐
  - 禁止设置视觉样式，如背景颜色等
  - 禁止设置布局样式，如内外边距等，布局依靠父级 `div` 实现

`span`：用于表达局部特殊文字样式。

- `span` 内仅允许文字，不允许嵌套 `span` 和 `br`
- 仅允许设置文字相关样式

`br`：用于大段文字的主动换行。

- 仅用于在字号、行高相同的一段文字中换行，如果多行内容拥有不同视觉层级，如 KPI 卡片里的 label、value 和 note，应该使用多个 `p` 实现

### 2.4 svg

```text
svg g rect circle ellipse line polyline polygon
```

仅允许使用这些元素构建 svg。用于装饰，被转为 PPTX 原生形状。

- 不应使用 svg 的情况：
  - 背景色优先用 div + 背景色 实现
  - 矩形色块优先用 div + 背景色 + 绝对定位 实现

### 2.5 图片元素

`img`：用于显示图片，被转为 PPTX 图片。

- `src` 仅允许本地路径或 `data:` URI

### 2.6 表格元素

```text
table thead tbody tr th td
```

仅允许使用这些元素构建表格。被转为 PPTX 表格。

- `th` 和 `td` 左对齐，仅允许直接包含文字
- 支持的样式：背景色、边框、字体、字号、字重、颜色、对齐

### 2.7 图表

`<div data-pptx-chart>` 作为图表占位容器，被转为 PPTX 原生图表。

- 占位 div 内部结构：
  - 一个 `p` 标签：写图表类型和标题（如"柱状图·业务收入"），仅在 HTML 中显示图表内容，不出现在 PPTX 中
  - 一个 `<script type="application/json" data-pptx-chart-data>`：承载完整图表配置 JSON
    - 仅允许在此处使用 script 元素
- 图表配置的完整介绍见 `./pptx-chart.md`

## 3. CSS 规则

### 3.1 样式来源

- design token 和基础样式放在 `<SKILL_ROOT>/assets/design.css` 中
- 当前 HTML 的样式写在 `<style>` 中，禁止使用行内样式

### 3.2 布局规则

- 布局依靠正常文档流、grid、flex
  - 除 `.slide` 和 `svg` 外，禁止设置固定像素宽高
    - `min-width: 0`、`min-height: 0` 等用于允许 grid/flex 子项正确收缩的技术性声明不受限制
  - 纵向依靠内容自然向下延展，如果超过可用区域，检查脚本会提示，你应该根据提示调整内容或样式
- 禁止使用 `position: fixed`、`sticky`
- 默认不使用 `position: absolute`，以下情况除外
  - 页眉 `.slide-header` 和页脚 `.slide-footer`
  - `div` 用作矩形装饰
- 禁止使用 `transform` 移动或缩放元素

### 3.3 视觉效果

- 禁止使用动画
- 禁止使用难以还原到 PPTX 中的视觉效果，包括但不限于渐变、阴影、filter、背景图片等

### 3.4 样式最小化

- 只声明必需的样式
  - 不重复声明浏览器默认值、继承值或 `design.css` 提供的基础样式
  - 能通过布局自然获得的尺寸，不在元素上重复指定

## 4. 页眉与页脚

页眉和页脚属于辅助区域，通过绝对定位放在 `.slide` 顶部和底部，不参与正文布局。

- 仅目录页、内容页包含页眉和页脚，封面页、章节页和结尾页不包含
- 页眉
  - 类名 `.slide-header`
  - 主要用于显示 logo
- 页脚
  - 类名 `.slide-footer`
  - 主要用于显示页码
