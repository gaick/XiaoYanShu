# 小研书本机翻译引擎

这是 Windows x64 版的离线英译中子进程。打包工具把整个 `portable/` 嵌入应用，使用时无需安装 Python、配置密钥或连接网络。系统需具备 Microsoft Visual C++ x64 运行库。原机已验证可用。

## 重建

在 Windows x64、Python 3.11 以上且有 pip 和 curl.exe 的构建环境中，从本目录执行以下命令。下载和解包都在此目录完成，不安装或修改本机 Python 包。

    python build.py
    python verify.py
    python verify_pdf.py

构建脚本通过 Python 官方站、PyPI 和 Argos Translate 下载五个文件，逐一核验 SHA256，已验证的缓存可离线复用。分段下载中断可直接重新运行。需要从零构建时，将本目录下的脚本、terms.tsv、supplement.tsv 及 licenses 文件夹复制到一个新空目录即可。请打包生成的 portable 目录，勿把 cache、trial、samples 或临时诊断文件分发给用户。

CTranslate2 只使用 CPU INT8 文本推理路径，未使用权重转换、模型训练或数组转换模块，因而不需要 NumPy、PyYAML 或完整 Argos Translate。运行时按相对路径读取模型，避免中文用户名导致原生库的路径解码问题。具体版本与模型许可见 licenses/NOTICE.txt。

## 调用

工作目录为 portable，标准输入输出使用 UTF-8 JSON Lines。由宿主负责关闭输入管道，进程会在 EOF 后退出。首批请求加载模型，后续请求复用。

    python.exe -I -u worker.py
    {"id":"t1","texts":["Groundwater levels vary with rainfall."]}

收到响应时按原次序读取 texts 列表。失败时 ok 为 false 并提供 error。purpose 取 title、abstract 或 pdf，缺省使用 title。轻量版统一使用 OPUS。全量版摘要和 PDF 由 term_engine.py 调用本机 hy/HyWorker.exe，建议每批不超过 6 段。backend 按批区分 opus、hy-vulkan、hy-cpu、mixed-vulkan、mixed-cpu 和 fallback。进程不保存用户输入和译文，不访问外部服务。

terms.tsv 使用制表符分隔原词与译文。supplement.tsv 另有第三列来源编号，见 lex7/sources.json。被模型遗漏或重复的临时代号会触发一次普通翻译回退。超过长度预算的原文先分句，再从标点或空白处切块。遇到无法可靠解码的片段会保留原文。机器翻译主要用于快速浏览，论文引用、专业术语、化合物名称、公式及数值需回看原文。

## PDF 版面识别

在 portable 目录启动独立进程，每份 PDF 调用一次。进程不联网，读取本机文件，用 PyMuPDF 1.28.2 提取可选择的文字和位置，不修改原文，不执行文档内嵌脚本。运行时包已附 licenses/AGPL-3.0.txt 和版本信息。PyMuPDF 及 MuPDF 采用 GNU AGPL v3 或 Artifex 商业授权。本项目的独立版面工具及配套测试采用 AGPL-3.0-only，未附商业授权。对外分发软件或提供网络服务前，请按照实际使用方式核对许可证及源码提供义务。

    python.exe -I -u pdf_layout.py "D:\文献\论文.pdf"

标准输出为一行 UTF-8 JSON。成功时 ok 为 true，pages 与原 PDF 一一对应。每页 w、h 为显示页面宽高，blocks 为按阅读顺序排列的英文段落，每个段落带 text、size、bold、x、y、w、h 和 lines。lines 数组的每项为原文一行的左、上、宽、高。所有位置采用页面可见裁切框左上角为原点，单位为点。渲染时按实际显示宽高和 w、h 的比例缩放，遮盖原文以 lines 为准，避免盖到相邻列和图件。页面没有可译内容时 blocks 为空。失败时 ok 为 false，error 为中文说明。

版面识别按基线、字号和栏宽重组文本，尝试保留独立公式、图表内容、代码、页眉页脚、署名和参考文献，并翻译图题、表题和附录。行内公式只提取到 Unicode 文本，复杂的上下标、跨页断词、纵排与不规则分栏会有误差，须对照原文。扫描件需要先做 OCR。单次限制为 512 页、300 MB 文件、16 MiB 输出。

verify_pdf.py 自动生成带有中文路径的测试文件，另可读取 samples 下同名的开放论文进行回归测试。

- [Mapping groundwater-dependent ecosystems using a high-resolution global groundwater model](https://hess.copernicus.org/articles/29/2153/2025/hess-29-2153-2025.pdf)
- [A comprehensive framework for stochastic calibration and sensitivity analysis of large-scale groundwater models](https://hess.copernicus.org/articles/28/2661/2024/hess-28-2661-2024.pdf)

## 重叠水印与正文

解析器按图片位置、原始尺寸、跨页出现次数和连续正文分布辨别背景。具有正文水印的页面返回 watermark 标记，阅读器会额外渲染一份保留背景、跳过文字绘制的画面。仅在译文生成后替换对应行。普通插图、独立公式和表格仍由版面保护规则处理。

运行 `python translate/verify_pdf.py` 可检查自动构造的水印、插图、公式和分栏样本。要复核真实论文，可在命令后附加本机 5043.pdf 路径。用例来自 [JUBES 34(5)，DOI 10.29196/jubes.v34i5.7041](https://doi.org/10.29196/jubes.v34i5.7041)。测试不会在线下载或打包论文。
