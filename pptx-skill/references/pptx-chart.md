# PPTX 图表配置参考

本文档描述图表配置 JSON 的完整说明。

## 支持的图表类型

| type 值    | 图表            |
| ---------- | --------------- |
| `bar`      | 柱状图 / 条形图 |
| `line`     | 折线图          |
| `pie`      | 饼图            |
| `doughnut` | 环形图          |

## JSON 结构

```json
{
  "type": "bar",
  "data": [
    { "name": "系列名", "labels": ["类别1", "类别2"], "values": [10, 20] }
  ],
  "options": {}
}
```

| 字段      | 必填 | 说明                                  |
| --------- | ---- | ------------------------------------- |
| `type`    | 是   | 图表类型                              |
| `data`    | 是   | 系列数组                              |
| `options` | 否   | 图表选项，透传给 pptxgenjs `addChart` |

### 系列结构

| 字段     | 必填 | 说明                       |
| -------- | ---- | -------------------------- |
| `name`   | 是   | 系列名称                   |
| `labels` | 是   | 类别标签数组               |
| `values` | 是   | 数值数组，与 `labels` 等长 |

## options 常用项

| 选项                 | 适用类型       | 说明                                             |
| -------------------- | -------------- | ------------------------------------------------ |
| `barDir`             | bar            | `"col"` 竖向柱状图，`"bar"` 横向条形图           |
| `showValue`          | 全部           | 是否显示数值标签                                 |
| `showPercent`        | pie / doughnut | 是否显示百分比                                   |
| `showLegend`         | 全部           | 是否显示图例                                     |
| `legendPos`          | 全部           | 图例位置：`"b"` 底、`"t"` 顶、`"l"` 左、`"r"` 右 |
| `lineSmooth`         | line           | 是否平滑曲线                                     |
| `lineDataSymbol`     | line           | 数据点标记形状：`"circle"`、`"none"` 等          |
| `lineDataSymbolSize` | line           | 数据点标记大小                                   |
| `valAxisMinVal`      | bar / line     | 数值轴最小值                                     |
| `valAxisMaxVal`      | bar / line     | 数值轴最大值                                     |
| `holeSize`           | doughnut       | 中间孔大小百分比                                 |

## 颜色

`options.chartColors` 是颜色数组，支持两种写法：

- CSS 变量名：如 `"--color-primary"`，转换时解析为实际 HEX 值，应优先使用
- HEX 字符串

## 示例

### 柱状图

```html
<div data-pptx-chart>
  <p>柱状图 · 业务收入</p>
  <script type="application/json" data-pptx-chart-data>
    {
      "type": "bar",
      "data": [
        {
          "name": "收入",
          "labels": ["核心业务", "成长业务", "新兴业务"],
          "values": [72.4, 38.7, 17.5]
        }
      ],
      "options": {
        "barDir": "col",
        "showValue": true,
        "chartColors": [
          "--color-primary",
          "--color-primary-mid",
          "--color-primary-light"
        ]
      }
    }
  </script>
</div>
```

### 折线图

```html
<div data-pptx-chart>
  <p>折线图 · 经营指标趋势</p>
  <script type="application/json" data-pptx-chart-data>
    {
      "type": "line",
      "data": [
        {
          "name": "收入指数",
          "labels": ["2021", "2022", "2023", "2024", "2025"],
          "values": [92, 102, 113, 123, 135]
        },
        {
          "name": "毛利率指数",
          "labels": ["2021", "2022", "2023", "2024", "2025"],
          "values": [90, 95, 101, 108, 116]
        }
      ],
      "options": {
        "showLegend": true,
        "legendPos": "b",
        "lineDataSymbol": "circle",
        "chartColors": ["--color-primary", "--color-primary-mid"]
      }
    }
  </script>
</div>
```

### 饼图

```html
<div data-pptx-chart>
  <p>饼图 · 收入占比</p>
  <script type="application/json" data-pptx-chart-data>
    {
      "type": "pie",
      "data": [
        {
          "name": "收入占比",
          "labels": ["核心业务", "成长业务", "新兴业务"],
          "values": [72.4, 38.7, 17.5]
        }
      ],
      "options": {
        "showPercent": true,
        "showLegend": true,
        "legendPos": "r",
        "chartColors": [
          "--color-primary",
          "--color-primary-mid",
          "--color-primary-light"
        ]
      }
    }
  </script>
</div>
```

### 环形图

```html
<div data-pptx-chart>
  <p>环形图 · 收入占比</p>
  <script type="application/json" data-pptx-chart-data>
    {
      "type": "doughnut",
      "data": [
        {
          "name": "收入占比",
          "labels": ["核心业务", "成长业务", "新兴业务"],
          "values": [72.4, 38.7, 17.5]
        }
      ],
      "options": {
        "holeSize": 50,
        "showPercent": true,
        "showLegend": true,
        "chartColors": [
          "--color-primary",
          "--color-primary-mid",
          "--color-primary-light"
        ]
      }
    }
  </script>
</div>
```
