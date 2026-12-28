const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
global.window=global
require('../app/data.js')
require('../app/covers.js')
const photos=LIBRARY.photos,hashes=new Set()
for(const [id,p] of Object.entries(photos)){
 const bytes=fs.readFileSync(path.join(__dirname,'..','app','images',id+'.jpg'))
 assert.equal(bytes[0],255);assert.equal(bytes[1],216)
 const h=crypto.createHash('sha256').update(bytes).digest('hex')
 assert(!hashes.has(h));hashes.add(h)
 assert(p.tags.length&&p.author&&p.name&&p.license&&p.url.startsWith('https://')&&p.licenseUrl)
}
assert.equal(hashes.size,Object.keys(photos).length)
const get=XysCovers.create(photos)
for(const [title,field,good]of [
 ['IoT Intrusion Detection','计算机科学',/security|network|wireless|iot|code|server/],
 ['Using Data Mining for Student Retention','计算机科学',/statistics|data science|graph|computing|visualization/],
 ['Seawater intrusion in a coastal aquifer','水文地质',/coast|aquifer|salinity|intrusion|sea/],
 ['Karst groundwater and cave flow','水文地质',/karst|limestone|cave|aquifer|spring/],
 ['Hardware and GPU scheduling','计算机科学',/chip|gpu|hardware|processor/]
]){
 const p={doi:'10.1000/'+title,title,field,tags:[field]}
 const id=get(p)
 assert(good.test(photos[id].tags.join(' ')),id+' '+title)
 assert.equal(get({...p,zh:'题名'}),id)
}
for(const t of ['机器学习','岩溶水','机器人','海水入侵']){
 const choose=XysCovers.create(photos)
 const ids=Array.from({length:48},(_,i)=>choose({title:t,doi:'10.1000/'+i,tags:[t]}))
 assert(new Set(ids).size>=12)
 assert(ids.every((id,i)=>!ids.slice(Math.max(0,i-5),i).includes(id)))
}
console.log('PASS',hashes.size,'distinct topical illustrations, source metadata, subject selection, stable assignments and recent image avoidance')

