# 小研书 0.11.1 第三方组件与来源说明

除单独标注的旧版脚本外，本项目原创部分采用 **MIT + NO CLAUDE License（MITNC-1.0）**，以仓库根目录的 [LICENSE](LICENSE) 为准。许可模板见 [The Shop 发布的 MITNC-1.0 原文](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。第三方代码、数据、模型、图片、字体和可选组件分别保留各自的许可和署名。

Windows x64 和 Linux x86-64 的轻量版、全量版均支持双语 PDF 阅读和本地翻译。下列组件按平台和版本分别列出。

## 论文发现与界面

| 来源 | 项目中的用途及改动 | 许可与署名 |
| --- | --- | --- |
| [小 Git 书增强版 XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus/tree/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42)，基于 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) | `app/recommend.js` 把项目排序、兴趣权重和相邻位置调整适配到论文 DOI、期刊、主题、被引数及阅读记录。原实现和对应行号见 `app/NOTICE-XiaoGitPlus.txt`。 | Copyright © 2026 bigww41。[MIT](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/LICENSE)，全文保留于 `app/LICENSE-XiaoGitPlus.txt` 和推荐脚本。 |
| [Lucide Static 0.468.0](https://www.npmjs.com/package/lucide-static/v/0.468.0) | 从图标集中选取 SVG 路径，供主站和可选阅读界面的按钮、工具栏与导航使用。 | [Lucide 许可](https://github.com/lucide-icons/lucide/blob/0.468.0/LICENSE)为 ISC，含源自 [Feather](https://github.com/feathericons/feather/blob/main/LICENSE) 的 MIT 部分。署名 Cole Bemis（2013–2022）及 Lucide Contributors（2022）。随附 `app/LICENSE-Lucide.txt`。 |

模型连接参考 [XiaoGitPlus 的连接设置](https://github.com/duanju9/XiaoGitPlus/blob/e7620cb374cc2c968bf98b4e4a72fd086c43fe04/public/app.js#L2904-L2908)和[会话密钥交互](https://github.com/duanju9/XiaoGitPlus/blob/e7620cb374cc2c968bf98b4e4a72fd086c43fe04/public/app.js#L3020-L3028)。小研书自行实现 Windows、Linux 共用的 HTTPS 客户端、PDF 选句和上下文检索。外部模型由用户配置，可选 [DeepSeek](https://api-docs.deepseek.com/zh-cn/)、[OpenAI Responses](https://developers.openai.com/api/docs/guides/text)、[Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create)、[Gemini generateContent](https://aistudio.google.com/api-reference/generate-content/generate-content) 和 Chat Completions 兼容服务。发行包不含这些服务的密钥、额度或权重。

首页近邻推荐将 [implicit v0.7.2](https://github.com/benfred/implicit/blob/v0.7.2/implicit/nearest_neighbours.py) 的 BM25 计权移植到 JavaScript，调整了平滑、归一化和反馈索引。Copyright © 2016 Ben Frederickson，[MIT 许可全文](app/LICENSE-implicit.txt)随包提供。偏好学习参考 [LinUCB](https://arxiv.org/abs/1003.0146)，相似内容重排参考 [MMR](https://www.cs.cmu.edu/~jgc/publication/The_Use_MMR_Diversity_Based_LTMIR_1998.pdf)。实现与评估见 [推荐说明](docs/RECOMMENDATION.md)。

界面间距、控件状态和排版参考 Microsoft [Fluent 2 排版](https://fluent2.microsoft.design/typography)与[布局](https://fluent2.microsoft.design/layout)指南，以项目原有 HTML 和 CSS 实现。更新检查使用 [GitHub Releases](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)。

## 题录、全文与图片

点击查找开放 PDF 可使用 [OpenAlex 开放位置](https://help.openalex.org/data/locations/)、[Europe PMC](https://europepmc.org/RestfulWebService)、[PubMed Central](https://pmc.ncbi.nlm.nih.gov/tools/pmcaws/) 和 arXiv 等线索。PDF 来自各原文来源，可能是预印本或作者稿，文献本身的许可与本程序分开。

* [OpenAlex](https://help.openalex.org/data/licenses/) 提供题录、期刊、被引数、主题和开放版本线索。OpenAlex 自身的数据采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，各论文版本的许可另行标注。
* [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) 提供 DOI 题录和摘要补充。Crossref 提醒，部分摘要仍由作者或出版机构持有版权。
* 论文摘要、全文、图表和用户打开的 PDF 均按原作及具体版本的许可使用。能够打开某个链接不代表获得了转载或再分发权限。本文和项目根许可不授予这些内容的额外权利。
* 卡片配图来自 [Unsplash](https://unsplash.com/license)、[USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)、[NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) 和 [Wikimedia Commons](https://commons.wikimedia.org/)。标题、作者、来源和使用条件逐张列在源码包根目录的 IMAGE_CREDITS.md。小研书另用本地 SVG 绘制主题示意图和关键词卡片。封面只提示主题，不能当作所配论文的图件或实证依据。

## Windows 宿主

* `desktop` 使用系统中的 .NET Framework 4.8、Windows Forms 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 显示本地页面与 PDF。系统运行时由 Microsoft 提供。构建脚本使用 Windows 的 C# 编译器和 curl 下载所需 SDK。
* [Microsoft.Web.WebView2 1.0.4022.49](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4022.49) 提供 Core、WinForms 托管程序集及 x64 WebView2Loader。SDK 的 `LICENSE.txt` 为 Microsoft Corporation 的三条款 BSD 许可，`NOTICE.txt` 同时列明 ANTLR3.Runtime 3.5.2-rc1、StringTemplate4 4.0.9-rc1 等第三方声明。该版本的两份原文均随程序嵌入，首次运行时写入 `%LOCALAPPDATA%\XiaoYanShu\Runtime\1.0.4022.49\`，也可在对应 [NuGet 原包](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4022.49/microsoft.web.webview2.1.0.4022.49.nupkg) 根目录查阅。

## 本地英译中

Windows 版在首次翻译时将运行时解压至 `%LOCALAPPDATA%\XiaoYanShu\Translate\<组件版本>\`。下表文件名相对于 Windows 翻译目录。Linux 对应路径见下文。源代码中的组件说明位于 `translate/licenses/`。

| 来源 | 项目中的用途及改动 | 许可与署名 |
| --- | --- | --- |
| [XiaoGitPlus 的 translate.py](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/translate.py) | `translate/worker.py` 在原翻译流程基础上增加 UTF-8 JSON Lines 通信、常驻进程、分句、专业词表和结果整理。 | Copyright © 2026 bigww41。[MIT](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/LICENSE)，随附 `licenses/XiaoGitPlus-LICENSE.txt`。 |
| [CPython 3.11.9 Windows x64 嵌入式发行版](https://www.python.org/downloads/release/python-3119/) | 运行本地翻译脚本，配置隔离模块搜索路径。 | [Python Software Foundation 许可及随附声明](https://github.com/python/cpython/blob/v3.11.9/LICENSE)，见运行时根目录 `LICENSE.txt`。 |
| [CTranslate2 4.9.0](https://github.com/OpenNMT/CTranslate2/tree/v4.9.0) | 使用 Windows x64 wheel 的 CPU INT8 推理路径，省去不参与推理的模型转换等模块。 | SYSTRAN 与 The OpenNMT Authors，[MIT](https://github.com/OpenNMT/CTranslate2/blob/v4.9.0/LICENSE)，见 `licenses/CT-LICENSE.txt`。 |
| [SentencePiece 0.2.1](https://github.com/google/sentencepiece/tree/v0.2.1) | 英文分词、模型结果解码，省去部分训练资源和源代码封装。 | Google LLC，[Apache License 2.0](https://github.com/google/sentencepiece/blob/v0.2.1/LICENSE)，见 `licenses/SP-LICENSE.txt`。 |
| [Argos Translate 英译中 1.9 模型包](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel) | 使用 OPUS-MT 模型权重、词表及 SentencePiece 模型。以上文件保持原样，未打包不使用的 Stanza 资源。 | 原始 OPUS 模型采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。作者 Jörg Tiedemann、Santhosh Thottingal。见 [OPUS-MT – Building open translation services for the World，EAMT 2020](https://aclanthology.org/2020.eamt-1.61/) 及 `translate-en_zh-1_9/README.md`。 |

### Windows 本机翻译

轻量版和全量版在构建时装入推理库和模型，首次翻译只解压本机资源。使用时无需连接模型站点或 PyPI。

* [Intel OpenMP 2025.3.0.640](https://www.nuget.org/packages/intelopenmp.redist.win/2025.3.0.640) 提供原样分发的 `libiomp5md.dll`。Copyright (C) 1997-2025, Intel Corporation. All rights reserved. 完整许可和第三方声明见 `licenses/Intel-OpenMP-LICENSE.txt` 和 `licenses/Intel-OpenMP-THIRD-PARTY.txt`。构建脚本核对 NuGet 包、DLL 和许可文件，并确认 DLL 与 CTranslate2 所需的版本逐字节一致。
* 上述第三方声明另引用 [oneTBB 2022.3.0.380](https://www.nuget.org/packages/inteltbb.redist.win/2022.3.0.380) 的声明，随附 `licenses/Intel-oneTBB-LICENSE.txt` 和 `licenses/Intel-oneTBB-THIRD-PARTY.txt`。没有单独打包 oneTBB 运行库。
* OPUS-MT 使用 CPU。全量版的混元模型可使用 Vulkan。两者均不使用 NVIDIA cuDNN，未打包 `cudnn64_9.dll`。
* `vcruntime140*.dll` 由系统安装的 [Microsoft Visual C++ x64 运行库](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) 提供。

### Linux x86-64

Linux 版由 `linux/runtime.py` 组装，随包提供翻译和版面分析依赖。`linux/server.py` 使用 Python 标准库和本机浏览器。以下路径相对于 Linux 运行时目录。

* Python Software Foundation 的 CPython 3.11.16 来自 [Astral python-build-standalone 20260924](https://github.com/astral-sh/python-build-standalone/releases/tag/20260924)。保留解释器与标准库，省略包管理器、开发工具及可选图形库。许可和第三方声明见 `python/lib/python3.11/LICENSE.txt` 与 `licenses/python/`。
* [CTranslate2 4.9.0](https://pypi.org/project/ctranslate2/4.9.0/) 和 [SentencePiece 0.2.1](https://pypi.org/project/sentencepiece/0.2.1/) 使用 Linux 官方 wheel。作者和许可同上，原文见 `licenses/CT-LICENSE.txt` 和 `licenses/SP-LICENSE.txt`。CTranslate2 随附的 [GNU libgomp](https://gcc.gnu.org/onlinedocs/libgomp/Copying.html) 适用 GPLv3 和 GCC 运行库例外，见 `licenses/COPYING3`、`licenses/COPYING.RUNTIME`。版本及来源说明见 `licenses/NOTICE.txt`。
* 两版共用上表所列 OPUS-MT 模型和 XiaoGitPlus 翻译流程。版本、作者、修改说明和模型许可见 `licenses/NOTICE.txt` 与 `licenses/XiaoGitPlus-LICENSE.txt`。

## 两版共用的 PDF 组件

PDF.js 及配套资源打包在 `assets/pdfjs-6.5.438.zip`，可由根目录的构建脚本展开。各组件保留原协议，项目的 MITNC-1.0 不适用于它们。下列 PDF.js 路径相对于阅读站点 `app/pdf/`。

* [Mozilla PDF.js 6.5.438](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438) 用于渲染论文，主模块和工作线程分别为 `pdf.mjs`、`pdf.worker.mjs`。PDF.js 使用 [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)，见 `LICENSE-PDFjs.txt`。
* 字符映射采用 Adobe CMap 资源，条款见 `cmaps/LICENSE`。标准字体中的 Foxit 字体由 PDFium Authors 提供，见 `standard_fonts/LICENSE_FOXIT`。该包内的 Liberation Sans 依照 Red Hat 随附的 GPL v2 及字体例外条款，见 `standard_fonts/LICENSE_LIBERATION`。ICC 色彩配置文件采用 CC0 1.0，见 `iccs/LICENSE`。
* `wasm/` 包含 JBIG2、OpenJPEG、qcms 和 QuickJS 的配套资源。各实现和 PDF.js 封装分别保留许可，包括 PDFium 与相关贡献者的声明、BSD、Apache 2.0 和 MIT 条款。逐项原文见该目录内 `LICENSE_JBIG2`、`LICENSE_OPENJPEG`、`LICENSE_QCMS`、`LICENSE_QUICKJS` 及四份 `LICENSE_PDFJS_*` 文件。
* 本版用 [pypdfium2 5.16.1](https://pypi.org/project/pypdfium2/5.16.1/) 提取可选择文字、插图位置和表格边框。pypdfium2 由其贡献者按 Apache-2.0 / BSD-3-Clause 提供。内含 [PDFium 161.0.8216.0](https://pdfium.googlesource.com/pdfium/+/refs/heads/main/LICENSE)，Copyright 2014 The PDFium Authors，采用 BSD 类许可。构建脚本 `translate/pdf_deps.py` 保留完整 wheel。许可及依赖声明都在 `pypdfium2-5.16.1.dist-info/licenses/`，Windows 位于翻译目录的 `lib/` 下，Linux 位于 `python/lib/python3.11/site-packages/` 下。请保留整个许可目录。
* 发行版将独立实现的 `translate/layout_public.py` 安装为运行时入口 `pdf_layout.py`，测试入口为 `translate/verify_layout_public.py`。同名的旧版源码 `translate/pdf_layout.py` 和旧测试 `translate/verify_pdf.py` 单独采用 [AGPL-3.0-only](https://opensource.org/license/agpl-3.0)，许可全文见 `translate/licenses/AGPL-3.0.txt`。旧脚本使用 Artifex 的 [PyMuPDF 1.28.2](https://pypi.org/project/pymupdf/1.28.2/) 和 [MuPDF](https://artifex.com/licensing)。0.8.0 的 Windows 和 Linux 发行包均未包含旧脚本及其依赖。

本说明用于定位各组件及其上游条款。随附的完整许可、版权和例外声明请与对应组件一并保留。

## 全量版额外组件

全量版内嵌腾讯 [Hy-MT2-1.8B-1.25Bit-GGUF](https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF)，使用 [Sdcb.HyMT2Sharp](https://www.nuget.org/packages/Sdcb.HyMT2Sharp/2.0.0) 及 .NET 运行时。原始权重和推理库均保留各自的 Apache 2.0 许可。.NET 运行时保留 MIT 和第三方声明。完整文本见 hy7/licenses，解压后见 hy/licenses。

* 腾讯模型来自[官方仓库固定版本](https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF/tree/3f2fe202e781633b8c0210a88e6961719e76213e)，权重未修改，Copyright (C) 2026 Tencent。文件校验值及出处见 `hy/licenses/NOTICE.txt`。
* [Sdcb.HyMT2Sharp](https://github.com/sdcb/HyMT2Sharp/tree/6909941c57e61b6623eb64d14b4b18b31fbae959) 由 sdcb 提供。项目参考其推理示例，增加术语提示、分段、校验、回退与进程通信。
* .NET 10.0.8 运行时由 .NET Foundation 及贡献者提供，分别使用 [Windows x64](https://www.nuget.org/packages/Microsoft.NETCore.App.Runtime.win-x64/10.0.8) 和 [Linux x64](https://www.nuget.org/packages/Microsoft.NETCore.App.Runtime.linux-x64/10.0.8) 平台包，裁剪后随独立程序分发。原文见 `hy/licenses/dotnet-LICENSE.txt` 与 `hy/licenses/dotnet-THIRD-PARTY-NOTICES.txt`。

# 小研书专业词表 · 来源与使用说明

本版共 2,311 个不同英文词头，其中 2,102 条来自四份开放资源，209 条来自小研书领域补充词表。学科分类包括计算机 757 条、人工智能 507 条、地质学 602 条、水文学 286 条、水文地质 159 条。分类由小研书整理，按英文去重后每个词头只列一条。这些词条与程序原有术语存在重叠，不应把两边数量直接相加。

## 國家教育研究院开放资料显名声明

提供机关为國家教育研究院。以下三份英文与中国大陆译名对照资料均取 2024 年 7 月 8 日 CSV 版本。

| 资源和出处 | 选录条数 | 来源编号 |
|---|---:|---|
| [國家教育研究院-兩岸對照名詞-地質學學術名詞](https://data.gov.tw/dataset/15272) | 607 | naer15272 |
| [國家教育研究院-兩岸對照名詞-計算機學術名詞](https://data.gov.tw/dataset/15275) | 740 | naer15275 |
| [國家教育研究院-地理學名詞-兩岸地理學學術名詞](https://data.gov.tw/dataset/15253) | 287 | naer15253 |

此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。

[政府資料開放授權條款第 1 版](https://data.gov.tw/license)

小研书从英文名称与中国大陆译名栏选词，清理词性、符号和部分缩写，按学科归类。计算机侧重术语短语，地理学仅选收水文等有关词条。来源机构未参与本项目的翻译与审定。

## Google 机器学习词表

由 Google 提供的 [Machine Learning Glossary](https://developers.google.com/machine-learning/glossary?hl=en) 与 [机器学习术语表](https://developers.google.com/machine-learning/glossary?hl=zh-cn)，页面标注更新日期均为 2026 年 12 月 11 日。依 [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) 使用。来源编号 gml，共 468 条。

以相同章节标识匹配两种语言的词头，筛选歧义词并整理缩写、格式和常见领域译法，未采集释义或示例。原表存在与机器学习上下文不符的译名，部分英文词头的中文已由本项目修订。

## 小研书补充及适用范围

来源编号 xys 共 209 条，主要补充地下水动力学、流量、模型验证和计算机论文中的常用表达。本项目原创部分适用项目 LICENSE。第三方来源保留各自的开放条款，不受项目原创代码许可的额外限制。再发布时保留本说明和 sources.json。

词表是辅助阅读资料。单一译法可能只适用于特定专业，机器翻译仍可能出错。应按学科、上下文和原文核对，避免脱离语境强制替换短词。

## 构建与核验

glossary.tsv 使用 UTF-8，无 BOM 和表头。四列依次为英文词头、简体中文译法、学科、来源编号，以制表符分隔。sources.json 提供来源对应关系、许可、链接及选录数量。重建脚本 build.py、补充词表 extra.txt 和核验脚本 verify.py 供开发者使用，无需随应用运行。

在包含脚本和 extra.txt 的单独目录中，以 Python 3.10 或更高版本运行下列命令。重新构建会按需从上述来源获取三份开放 CSV 和两种语言的术语表，生成文件写在脚本所在目录。上游资源可能更新，请在临时目录比较结果，核对来源、许可、日期和译名后再采用。

    python -m pip install beautifulsoup4 requests
    python -X utf8 build.py
    python -X utf8 verify.py

2026 年 12 月 28 日整理的 glossary.tsv 的 SHA-256 为 4f356a6671871b82aa832699b31e7c0b0eb613e2629a0f3b4bcd2779b297473b。
