const $=id=>document.getElementById(id)
const log=s=>{$('latest').textContent=s;$('log').textContent+=s+'\n';$('log').scrollTop=$('log').scrollHeight}
const urls=['https://www.zhipin.com/*','https://zhipin.com/*']
const tabs=()=>chrome.tabs.query({url:urls})
let pages=[],stop=false
async function scan(){
 const prev=Number($('tabs').value||location.hash.slice(1))
 pages=await tabs()
 $('tabs').replaceChildren(new Option('请选择职位页',''),...pages.map(t=>new Option('#'+t.id+'  '+t.title+'  '+new URL(t.url).pathname,t.id)))
 const target=pages.find(t=>t.id===prev)||(pages.length===1&&pages[0])
 if(target)$('tabs').value=target.id
 sourceStatus();$('source').open=!target
 $('log').textContent=''
 log(pages.length?'找到 '+pages.length+' 个页面，请核对已登录的职位页。':'请在本浏览器打开 BOSS 职位列表，再点重新查找。')
}
$('scan').onclick=scan
$('match').onclick=async()=>{
 const pasted=$('url').value.trim()
 await scan()
 $('tabs').value='';sourceStatus()
 let url
 try{url=new URL(pasted).href}catch{return log('请粘贴完整网址。')}
 const matches=pages.filter(t=>t.url===url)
 if(matches.length!==1)return log(matches.length?'有多个同网址页面，请从下拉框手动选择。':'没有匹配的已打开页面。请在相同浏览器中复制当前网址。')
 $('tabs').value=matches[0].id;sourceStatus()
 log('已匹配 #'+matches[0].id+' '+matches[0].title)
}
$('tabs').onchange=()=>{$('url').value='';sourceStatus()}
$('url').oninput=()=>{$('tabs').value='';sourceStatus()}
$('focus').onclick=async()=>{
 const t=pages.find(t=>t.id===Number($('tabs').value))
 if(!t)return log('请先选中一个标签页。')
 try{await chrome.tabs.update(t.id,{active:true});await chrome.windows.update(t.windowId,{focused:true})}catch{log('标签页已关闭，请重新查找。')}
}
$('stop').onclick=()=>{stop=true;log('正在停止…')}
const check=()=>{if(stop)throw Error('已停止')}
const wait=async ms=>{await new Promise(r=>setTimeout(r,ms));check()}
async function until(fn,msg,timeout=10000){
 const end=Date.now()+timeout
 do{check();const v=await fn();if(v)return v;await wait(Math.max(0,Math.min(end-Date.now(),450)))}while(Date.now()<end)
 throw Error(msg+'（等待 10 秒超时）')
}
async function call(tabId,op,j,who,data){
 const end=Date.now()+10000
 let timer
 try{
  return await Promise.race([invokePage(tabId,op,j,who,data,end),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('页面操作等待 10 秒超时')),10000)
  })])
 }finally{clearTimeout(timer)}
}
async function invokePage(tabId,op,j,who,data,end){
 check()
 const target={tabId}
 const [loaded]=await chrome.scripting.executeScript({target,files:['page.js']})
 check()
 if(Date.now()>=end)throw Error("页面响应超时")
 const [res]=await chrome.scripting.executeScript({target:{tabId,documentIds:[loaded.documentId]},func:(expiry,...args)=>{
   if(Date.now()>=expiry)return {error:"当前步骤已超时"}
   try{return {value:globalThis.bossTask(...args)}}catch(e){return {error:e.message}}
 },args:[end,op,j??null,who??null,data??null,{label:config.label,areas:config.codes.map(areaFilter)}]})
 if(!res?.result||res.result.error)throw Error(res?.result?.error||'页面已切换')
 return res.result.value
}
// 卡片位置仅在当前列表内使用，投递历史只按三项身份查询。
const jobKey=j=>JSON.stringify([j.index,j.id,j.company,j.title,j.area])
function applicationKey({name,title,company}){
 const parts=[name,title,company].map(v=>typeof v==='string'?v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'')
 if(parts.some(v=>!v))throw Error('缺少招聘人、职位或公司，无法核对历史')
 return JSON.stringify(parts)
}
async function historyMap(){
 const {seen={},applications={}}=await chrome.storage.local.get(['seen','applications'])
 const records=new Map()
 for(const row of [...Object.values(seen),...Object.values(applications)]){
  if(!row?.name||!row.title||!row.company||!row.stage||row.stage==='准备沟通')continue
  const key=applicationKey(row)
  if(!records.has(key)||records.get(key).time<=row.time)records.set(key,row)
 }
 return records
}
async function showHistory(){
 const rows=[...(await historyMap()).values()].sort((a,b)=>b.time-a.time)
 archive=rows;filterArchive()
}
$('history').ontoggle=()=>{if($('history').open)showHistory()}

function nextJob(jobs,skipped){
 let fallback,best=Infinity
 for(const job of jobs){
  if(config.areas.length&&!job.area)initialSkip(job,'工作地点不符合要求')
  else if(!titleTier(job.title))initialSkip(job,config.exclude.some(w=>normalize(job.title).includes(normalize(w)))?'命中排除词':'关键词不匹配')
 }
 for(const job of jobs){
  if((config.areas.length&&!job.area)||skipped.has(jobKey(job)))continue
  const tier=titleTier(job.title)
  if(tier===1)return job
  if(tier&&tier<best){fallback=job;best=tier}
 }
 return fallback
}
async function freshList(id,returning=false){
 let clicked=false,prev=''
 return until(async()=>{
  if((await chrome.tabs.get(id)).status==='loading')return
  let state
  try{state=await call(id,'target',null,null,!clicked)}
  catch(e){if(/Frame|document|页面已切换/i.test(e.message))return;throw e}
  if(state==='missing'){
   if(!returning)throw Error('未识别职位列表，请打开含 '+config.label+'标签的页面')
   return
  }
  if(state==='switch'){
   if(!clicked){clicked=true;log('切换到 '+config.label+'');await wait(900)}
   return
  }
  const jobs=await call(id,'list')
  if(!jobs?.length){prev='';return}
  const token=JSON.stringify(jobs)
  if(prev===token)return jobs
  prev=token
 },'无法确认 '+config.label+'已选中且列表已更新，请核对页面')
}
let reports=[]
function displayReport(){
 const b=reports[Number($('batch').value)]
 if(!b)return
 $('issues').textContent=[b.status+(['逐岗投递','逐岗投递（AI）','关键词投递'].includes(b.mode)?' · 点击 '+b.clicks+(b.mode==='关键词投递'?'':' · AI 跳过 '+b.declined)+' · 点击待核实 '+b.uncertain:'')+' · '+b.processed+'/'+b.limit+' · 异常 '+b.issues.length,
 ...(b.decisions||[]).map(d=>d.company+' · '+d.title+' · '+d.score+' 分 · '+(d.pass?'通过':'跳过')+' · '+d.reason),
 ...b.issues.map((x,i)=>(i+1)+'. '+[x.company,x.title,x.name,x.area].filter(Boolean).join(' · ')+'\n'+x.step+' · '+x.reason+(x.detail?' · '+x.detail:'')+'\n简介 '+x.text+' · 图片 '+x.image+' · '+(x.ms/1000).toFixed(1)+' 秒')].join('\n\n')
}
async function loadReports(){
 reports=(await chrome.storage.local.get('reports')).reports||[]
 $('batch').replaceChildren(...reports.map((x,i)=>new Option(new Date(x.start).toLocaleString('zh-CN')+' · '+x.mode+' · '+x.issues.length+' 条异常',i)))
 displayReport()
}
$('batch').onchange=displayReport
$('export').onclick=()=>{
 const batch=reports[Number($('batch').value)]
 if(!batch)return
 const a=document.createElement('a')
 a.download='BOSS-异常报告-'+batch.start+'.json'
 a.href=URL.createObjectURL(new Blob([JSON.stringify(batch,null,2)],{type:'application/json'}))
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
loadReports().catch(e=>log(e.message))
async function saveReport(b,finish=false){
 const old=(await chrome.storage.local.get('reports')).reports||[]
 const list=[b,...old.filter(x=>x.start!==b.start)]
 await chrome.storage.local.set({reports:list})
 if(finish){
  await loadReports()
  $('reports').open=false
  log(b.status+' · 已点击 '+(b.clicks||0)+' · 发送已核实 '+b.verified+' · 异常 '+b.issues.length+'（已保存报告）')
  await showHistory()
 }
}
async function restoreJobs(id,listUrl,chat){
 const current=await chrome.tabs.get(id)
 const boss=url=>urls.some(p=>url?.startsWith(p.slice(0,-1)))
 if(!boss(current.url)||!boss(listUrl))throw Error('原标签页已离开 BOSS')
 check()
 await chrome.tabs.update(id,{active:true})
 if(current.url!==listUrl&&(!chat||chat===id)){
  log('浏览器后退，尝试恢复原职位列表')
  try{
   await chrome.tabs.goBack(id)
   for(let i=0;i<12;i++){
    await wait(250)
    const tab=await chrome.tabs.get(id)
    if(!boss(tab.url))throw Error('已离开 BOSS')
    if(tab.status==='loading')continue
    if(tab.url===listUrl||await call(id,'target',null,null,false)!=='missing')break
   }
  }catch(e){if(stop||/已离开 BOSS|页面提示限制/.test(e.message))throw e}
 }
 const tab=await chrome.tabs.get(id)
 check()
 if(!boss(tab.url))throw Error('已离开 BOSS')
 if(tab.url!==listUrl&&await call(id,'target',null,null,false)==='missing'){
  if(/login|verify|security/.test(tab.url))throw Error('请先完成登录或验证')
  log('未恢复列表，重新打开原职位页')
  await chrome.tabs.update(id,{url:listUrl,active:true})
  await wait(950)
 }
 return freshList(id,true)
}
async function runDelivery(mode){
 if(sendingBatch||reviewing||!['auto','selected'].includes(mode))return
 const auto=mode==='auto'
 const manual=!auto
 const ai=auto&&$('aiMode').checked
 if(manual&&!$('aiMode').checked)return log('请先开启二级 AI 判断')

 if(!validPolicy())return log('请检查每日上限和预选分数')
 const queue=manual?chosenJobs().sort((a,b)=>b.score-a.score||a.order-b.order):[]
 if(manual&&(!queue.length||reviewKey()!==sourceKey))return log('请按当前页面和筛选条件重新分析并勾选')

 if(!await settingsReady||$('prefs').disabled)return log('请等设置加载完成再试')
 $('prefs').disabled=true
 try{await saveOptions()}catch(e){status(e.message,true);$('prefs').disabled=false;return log(e.message)}
 $('prefs').disabled=false
 const id=Number($('tabs').value),limit=manual?queue.length:Number($('num').value)
 const t=pages.find(t=>t.id===id)
 if(!t||!Number.isSafeInteger(limit)||limit<1||limit>100)return log('请先选择标签页并填写 1–100 的整数。')
 stop=false
 sendingBatch=true
 let count=0,verified=0,batch=null,ctx=null
 const failed=new Set()
 function issue(reason){
  const {since,...fields}=ctx||{since:Date.now(),step:'任务初始化',text:'未发送',image:'未发送'}
  batch.issues.push({...fields,reason,time:Date.now(),ms:Date.now()-since})
  log('异常 · '+[fields.company,fields.title,fields.step,reason].filter(Boolean).join(' · '))
 }
 function step(label){ctx.step=label;ctx.since=Date.now()}
 let clicks=0,declined=0,uncertain=0
 const progress=()=>{progressUI(count,limit,'处理中');if(auto){$('progress').textContent='任务 '+count+' / '+limit+' · 已点击 '+clicks+(ai?' · AI 跳过 '+declined:'')+' · 已核实 '+verified+' · 点击待核实 '+uncertain;return}
$('progress').textContent='已处理 '+count+' / '+limit+(config.useImage?' · 图片已送达 ':' · 文字已回显 ')+verified+' · 未核实 '+(count-verified)}
 footerState()
 $('prefs').disabled=true
 freezeOptions(true)
 try{
 if((await chrome.tabs.get(id)).url!==t.url)throw Error('页面网址已变化，请重新查找。')
 const history=await historyMap()
 const handled=new Set()
 const skipped=new Set()
 const intro=config.useText?config.text:''
 const summary=[config.label+' · '+(config.areas.join('、')||'不限地区'),describe(config),intro?'文字 · '+intro.slice(0,100)+(intro.length>100?'…':''):'不发文字',config.useImage?'图片 · '+config.file.name:'不发图片','共 '+limit+' 次，异常岗位占用一次名额。确认开始？']
 const day=new Date().toLocaleDateString('sv-SE')
 const today=await dailyKeys(history,day)
 const cap=dailyLimit()
 if(manual&&today.size+limit>cap)throw Error('本地今日已记录 '+today.size+' 个岗位，最多再选 '+Math.max(0,cap-today.size)+' 个')
 summary.unshift('本地今日已记录 '+today.size+' / '+cap+'，请同时核对平台剩余额度')
 if(auto){
  if(today.size>=cap)throw Error('今日额度已用完')
  if(!ai)summary.splice(-1,1,'关键词投递 · '+limit+' 个任务。仅按关键词、地区及历史去重筛选，不执行 AI 判断。确认后自动点击立即沟通并发送，最多消耗 '+Math.min(limit,cap-today.size)+' 次沟通额度。确认开始？')
  else summary.splice(-1,1,'逐岗自动投递 '+limit+' 个任务，每次分析一条 JD，依据「'+policyText()+'」通过 且无明显风险即自动点击立即沟通并发送，不再逐个询问。跳过也计任务。最多消耗 '+Math.min(limit,cap-today.size)+' 次沟通额度。确认开始？')
 }
 if(manual)summary.splice(-1,0,...queue.map(r=>r.job.title+' · '+r.job.company+' · '+r.who.name))
 if(!confirm(summary.join('\n')))return
 const media=await payload(config)
 resetRun();progress()
 batch={version:'2.0.0',decisions:[],filters:filters(),useText:config.useText,useImage:config.useImage,start:Date.now(),mode:auto?(ai?'逐岗投递（AI）':'关键词投递'):'投递',limit,processed:0,verified:0,status:'运行中',issues:[]}
 if(auto){
  results=[];sourceKey='';$('choices').replaceChildren();$('log').textContent=''
  if(ai)await classifyJobs([])
 }
 let jobs=await freshList(id),moves=0
 while(count<limit){
  check()
  if(auto&&today.size>=Math.min(cap,dailyLimit())){batch.status='已达每日上限';break}
  if(auto&&dayKey()!==day)throw Error('日期变化，请重新启动')
  t.url=(await chrome.tabs.get(id)).url
  ctx=null
  const fingerprint=x=>JSON.stringify([x.id,x.title,x.company,x.area,x.id?'':x.index])
  let j=manual?queue[count].job:nextJob(jobs.filter(x=>!failed.has(auto?cardId(x):fingerprint(x))),skipped)
  if(!j){
   if(++moves>100){log('连续加载后仍无合适职位，结束本轮。');break}
   await call(id,'more')
   const before=JSON.stringify(jobs)
   for(let i=0;i<5;i++){
    await wait(500)
    const next=await call(id,'list')
    if(next?.length&&JSON.stringify(next)!==before){jobs=next;break}
   }
   if(JSON.stringify(jobs)===before){log('当前列表没有更多合适岗位，已停止。');break}
   continue
  }
  const key=jobKey(j)
  log((titleTier(j.title)===1?'[优先] ':'[匹配] ')+(j.area||'地区不限')+' · '+j.company+' · '+j.title)
  let snapshot={...j},stageLabel='',fault='',clickedOK=false
  let listUrl=t.url,chat=null,started=false,identity=null
  ctx={step:'选择岗位',since:Date.now(),title:j.title,company:j.company,area:j.area,name:'未识别',text:'未发送',image:'未发送',position:j.index+1}
  try{
  $('latest').textContent='核对职位 · '+j.title+' · '+j.company
  if(auto){failed.add(cardId(j));moves=0}
  if(manual)j=await locateReviewed(id,jobs,j)
  if(!await call(id,'pick',j))throw Error('职位已变化或无法唯一定位')
  step('核对职位详情')
  await wait(850)
  const info=await until(async()=>{
   const v=await call(id,'detail',j)
   return ai&&v?.action==='立即沟通'&&!v.jd?null:v
  },'详情或 JD 未匹配',9150)
  const who={...info,title:j.title}
  Object.assign(snapshot,who)
  if(manual){const {score,reason}=queue[count];Object.assign(snapshot,{score,reason,pass:eligible(queue[count])})}
  ctx.name=info.name
  if(manual){
   const r=queue[count]
   if(applicationKey(who)!==applicationKey(r.who)||!info.jd||info.jd!==r.who.jd)throw Error('招聘人或 JD 已变化，未发送')
   if(history.has(applicationKey(who))||info.action!=='立即沟通')throw Error('已经沟通或命中历史')
  }
  identity=applicationKey(who)
  log(info.name+' · '+info.action)
  if(history.has(identity)||handled.has(identity)||(auto&&today.has(identity))){
   initialSkip(snapshot,'历史已投递或本轮重复')
   log(history.has(identity)?'跳过 · 招聘人、岗位和公司与本地投递记录一致':'跳过 · 本轮或今日已处理')
   skipped.add(key)
   jobs=await freshList(id)
   continue
  }
  if(info.action!=='立即沟通'){
   initialSkip(snapshot,'已经沟通')
   skipped.add(key)
   jobs=await freshList(id)
   t.url=(await chrome.tabs.get(id)).url
   continue
  }
  if(ai){
   handled.add(identity)
   step('Codex 判断')
   log('任务 '+(count+1)+' / '+limit+' · 正在分析 '+j.title)
   const verdict=await classifyJobs([{job:j,who}],true)
   check()
   const pass=eligible(verdict)
   verdict.reason=decisionReason(verdict)
   Object.assign(snapshot,{score:verdict.score,reason:verdict.reason,pass})
   batch.decisions.push({title:j.title,company:j.company,name:who.name,score:verdict.score,reason:verdict.reason,pass})
   log(verdict.score+' 分 · '+(pass?'通过':'跳过')+' · '+verdict.reason)
   if(!pass){
    outcome(snapshot,'skips','AI 跳过',verdict.reason)
    if(count+1<limit)jobs=await call(id,'list')||[]
    count++;declined++;progress()
    continue
   }
  }
  if(auto){
   step('点击前复核')
   const again=await call(id,'detail',j)
   if(!again||again.action!=='立即沟通'||(ai&&again.jd!==who.jd)||again.name!==who.name||again.company!==who.company)throw Error('职位信息变化，未沟通')
  }
  listUrl=(await chrome.tabs.get(id)).url
  const old=(await tabs()).map(t=>t.id)
  const record=async stage=>{
   const row={name:who.name,company:who.company,title:j.title,time:history.get(identity)?.time||Date.now(),stage}
   stageLabel=stage
   row.snapshot='job:'+identity
   snapshot.time=row.time
   history.set(identity,row)
   await chrome.storage.local.set({applications:Object.fromEntries(history)})
   try{await vault(row.snapshot,{...snapshot,stage,text:ctx.text,image:ctx.image})}catch{log('岗位快照保存失败，已保留沟通记录')}
   log(stage)
   if($('history').open)await showHistory()
  }
  step('打开沟通页')
  if(new Date().toLocaleDateString('sv-SE')!==day)throw Error('日期变化，请重新筛选')
  if(today.has(identity))throw Error('本日已有沟通尝试')
  if(today.size>=Math.min(cap,dailyLimit()))throw Error('已达每日上限')
  today.add(identity)
  await chrome.storage.local.set({jdAttempts:{day,keys:[...today]}})
  check()
  usedToday=today;quotaDay=day;updateCount()
  if(manual){queue[count].used=true;queue[count].note.textContent='已尝试沟通，请查阅记录'}
  started=true
  log('准备沟通')
  uncertain++
  let clicked
  try{clicked=await call(id,'start',j,who)}
  catch(e){
   await record('点击状态待核实，禁止自动重复沟通')
   throw e
  }
  if(!clicked||clicked.blocked){
   started=false;uncertain--;today.delete(identity)
   await chrome.storage.local.set({jdAttempts:{day,keys:[...today]}})
   updateCount()
   throw Error(clicked?.blocked||'未能确认沟通入口')
  }
  uncertain--;clicks++;clickedOK=true;progress()
  await record('已点击立即沟通')
  step('核对会话')
  await wait(900)
  let opened=false,selected=false,lastState=""
  log("等待会话 · "+who.name+" · "+who.company)
  chat=await until(async()=>{
   for(const tab of await tabs()){
    if(tab.id!==id&&(old.includes(tab.id)||tab.openerTabId!==id))continue
    if(tab.status==='loading')continue
    let state
    try{state=await call(tab.id,'contact',j,who,!selected)}
    catch(e){if(/Frame|document|页面已切换/i.test(e.message))continue;throw e}
    if(state==='ready')return tab.id
    if(state==='ambiguous')throw Error('左侧有多个同名同公司联系人，未发送，请人工核对')
    if(state==='clicked'){selected=true;log('已选中匹配的联系人，正在核对职位')}
    if(state!=='waiting'&&lastState!==state){
     lastState=state
     ctx.detail=({empty:"右侧会话为空",different:"姓名或职位不匹配",companyConflict:"公司信息冲突",noSelectedCompany:"右侧缺少公司且左侧未核对成功"})[state]||state
     if(state==='empty')log('右侧会话为空，等待左侧出现匹配的姓名和公司')
     if(state==='different')log('等待右侧招聘人和职位匹配，暂不发送')
     if(state==='noSelectedCompany')log('右侧未显示公司，等待核对左侧选中联系人的姓名和公司')
     if(state==='companyConflict')log('右侧公司或身份信息不符，暂不发送')
    }
   }
   if(!selected&&!lastState&&!opened&&(await chrome.tabs.get(id)).status==='complete')opened=await call(id,'go',j,who)
  },'无法核对聊天对象',9100)
  delete ctx.detail
  const act=(op,data)=>call(chat,op,j,who,data)
  if(config.useText){
  step('填写文案')
  await act('fill',intro);await wait(400)
  step('发送简介')
  ctx.text='发送状态未知'
  await act('send',intro)
  step('等待简介回显')
  await until(()=>act('echo',intro),'未看到简介回显')
  ctx.text='已回显'
  await record('简介已回显')
  }else ctx.text='未启用'
  if(!config.useImage){
   ctx.image='未启用'
   verified++
  }else{
  const {ratio}=media
  let received=false,existing=false
  if(config.useText)await record('图片待核实')
  step('上传图片')
  ctx.image='上传状态未知'
   const upload=await act('upload',{...media,intro})
   existing=!!upload.existing
   if(!config.useText&&!existing)await record('图片已提交，待核实')
   ctx.image=existing?'已有相似图片，未重发':'已尝试上传，未核实'
   step('核对图片送达')
   const {before,stale}=upload
   if(stale)log('上传前已有图片摘要，已排除旧回执，仅核对本次图片旁的送达标记')
   let confirmed=false,last='',stable=0,busySince=0
   const deadline=Date.now()+10000
   while(!existing){
    check()
    const state=await act('picture',{before,ratio,intro,stale})
    if(state==='failed')throw Error('图片消息显示发送失败')
    if(state!==last){
     stable=0
     last=state
     ctx.detail=({missing:'未找到新图片',pending:'未见回执',uploading:'正在上传',sidebarBusy:'右侧仍在加载',imageReceipt:'图片回执',delivered:'列表回执'})[state]||state
     if(state==='sidebarBusy'){
      busySince=Date.now()
      log('当前联系人已显示图片送达，右侧仍在加载，继续核对 6 秒')
     }
     if(state==='uploading')log('图片上传中，等待送达回执')
     if(state==='pending')log('图片缩略图已出现，等待图片送达回执')
    }
    if(['delivered','imageReceipt','sidebarBusy'].includes(state)){
     if(++stable>=3&&(state!=='sidebarBusy'||Date.now()-busySince>=6000)){
      received=true
      log(state==='imageReceipt'?'已核对右侧图片的送达回执':'已核对左侧当前联系人的图片回执')
      break
     }
    }else if(!confirmed&&state==='missing'&&Date.now()<deadline)confirmed=await act('confirm')
    const remaining=deadline-Date.now()
    if(remaining<=0)break
    await wait(Math.min(500,remaining))
   }
  if(existing){
   if(config.useText)await record('会话中已有相同比例图片，未重复上传 · 未核实')
   issue('已有相同比例图片，未重复上传')
  }else if(received){
   ctx.image='已送达'
   await record('已核对图片和送达标记')
   verified++
  }else{
   await record('图片超时未核实')
   issue('10 秒内未确认图片送达')
  }
  }
  }catch(e){
   if(stop||/请先完成登录|日期变化|页面提示限制|已离开 BOSS|QUOTA|quota|Extension context invalidated/.test(e.message))throw e
   if(ctx.step==='Codex 判断'&&/登录|额度不足|服务版本|启动|双击/.test(e.message))throw e
   issue(e.message)
   fault=e.message
   failed.add(fingerprint(j))
   if(identity)handled.add(identity)
   skipped.add(key)
  }
  const reason=fault||batch.issues.find(x=>x.title===j.title&&x.company===j.company&&x.name===ctx.name)?.reason
  if(started&&fault)await record((clickedOK?'已点击 · ':'点击待核实 · ')+fault)
  Object.assign(snapshot,{text:ctx.text,image:ctx.image})
  outcome(snapshot,clickedOK?'sent':'faults',stageLabel||reason||'未沟通',reason)
  if(manual){const r=queue[count];r.used=true;r.box.checked=false;r.note.textContent=batch.issues.some(v=>v.title===r.job.title&&v.company===r.job.company)?'异常 · 详见报告':'已处理'}
  count++
  progress()
  batch.processed=count;batch.verified=verified
  if(batch.issues.length)await saveReport(batch)
  moves=0
  check()
  if(!started){
   if(count<limit)jobs=await freshList(id,true)
   continue
  }
  step('返回职位列表')
  skipped.clear()
  jobs=await restoreJobs(id,listUrl,chat)
  t.url=(await chrome.tabs.get(id)).url
 }
 if(batch.status==='运行中')batch.status=count===limit?'已结束':'无更多合适岗位'
 log('任务结束 · '+$('progress').textContent)
 }catch(e){
  if(batch){
   if(ctx&&ctx.step!=='返回职位列表')outcome(ctx,'faults',ctx.step,stop?'手动停止，请核对沟通状态':e.message)
   batch.status=stop?'手动停止':'中断 · '+e.message
   if(!stop||ctx?.text==='发送状态未知')issue(e.message)
  }
  log('停止 · '+e.message)
 }
 finally{
 if(batch){
  $('phase').textContent=batch.status+' · '+count+' / '+limit;renderRun()
  Object.assign(batch,{clicks,uncertain,declined,end:Date.now(),processed:count,verified})
  try{await saveReport(batch,true)}catch(e){log('报告写入失败 · '+e.message)}
 }
 $('prefs').disabled=false
 freezeOptions(false);sendingBatch=false;
 if(manual&&batch&&queue.every(r=>r.used))$('choices').hidden=true
 await refreshQuota();updateCount()}
}
$('autoRun').onclick=()=>navigator.locks.request('boss-send',{ifAvailable:true},lock=>lock?runDelivery('auto'):log('已有发送任务运行中'))
$('send').onclick=()=>navigator.locks.request('boss-send',{ifAvailable:true},lock=>lock?runDelivery('selected'):log('已有发送任务运行中'))
scan()

showHistory().catch(e=>log(e.message))
