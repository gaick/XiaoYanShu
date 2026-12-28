'use strict'
const assert=require('node:assert/strict')
global.window={}
require('../app/typography.js')
const {split,chinese}=window.XysType
const {machine}=window.XysType
assert.equal(machine('变压器应用于时间序列预测','Transformer Applying in the Time Series Prediction'),'Transformer 应用于时间序列预测')
assert.equal(machine('变压器模型','Transformer model','Time series forecasting'),'Transformer 模型')
assert.equal(machine('变压器温度','Power Transformer Temperature','Time series forecasting'),'变压器温度')
assert.equal(machine('变压器','Transformer','substation voltages'),'变压器')
const cases=[
 ['Groundwater quality deterioration[4].','Groundwater quality deterioration.',['[4]']],
 ['A study [5],[6] claims positive results (Li et al., 2020; Smith and Zhou, 2021).','A study claims positive results.',['[5],[6]','(Li et al., 2020; Smith and Zhou, 2021)']],
 ['Results (Jones, 2020) agree [1–3, 8].','Results agree.',['(Jones, 2020)','[1–3, 8]']],
 ['Other reports [6-10] and authors [10] agree [10].','Other reports and authors agree.',['[6-10]','[10]']],
 ['估算结果［1，2］。','估算结果。',['［1，2］']],
 ['Range [3, 9] observed in wells [12].','Range [3, 9] observed in wells.',['[12]']],
 ['Parameters vary within [1, 5] as reported (Li et al., 2020).','Parameters vary within [1, 5] as reported.',['(Li et al., 2020)']]
]
for(const [text,body,refs] of cases)assert.deepEqual(split(text),{body,refs},text)
for(const text of ['An interval [1, 2], arr[3], x[4], Eq. (5) and Figure [6].','p ∈ [1, 2], C = [2,4], v[3] = 4.2','x ∈ [0,1]','[1]','[2]','Eq. [3]; Table [4]; Algorithm [5]','(June 2020)','(Figure 2020)','(2021)','(n = 2023)','The first layer [3] × [5]','n = 72, 0.05 mg/L','在区间 [1, 10] 内取值。','arr[4] = data[5] + dp[6]','[1] J. Smith. Example reference.']){
 assert.deepEqual(split(text),{body:text,refs:[]},text)
}
assert.equal(chinese('浓度为3.5 mg/L, 参见图2。'),'浓度为 3.5 mg/L，参见图 2。')
assert.equal(chinese('采用机器 学习(ML)预测. '),'采用机器学习（ML）预测。')
assert.equal(chinese('使用RF,SVM和ANN进行预测。'),'使用 RF、SVM 和 ANN 进行预测。')
assert.equal(chinese('人工智能 -- -- 辅助保健'),'人工智能——辅助保健')
assert.equal(chinese('values: 3.14, -1e-3, 0.25'), 'values: 3.14, -1e-3, 0.25')
console.log('PASS citation grouping, author-year references, cross-references, units, intervals, indices and Chinese spacing')
