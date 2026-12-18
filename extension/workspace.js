function node(tag,text='',cls=''){
 const e=document.createElement(tag);e.textContent=text;e.className=cls;return e
}
function action(text,fn){
 const b=node('button',text);b.onclick=fn;return b
}
function tagEditor(host,words,hint,change,id){
 host.className='chips'
 const field=node('input');field.placeholder=hint;field.setAttribute('aria-label',hint)
 if(id)field.id=id
 const render=()=>{
  host.replaceChildren(...words.map(w=>action(w+' ×',()=>{words=words.filter(v=>v!==w);render();change(words)})),field)
 }
 const commit=()=>{
  if(!field.value.trim())return
  words=terms([...words,field.value].join('、'));field.value='';render();change(words)
 }
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();commit();field.focus()}}
 field.onblur=commit
 render()
}
const flexibilityOptions=['工作年限不足','缺少行业经验','特定技术经验不足','跨端经验迁移','部分销售协作']
const initialProfile={bio:'',focus:[],accept:[],ban:[],allow:[],extra:''}
let profile=structuredClone(initialProfile),examples=[],profileOK=false
async function vault(key,value){
 const db=await dbReady
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('options',value===undefined?'readonly':'readwrite')
  const store=tx.objectStore('options')
  const req=value===undefined?store.get(key):store.put(value,key)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error||Error('本地存储失败'))
 })
}
function saveProfile(){
 profile.bio=el('bio').value.trim();profile.extra=el('extra').value.trim()
 el('savedProfile').textContent='保存中'
 vault('profile',profile).then(()=>el('savedProfile').textContent='已自动保存至本机').catch(()=>el('savedProfile').textContent='保存失败，请检查本地空间')
}
function drawProfile(){
 el('bio').value=profile.bio;el('extra').value=profile.extra
 el('bio').oninput=el('extra').oninput=saveProfile
 el('directions').replaceChildren()
 for(const [key,label] of Object.entries({focus:'优先投递',accept:'可以投递',ban:'禁止投递'})){
  const div=node('div')
  el('directions').append(node('p',label),div)
  tagEditor(div,profile[key],'添加'+label+'方向',v=>{profile[key]=v;saveProfile()})
 }
 el('flexibility').replaceChildren(node('p','允许以下差异'))
 for(const text of flexibilityOptions){
  const label=node('label'),box=node('input');box.type='checkbox';box.checked=profile.allow.includes(text)
  box.onchange=()=>{profile.allow=box.checked?[...profile.allow,text]:profile.allow.filter(x=>x!==text);saveProfile()}
  label.append(box,text);el('flexibility').append(label)
 }
}
el('importBio').onclick=()=>{if(confirm('用当前打招呼文本替换个人背景？分析时会交给 Codex。')){el('bio').value=el('message').value.slice(0,2500);saveProfile()}}
el('profileReset').onclick=()=>{if(confirm('恢复默认求职档案和方向？')){profile=structuredClone(initialProfile);drawProfile();saveProfile()}}
function drawCases(){
 el('caseCount').textContent='历史反馈 · '+examples.length
 el('cases').replaceChildren(...examples.map(x=>{
  const row=node('div',x.vote+' · '+x.title+' ')
  row.append(action('删除',()=>{examples=examples.filter(v=>v!==x);persistCases()}));return row
 }))
 if(!examples.length)el('cases').textContent='在岗位详情中标记判断结果后，相关案例会出现在这里。'
}
function persistCases(){
 drawCases();vault('examples',examples).catch(()=>log('反馈保存失败'))
}
function feedback(r){
 const group=node('div','','feedback')
 const key=JSON.stringify([r.title,r.company,r.name])
 for(const label of ['判断正确','这种可以投','这种不要投']){
  const vote=label==='判断正确'?(r.pass?'可以投':'不要投'):label.slice(2)
  const b=action(label,()=>{
   examples=[{key,title:r.title,jd:(r.jd||'').slice(0,350),vote},...examples.filter(x=>x.key!==key)]
   persistCases()
   for(const item of group.children)item.setAttribute('aria-pressed',item===b)
  })
  group.append(b)
 }
 return group
}
const profileReady=(async()=>{
 try{
  profile=await vault('profile')||profile;examples=await vault('examples')||[]
  drawProfile();drawCases();profileOK=true
 }catch{el('policy').textContent='档案读取失败，请重新打开'}
})()
function related(job){
 const pairs=s=>{const t=normalize(s);return new Set(Array.from(t,(_,i)=>t.slice(i,i+2)).filter(w=>w.length===2))}
 const title=pairs(job.title)
 return examples.map(x=>({x,n:[...pairs(x.title)].filter(s=>title.has(s)).length}))
 .filter(v=>v.n).sort((a,b)=>b.n-a.n).slice(0,3).map(({x})=>({title:x.title,jd:x.jd,vote:x.vote}))
}
function footerState(){
 const busy=reviewing||sendingBatch,ai=el('aiMode').checked,select=ai&&results.length>0&&!busy&&!results.some(r=>r.used)||ai&&!busy&&results.some(r=>r.box&&!r.used)
 el('busyText').hidden=el('stop').hidden=!busy
 el('stop').disabled=!busy
 el('autoRun').hidden=el('stepper').hidden=busy||select
 el('review').hidden=!ai||busy||select
 el('back').hidden=el('send').hidden=!select
 el('choices').hidden=!ai||!results.length||sendingBatch||(!reviewing&&!select)
 el('scoring').hidden=!el('custom').checked
 el('lowLine').hidden=!el('priority').checked
 el('autotip').hidden=el('custom').checked
 el('policy').textContent=policyText()+(el('service').className==='good'?' · 已连接':el('service').className==='warn'?' · 未连接':'')
 const limit=Number(el('daily').value)
 el('balance').max=limit>0?limit:1;el('balance').value=usedToday?.size||0
 el('spent').textContent=usedToday?.size??'—'
 el('quota').classList.toggle('warn',remaining()<limit*.1)
}
function policyText(){
 return el('custom').checked?'达标 '+el('threshold').value+' 分'+(el('priority').checked?' · 重点方向 '+el('low').value+' 分':''):'AI 自主判断'
}
el('gear').onclick=()=>{el('tools').hidden=!el('tools').hidden;el('gear').setAttribute('aria-expanded',!el('tools').hidden)}
el('minus').onclick=()=>el('num').stepDown()
el('plus').onclick=()=>el('num').stepUp()
el('back').onclick=()=>{results=[];sourceKey='';el('choices').replaceChildren();updateCount()}
function sourceStatus(){
 const tab=pages.find(p=>p.id===Number(el('tabs').value))
 const ready=tab&&/^\/web\/geek\/jobs?\/?$/.test(new URL(tab.url).pathname)
 el('connected').textContent=ready?'● 已连接职位页':'请选职位页'
 el('connected').className='push '+(ready?'good':'')
 el('current').textContent=tab?tab.title||new URL(tab.url).pathname:'登录 BOSS 后选择职位页'
}
async function checkService(){
 try{
  const res=await fetch('http://127.0.0.1:17863/health',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)})
  if(!res.ok||(await res.json()).version!==2)throw Error()
  el('service').className='good';el('service').textContent='● AI 服务已连接'
  el('serviceHelp').textContent='本地服务正常。实际分析需 Codex 已登录且额度可用。'
 }catch{
  el('service').className='warn';el('service').textContent='AI 服务未连接 · 查看启动方式'
  el('serviceHelp').textContent='关闭旧服务，双击 JD-Start.cmd，输入扩展 ID 并保持窗口打开。请确认 Codex 已登录。'
 }
 if(el('aiMode').checked)el('policy').textContent=policyText()+' · '+(el('service').className==='good'?'已连接':'未连接')
}
el('ping').onclick=checkService
function jobRow(r){
 const row=node('details','','job'),head=node('summary'),left=node('div'),right=node('div')
 left.append(node('b',r.title,'title'),node('small',[r.company,r.area||r.location,r.salary].filter(Boolean).join(' · ')))
 right.append(node('span',r.score!=null?r.score+' 分':'','score'),node('small',new Date(r.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' · '+(r.badge||r.stage)))
 head.append(left,right);row.append(head)
 if(r.error||r.skip)row.append(node('small',r.error||r.skip,r.error?'warn':''))
 row.ontoggle=async()=>{
  if(!row.open||row.dataset.loaded)return
  row.dataset.loaded='1'
  const body=node('div','','detail');row.append(body)
  let x=r
  if(r.snapshot){
   try{x={...await vault(r.snapshot),...r}}catch{body.append('岗位详情读取失败')}
  }
  const missing='暂无记录'
  body.append(node('b',x.title),node('p',[x.company,x.name,x.area||x.location||missing].join(' · ')),
   node('p','薪资 '+(x.salary||missing)+' · 经验 '+(x.experience||missing)+' · 学历 '+(x.degree||missing)),
   node('p',new Date(x.time).toLocaleString('zh-CN')+' · '+x.stage),
   node('p','AI 判断 · '+(x.score==null?missing:x.score+' 分 · '+(x.pass?'通过':'跳过')+' · '+x.reason)))
  if(x.text||x.image)body.append(node('p','文字 · '+(x.text||missing)+'　图片 · '+(x.image||missing)))
  if(x.score!=null)body.append(feedback(x))
  const jd=node('details');jd.append(node('summary','完整职位描述'),node('p',x.jd||missing));body.append(jd)
  if(/^https:\/\/(www\.)?zhipin\.com\/job_detail\//.test(x.link)){
   const a=node('a','查看原岗位');a.href=x.link;a.target='_blank';a.rel='noopener noreferrer';body.append(a)
  }else body.append(node('small','原岗位链接 · 暂无记录'))
 }
 return row
}
function drawList(host,rows){
 host.replaceChildren()
 if(!rows.length){host.append(node('small','暂无记录'));return}
 let i=0
 const more=action('查看更多',append)
 function append(){
  more.remove()
  host.append(...rows.slice(i,i+40).map(jobRow));i+=40
  if(i<rows.length)host.append(more)
 }
 append()
}
let archive=[]
const localDay=t=>new Date(t).toLocaleDateString('sv-SE')
function filterArchive(){
 const q=normalize(el('search').value),mode=el('range').value,today=localDay(Date.now())
 el('dates').hidden=mode!=='date'
 const filtered=archive.filter(r=>{
  const day=localDay(r.time)
  return (mode==='all'||(mode==='today'?day===today:day>=el('from').value&&day<=el('to').value))&&normalize([r.title,r.name,r.company].join(' ')).includes(q)
 })
 el('total').textContent='今日 '+archive.filter(r=>localDay(r.time)===today).length+' · 累计 '+archive.length
 drawList(el('records'),filtered)
}
for(const id of ['range','search','from','to'])el(id).oninput=filterArchive
el('from').value=el('to').value=localDay(Date.now())
let outcomes=[],activeTab='sent',preSkipped=new Set()
function resetRun(){
 outcomes=[];activeTab='sent';preSkipped.clear();el('task').open=true;el('reports').open=false
 el('outcomes')._tab=null;el('phase').textContent='进行中';el('latest').textContent='准备读取职位';renderRun()
}
function progressUI(n,max,stage){
 el('meter').hidden=false;el('meter').max=max;el('meter').value=n
 el('busyText').textContent=stage+' '+n+' / '+max
 el('phase').textContent=el('busyText').textContent
 renderRun()
}
function renderRun(){
 const groups={sent:[],skips:[],faults:[]}
 for(const r of outcomes){groups[r.type].push(r);if(r.type==='sent'&&r.error)groups.faults.push(r)}
 const labels={sent:'已投递',skips:'已跳过',faults:'异常'}
 for(const k in groups){
  el(k).textContent=labels[k]+' '+groups[k].length
  el(k).setAttribute('aria-pressed',activeTab===k)
  el(k).onclick=()=>{activeTab=k;renderRun()}
 }
 el('switcher').hidden=!outcomes.length
 const meter=el('meter')
 el('stats').textContent='待处理 '+(meter.max-meter.value)+'　初筛跳过 '+preSkipped.size+'（不占任务）'
 if(outcomes.length){
  const host=el('outcomes')
  const visibleRows=groups[activeTab]
  if(host._tab!==activeTab||host._first!==visibleRows[0]||host._count!==visibleRows.length){
   drawList(host,visibleRows);host._tab=activeTab;host._first=visibleRows[0];host._count=visibleRows.length
  }
 }
 else el('outcomes').replaceChildren()
}
function outcome(r,type,stage,reason=''){
 if(!outcomes.some(x=>x.badge!=='初筛'))activeTab=type
 outcomes.unshift({...r,time:r.time||Date.now(),type,stage,badge:type==='sent'?(reason?'待核实':/已核对图片/.test(stage)?'图片已送达':'已沟通'):type==='faults'?'异常':'跳过',skip:type==='skips'?reason:'',error:type!=='skips'?reason:''})
 renderRun()
}
function initialSkip(job,reason){
 const key=cardId(job)
 if(preSkipped.has(key))return
 preSkipped.add(key)
 outcomes.unshift({...job,type:'skips',time:Date.now(),stage:'初筛跳过',badge:'初筛',skip:reason})
}

function freezeOptions(on){
 for(const section of ['prefs','source','tools','aiSettings','today','notice','stepper']){
  el(section).inert=on
 }
 el('gear').disabled=on
 el('prefs').disabled=on
}
