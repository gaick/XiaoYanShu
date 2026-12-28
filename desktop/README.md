# 小研书 0.11.1 · Windows x64 宿主

[下载 Windows 轻量版](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Lite.exe) · [下载 Windows 全量版](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Full.exe) · [SHA256SUMS.txt](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/SHA256SUMS.txt) · [Linux 下载与运行](../README.md#start)

**下载一个 EXE，双击打开。** 轻量版和全量版都内置翻译模型、Python 和 Intel OpenMP。首次使用只需等待本机解压。即使没有网络，也可以从侧栏选择「打开 PDF」翻译本地英文论文。检索和更新论文仍需联网。

系统需要 [Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)、[Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe) 和 .NET Framework 4.8。已有这些组件的电脑无需重复安装。

两版 EXE 均内置 CPython、OPUS-MT、PDF.js 与 pypdfium2 5.16.1。全量版还包含腾讯混元 Hy-MT2 量化模型和本机推理程序。软件从内嵌资源加载界面，Windows 版不监听端口。检索请求由本机发出，外部链接交给系统默认浏览器。

## 模型连接

[ModelConnection.cs](ModelConnection.cs) 在同一进程的主页和 PDF 窗口间共享本次连接。设置时启动独立 Python 子进程，通过标准输入输出调用与 Linux 共用的 [model_client.py](../linux/model_client.py)。勾选「记住密钥」后，[ModelVault.cs](ModelVault.cs) 使用 [DPAPI](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata) 的 CurrentUser 范围加密密钥、服务商、接口地址与模型名。密文写入 %LOCALAPPDATA%\XiaoYanShu\Credentials\model.v1.dpapi，不依赖 EXE 路径和版本号。重启后读取连接状态不会访问模型服务。点「移除密钥」会停止该子进程并删除密文。仅在用户确认提问或重译后，所选文字和预览中的原文才发给指定服务。详见[使用示例](../使用说明.md#记住模型密钥)。

## 升级和使用

[软件更新](Updates.cs)从固定仓库读取最新稳定版及对应系统、版本类型的安装包信息。文件校验通过后，用户再次确认才会替换并重启。检查更新不会安装较旧版本。

* 主窗口标题显示轻量版或全量版及版本号。主站沿用原有 WebView2 数据目录，保留收藏、阅读记录和文档缓存。已解压的翻译组件与新版内嵌包一致时可直接复用。
* 主站和双语阅读器共用内嵌的中文排版脚本，分别在各自的本地来源中加载。中文译文默认省略参考文献序号，对照阅读时可从英文原文核对引文。
* 基础构建使用 WebView2 原生 PDF 预览。未带翻译模型或版面解析组件时，点击“打开 PDF”也会直接显示原文。含离线模型的基础构建仍可翻译题名和摘要。
* 连续浏览时，前端按需请求下一页题录。宿主复用 HTTP 连接，不会因滚动而自行下载 PDF。每次加载新页都会产生本机联网流量，数据源的请求频率和配额也适用。仅浏览本地缓存或使用离线翻译无需腾讯云服务器。
* 关闭主窗口会取消尚未完成的检索，释放网络连接，并结束本次运行启动的翻译进程。只关闭 PDF 窗口时，主站仍可继续使用共享翻译进程。

拖动本机 PDF 到 EXE 图标即可阅读。命令行形式为 `XiaoYanShu-Windows-x64-Lite.exe "D:\Papers\article.pdf" 2`，末尾页码可省略。启动参数仅接收已下载的本机 PDF。网页消息不能直接传入路径。

## 翻译与阅读

* 含模型的版本首次翻译时，会将内置 Python、模型与许可文件解压到 `%LOCALAPPDATA%\XiaoYanShu\Translate\<版本标识>`。建议首次使用额外预留 500 MB（轻量版）或 1.5 GB（全量版）空间，后续相同版本复用该目录。翻译进程只通过本机管道通信，关闭程序时自动退出。
* 支持本地 PDF 及无需登录的公开 HTTPS 直链，单份上限 128 MB。软件检查文件格式后在单独的窗口中显示原文，不会上传本地 PDF。
* 两版均以 PDFium 提取文字、PDF.js 显示双栏。分析时，软件会在 `%LOCALAPPDATA%\XiaoYanShu\PdfWork` 写入一份随机命名的临时副本。分析结束或关闭窗口时会清除副本。若进程意外中止，可在退出程序后手动清理该目录。双语页面在 `PdfReaderProfile` 目录中保存独立的阅读状态。
* 原文预览使用另一独立 WebView2 隐私窗口，关闭网页脚本和应用消息接口，保留原生翻页、缩放、搜索、打印和保存工具。登录页、付费页面和普通网页可用默认浏览器查看。

## 构建

从项目根目录运行 `python build.py lite` 或 `python build.py full`，也可用 `python build.py both` 构建两版。开发机需要 Python 3.11+（含 pip）、curl.exe、Windows PowerShell、.NET Framework 4.8 和 Visual C++ x64 运行库。全量版构建另需 .NET 10 SDK。

根目录脚本先准备界面、配图和 PDF.js 资源，构建本地翻译运行时，运行翻译测试和 [PDFium 版面测试](../translate/verify_layout_public.py)，再打包。全量版还会编译混元进程并准备 `xys7/full`。首次构建请使用干净的工作目录。输出为 `outputs/XiaoYanShu-Windows-x64-Lite.exe` 或 `outputs/XiaoYanShu-Windows-x64-Full.exe`。

### 单独调试桌面宿主

先在根目录运行 `python build.py web`。若需测试翻译，请先运行 `python translate/build.py`。以下为开发选项。

让本目录与静态站点目录 `app`、翻译目录 `translate`、可选的 `app.ico` 图标文件位于同一层。在本目录打开 Windows PowerShell，运行以下命令。首次构建需要 Windows 自带的 `curl.exe` 访问 NuGet 下载 WebView2 SDK，后续可复用已校验的缓存。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -Output .\build\XiaoYanShu.exe
```

`-AppDir` 可指定其他静态站点目录，以 `index.html` 为入口。构建脚本会把该目录的资源递归打包，请仅在其中保留公开的前端资源。请勿将密钥、配置私档或构建产物放在站点目录下。`-Icon` 可替换图标。相对输出路径按当前 PowerShell 目录解析。不指定 `-Output` 时通常写入项目的 `outputs\小研书.exe`，建议显式指定目标文件。

**基础构建**使用 `-NoPdfLayout`。构建脚本不会编译 `PdfReader.cs`，也不会打包双语阅读站点、版面解析脚本或 PDFium。要保留离线翻译，请在 `..\translate\portable` 中准备包含 Python、`worker.py`、词表、依赖、模型和许可文件的翻译运行时，或用 `-RuntimeDir` 指定其目录。翻译资源按允许清单打包，使用独立的 `translator-basic.zip` 缓存。传入 `-NoTranslator` 或未找到完整翻译运行时会生成不含离线翻译的版本。

**发行构建**启用 `-RequireReader`。脚本检查 `PdfReader.cs`、PDF.js 主模块与工作线程、PDFium 依赖，以及打包后的 `pdf_layout.py`。该解析器来自 [translate/layout_public.py](../translate/layout_public.py)。双栏页面默认从 `app\pdf` 加载，可用 `-ReaderDir` 指定。全量构建还需 `-Full -RuntimeDir ..\xys7\full`。构建时从 Intel 的 NuGet 发行包提取 OpenMP，核对 DLL 和随附许可。发布前在仓库根目录运行 `.\desktop\verify-offline.ps1`，检查两个 EXE 在没有缓存且翻译进程禁用网络时能否翻译标题、摘要和 PDF 正文。

**能力检测**可由主站发送 `{type:"capabilities",id:"1"}`，宿主按原 ID 返回 `{type:"capabilities",id:"1",ok:true,version:"0.11.1",translation:true,pdfLayout:true,nativePdf:true}`。三个布尔值分别反映当前构建是否支持离线翻译、双语版面阅读和原文预览。

## 本地数据

* 页面始终使用同一个 WebView2 本地来源。阅读记录、收藏和缓存保存在 `%LOCALAPPDATA%\XiaoYanShu\Profile`。更新软件时请关闭旧窗口再替换 EXE。更改 EXE 文件名或移动文件不会清空本地阅读数据。
* WebView2 的 x64 加载器、Microsoft 许可与第三方声明保存在 `%LOCALAPPDATA%\XiaoYanShu\Runtime\1.0.4022.49`。SDK 二进制来自 Microsoft.Web.WebView2 1.0.4022.49，构建脚本校验 NuGet 包的 SHA-256。
* 题录检索的 `fetch` 通道仅允许请求 OpenAlex 和 Crossref 的 HTTPS `/works` 接口。独立的 PDF 通道每次跳转都重新检查地址。两者均不发送账号 Cookie。RIS 等本地导出可使用 Blob 下载，保存位置以 WebView2 的下载提示为准。

## 开发检查

以下选项可替代上方命令中的 `-Output .\build\XiaoYanShu.exe`。测试窗口均隐藏，使用独立的 `build\test-data` 配置。

* `-SelfTest` 会打开 `test` 中的专用页面并访问两家数据源各一条记录，同时测试域名限制、存储和下载。
* `-SelfTest -AppDir .\tests` 会联调两批真实翻译与 arXiv 阅读器，验证公开 PDF、拒绝普通 HTML 和不安全链接，返回网页收到的消息。
* `-Probe` 会启动打包后的实际站点，在 `build\probe.png` 生成首屏预览，报告加载报错，并在已内嵌模型时试译一句英文。该选项不自动打开 PDF。
* 如使用 `tests-reader` 测试夹具，先将要测试的论文另存为 `build\test.pdf`，复制 PDF.js 的 `pdf.mjs`、`pdf.worker.mjs`、`cmaps`、`standard_fonts` 和 `wasm` 目录或文件到测试夹具的 `pdf` 子目录，保留测试页面。运行 `-SelfTest -AppDir .\tests-reader` 可测试版面提取、文档哈希、翻译、IndexedDB 和原生预览。测试截屏写入 `build\reader-probe.png` 和 `build\pdf-probe.png`，运行日志写入 `build\reader-result.txt`。只有 SelfTest 构建支持页面主动请求截图和测试结果转发。

`build` 包含本机构建缓存、调试日志和测试资料，请勿分发。

## 许可

本项目原创代码的许可见根目录 `LICENSE`。第三方代码、模型、字体和其他资源保留各自的许可与署名，详见对应的许可文件。
