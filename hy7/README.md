# 小研书离线精译进程

## 构建

使用 Windows x64 和 .NET SDK 10.0.300。已验证使用 .NET 运行时版本 10.0.8，Sdcb.HyMT2Sharp 版本 2.0.0。项目使用 NuGet 包锁。构建需要联网访问 NuGet，首次取模型时还需访问 Hugging Face。在本目录运行以下命令。

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 -WithModel

运行时无须另装 .NET 或访问外网。发布目录中的 HyWorker.exe 是自包含程序，GGUF 文件作为独立模型资源交给宿主封装。分发时保留 licenses 下的声明及许可。省略 -WithModel 只构建程序。也可从 NOTICE 指向的腾讯官方版本获取权重并按其中的 SHA-256 校验。源码包不附带模型。

## 调用与检查

    .\publish\HyWorker.exe --model ".\publish\Hy-MT2-1.8B-1.25Bit.gguf" --backend auto --threads 3

UTF-8 标准输入、标准输出按行交换 JSON，每个请求最多 256 个片段，建议每批 1 到 4 条。hints 与 texts 按位置对应，单条提示由术语源文和目标译文构成。id 原样返回。

    {"id":1,"texts":["We measured drawdown in the observation well."],"hints":[[["drawdown","降深"],["observation well","观测井"]]]}

首次需要翻译时才加载模型，后续复用，关闭输入管道即退出。backend 可选 auto、vulkan 或 cpu，前两项会探测 Vulkan 设备，可恢复的设备异常会切换 CPU。没有实际运行模型的请求可能返回 none。处理异常时 ok 为 false，调用方可重试或切换快速翻译。如果显卡驱动直接终止进程，宿主可按纯 CPU 模式重启或回退至快速翻译。

一次送入模型的提示长度限制为 1,190 个 token，单次生成上限为 640 个 token，过长内容会先尝试切分。小数检查只覆盖部分十进制写法；术语提示也可能被模型忽略。请对照核实术语、公式、数值和因果关系。显存开销包含运行时缓冲区，可能远大于模型文件。

构建后的烟测需要 Python 3。此命令默认仅跑 CPU。最后一个参数也可以换成 auto。

    python -X utf8 smoke.py publish/Hy-MT2-1.8B-1.25Bit.gguf cpu

