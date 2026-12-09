# Halio badges

本目录是 [halio-badges](https://github.com/halil-pan/halio-badges) 的静态导出，遵循 Hachure 的 README 规则：纯文字署名、圆润胶囊、GitHub 日夜主题自动切换。

| 徽章 ID | 日间 | 夜间 | 说明 |
| --- | --- | --- | --- |
| `signature` | `light/signature.svg` | `dark/signature.svg` | 纯文字署名 `HL · open source`，链接到作者主页 |
| `license` | `light/license.svg` | `dark/license.svg` | 许可 `MIT`，链接到根目录 [LICENSE](../../LICENSE) |

本项目没有 CI 流水线，也没有发布 npm 包，因此徽章行不生成 build 与 npm 徽章。

更新方式：用 halio-badges 生成器按同样的署名与许可重新导出，覆盖同名文件即可；README 中的 `hl-brand:block:halio-badges` 区块负责引用。
