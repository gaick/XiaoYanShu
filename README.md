# <img src="app/logo.svg" width="32" alt=""> 小研书 XiaoYanShu

小研书是一款支持 Windows 和 Linux 的论文阅读器。选好研究方向后，在首页往下滚动就能连续浏览论文，也可以按关键词或 DOI 查找文献。英文标题和摘要可以自动翻译成中文，PDF 支持原文和译文左右对照。

检索和更新论文需要联网。本地 PDF 首次打开就能离线翻译，文件不会上传。

<a id="start"></a>

## 下载 v0.8.1

| 系统 | 轻量版 Lite | 全量版 Full |
| --- | --- | --- |
| Windows x64 | [下载 EXE · 135 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Windows-x64-Lite.exe) | [下载 EXE · 577 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载 tar.gz · 153 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载 tar.gz · 594 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Linux-x64-Full.tar.gz) |

<a id="compare"></a>

两版都用 OPUS-MT 翻译标题，检索、推荐和 PDF 阅读功能相同。

- **轻量版**用 OPUS-MT 翻译摘要和正文，浏览列表时会提前翻译摘要，适合批量筛选文献。
- **全量版**打开论文详情或 PDF 后，优先用混元 Hy-MT2 翻译摘要和正文。Windows 可用 Vulkan 加速，Linux 使用 CPU。

[v0.7.0 的翻译测试](docs/BENCHMARKS.md)中，混元处理长句的效果更好。两版在同一台 Windows 笔记本上预热后，翻译 32 条样本，轻量版用时 4.2 秒，全量版仅用 CPU 时为 30.8 秒，启用 Vulkan 后为 7.9 秒。

两版都自带模型和 Python，下载其中一个即可。Windows 双击 EXE 运行，第一次翻译时会自动解压模型。

<details>
<summary>Windows 运行环境</summary>

需要 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)、[Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe) 和 .NET Framework 4.8。程序打不开或提示「本地翻译进程提前退出」时，可以先检查这三项。

</details>

<details>
<summary>Linux 启动命令</summary>

需要 glibc 和桌面浏览器，已在 Ubuntu 24.04 上测试。在下载目录打开终端，运行以下命令。全量版把两处 `Lite` 换成 `Full`。

```bash
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

程序在本机运行，界面在默认浏览器中打开。使用期间保留终端窗口，按 Ctrl+C 退出。

若浏览器没有自动打开，退出后用 `./XiaoYanShu --no-browser` 重新启动，在本机浏览器打开终端显示的临时链接。请勿分享该链接。

</details>

[发布记录](https://github.com/gaick/XiaoYanShu/releases) · [文件校验值](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/SHA256SUMS.txt) · [使用说明](使用说明.md)

## 订阅和推荐

默认订阅了计算机科学和水文地质。点「发现」右上角的「主题」，可以更换学科，也可以把常用的英文检索式设为自定义主题。点「保存并更新」后，首页会按新主题加载论文。

![小研书首页，论文卡片显示中英文标题、期刊、发表日期和关键词](docs/feed.png)

往下滚动会自动加载下一批论文。点赞、收藏或选择「不感兴趣」会影响下一批推荐，当前列表不会重新排序。

- 点封面左下角的标签，查看这篇论文为什么会被推荐。点标题下方的关键词，查看本机文库里同一主题的论文。
- 点卡片右下角的「…」，选择「关注这本期刊」。之后在「最新论文」的「关注期刊」里查看新文章。
- 影响因子和期刊分区需要在「期刊」里的「期刊指标」手动录入，保存后就能用来筛选论文。

## 检索论文

顶部搜索框先查本机文库。要联网查文献，用左侧的「辅助检索」，检索范围不受订阅主题限制。

例如，要查机器学习在地下水位研究中的应用，可以在「英文检索词」中输入下面这组关键词。

```text
"groundwater level" AND "machine learning"
```

检索范围选「标题和摘要」，按需限定年份，或勾选「仅检索有开放版本的论文」，再点「联网检索」。点「保存检索」可复用这组条件。

- 输入完整 DOI 可以直接查找单篇论文，不受年份和开放状态限制。
- 「导出 RIS」默认导出当前列表。勾选论文后只导出所选条目，可导入 Zotero。

## 中英对照阅读

论文详情里可以切换「双语」「中文」「原文」。选「双语」按句对照摘要。「查术语」支持中英文查询，例如用 [drawdown](docs/glossary.png) 或「降深」都能查到对应词条。

卡片右上角的「PDF」表示有全文链接。需要订阅的论文，可通过学校或图书馆获取全文，再点侧栏「打开 PDF」选择本地文件。Windows 也可以把 PDF 直接拖到 EXE 上。

- 左侧显示原文，右侧显示译文，两边同步滚动和缩放。直接跳到需要的页，程序会优先翻译该页。
- 点正文段落可放大对照，尤其要留意带橙色圆点的段落，两边的数字可能不一致。译文里省略的引文标记可以在「本页引文」里按段落查看。
- 翻译进度按识别出的正文段落计算。显示「待重试」时，点「重试」可以补译。译文缓存在本机，重新打开同一份 PDF 可继续阅读。

扫描件需要先做文字识别（OCR）。翻译不会改动原文件，目前也无法另存为中文 PDF。

## 源码与致谢

[从源码构建](使用说明.md#源码与重建) · [推荐和翻译原理](docs/MECHANISMS.md) · [翻译效果与耗时](docs/BENCHMARKS.md)

感谢 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) 和 [duanju9/XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus)。小研书的[推荐算法](app/NOTICE-XiaoGitPlus.txt)和[本地翻译](translate/licenses/NOTICE.txt)改编自 XiaoGitPlus，相关代码保留[上游的 MIT 许可](app/LICENSE-XiaoGitPlus.txt)。

论文信息来自 [OpenAlex](https://openalex.org/) 和 [Crossref](https://www.crossref.org/)。卡片使用[主题配图](IMAGE_CREDITS.md)。[术语表来源](lex7/GLOSSARY_CREDITS.md)和[第三方组件声明](THIRD_PARTY_NOTICES.md)列出了数据、模型和依赖库的出处及许可。

<a id="license"></a>

## 许可

小研书的原创部分采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。如需引用本项目，见 [CITATION.cff](CITATION.cff)。
