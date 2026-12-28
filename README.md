<div align="center">
  <img src="app/logo.svg" width="68" alt="">
  <h1>小研书 · XiaoYanShu</h1>
  <p>订阅研究主题，连续浏览论文，在本机对照阅读英文摘要和 PDF。</p>
  <p><a href="#start">快速开始</a> · <a href="#compare">两版怎么选</a> · <a href="docs/MECHANISMS.md">工作原理</a> · <a href="docs/BENCHMARKS.md">翻译实测</a> · <a href="THIRD_PARTY_NOTICES.md">来源与许可</a></p>
</div>

小研书是面向 Windows x64 的论文阅读器。比如想知道「哪些研究在用机器学习预测地下水水质」，可以同时订阅水文地质和计算机科学，先刷近期研究，再用关键词和年份缩小范围。打开一篇论文，按句对照英文与中文摘要。有权访问全文时，再用左右同步的 PDF 阅读器核对模型、公式和结论。

**本仓库公开 0.7.0 轻量版与全量版的共用源码、构建脚本和测试材料。** 两版由同一条主分支构建。模型在构建时下载，仓库未附带可执行文件、个人文库或论文全文。原创部分沿用 [MIT + NO CLAUDE License](LICENSE)，该许可带有主体限制。使用前请阅读[许可范围](#license)。

<a id="compare"></a>
## 两版怎么选

两版使用相同的题录、推荐算法、检索选项、术语库和 PDF 排版。主要取舍在于阅读摘要和全文时的翻译引擎。

| | 轻量版 Lite | 全量版 Full |
|---|---|---|
| 更适合 | 快速筛文献、磁盘空间有限、仅用 CPU | 经常精读英文长句、具备可用的 Vulkan 显卡 |
| Windows EXE 参考大小 | 157.5 MB | 621.4 MB |
| 列表标题 | OPUS-MT 英译中 | 同左 |
| 摘要 | OPUS-MT，可在浏览时预译 | 打开详情时启动混元，按需翻译 |
| PDF 识别出的正文 | OPUS-MT | 混元 Hy-MT2 优先，异常时回退 OPUS-MT |
| 本机推理 | CTranslate2 INT8，2 个 CPU 线程 | 另含 1.25 位量化的混元模型，优先尝试 Vulkan，支持 CPU |
| 预热后翻译 32 条 | 4.20 秒 | GPU 加速 7.95 秒，纯 CPU 30.80 秒 |
| 同一测试的平均 CPU 占用 | 12.38% | GPU 加速 5.67%，纯 CPU 18.53% |

OPUS-MT 英中资源约 84.9 MB，混元模型约 461.9 MB。表中 EXE 大小含界面、模型和运行时，首次使用还需解压空间。全量版使用 GPU 时会消耗显存，较低的 CPU 占用不能代表较低的总能耗。两版可先后使用，共享本机书架和偏好，摘要及 PDF 译文分开缓存。

**译文差距有多大？** 在 32 条模拟学术样本的两轮 AI 盲评中，全量版分别胜出 16 条和 18 条，其余打平。8 个标题的译文完全相同。另从一篇地下水水质论文抽查 12 个段落，全量版胜 10 段，2 段打平。两版均有误译，例如忽略否定含义和混淆统计指标。样本小，未经专家审校。详见[方法、原始记录和失败案例](docs/BENCHMARKS.md)。

<a id="start"></a>
## 快速开始

从 [GitHub 下载 main 分支源码 ZIP](https://github.com/gaick/XiaoYanShu/archive/refs/heads/main.zip) 并完整解压，或执行下面的命令。

```powershell
git clone https://github.com/gaick/XiaoYanShu.git
cd XiaoYanShu
```

### 先体验网页界面

在源码根目录用 Python 3.11 或更高版本运行以下命令。脚本会校验并展开仓库自带的配图和 PDF.js 资源，不下载模型。

```powershell
python build.py web
Start-Process .\app\index.html
```

网页版可浏览、查询和管理文献。首次获取题录需要联网，浏览器的跨域策略可能限制部分请求。本机自动翻译、PDF 双栏对照需要 Windows 版。

### 构建 Windows 版

构建机需要 Windows x64、Python 3.11+（含 pip）、curl.exe、Windows PowerShell 和 .NET Framework 4.8。全量版还需要 [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)。运行桌面程序需要 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 和 Visual C++ x64 运行库。首次构建需联网获取依赖及模型。以下命令任选一个。

```powershell
python build.py lite    # outputs\XiaoYanShu-Lite.exe
python build.py full    # outputs\XiaoYanShu-Full.exe
python build.py both    # 依次生成两版
```

生成后可直接运行 EXE，无需单独安装 Python 翻译服务或部署云服务器。首次翻译解压模型，建议轻量版额外预留 500 MB、全量版 1.5 GB。构建目录和下载缓存还会占用磁盘。详见[桌面宿主](desktop/README.md)、[本地翻译](translate/README.md)、[混元推理](hy7/README.md)和[使用说明](使用说明.md)。

## 从发现到精读

1. **选主题。** 在「我的主题」中更换学科或输入自定义检索式。程序通过 OpenAlex 和 Crossref 获取真实题录，按 DOI 去重。滚动到列表底部会继续分页，接口限流时稍后再试。
2. **调整推荐。** 收藏、喜欢、有效阅读时长和「不感兴趣」在本机改变兴趣权重。每 20 个位置目标分配为 8 篇新作、6 篇兴趣相关、3 篇高被引、2 篇跨领域和 1 篇探索。点击卡片可查看推荐依据，也可关闭个性化。
3. **精确检索。** 按关键词、DOI、标题、年份和开放获取状态检索，按需导出 RIS。卡片尽量呈现 2 至 4 个关键词，包含自动提取的词。影响因子和期刊分区依赖用户录入，项目未内置权威指标库。
4. **核对术语。** 点击「查术语」，用 drawdown 或降深等中英文词搜索。共 2,782 个可查词头，其中 812 个按上下文辅助翻译，另外 1,970 个供查阅。[词源与筛选方法](lex7/GLOSSARY_CREDITS.md)
5. **读 PDF。** 将可选择文字的英文 PDF 拖到 EXE 上，或打开可用的公开全文直链。左栏为原文，右栏按原位置覆盖已译文字，同步滚动。点击段落核对，点击「本页引文」查看隐藏的引用标记。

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
| PDF 版面和同步阅读 | [段落识别](translate/pdf_layout.py) · [显示与缓存](app/pdf/reader.js) |
| 复核评测与运行测试 | [性能和质量报告](docs/BENCHMARKS.md) · [盲评与测试数据](eval7/) · [回归测试](tests/) |

## 引用与致谢

- [XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus/tree/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42) 由 duanju9 在 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) 基础上维护。小研书改编了项目排序、兴趣权重、相邻位置调整和本地翻译流程。对应源码位置见[改编说明](app/NOTICE-XiaoGitPlus.txt)和[翻译组件声明](translate/licenses/NOTICE.txt)，保留[上游 MIT 许可](app/LICENSE-XiaoGitPlus.txt)。
- 题录和开放版本线索来自 [OpenAlex](https://openalex.org/) 与 [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/)。请引用论文原作者和 DOI。293 张主题配图的作者、出处及使用说明见[逐图署名](IMAGE_CREDITS.md)。
- 轻量版和全量版都使用 [OPUS-MT](https://aclanthology.org/2020.eamt-1.61/) 的 Argos Translate 英中模型包。全量版增加腾讯 [Hy-MT2-1.8B-1.25Bit-GGUF](https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF)，通过 [Sdcb.HyMT2Sharp](https://www.nuget.org/packages/Sdcb.HyMT2Sharp/2.0.0) 本机运行。[模型版本和许可](hy7/licenses/NOTICE.txt)
- 专业词条选自國家教育研究院的[地质学](https://data.gov.tw/dataset/15272)、[地理学](https://data.gov.tw/dataset/15253)、[计算机](https://data.gov.tw/dataset/15275)名词对照资料和 [Google 机器学习术语表](https://developers.google.com/machine-learning/glossary?hl=zh-cn)，并结合项目词表整理。
- PDF.js、PyMuPDF、MuPDF、Lucide、WebView2、CPython、CTranslate2、SentencePiece 等组件的版本、改动及许可见[第三方声明](THIRD_PARTY_NOTICES.md)。引用小研书可使用 [CITATION.cff](CITATION.cff)，并注明所用版本及实际翻译引擎。

<a id="license"></a>
## 许可范围

项目原创部分使用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。该许可排除特定主体，与标准 MIT 有别，也不符合 [OSI 开源定义第 5 条](https://opensource.org/osd)。项目按该许可公开源码。

独立的 [PDF 版面工具](translate/pdf_layout.py)及[配套测试](translate/verify_pdf.py)适用 [AGPL-3.0-only](translate/licenses/AGPL-3.0.txt)。第三方代码、模型、词表、图片与字体按各自条款使用，项目许可不覆盖这些材料。仓库仅提供源码和构建资源。对外分发包含运行库和模型的 EXE 或提供网络服务前，请根据实际组合核对[各组件的再分发与源码提供要求](THIRD_PARTY_NOTICES.md)。

