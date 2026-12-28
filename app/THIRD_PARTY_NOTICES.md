# 小研书 0.7.0 第三方组件与来源说明

本项目原创部分采用 **MIT + NO CLAUDE License（MITNC-1.0）**，以随附的 [LICENSE](LICENSE-XiaoYanShu.txt) 为准。许可模板见 [The Shop 发布的 MITNC-1.0 原文](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。第三方代码、数据、模型、图片、字体和可选组件分别保留各自的许可和署名。

轻量版和全量版均支持双语 PDF 阅读器和本地翻译。仓库提供两版源码和构建方法。Windows 推理组件和模型在本机构建时取得。

## 论文发现与界面

| 来源 | 项目中的用途及改动 | 许可与署名 |
| --- | --- | --- |
| [小 Git 书增强版 XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus/tree/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42)，基于 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) | `app/recommend.js` 把项目排序、兴趣权重和相邻位置调整适配到论文 DOI、期刊、主题、被引数及阅读记录。原实现和对应行号见 `app/NOTICE-XiaoGitPlus.txt`。 | Copyright © 2026 bigww41。[MIT](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/LICENSE)，全文保留于 `app/LICENSE-XiaoGitPlus.txt` 和推荐脚本。 |
| [Lucide Static 0.468.0](https://www.npmjs.com/package/lucide-static/v/0.468.0) | 从图标集中选取 SVG 路径，供主站和可选阅读界面的按钮、工具栏与导航使用。 | [Lucide 许可](https://github.com/lucide-icons/lucide/blob/0.468.0/LICENSE)为 ISC，含源自 [Feather](https://github.com/feathericons/feather/blob/main/LICENSE) 的 MIT 部分。署名 Cole Bemis（2013–2022）及 Lucide Contributors（2022）。随附 `app/LICENSE-Lucide.txt`。 |

## 题录、全文与图片

* [OpenAlex](https://help.openalex.org/data/licenses/) 提供题录、期刊、被引数、主题和开放版本线索。OpenAlex 自身的数据采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，各论文版本的许可另行标注。
* [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) 提供 DOI 题录和摘要补充。Crossref 提醒，部分摘要仍由作者或出版机构持有版权。
* 论文摘要、全文、图表和用户打开的 PDF 均按原作及具体版本的许可使用。能够打开某个链接不代表获得了转载或再分发权限。本文和项目根许可不授予这些内容的额外权利。
* 卡片配图来自 [Unsplash](https://unsplash.com/license)、[USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)、[NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) 和 [Wikimedia Commons](https://commons.wikimedia.org/)。标题、作者、来源和使用条件逐张列在源码包根目录的 IMAGE_CREDITS.md。主题配图用于学术浏览，不能当作所配论文的图件或实证依据。

## Windows 宿主

* `desktop` 使用系统中的 .NET Framework 4.8、Windows Forms 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 显示本地页面与 PDF。系统运行时由 Microsoft 提供。构建脚本使用 Windows 的 C# 编译器和 curl 下载所需 SDK。
* [Microsoft.Web.WebView2 1.0.4022.49](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4022.49) 提供 Core、WinForms 托管程序集及 x64 WebView2Loader。SDK 的 `LICENSE.txt` 为 Microsoft Corporation 的三条款 BSD 许可，`NOTICE.txt` 同时列明 ANTLR3.Runtime 3.5.2-rc1、StringTemplate4 4.0.9-rc1 等第三方声明。该版本的两份原文均随程序嵌入，首次运行时写入 `%LOCALAPPDATA%\XiaoYanShu\Runtime\1.0.4022.49\`，也可在对应 [NuGet 原包](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4022.49/microsoft.web.webview2.1.0.4022.49.nupkg) 根目录查阅。

## 可选离线英译中

含模型的构建在首次翻译时将运行时解压至 `%LOCALAPPDATA%\XiaoYanShu\Translate\<组件版本>\`。下表文件名相对于该目录。源代码中的组件说明位于 `translate/licenses/`。

| 来源 | 项目中的用途及改动 | 许可与署名 |
| --- | --- | --- |
| [XiaoGitPlus 的 translate.py](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/translate.py) | `translate/worker.py` 在原翻译流程基础上增加 UTF-8 JSON Lines 通信、常驻进程、分句、专业词表和结果整理。 | Copyright © 2026 bigww41。[MIT](https://github.com/duanju9/XiaoGitPlus/blob/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42/LICENSE)，随附 `licenses/XiaoGitPlus-LICENSE.txt`。 |
| [CPython 3.11.9 Windows x64 嵌入式发行版](https://www.python.org/downloads/release/python-3119/) | 运行本地翻译脚本，配置隔离模块搜索路径。 | [Python Software Foundation 许可及随附声明](https://github.com/python/cpython/blob/v3.11.9/LICENSE)，见运行时根目录 `LICENSE.txt`。 |
| [CTranslate2 4.9.0](https://github.com/OpenNMT/CTranslate2/tree/v4.9.0) | 使用 Windows x64 wheel 的 CPU INT8 推理路径，省去不参与推理的模型转换等模块。 | SYSTRAN 与 The OpenNMT Authors，[MIT](https://github.com/OpenNMT/CTranslate2/blob/v4.9.0/LICENSE)，见 `licenses/CT-LICENSE.txt`。 |
| [SentencePiece 0.2.1](https://github.com/google/sentencepiece/tree/v0.2.1) | 英文分词、模型结果解码，省去部分训练资源和源代码封装。 | Google LLC，[Apache License 2.0](https://github.com/google/sentencepiece/blob/v0.2.1/LICENSE)，见 `licenses/SP-LICENSE.txt`。 |
| [Argos Translate 英译中 1.9 模型包](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel) | 使用 OPUS-MT 模型权重、词表及 SentencePiece 模型。以上文件保持原样，未打包不使用的 Stanza 资源。 | 原始 OPUS 模型采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。作者 Jörg Tiedemann、Santhosh Thottingal。见 [OPUS-MT – Building open translation services for the World，EAMT 2020](https://aclanthology.org/2020.eamt-1.61/) 及 `translate-en_zh-1_9/README.md`。 |

Windows 上游二进制包还可能包含独立厂商提供的运行库。CTranslate2 官方 wheel 中的 `libiomp5md.dll` 属于 [Intel OpenMP 运行库](https://www.intel.com/content/www/us/en/docs/dpcpp-cpp-compiler/developer-guide-reference/2025-1/openmp-support-libraries.html)，`cudnn64_9.dll` 来自 [NVIDIA cuDNN](https://docs.nvidia.com/cudnn/reference/eula/)。Python 嵌入式包中的 `vcruntime140*.dll` 来自 [Microsoft Visual C++ 运行库](https://learn.microsoft.com/visualstudio/releases/2022/redistribution)。OPUS-MT 在 CPU 上运行，混元组件可使用 Vulkan。上述厂商文件以各自适用的条款为准，重新打包前请按实际文件和版本核对。

## 两版共用的 PDF 组件

PDF.js 及配套资源打包在 `assets/pdfjs-6.5.438.zip`，可由根目录的构建脚本展开。各组件保留原协议，项目的 MITNC-1.0 不适用于它们。下列 PDF.js 路径相对于可选站点 `app/pdf/`。

* [Mozilla PDF.js 6.5.438](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438) 用于渲染论文，主模块和工作线程分别为 `pdf.mjs`、`pdf.worker.mjs`。PDF.js 使用 [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)，见 `LICENSE-PDFjs.txt`。
* 字符映射采用 Adobe CMap 资源，条款见 `cmaps/LICENSE`。标准字体中的 Foxit 字体由 PDFium Authors 提供，见 `standard_fonts/LICENSE_FOXIT`。该包内的 Liberation Sans 依照 Red Hat 随附的 GPL v2 及字体例外条款，见 `standard_fonts/LICENSE_LIBERATION`。ICC 色彩配置文件采用 CC0 1.0，见 `iccs/LICENSE`。
* `wasm/` 包含 JBIG2、OpenJPEG、qcms 和 QuickJS 的配套资源。各实现和 PDF.js 封装分别保留许可，包括 PDFium 与相关贡献者的声明、BSD、Apache 2.0 和 MIT 条款。逐项原文见该目录内 `LICENSE_JBIG2`、`LICENSE_OPENJPEG`、`LICENSE_QCMS`、`LICENSE_QUICKJS` 及四份 `LICENSE_PDFJS_*` 文件。
* 本机版面解析脚本 `pdf_layout.py` 及其测试 `verify_pdf.py` 单独采用 [GNU AGPL-3.0-only](https://www.gnu.org/licenses/agpl-3.0.html)。它以独立进程读取 PDF，提取文字和位置，不修改原文。其依赖 [PyMuPDF 1.28.2](https://pypi.org/project/pymupdf/1.28.2/) 和 [MuPDF](https://mupdf.com/) 由 Artifex Software, Inc. 提供。该可选构建使用 [GNU AGPL v3](https://github.com/pymupdf/PyMuPDF/blob/1.28.2/COPYING)，未附 Artifex 商业许可。许可原文见相应组件包内的 `licenses/AGPL-3.0.txt` 和 `lib/pymupdf-1.28.2.dist-info/COPYING`。

本说明用于定位各组件及其上游条款。随附的完整许可、版权和例外声明请与对应组件一并保留。

## 全量版额外组件

全量版内嵌腾讯 [Hy-MT2-1.8B-1.25Bit-GGUF](https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF)，使用 [Sdcb.HyMT2Sharp](https://www.nuget.org/packages/Sdcb.HyMT2Sharp/2.0.0) 及 .NET 运行时。原始权重和推理库均保留各自的 Apache 2.0 许可。.NET 运行时保留 MIT 和第三方声明。完整文本见 hy7/licenses，解压后见 hy/licenses。

小研书离线精译组件（Windows x64）

Hy-MT2-1.8B-1.25Bit-GGUF
Copyright (C) 2026 Tencent. All rights reserved.
https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF/tree/3f2fe202e781633b8c0210a88e6961719e76213e
The unmodified model file is separately distributed under Apache-2.0.
See Hy-MT2-LICENSE.txt for the full copyright and license.
File: Hy-MT2-1.8B-1.25Bit.gguf
SHA-256: cc497fe8f033b52b3b8b00a7669e9661435432f9d4cd43f7ed24400c01507a93

Sdcb.HyMT2Sharp 2.0.0 (sdcb)
https://www.nuget.org/packages/Sdcb.HyMT2Sharp/2.0.0
https://github.com/sdcb/HyMT2Sharp/tree/6909941c57e61b6623eb64d14b4b18b31fbae959
Apache License 2.0. See HyMT2Sharp-LICENSE.txt.
The library is included via the .NET self-contained publish process.
The local translation loop uses the upstream inference example as a reference.
The host adds prompt construction, terminology hints, chunking, model fallback,
decimal checks and a JSON Lines input/output protocol.

Microsoft .NET runtime for Windows x64
Copyright (c) .NET Foundation and Contributors.
https://www.nuget.org/packages/Microsoft.NETCore.App.Runtime.win-x64/10.0.8
https://github.com/dotnet/runtime
Redistributed in trimmed, single-file form. See dotnet-LICENSE.txt (MIT)
and dotnet-THIRD-PARTY-NOTICES.txt for additional attribution.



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
