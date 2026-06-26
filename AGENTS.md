# Agent 开发准则

## `check-html` 错误输出

`pptx-skill/scripts/check-html.mjs` 的错误输出必须稳定、简练、可定位。

```text
<错误类别> | <位置> | <具体信息>
```

- `错误类别` 使用固定枚举，如 `disallowed elements`、`content overflow`。
- `位置` 明确到 `Slide N`；文档级错误用 `Document`。
- `具体信息` 只保留定位和修复所需信息，避免解释性废话。

非法元素：
- 少量错误直接列出标签名；大量错误给出规则引用。

内容溢出：
- 先写溢出类型，如 `slide overflow`、`p overflow container`。
- 必须给出从当前 slide 内开始的溢出元素 selector；所在 slide 已由 `位置` 表达。
- 只写实际发生溢出的方向和像素。
