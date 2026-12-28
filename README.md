# <img src="app/logo.svg" width="32" alt=""> 小研书 XiaoYanShu

看了[小 Git 书](https://github.com/duanju9/XiaoGitPlus)之后，我就想，能不能像刷 GitHub 项目一样刷论文？

小研书就是这么来的。选几个感兴趣的方向，往下翻就能看最近发了哪些论文。英文标题会自动翻成中文，点进去可以对照着读摘要。想看全文的话，也能直接打开电脑里的 PDF，左边看原文，右边看译文。

<a id="start"></a>

## 下载 v0.8.1

<a id="compare"></a>

第一次用，建议先下**轻量版**。两版都能翻译 PDF 全文，不用装 Python，也不用申请 API Key。

| 系统 | 轻量版 Lite | 全量版 Full |
| --- | --- | --- |
| Windows x64 | [下载 EXE · 135 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Windows-x64-Lite.exe) | [下载 EXE · 577 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Windows-x64-Full.exe) |
| Linux x86-64 | [下载 tar.gz · 153 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Linux-x64-Lite.tar.gz) | [下载 tar.gz · 594 MiB](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/XiaoYanShu-Linux-x64-Full.tar.gz) |

只看标题的话，两版没区别，都用 OPUS-MT。经常读英文长文，可以下**全量版**。它多带了一个混元 Hy-MT2 模型，翻摘要和正文时优先用混元。从[之前的翻译对比](docs/BENCHMARKS.md)看，混元翻的长句通常更顺，不过只用 CPU 会慢不少。

**Windows** 下载后双击 EXE 就行。第一次翻译会花一点时间解压模型，断网也能翻本地 PDF。

<details>
<summary>Windows 版打不开，或提示「本地翻译进程提前退出」？</summary>

请检查电脑上有没有安装 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)、[Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe) 和 .NET Framework 4.8。

</details>

<details>
<summary>Linux 怎么启动？</summary>

需要 glibc 和桌面浏览器，在 Ubuntu 24.04 上测试过。打开下载目录，在终端里运行下面三行。全量版把两处 `Lite` 换成 `Full`。

```bash
tar -xzf XiaoYanShu-Linux-x64-Lite.tar.gz
cd XiaoYanShu-Linux-x64-Lite
./XiaoYanShu
```

界面会在默认浏览器里打开，程序跑在本机。用的时候保留终端窗口，退出时按 Ctrl+C。如果浏览器没打开，先按 Ctrl+C 退出，再运行 `./XiaoYanShu --no-browser`。终端会显示一个临时链接，只在自己的电脑上打开，别分享给别人。

</details>

[发布记录](https://github.com/gaick/XiaoYanShu/releases) · [文件校验值](https://github.com/gaick/XiaoYanShu/releases/download/v0.8.1/SHA256SUMS.txt) · [使用说明](使用说明.md)

## 刷论文

我平时看水文地质和计算机的论文，所以第一次打开，你大概会看到地下水和神经网络排在一起。点右上角的「主题」，换成自己的研究方向，再点「保存并更新」就行。

![小研书首页，地下水位、交通标志检测和图像分类的论文排在一起](docs/feed.png)

喜欢的论文可以点个赞，打算回头细读的可以先收藏。两种操作都会影响后面的推荐。想知道某篇为什么会出现在这里，点一下封面左下角的小标签。想按发表时间看，点侧栏的「最新论文」。

顶部搜索框查的是本机文库。想联网找论文，点左边的「辅助检索」。比如想看看有没有人用机器学习预测地下水位，可以搜 `"groundwater level" AND "machine learning"`，再按年份筛选。手头有 DOI 也可以直接搜。

有些论文只能看到摘要。遇到需要订阅的期刊，还是得通过学校、图书馆或出版社拿到全文。

## 读 PDF

点左边的「打开 PDF」选一篇论文。用 Windows 的话，还可以直接把文件拖到小研书的 EXE 上。

原文和译文会一起滚动。哪段翻得别扭，点一下就能放大对照。专业词拿不准就点「查术语」。比如搜 [drawdown](docs/glossary.png)，能查到「降深」，也能顺便查到 `drawdown cone`（降落漏斗）。

如果打开的是扫描件，得先做文字识别（OCR）。机翻偶尔会把否定词漏掉，引用前记得核对原文。

检索和更新论文需要联网。翻译和推荐都在本机完成，打开本地 PDF 不会把文件上传。

## 源码和致谢

想自己编译可以看[构建步骤](使用说明.md#源码与重建)。[工作原理](docs/MECHANISMS.md)里写了推荐怎么排、翻译怎么选模型，以及 PDF 里的中文怎么放回原来的位置。

感谢 [bigww41/xiaogit](https://github.com/bigww41/xiaogit) 和 [duanju9/XiaoGitPlus](https://github.com/duanju9/XiaoGitPlus)。小研书的[推荐算法](app/NOTICE-XiaoGitPlus.txt)和[本地翻译](translate/licenses/NOTICE.txt)改编自 XiaoGitPlus，相关代码保留[上游的 MIT 许可](app/LICENSE-XiaoGitPlus.txt)。

论文信息来自 [OpenAlex](https://openalex.org/) 和 [Crossref](https://www.crossref.org/)。卡片封面是按主题选的[配图](IMAGE_CREDITS.md)。[术语表来源](lex7/GLOSSARY_CREDITS.md)和[模型及第三方组件的许可](THIRD_PARTY_NOTICES.md)也整理在仓库里。

<a id="license"></a>

## 许可

小研书的原创部分采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。如需引用本项目，见 [CITATION.cff](CITATION.cff)。
