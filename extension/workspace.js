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
el('importBio').onclick=()=>{if(confirm('用当前打招呼文本替换个人背景？分析时会交给所选 LLM 服务。')){el('bio').value=el('message').value.slice(0,2500);saveProfile()}}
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
 el('llmSave').disabled=busy||el('llmSave').dataset.saving==='1'
 el('back').hidden=el('send').hidden=!select
 el('choices').hidden=!ai||!results.length||sendingBatch||(!reviewing&&!select)
 el('scoring').hidden=!el('custom').checked
 el('lowLine').hidden=!el('priority').checked
 el('autotip').hidden=el('custom').checked
 el('policy').textContent=policyText()+(el('service').className==='good'?' · 已连接':el('service').className==='warn'?' · 未连接':'')
 const limit=Number(el('daily').value)
 el('balance').max=limit>0?limit:1;el('balance').value=usedToday?.size||0
 el('spent').textContent=usedToday?.size??'—'
 globalThis.dashboard?.footer()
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
 el('connected').textContent=ready?'● 已选职位页':'请选职位页'
 globalThis.dashboard?.source()
 el('connected').className='push '+(ready?'good':'')
 el('current').textContent=tab?tab.title||new URL(tab.url).pathname:'登录 BOSS 后选择职位页'
}
let healthRequest=0
async function checkService(){
 const request=++healthRequest
 try{
  const res=await fetch('http://127.0.0.1:17863/health',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(3000)})
  const info=await res.json()
  if(!res.ok||info.version!==4||!info.model)throw Error()
  if(request!==healthRequest)return
  globalThis.dashboard?.service(info)
  el('service').className='good';el('service').textContent='● AI 服务已连接'
  el('serviceHelp').textContent='已连接 '+info.model+' 服务。请确保 API 余额充足。'
 }catch{
  if(request!==healthRequest)return
  globalThis.dashboard?.service(false)
  el('service').className='warn';el('service').textContent='AI 服务未连接 · 查看启动方式'
  el('serviceHelp').textContent='关闭旧服务，双击项目中的 JD-Start.cmd 并保持窗口打开。请检查 LLM API Key。'
 }
 if(el('aiMode').checked)el('policy').textContent=policyText()+' · '+(el('service').className==='good'?'已连接':'未连接')
}
el('ping').onclick=checkService
async function llmRequest(route,body){
 const res=await fetch('http://127.0.0.1:17863/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(32000)})
 return res.json()
}
function displayLLM(info){
 if(!info.base)throw Error()
 el('llmBase').value=info.base
 el('llmModel').value=info.model
 el('llmState').textContent=info.configured?'已配置 · '+info.model:'未配置'
}
el('llmSettings').ontoggle=async()=>{
 el('llmSecret').value=''
 if(!el('llmSettings').open)return
 el('llmNote').textContent=''
 el('llmBase').value=el('llmModel').value=''
 try{
  const info=await llmRequest('health',{})
  if(!el('llmBase').value&&!el('llmModel').value)displayLLM(info)
 }catch{el('llmState').textContent='请启动新版 JD-Start.cmd'}
}
el('llmSave').onclick=async()=>{
 const btn=el('llmSave'),note=el('llmNote')
 const base=el('llmBase').value.trim(),model=el('llmModel').value.trim(),apiKey=el('llmSecret').value.trim()
 if(!apiKey||!model||!base)return note.textContent='请填写接口、模型和新密钥'
 if(!confirm('将新密钥发送至 '+base+' 验证模型 '+model+'。保存后，该服务将处理岗位和已启用的相关资料。确认地址可信并继续？'))return
 el('llmSecret').value=''
 btn.dataset.saving='1';btn.disabled=true
 note.textContent='正在验证…'
 try{
  const info=await llmRequest('llm',{version:4,base,model,apiKey})
  if(info.error)return note.textContent=info.error
  displayLLM(info)
  note.textContent='已加密保存，立即生效'
  await checkService()
 }catch{note.textContent='请检查本机服务，重新打开设置核实保存状态'}
 finally{delete btn.dataset.saving;btn.disabled=sendingBatch||reviewing}
}
function payBadge(r){
 const tag=node('span','','pay')
 const draw=x=>{
  if(x.salary&&!/[\p{Co}□�]/u.test(x.salary)){
   tag.textContent=x.salary
  }else if(x.salaryImage?.startsWith('data:image/png;base64,')){
   const img=node('img');img.src=x.salaryImage;img.alt='职位薪资';tag.replaceChildren(img)
  }else tag.textContent=x.salary?'薪资未识别':'薪资暂无记录'
 }
 draw(r)
 if(r.snapshot&&!r.salary&&!r.salaryImage)vault(r.snapshot).then(x=>{if(x)draw(x)}).catch(()=>{})
 return tag
}
function skipLabel(r){
 if(r.skip?.startsWith('薪资不符'))return '薪资不符'
 if(r.skip?.startsWith('薪资未识别'))return '薪资未识别'
 if(r.stage==='AI 跳过')return 'AI 跳过'
 if(r.jdNote&&!r.jd)return 'JD 读取失败'
 if(r.skip?.startsWith('公司黑名单'))return '公司黑名单'
 if(/历史|重复|本地已投递|近 72 小时已投递/.test(r.skip))return '重复岗位'
 return r.skip||'其他'
}
function copyPreview(r){
 const wrap=node('div','','copyPreview')
 const show=x=>{
  if(x.text==='未启用'||!x.intro){
   if(x.text==='已回显')wrap.append(node('small','发送文案未记录'))
   return
  }
  const copy=node('details','','copyText')
  const summary=node('summary'),sent=x.text==='已回显'
  summary.append(node('span',x.writingSource||'来源未记录'),node('span',sent?'查看文案':'查看拟发送文案','push'))
  copy.append(summary,node('p',x.intro))
  if(x.references?.length)copy.append(node('small','引用经历 · '+x.references.join('、')))
  if(x.writingReason)wrap.append(node('small','回退原因 · '+x.writingReason,'warn'))
  wrap.append(copy)
 }
 if(r.snapshot&&!r.intro)vault(r.snapshot).then(x=>show({...x,...r})).catch(()=>wrap.append(node('small','无法读取文案')))
 else show(r)
 return wrap
}
function jobRow(r){

 const row=node('details','','job'),head=node('summary'),left=node('div'),right=node('div')
 const meta=node('small',[r.company,r.area||r.location].filter(Boolean).join(' · '))
 meta.append(' · ',payBadge(r));left.append(node('b',r.title,'title'),meta)
 const statusText=r.badge||(/已核对图片|已核对简历图片/.test(r.stage)?'图片已送达':r.verified?'已核实':r.pending?'待核实':r.stage)
 const stamp=new Date(r.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})
 right.append(node('span',r.score!=null?r.score+' 分':'','score'),node('small',[stamp,statusText].filter(Boolean).join(' · ')))
 if(r.skip){
  head.classList.add('skippedRow')
  right.prepend(node('strong',skipLabel(r),'skipLabel'))
  if(r.skip!==skipLabel(r))left.append(node('small',r.skip,'skipNote'))
 }
 head.append(left,right);row.append(head)
 if(r.error)left.append(node('small',[r.failedStep,r.error].filter(Boolean).join(' · '),'warn'))
 if(!r.skip){
  if(r.text||r.image)left.append(node('small',[r.text&&'文字'+r.text,r.image&&'图片'+r.image].filter(Boolean).join(' · '),'delivery'))
 }
 row.ontoggle=async()=>{
  if(!row.open||row.dataset.loaded)return
  row.dataset.loaded='1'
  const body=node('div','','detail');row.append(body)
  let x=r
  if(r.snapshot){
   try{x={...await vault(r.snapshot),...r}}catch{body.append('岗位详情读取失败')}
  }
  const missing='暂无记录'
  const compensation=node('p','薪资 ');compensation.append(payBadge(x),' · 经验 '+(x.experience||missing)+' · 学历 '+(x.degree||missing))
  body.append(node('b',x.title),node('p',[x.company,x.name,x.area||x.location||missing].join(' · ')),
   compensation,
   node('p',new Date(x.time).toLocaleString('zh-CN')+' · '+x.stage),
   node('p','AI 判断 · '+(x.score==null?missing:x.score+' 分 · '+(x.pass?'通过':'跳过')+' · '+x.reason)))
  if(x.text||x.image)body.append(node('p','文字 · '+(x.text||missing)+'　图片 · '+(x.image||missing)))
  if(x.receipt||x.audit)body.append(node("p",[x.receipt,x.audit].filter(Boolean).join(" · ")))
  if(x.company)body.append(action("加入公司黑名单",()=>addCompany(x.company)))
  if(x.canRetry&&x.snapshot)body.append(action("核对并单独补图",()=>retryPicture(x)))
  if(x.score!=null)body.append(feedback(x))
  if(!x.jd&&x.jdKey){
   const saved=await vault(x.jdKey).catch(()=>null)
   if(saved)x={...x,jd:saved.jd,jdNote:saved.jdNote}
  }
  const jd=node('details'),content=node('p',x.jd||x.jdNote||'这条记录未保存职位描述')
  if(x.jdKey)content.dataset.jdKey=x.jdKey
  jd.append(node('summary','完整职位描述'),content);body.append(jd)
  if(/^https:\/\/(www\.)?zhipin\.com\/job_detail\//.test(x.link)){
   const a=node('a','查看原岗位');a.href=x.link;a.target='_blank';a.rel='noopener noreferrer';body.append(a)
  }else body.append(node('small','原岗位链接 · 暂无记录'))
 }
 if(!r.skip&&(r.snapshot||r.intro)){
  const item=node('article','','resultItem')
  item.append(row,copyPreview(r))
  return item
 }
 return row
}
function drawList(host,rows,empty="暂无记录"){
 host.replaceChildren()
 if(!rows.length){host.append(node('small',empty));return}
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
 drawList(el('records'),filtered,archive.length?'没有符合查询条件的记录':'暂无投递记录')
}
for(const id of ['range','search','from','to'])el(id).oninput=filterArchive
el('from').value=el('to').value=localDay(Date.now())
let outcomes=[],activeTab='sent',preSkipped=new Set()
function resetRun(){
 readCards.clear()
 outcomes=[];activeTab='sent';preSkipped.clear();el('task').open=true;globalThis.dashboard?.reset()
 el('outcomes')._tab=null;el('phase').textContent='进行中';el('latest').textContent='准备读取职位';renderRun()
}
function progressUI(n,max,stage){
 el('meter').dataset.delivery=stage==='已投递'?'1':'0'
 el('meter').hidden=!Number.isFinite(max)
 if(Number.isFinite(max)){el('meter').max=max;el('meter').value=n}
 else max='整个列表'
 el('busyText').textContent=stage+' '+n+' / '+max
 el('phase').textContent=el('busyText').textContent
 renderRun()
}
function renderRun(){
 const groups={sent:[],skips:[],faults:[]}
 for(const r of outcomes){groups[r.type].push(r);if(r.type==='sent'&&r.error)groups.faults.push(r)}
 const labels={sent:'已沟通',skips:'已跳过',faults:'异常'}
 for(const k in groups){
  el(k).textContent=labels[k]+' '+groups[k].length
  el(k).setAttribute('aria-pressed',activeTab===k)
  el(k).onclick=()=>{activeTab=k;renderRun()}
 }
 el('overlap').hidden=!groups.sent.some(r=>r.error)
 el('switcher').hidden=!outcomes.length
 const counts=new Map()
 for(const r of groups.skips)counts.set(skipLabel(r),(counts.get(skipLabel(r))||0)+1)
 el('skipSummary').hidden=activeTab!=='skips'||!counts.size
 el('skipSummary').textContent=Array.from(counts,([label,n])=>label+' '+n).join('　')
 const meter=el('meter')
 el('stats').textContent=(meter.hidden?'遍历整个列表':(meter.dataset.delivery==='1'?'还需投递 ':'待处理 ')+Math.max(0,meter.max-meter.value))+'　初筛跳过 '+preSkipped.size+'（不占任务）'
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
 if(outcomes[0].jd||outcomes[0].jdKey)rememberJD(outcomes[0])
 renderRun()
}
function initialSkip(job,reason){
 const key=cardId(job)
 if(preSkipped.has(key))return
 preSkipped.add(key)
 const row={...job,type:'skips',time:Date.now(),stage:'初筛跳过',badge:'初筛',skip:reason}
 rememberJD(row)
 outcomes.unshift(row)
 renderRun()
}

function freezeOptions(on){
 for(const section of ['prefs','source','tools','aiSettings','today','notice','stepper']){
  el(section).inert=on
 }
 el('taskDelay').inert=on
 el('policyBar').inert=on
 el('gear').disabled=on
 el('prefs').disabled=on
}
