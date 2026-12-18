const el=id=>document.getElementById(id)
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
const terms=s=>[...new Set(s.split(/[,，、;；\n]+/).map(x=>x.trim()).filter(Boolean))]
const defaults={label:'',areas:[],exclude:[],rules:[{words:['']}],useText:true,useImage:false}
let config=defaults,chosen=null,previewUrl='',loadingFile=false
const {province_list:provinces,city_list:cities,county_list:counties}=divisions
const areaNames={...provinces,...cities,...counties}
const short=s=>s.replace(/省$|市$|区$|县$/,'')
function areaPath(code){
 const p=provinces[code.slice(0,2)+'0000'],city=cities[code.slice(0,4)+'00']
 return [...new Set([p,city,counties[code]].filter(Boolean))].join(' / ')||code
}
function migrateArea(name,label){
 if(areaNames[name])return name
 const city=Object.keys(cities).find(k=>label.includes('（'+short(cities[k])+'）')||label.includes('('+short(cities[k])+')'))
 const matches=Object.keys(areaNames).filter(k=>[areaNames[k],short(areaNames[k])].includes(name))
 return matches.find(k=>city&&k.startsWith(city.slice(0,4)))||(matches.length===1?matches[0]:name)
}
function areaFilter(code){
 if(!areaNames[code])return code
 const province=provinces[code.slice(0,2)+'0000']
 const cityPlaces=k=>cities[k].includes('直辖')?
  Object.keys(counties).filter(id=>id.startsWith(k.slice(0,4))).map(id=>counties[id]):[cities[k]]
 if(provinces[code])return {places:[province,...Object.keys(cities).filter(k=>k.startsWith(code.slice(0,2))).flatMap(cityPlaces)]}
 if(cities[code])return {places:cityPlaces(code),province}
 const city=cities[code.slice(0,4)+'00']
 return {places:[city],district:counties[code]||'',province}
}
let selectedAreas=new Set()
function renderAreas(){
 const tags=[...selectedAreas].map(code=>{
  const b=document.createElement('button')
  b.title=areaPath(code);b.textContent=(areaNames[code]||code)+' ×'
  b.onclick=()=>{selectedAreas.delete(code);renderAreas();refresh()}
  return b
 })
 el('regions').replaceChildren(...(tags.length?tags:['不限地区']))
 el('clearAreas').disabled=!tags.length
}
function populate(id,map,prefix,placeholder){
 const select=el(id)
 select.replaceChildren(new Option(placeholder,''),...Object.entries(map).filter(([k])=>prefix!=null&&k.startsWith(prefix)).map(([k,v])=>new Option(v,k)))
 select.disabled=select.length===1
}
function cityChanged(){
 populate('county',counties,el('city').value.slice(0,4)||null,'全市')
}
function provinceChanged(){
 const p=el('province').value
 populate('city',cities,p.slice(0,2)||null,'全省')
 if(p&&el('city').length===2&&cities[el('city').options[1].value]===provinces[p])el('city').selectedIndex=1
 el('addArea').disabled=!p
 cityChanged()
}
populate('province',provinces,'','选择省份')
el('province').onchange=provinceChanged
el('city').onchange=cityChanged
el('addArea').onclick=()=>{
 const code=el('county').value||el('city').value||el('province').value
 if(!code||selectedAreas.has(code))return
 selectedAreas.add(code);renderAreas();refresh()
}
el('clearAreas').onclick=()=>{selectedAreas.clear();renderAreas();refresh()}

// Each run of AND-connected terms is a branch. Rank by the first complete branch.
function firstMatch(items,test){
 let start=0,ok=true
 for(let i=0;i<items.length;i++){
  if(i&&items[i].join!=='all'){
   if(ok)return start+1
   start=i;ok=true
  }
  ok=ok&&test(items[i])
 }
 return items.length&&ok?start+1:0
}
function titleTier(title,c=config){
 const s=normalize(title),has=x=>s.includes(normalize(x))
 if(c.exclude.some(has))return 0
 return firstMatch(c.rules,g=>!!firstMatch(g.conditions,t=>!!t.word&&has(t.word)))
}
function filters(){
 const codes=[...selectedAreas]
 return {label:el('targetLabel').value.trim(),codes,areas:codes.map(areaPath),exclude:terms(el('exclude').value+'、'+(el('excludeWord')?.value||'')),
 rules:[...el('rules').children].map(row=>({join:row.querySelector('.join').value,
 conditions:[...row.querySelectorAll('.condition')].map(line=>({join:line.querySelector('select').value,word:line.querySelector('input').value.trim()}))}))}
}
function describe(c){
 const join=(items,format)=>items.map((t,i)=>(i?(t.join==='all'?' 且 ':' 或 '):'')+format(t)).join('')
 return '岗位名包含 '+join(c.rules,g=>'（'+join(g.conditions,t=>t.word||'待填写')+'）')+(c.exclude.length?'，排除 '+c.exclude.join('、'):'')
}
function relation(label,join){
 const sel=document.createElement('select')
 sel.setAttribute('aria-label',label)
 sel.append(new Option('或','any'),new Option('且','all'))
 sel.value=join||'any'
 return sel
}
function group(g={words:['']}){
 const row=document.createElement('section')
 row.className='group'
 row.innerHTML='<header><b></b><button>＋ 条件</button><button class="remove">删除组</button></header><article></article>'
 const join=relation('与上一组的关系',g.join)
 join.className='join'
 row.prepend(join)
 const list=row.querySelector('article')
 function add(t={}){
  const line=document.createElement('div')
  line.className='condition'
  line.innerHTML='<input aria-label="岗位关键词" placeholder="例如 前端"><button class="remove" aria-label="删除条件">×</button>'
  line.prepend(relation('与上一条件的关系',t.join))
  const input=line.querySelector('input')
  input.value=t.word||''
  input.onkeydown=e=>{
   if(e.key!=='Enter'||e.isComposing||!input.value.trim())return
   e.preventDefault();input.blur()
   row.querySelector('header button').focus()
  }
  line.querySelector('button').onclick=()=>{line.remove();refresh()}
  list.append(line)
  return input
 }
 const conditions=g.conditions||g.words.map(word=>({word,join:g.all?'all':'any'}))
 conditions.forEach(add)
 row.querySelector('header button').onclick=()=>{(list.querySelector('input:placeholder-shown')||add()).focus();refresh()}
 row.querySelector('header .remove').onclick=()=>{row.remove();refresh()}
 el('rules').append(row)
 return row
}
function status(s,bad=false){
 el('notice').hidden=!bad;el('settingState').textContent=s
 el('settingState').style.color=bad?'#ad3027':'#006963'
}
function refresh(changed=true){
 const c=filters(),s=el('sample').value.trim()
 el('ruleText').textContent=describe(c)
 el('result').hidden=!s
 const tier=titleTier(s,c)
 el('result').textContent=tier?'匹配 · 第 '+tier+' 组'+(tier===1?'（最优先）':''):'不匹配 · '+(c.exclude.some(w=>normalize(s).includes(normalize(w)))?'命中排除词':'未满足关键词条件')
 ;[...el('rules').children].forEach((row,i)=>{
  row.querySelector('b').textContent='第 '+(i+1)+' 组'+(i?'':' · 最优先')
  row.querySelector('header .remove').hidden=c.rules.length===1
  row.querySelectorAll('.condition button').forEach(b=>b.hidden=c.rules[i].conditions.length===1)
 })
 el('pictureBox').hidden=!el('useImage').checked
 el('photo').hidden=!chosen
 el('chooseFile').textContent=chosen?'更换图片':'上传图片'
 el('pictureName').textContent=chosen?chosen.name+' · '+Math.ceil(chosen.size/1024)+' KB':'请选择要发送的图片'
 const labels=c.codes.map(code=>areaNames[code]||code)
 el('basicInfo').textContent=[c.label,labels.length?labels.length+' 个地区':'不限地区',el('useText').checked?el('message').value.trim().length+' 字':'',el('useImage').checked?(chosen?'1 张图片':'待上传'):''].filter(Boolean).join(' · ')
 el('keywordInfo').textContent=describe(c).replace('岗位名包含 ','')
 el('chars').textContent=el('message').value.trim().length+' 字'
 el('viewPhoto').hidden=el('removeFile').hidden=!chosen
 if(changed)status('有改动，投递时自动保存',true)
}
const dbReady=new Promise((resolve,reject)=>{
 const r=indexedDB.open('boss-assistant-settings',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('options')
 r.onsuccess=()=>resolve(r.result)
 r.onerror=()=>reject(r.error)
})
async function localOptions(value){
 const db=await dbReady
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('options',value?'readwrite':'readonly')
  const store=tx.objectStore('options')
  const req=value?store.put(value,'current'):store.get('current')
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error||Error('保存设置失败'))
 })
}
async function setPicture(file){
 if(!file){
  if(previewUrl)URL.revokeObjectURL(previewUrl)
  chosen=null;previewUrl='';el('photo').removeAttribute('src');return
 }
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 PNG、JPG 或 WebP 图片')
 const image=await createImageBitmap(file)
 image.close()
 chosen=file
 if(previewUrl)URL.revokeObjectURL(previewUrl)
 previewUrl=URL.createObjectURL(file)
 el('photo').src=previewUrl
}
async function draw(c){
 el('rules').replaceChildren()
 c.rules.forEach(group)

 el('exclude').value=c.exclude.join('、'); exclusionInput(c.exclude)
 selectedAreas=new Set(c.codes||c.areas.map(name=>migrateArea(name,c.label)))
 el('province').value=''
 provinceChanged();renderAreas()
 el('targetLabel').value=c.label
 el('useText').checked=c.useText
 el('useImage').checked=c.useImage
 el('message').value=c.text
 el('file').value=''
 await setPicture(c.file)
 refresh(false)
}
async function originalOptions(){
 return {...defaults,text:'',file:null}
}
function readOptions(){
 if(loadingFile)throw Error('正在处理图片，请稍后再试')
 const c={...filters(),text:el('message').value.trim(),file:chosen,useText:el('useText').checked,useImage:el('useImage').checked}
 if(!c.label||c.rules.some(g=>!g.conditions.length||g.conditions.some(t=>!t.word)))throw Error('请填写求职期望标签和每一条岗位条件')
 if(!c.useText&&!c.useImage)throw Error('至少选择一种发送内容')
 if(c.useText&&!c.text)throw Error('发送文字不能为空')
 if(c.useImage&&!c.file)throw Error('请先选择有效图片')
 return c
}
async function saveOptions(){
 const c=readOptions()
 await localOptions(c)
 config=c
 status('已保存在本机')
 return c
}
async function payload(c){
 if(!c.useImage)return {}
 const bitmap=await createImageBitmap(c.file)
 const ratio=bitmap.height/bitmap.width
 bitmap.close()
 const base64=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=()=>no(r.error);r.readAsDataURL(c.file)})
 return {ratio,base64,mime:c.file.type,filename:c.file.name}
}
function exclusionInput(words){
 tagEditor(el('negative'),words,'添加排除词',list=>{
  el('exclude').value=list.join('、');refresh()
 },'excludeWord')
}
el('prefs').oninput=e=>{if(!['province','city','county','file'].includes(e.target.id))refresh(e.target.id!=='sample')}
el('add').onclick=()=>{group().querySelector('input').focus();refresh()}
el('saveNow').onclick=el('save').onclick=async()=>{
 el('prefs').disabled=true
 try{await saveOptions();el('tools').hidden=true;el('gear').setAttribute('aria-expanded','false')}catch(e){status(e.message,true)}finally{el('prefs').disabled=false}
}
async function changeFile(task){
 loadingFile=true
 el('prefs').disabled=true
 try{await task();refresh()}catch(e){
  refresh();status(e.message,true)
 }finally{el('file').value='';loadingFile=false;el('prefs').disabled=false}
}
el('file').onchange=()=>{const f=el('file').files[0];if(f)changeFile(async()=>{await setPicture(f);el('useImage').checked=true})}
el('expand').onclick=()=>{const t=el('message');t.rows=t.rows===4?14:4;el('expand').textContent=t.rows===4?'展开编辑':'收起编辑'}
el('viewPhoto').onclick=()=>{el('large').src=previewUrl;el('viewer').showModal()}
el('removeFile').onclick=()=>changeFile(async()=>{await setPicture(null);el('useImage').checked=false})
el('chooseFile').onclick=()=>el('file').click()
el('reset').onclick=()=>{if(confirm('恢复默认筛选、文案并清除图片？保存后生效。'))changeFile(async()=>draw(await originalOptions()))}
const settingsReady=(async()=>{
 try{
  config=await localOptions()||await originalOptions()
  await draw(config)
  config={...config,...filters()}
  el('prefs').disabled=false
  status('设置仅保存在本机')
  return true
 }catch(e){status('无法读取配置 · '+e.message,true);return false}
})()
