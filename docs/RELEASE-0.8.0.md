按系统和阅读习惯**只下载一份**。四个版本都带翻译模型、术语查询、论文检索和双栏 PDF 阅读器，不用安装 Python。下方的 Source code 供开发者使用。

| 系统 | 日常刷论文 · Lite | 精读摘要和全文 · Full |
| --- | --- | --- |
| Windows x64 | [下载 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Windows-x64-Lite.exe) | [下载 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/XiaoYanShu-Linux-x64-Full.tar.gz) |

轻量版用 OPUS-MT 处理标题、摘要和正文。全量版多带约 462 MB 的混元 Hy-MT2 权重，标题依然用 OPUS-MT，摘要和 PDF 正文优先用混元。CPU 精译会慢一些，Windows 可尝试 Vulkan 加速。

### Windows

双击 EXE。需要 .NET Framework 4.8、[WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) 和 [Visual C++ x64](https://aka.ms/vs/17/release/vc_redist.x64.exe)。首次翻译从 PyPI 下载约 20 MB，校验后缓存 OpenMP 运行库。离线时可提前将[官方 wheel](https://files.pythonhosted.org/packages/c8/c3/99c3155ac369fde882f53333558ff89aabcee910140318c2338bd1256d5b/ctranslate2-4.9.0-cp311-cp311-win_amd64.whl)原名放在 EXE 旁。EXE 未做代码签名，请核对来源及校验值。

### Linux

推荐 Ubuntu 24.04 x86-64 桌面环境。在下载目录执行以下命令，全量版将两处 `Lite` 改为 `Full`。

```sh
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

保留终端，程序会在默认浏览器打开本机页面。若浏览器没有自动打开，可用 `./XiaoYanShu --no-browser` 获取临时链接，请勿分享。退出时按 Ctrl+C。

### 数据与阅读

检索新文献需要联网。书架、翻译和 PDF 解析留在本机。两平台均改用 PDFium 提取正文，扫描件暂不支持 OCR。译文用于辅助阅读，引用前请核对原文。订阅论文仍需相应权限。

[校验值](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.0/SHA256SUMS.txt) · [使用说明](https://github.com/gaick/XiaoYanShu/blob/v0.8.0/使用说明.md) · [原理与两版实测](https://github.com/gaick/XiaoYanShu/tree/v0.8.0#compare) · [组件、模型与引用许可](https://github.com/gaick/XiaoYanShu/blob/v0.8.0/THIRD_PARTY_NOTICES.md)
