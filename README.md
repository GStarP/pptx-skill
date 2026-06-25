# PPTX 制作 Skill

核心思想：先生成 HTML，再通过脚本转为 PPTX 文件；通过限制 HTML 的元素和样式，确保可还原性。

## 打包

```bash
zip -r pptx-skill.zip pptx-skill \
  -x "pptx-skill/node_modules/*" \
  -x "pptx-skill/.DS_Store" \
  -x "pptx-skill/**/.DS_Store"
```

解压到 workspace/.agents/skills/pptx-skill

```bash
rm -rf workspace/.agents/skills/pptx-skill | echo "cleaned"
unzip -o pptx-skill.zip -d workspace/.agents/skills
```
