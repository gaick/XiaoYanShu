# <img src="app/logo.svg" width="32" alt=""> 小研书 XiaoYanShu

小研书是一个 Windows 和 Linux 上的论文阅读器。可以按研究方向刷论文，检索标题和摘要，打开 PDF 左右对照看中英文。读到不懂的地方，右键拖选一句话就能提问，之后还能按论文找回这段对话。

**离线翻译不需要 API Key。** 两版都带 Python、英中模型和术语表。检索新论文、获取在线全文和调用外部模型需要联网。

<a id="start"></a>

## 下载 v0.11.1

按系统选一个版本即可。只看标题、筛摘要，建议用轻量版。经常读英文全文，建议用全量版。

| 系统 | 轻量版 Lite | 全量版 Full |
| --- | --- | --- |
| Windows x64 | [下载 EXE · 约 135 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Lite.exe) | [下载 EXE · 约 577 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载 tar.gz · 约 153 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载 tar.gz · 约 594 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Linux-x64-Full.tar.gz) |

[本版更新](https://github.com/gaick/XiaoYanShu/releases/tag/v0.11.1) · [SHA-256 校验值](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/SHA256SUMS.txt) · [使用说明](使用说明.md) · [历史版本](https://github.com/gaick/XiaoYanShu/releases)

**Windows** 双击 EXE 即可。第一次翻译需要等程序在本机解压组件。EXE 未做代码签名，请从本仓库的 Releases 下载。

<details>
<summary>Windows 打不开或提示本地翻译进程提前退出</summary>

检查电脑是否安装了 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)、[Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe) 和 .NET Framework 4.8。程序自带 Intel OpenMP，无需另外下载翻译模型。

</details>

<details>
<summary>Linux 解压与启动命令</summary>

需要 glibc 和桌面浏览器，已在 Ubuntu 24.04 上测试。在下载目录运行以下命令，全量版把两处 `Lite` 改成 `Full`。

```bash
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

程序在本机运行，默认浏览器会自动打开阅读界面。使用期间保留终端窗口，按 Ctrl+C 退出。浏览器没有自动打开时，退出后运行 `./XiaoYanShu --no-browser`，在本机浏览器打开终端显示的临时链接。请勿分享该链接。

</details>

从 v0.8.1 升级，先关闭旧版，再下载新版运行。以后的版本可以在「设置 → 软件更新」里检查和安装。「发现」右上角的「更新」只更新论文。

![小研书首页，可按主题、期刊和开放全文条件筛选论文](docs/feed.png)

<a id="compare"></a>

## 两个版本的区别

| | 轻量版 | 全量版 |
| --- | --- | --- |
| 英文标题 | OPUS-MT | OPUS-MT |
| 摘要和 PDF 正文 | OPUS-MT，浏览时可提前翻译摘要 | 打开详情或 PDF 后优先用混元 Hy-MT2，必要时回退到 OPUS-MT |
| 翻译设备 | CPU | Windows 优先用 Vulkan 加速，也可用 CPU。Linux 用 CPU |
| 预热后翻译 32 条样例 | 4.2 秒 | CPU 30.8 秒，Vulkan 7.9 秒 |

耗时来自[同一台 Windows 笔记本上的 v0.7.0 测试](docs/BENCHMARKS.md)。全量版多带约 462 MB 的模型，长句和限定条件通常译得更完整。样本里两版都出现过数字和术语错误，引用前请核对原文。

两版的检索、推荐、PDF 阅读和 AI 对话功能相同。切换版本后可以继续使用原来的书架，离线译文按版本分别缓存。

## 订阅和检索

首次打开默认订阅计算机科学和水文地质。在「发现 → 主题」更换方向，也可以把常用的英文检索式存成自定义主题。点「保存并更新」后，往下滚动就能继续加载论文。

- **找特定论文**　顶部搜索框先查本机文库。联网查文献用左侧「辅助检索」，可以直接输入 DOI，也可以按标题、摘要、年份和开放状态检索。
- **跟踪期刊**　点论文卡片右下角的「…」选择「关注这本期刊」，之后到「最新论文 → 关注期刊」看新文章。影响因子和分区需在「期刊 → 期刊指标」手动录入。
- **调整推荐**　点封面左下角的标签查看推荐理由。喜欢、收藏、阅读时长和「不感兴趣」会影响下一批论文。排序在本机完成，详见 [BM25、LinUCB 和 MMR 的用法](docs/RECOMMENDATION.md)。

例如，查机器学习预测地下水位的论文，在「辅助检索」里选「标题和摘要」，输入

```text
"groundwater level" AND "machine learning"
```

勾选「仅检索有 PDF 链接的论文」可缩小范围。点「保存检索」能复用这组条件。筛选后的论文可导出 RIS，导入 Zotero。

## 双语阅读

论文详情里切换「双语」「中文」「原文」，可以按句对照摘要。点「查术语」，用 [drawdown](docs/glossary.png) 或「降深」都能查到对应词条。

首页的「仅 PDF」筛选有全文链接的论文。链接失效时，程序会尝试其他开放来源。没有直链时，点详情页的「查找开放 PDF」。需要订阅的文章，可以先通过学校或图书馆取得原文，再用「打开 PDF」选择本地文件。Windows 也支持将 PDF 拖到 EXE 上。

打开全文后，左侧原文和右侧译文同步滚动、缩放。跳到某一页会优先翻译该页。点击正文段落可放大对照，橙色圆点提示两边的数字可能不一致。译文中省略的引用标记可在「本页引文」里按段落查看。

扫描件需要先做 OCR。翻译不会改动原文件，目前不能导出中文 PDF。

## 对着论文提问

在「设置 → AI 助手 → 模型连接」选择 DeepSeek、GPT、Claude、Gemini 或自定义兼容接口，填入自己的 API Key 和可用的模型名。勾选[「记住密钥」](docs/model-key.png)并点「保存并使用」，重启和更新后会恢复连接。默认仅本次使用。

1. 按住右键拖选英文或中文，松开后选「问 AI」或「按原文重译」。两种结果分别保留，重译不会覆盖本机译文。
2. 发送前点「预览上下文」，核对将发给服务商的原文片段。提问时会发送选句、问题和预览中的上下文，不上传整份 PDF。服务商可能按量收费。
3. 打开左侧「AI 对话」，按论文、选句、问题或回答搜索。可以继续追问，也可以点页码回到原文。本地 PDF 需要重新选择同一份文件，程序会核对文件内容。

![按论文查看选句、页码、问题和回答，图中为演示数据](docs/ai-chats.png)

[设置页](docs/settings.png)里可分别控制对话保存和密钥保存。Windows 用当前系统账户加密密钥，Linux 需要 libsecret 和可用的系统钥匙串。旧版没有保存的密钥要在新版填写一次。

清理临时缓存会保留收藏、译文、对话和已记住的密钥。文库 JSON 备份不包含密钥、AI 对话、PDF 原件或逐页译文。换电脑前请另存原始 PDF。

## 源码与致谢

[从源码构建](使用说明.md#源码与重建) · [推荐和翻译原理](docs/MECHANISMS.md) · [翻译效果与耗时](docs/BENCHMARKS.md)

感谢 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) 和 [duanju9/XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus)。小研书的[推荐排序](app/NOTICE-XiaoGitPlus.txt)和[本地翻译](translate/licenses/NOTICE.txt)改编自 XiaoGitPlus，模型连接也参考了它的设置方式。相关代码保留[上游 MIT 许可](app/LICENSE-XiaoGitPlus.txt)。

论文信息来自 [OpenAlex](https://openalex.org/) 和 [Crossref](https://www.crossref.org/)，查找开放全文时也会查询 [Europe PMC](https://europepmc.org/)。卡片按题名和关键词匹配[主题配图](IMAGE_CREDITS.md)。[术语表来源](lex7/GLOSSARY_CREDITS.md)和[第三方组件声明](THIRD_PARTY_NOTICES.md)列出了数据、模型、算法和依赖库的出处及许可。

<a id="license"></a>

## 许可

小研书的原创部分采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。引用本项目请见 [CITATION.cff](CITATION.cff)。
