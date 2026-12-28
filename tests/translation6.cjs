'use strict'
const assert=require('node:assert/strict')
global.window={addEventListener(){}}
require('../app/local.js')
const {isEnglish,restore}=window.LocalReader
for(const title of [
  'Groundwater and surface water interactions in the Upper Dan river basin',
  'Towards supervised document recognition',
  'ImageNet Classification with Deep Convolutional Neural Networks',
  'An analysis of new world views', 'GRACE data assimilation'
])assert(isEnglish(title),title)
for(const title of [
 'PENGEMBANGAN MULTIMEDIA INTERAKTIF BERBASIS MODEL ALESSI DAN TROLLIP: TINJAUAN LITERATUR SISTEMATIS',
 'Transformasi Sistem Absensi untuk Administratif Kehadiran Karyawan Batam Indah',
 'Die Entwicklung der Wasserwirtschaft in Deutschland',
 '基于机器学习的地下水水质评价',
 'Evaluación de las aguas para uso agrícola'
]){
 assert(!isEnglish(title),title)
 const p={doi:title,title,zh:'保留的旧机翻',machine:true}
 const s=restore(p)
 assert.equal(p.zh,'')
 assert.equal(s.source,title)
 const q={doi:title+'X',title,zh:'校对过的题名',machine:false}
 restore(q)
 assert.equal(q.zh,'校对过的题名')
}
require('../app/keywords.js')
const study={title:'Groundwater quality and machine learning',machine:true,zh:'无关译名 卷积神经网络'}
window.XysKeywords.enrich(study)
assert(!study.tags.includes('卷积神经网络'))
assert(study.tags.includes('地下水质')&&study.tags.includes('机器学习'))
console.log('PASS separate title and abstract language checks, original and manual translations preserved, machine keywords ignored')
