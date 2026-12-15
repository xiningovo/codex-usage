# Codex 用量统计

在输入框下方查看用量，打开新对话即可浏览本机历史统计。

**v1.13.0** · [下载 xining-usage-1.13.0.zip](https://github.com/xiningovo/codex-usage/releases/download/v1.13.0/xining-usage-1.13.0.zip) · [更新日志](./CHANGELOG.md) · [使用说明](./xining-usage/README.md) · [SHA-256 校验值](./SHA256SUMS.txt)

| 位置 | 显示内容 |
| --- | --- |
| 对话输入框下方 | 本机累计、本次对话和本轮 Token，缓存命中率及上下文占用估算 |
| 新对话页面 | 会话数、消息数、Token 总量、活跃天数、缓存命中率和常用模型 |
| 活动热力图 | 支持 7 天、30 天和全部视图。鼠标悬停在某天可看当天的 Token 与消息数 |

可按项目和日期筛选，也可以查看模型分布。统计来自本机保存的日志，包含归档和子代理记录，可能与云端账单有差异。单独启用此插件即可使用统计功能。

## 安装

适用于 Windows x64。需要 Codex++（`>=2.9.12 <3`）、可从命令行运行的 Node.js，以及安装在 `%LOCALAPPDATA%\Programs\Python\Python311\python.exe` 的 64 位 Python 3.11。

1. 在 Releases 下载 `xining-usage-1.13.0.zip`。安装包只包含这个插件，Codex++ 需单独安装。
2. 把 ZIP 内的全部文件直接解压到 `%APPDATA%\Codex++\user_scripts\xining-usage\`。确认 `codexpp.json` 就在该目录下，避免多套一层文件夹。
3. 打开 Codex++ 的「万物皆拓展 → 本地」，启用「用量 · 对话与日历」，回到 Codex 查看。

插件沿用原有标识 `xining-usage`。更新时请保留此目录名。插件从本机读取数据，无需填写 API 密钥。随包提供的 zstandard 模块附有[许可文件](./xining-usage/backend/zstandard/LICENSE)。
