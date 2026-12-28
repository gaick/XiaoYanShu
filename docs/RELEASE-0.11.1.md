按系统选一份即可。**轻量版适合看标题、筛摘要，全量版适合读英文全文。** 四个包都能离线翻译本地 PDF，不需要安装 Python 或填写 API Key。下方的 Source code 是源码。

| 系统 | 日常刷论文 · Lite | 精读摘要和全文 · Full |
| --- | --- | --- |
| Windows x64 | [下载 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Lite.exe) | [下载 EXE](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载 tar.gz](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/XiaoYanShu-Linux-x64-Full.tar.gz) |

轻量版用 OPUS-MT 处理标题、摘要和正文。全量版多带约 462 MB 的混元 Hy-MT2 权重，标题依然用 OPUS-MT，摘要和 PDF 正文优先用混元。CPU 精译会慢一些，Windows 可尝试 Vulkan 加速。

### 从 v0.8.1 更新

关闭旧版，下载新版运行。书架和已有阅读记录保存在本机。下一次可以在「设置 → 软件更新」里检查、下载和安装同系统、同类型的版本。

- **PDF 选句**　按住右键拖选原文或译文，可结合上下文提问或重译。切换标签会保留两种结果。
- **AI 对话**　按论文保存选句、页码、提问和回复。支持检索、追问、跳回原文，以及删除单条或整篇对话。
- **记住密钥**　在「设置 → AI 助手 → 模型连接」里勾选并保存。默认只在本次运行使用，旧版未保存的密钥需填写一次。Windows 用当前账户加密，Linux 需要 libsecret 和可用的系统钥匙串。
- **找全文**　首页新增「仅 PDF」，失效链接会尝试其他开放来源。需要订阅的论文仍需通过相应渠道获取。
- **推荐和设置**　推荐结合相似论文、阅读反馈和主题多样性。设置改为独立页面，可分开管理翻译、推荐、对话和缓存。

调用外部模型时，可在发送前核对选句和将要分享的原文片段。模型服务可能收费。已有对话和记住的密钥不会随文库备份导出。

### Windows

双击 EXE。需要 .NET Framework 4.8、[WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) 和 [Visual C++ x64](https://aka.ms/vs/17/release/vc_redist.x64.exe)。首次打开本地英文 PDF 时，等待程序在本机解压即可。无需另下翻译组件。EXE 未做代码签名，请核对来源及校验值。

### Linux

推荐 Ubuntu 24.04 x86-64 桌面环境。在下载目录执行以下命令，全量版将两处 `Lite` 改为 `Full`。

```sh
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

保留终端，程序会在默认浏览器打开本机页面。若浏览器没有自动打开，可用 `./XiaoYanShu --no-browser` 获取临时链接，请勿分享。退出时按 Ctrl+C。

### 数据与阅读

检索新文献需要联网。书架、翻译和 PDF 解析留在本机。两平台均使用 PDFium 提取正文，扫描件暂不支持 OCR。译文用于辅助阅读，引用前请核对原文。

[校验值](https://github.com/gaick/XiaoYanShu/releases/download/v0.11.1/SHA256SUMS.txt) · [使用说明](https://github.com/gaick/XiaoYanShu/blob/v0.11.1/使用说明.md) · [原理与两版实测](https://github.com/gaick/XiaoYanShu/tree/v0.11.1#compare) · [组件、模型与引用许可](https://github.com/gaick/XiaoYanShu/blob/v0.11.1/THIRD_PARTY_NOTICES.md)
