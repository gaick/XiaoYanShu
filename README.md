<div align="center">
  <img src="app/logo.svg" width="68" alt="">
  <h1>小研书 · XiaoYanShu</h1>
  <p>订阅研究主题，连续浏览论文，在本机对照阅读英文摘要和 PDF。</p>
  <p><a href="#start">下载与运行</a> · <a href="#compare">两版怎么选</a> · <a href="docs/MECHANISMS.md">工作原理</a> · <a href="docs/BENCHMARKS.md">翻译实测</a> · <a href="THIRD_PARTY_NOTICES.md">来源与许可</a></p>
</div>

<a id="start"></a>
## 下载小研书 v0.8.0

按系统下载一份即可。**日常刷论文选轻量版，经常精读英文摘要或 PDF 选全量版。** 两版都能查术语、管理文库和左右对照阅读，无需部署云服务器。

| 平台 | 轻量版 Lite · 快速筛文献 | 全量版 Full · 精读摘要和正文 |
|---|---|---|
| Windows x64 | [下载轻量版 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Windows-x64-Lite.exe) | [下载全量版 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载轻量版 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载全量版 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Linux-x64-Full.tar.gz) |

[查看完整发布页](https://github.com/gaick/XiaoYanShu/releases/tag/v0.8.0) · [SHA256SUMS.txt](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/SHA256SUMS.txt) · [详细使用指南](使用说明.md)

### Windows

Windows 需要 [Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)、[Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe) 和 .NET Framework 4.8。下载后双击 EXE 即可。两版都已内置翻译模型。首次翻译会从 PyPI 下载约 20 MB 的 CTranslate2 官方安装包，核对安装包和 `libiomp5md.dll` 的 SHA-256，仅提取并缓存这个 DLL。

**Windows 离线准备**　提前下载 [ctranslate2-4.9.0-cp311-cp311-win_amd64.whl](https://files.pythonhosted.org/packages/c8/c3/99c3155ac369fde882f53333558ff89aabcee910140318c2338bd1256d5b/ctranslate2-4.9.0-cp311-cp311-win_amd64.whl)，保留原文件名，放在 EXE 同一目录再启动。无需解压或安装 Python。

### Linux

Linux 需要 x86-64、glibc 和桌面浏览器，建议使用 Ubuntu 24.04。以轻量版为例，在下载目录运行以下命令。全量版将两处 `Lite` 换成 `Full`。

```bash
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

程序会在默认浏览器打开本机页面，翻译组件已随包提供。使用时保持终端打开，退出时点侧栏「退出小研书」或在终端按 Ctrl+C。若未打开浏览器，可使用终端显示的临时链接，或退出后用 `./XiaoYanShu --no-browser` 重新启动。请勿分享链接。

下载核验可在 PowerShell 运行 `Get-FileHash .\XiaoYanShu-Windows-x64-Lite.exe -Algorithm SHA256`，或在 Linux 运行 `sha256sum XiaoYanShu-Linux-x64-Lite.tar.gz`，将哈希值与校验清单里的同名文件对照。全量版请替换文件名。

<a id="compare"></a>
## 两版怎么选

| 使用场景 | 轻量版 Lite | 全量版 Full |
|---|---|---|
| 列表标题 | OPUS-MT 英译中 | OPUS-MT 英译中 |
| 摘要 | OPUS-MT，浏览时可以预译 | 打开详情后优先用混元 Hy-MT2 |
| PDF 可识别正文 | OPUS-MT | 混元优先，异常片段回退到 OPUS-MT |
| 内置模型 | 约 85 MB | 另加约 462 MB 的 1.25 位量化混元模型 |
| 本机推理 | CTranslate2 INT8，使用 2 个 CPU 线程 | 混元在 Windows 优先尝试 Vulkan，支持 CPU。Linux 使用 CPU |

**译文差距有多大？** 在 v0.7.0 Windows 版的 32 条模拟学术样本中，两轮 AI 盲评分别判全量版胜出 16 条和 18 条，其余打平。8 个标题译文完全相同。预热后翻译这一组样本，轻量版用时约 4.2 秒，全量版开启 Vulkan 约 7.9 秒、仅 CPU 约 30.8 秒。这组历史数据用于选型，不能推算 v0.8.0 或 Linux 的实际速度。两版都出现过漏译否定含义等错误。详见[原始记录和失败案例](docs/BENCHMARKS.md)。

v0.8.0 在 Windows 和 Linux 统一用 PDFium 和 pypdfium2 5.16.1 读取文字坐标，用 PDF.js 绘制双栏。版面识别与旧版不同，翻译进度和段落数量可能变化。

## 从发现到精读

1. **选主题。** 在「我的主题」中更换学科或输入自定义检索式。程序通过 OpenAlex 和 Crossref 获取真实题录，按 DOI 去重。滚动到列表底部会继续分页，接口限流时稍后再试。
2. **调整推荐。** 收藏、喜欢、有效阅读时长和「不感兴趣」在本机改变兴趣权重。每 20 个位置目标分配为 8 篇新作、6 篇兴趣相关、3 篇高被引、2 篇跨领域和 1 篇探索。点击卡片可查看推荐依据，也可关闭个性化。
3. **精确检索。** 按关键词、DOI、标题、年份和开放获取状态检索，按需导出 RIS。卡片尽量呈现 2 至 4 个关键词，包含自动提取的词。影响因子和期刊分区依赖用户录入，项目未内置权威指标库。
4. **核对术语。** 点击「查术语」，用 drawdown 或降深等中英文词搜索。共 2,782 个可查词头，其中 812 个按上下文辅助翻译，另外 1,970 个供查阅。[词源与筛选方法](lex7/GLOSSARY_CREDITS.md)
5. **读 PDF。** 在侧栏点「打开 PDF」，选择有文字层的英文文献。Windows 也可将文件拖到 EXE 上。左栏为原文，右栏按原位置覆盖已译文字，同步滚动。点击段落核对，点击「本页引文」查看隐藏的引用标记。

<p align="center"><img src="docs/glossary.png" width="900" alt="在阅读器中查询 drawdown，显示降深及相关专业短语"></p>

### 数据边界与常见问题

- 新题录和在线全文需联网。查询会把关键词、主题、DOI 或筛选条件发给相应数据源。翻译和推荐在本机进行。本地 PDF 不上传，译文与书架可能含私人信息，分享备份前请核对。
- 发现一篇论文不代表可以访问全文。订阅论文需通过出版社、图书馆等授权途径获取。程序不绕过付费墙。封面为主题配图，论文图件以原文为准。
- 暂不支持扫描件 OCR。图表、页眉、独立公式和参考文献尽量保留原貌，复杂分栏、上下标、数字或专业表述可能出错。「已译」只统计识别出的段落。用于引用或判断研究结论时请核对原文。

## 实现与复现

| 想了解的内容 | 阅读入口 |
|---|---|
| 数据获取、分页、混排、兴趣打分和隐私 | [工作原理](docs/MECHANISMS.md) · [检索](app/network.js) · [推荐](app/recommend.js) |
| 术语保护、分句、数值检查、混元回退 | [Python 翻译](translate/worker.py) · [术语与进程](translate/term_engine.py) · [混元宿主](hy7/Program.cs) |
| PDF 版面和同步阅读 | [段落识别](translate/layout_public.py) · [显示与缓存](app/pdf/reader.js) |
| 复核评测与运行测试 | [性能和质量报告](docs/BENCHMARKS.md) · [盲评与测试数据](eval7/) · [回归测试](tests/) |

## 从源码构建

[下载 v0.8.0 源码](https://github.com/gaick/XiaoYanShu/archive/refs/tags/v0.8.0.zip) 后完整解压，在根目录执行构建命令。首次构建需联网获取依赖及模型。只想体验界面，可用 Python 3.11+ 运行 `python build.py web`，再打开 `app/index.html`。静态网页可检索和管理文献，浏览器跨域策略可能限制请求。离线翻译和 PDF 双栏对照需要桌面发行包。

### Windows x64

开发机还需 Python 3.11+（含 pip）、curl.exe 和 Windows PowerShell。构建全量版另需 [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)。在 PowerShell 中选择一条命令，输出保存在 `outputs` 目录。

```powershell
python build.py lite
python build.py full
python build.py both
```

详见 [Windows 宿主](desktop/README.md)、[本地翻译](translate/README.md)和[混元推理](hy7/README.md)。

### Linux x86-64

Linux 构建机需要 Python 3.11+、curl 和 .NET SDK 10.0.300。在干净的源码根目录运行以下命令。脚本会校验下载的 Python、模型和依赖，构建完整运行时并打包。

```bash
python3 build.py web
python3 linux/runtime.py --target runtime --full
python3 linux/package.py
```

上述命令会在 `outputs` 目录生成两版压缩包。只需轻量版时，省略 `--full`，最后一步改为 `python3 linux/package.py --edition lite`，无需安装 .NET SDK。

## 引用与致谢

- [XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus/tree/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42) 由 duanju9 在 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) 基础上维护。小研书改编了项目排序、兴趣权重、相邻位置调整和本地翻译流程。对应源码位置见[改编说明](app/NOTICE-XiaoGitPlus.txt)和[翻译组件声明](translate/licenses/NOTICE.txt)，保留[上游 MIT 许可](app/LICENSE-XiaoGitPlus.txt)。
- 题录和开放版本线索来自 [OpenAlex](https://openalex.org/) 与 [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/)。请引用论文原作者和 DOI。293 张主题配图的作者、出处及使用说明见[逐图署名](IMAGE_CREDITS.md)。
- 轻量版和全量版都使用 [OPUS-MT](https://aclanthology.org/2020.eamt-1.61/) 的 Argos Translate 英中模型包。全量版增加腾讯 [Hy-MT2-1.8B-1.25Bit-GGUF](https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF)，通过 [Sdcb.HyMT2Sharp](https://www.nuget.org/packages/Sdcb.HyMT2Sharp/2.0.0) 本机运行。[模型版本和许可](hy7/licenses/NOTICE.txt)
- 专业词条选自國家教育研究院的[地质学](https://data.gov.tw/dataset/15272)、[地理学](https://data.gov.tw/dataset/15253)、[计算机](https://data.gov.tw/dataset/15275)名词对照资料和 [Google 机器学习术语表](https://developers.google.com/machine-learning/glossary?hl=zh-cn)，并结合项目词表整理。
- PDF.js、PDFium、pypdfium2、Lucide、WebView2、CPython、CTranslate2、SentencePiece 等组件的版本、改动及许可见[第三方声明](THIRD_PARTY_NOTICES.md)。引用小研书可使用 [CITATION.cff](CITATION.cff)，并注明所用版本及实际翻译引擎。

<a id="license"></a>
## 许可范围

项目原创部分使用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。该许可排除特定主体，与标准 MIT 有别，也不符合 [OSI 开源定义第 5 条](https://opensource.org/osd)。项目按该许可公开源码。

v0.8.0 发行包采用 [PDFium 版面分析](translate/layout_public.py)。第三方代码、模型、词表、图片和字体保留各自的许可与署名。重新分发时请核对[第三方声明](THIRD_PARTY_NOTICES.md)和随包许可。
