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
