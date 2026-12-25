const $=id=>document.getElementById(id)
const log=s=>{$('latest').textContent=s;$('log').textContent+=s+'\n';$('log').scrollTop=$('log').scrollHeight}
const urls=['https://www.zhipin.com/*','https://zhipin.com/*']
const tabs=()=>chrome.tabs.query({url:urls})
let pages=[],stop=false
async function scan(){
 const prev=Number($('tabs').value||location.hash.slice(1))
 const opened=await tabs()
 pages=opened.filter(t=>t.url&&/^\/web\/geek\/jobs?\/?$/.test(new URL(t.url).pathname))
 $('tabs').replaceChildren(new Option('请选择职位页',''),...pages.map(t=>new Option('#'+t.id+'  '+t.title+'  '+new URL(t.url).pathname,t.id)))
 const target=pages.find(t=>t.id===prev)||(pages.length===1&&pages[0])
 if(target)$('tabs').value=target.id
 sourceStatus();$('source').open=!target
 const hint=pages.length?'找到 '+pages.length+' 个职位页，请选择已登录的职位列表。':
  (opened.length?'当前打开的 BOSS 页面中没有职位列表。':'')+'请登录 BOSS，点击顶部「职位」，打开求职期望列表后重试。'
 log(target?'已选择职位页，请核对登录状态。':hint)
 return target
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
function readTaskDelay(){
 const enabled=$('delayEnabled').checked,lo=$('delayMin'),hi=$('delayMax')
 lo.disabled=hi.disabled=!enabled
 const min=lo.valueAsNumber,max=hi.valueAsNumber
 const error=!lo.validity.valid||!hi.validity.valid?'请输入 0–3600 秒，最多一位小数':min>max?'最短等待时间不能超过最长等待时间':''
 $('delayError').hidden=!enabled||!error
 $('delayError').textContent=enabled?error:''
 if(enabled&&error)return null
 return {enabled,min,max}
}
function setupTaskDelay(){
 const key='taskDelay'
 let saved
 try{saved=JSON.parse(localStorage.getItem(key))}catch{}
 if(saved){
  $('delayEnabled').checked=saved.enabled===true
  $('delayMin').value=saved.min??2
  $('delayMax').value=saved.max??4
 }
 readTaskDelay()
 const save=()=>{
  const value=readTaskDelay()
  if(!value)return
  localStorage.setItem(key,JSON.stringify(value))
 }
 $('delayEnabled').onchange=save
 $('delayMin').oninput=$('delayMax').oninput=save
}
setupTaskDelay()
async function pauseBetweenJobs({min,max}){
 const ms=Math.round(1000*(min+Math.random()*(max-min)))
 if(!ms)return
 const end=performance.now()+ms
 log('任务间隔 · 本次等待 '+(ms/1000).toFixed(1)+' 秒')
 try{
  for(let left=ms;left>0;left=end-performance.now()){
   $('liveJob').textContent='距下一次投递检查还有 '+(Math.ceil(left/100)/10).toFixed(1)+' 秒'
   await wait(Math.min(100,Math.ceil(left)))
  }
 }finally{$('liveJob').textContent=''}
}
async function until(fn,msg,timeout=10000){
 const end=Date.now()+timeout
 do{check();const v=await fn();if(v)return v;await wait(Math.max(0,Math.min(end-Date.now(),450)))}while(Date.now()<end)
 throw Error(msg+'（等待 10 秒超时）')
}
async function call(tabId,op,j,who,data,deadline=Infinity){
 const end=Math.min(Date.now()+10000,deadline)
 if(Date.now()>=end)throw Error('页面操作超时')
 let timer
 try{
  return await Promise.race([invokePage(tabId,op,j,who,data,end),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('页面操作等待 10 秒超时')),Math.max(0,end-Date.now()))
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
function applicationKey({name,title,company,recruiter}){
 const parts=[name,title,company].map(v=>typeof v==='string'?v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'')
 if(parts.some(v=>!v))throw Error('缺少招聘人、职位或公司，无法核对历史')
 if(recruiter)parts[0]='id:'+recruiter
 return JSON.stringify(parts)
}
// 旧记录没有稳定招聘者编号时按显示姓名兼容匹配。
const repeatWindowMs=72*60*60*1000
function applicationStatus(history,who,now=Date.now()){
 const legacyKey=applicationKey({...who,recruiter:''})
 const matches=who.recruiter?[history.get(applicationKey(who)),history.get(legacyKey)]:
  [...history.values()].filter(row=>applicationKey({...row,recruiter:''})===legacyKey)
 let repeat=false
 for(const row of matches){
  if(!row)continue
  const time=Number(row.time)
  if(!Number.isFinite(time)||time<=0)return {reason:'历史投递时间不明',repeat:false}
  if(now-time<=repeatWindowMs)return {reason:'近 72 小时已投递',repeat:false}
  repeat=true
 }
 return {reason:'',repeat}
}
function knownApplication(history,who,now){
 return !!applicationStatus(history,who,now).reason
}
const canChat=action=>['立即沟通','继续沟通'].includes(action)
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
 try{
  archive=[...(await historyMap()).values()].sort((a,b)=>b.time-a.time)
  filterArchive()
 }catch{ $('records').textContent='读取投递记录失败，请重新打开助手' }
}
$('history').ontoggle=()=>{if($('history').open)showHistory()}

async function nextJob(id,jobs,skipped){
 let fallback,best=Infinity
 for(const job of jobs){
  check()
  if(skipped.has(jobKey(job))||preSkipped.has(cardId(job)))continue
  const row=await readBeforeScreen(id,job)
  check()
  const exclude=config.exclude.find(w=>normalize(job.title).includes(normalize(w)))
  const tier=titleTier(job.title)
  const reason=!row.jd?'JD 读取失败 · '+row.jdNote:
   blockedCompany(job)||(config.areas.length&&!job.area?'工作地点不符合要求':
   exclude?'命中排除词「'+exclude+'」':!tier?'关键词不匹配':'')
  const rejection=reason||await salaryReason(row)
  check()
  if(rejection){initialSkip(row,rejection);continue}
  const candidate={...job,salary:row.salary||job.salary,jdKey:row.jdKey}
  if(tier===1)return candidate
  if(tier<best){fallback=candidate;best=tier}
 }
 return fallback
}
async function freshList(id,returning=false){
 let clicked=false,prev='',missing=false
 const deadline=Date.now()+10000
 try{return await until(async()=>{
  if((await chrome.tabs.get(id)).status==='loading')return
  let state
  try{state=await call(id,'target',null,null,!clicked,deadline)}
  catch(e){if(/Frame|document|页面已切换/i.test(e.message))return;throw e}
  missing=state==='missing'
  if(missing){prev='';return}
  if(state==='switch'){
   if(!clicked){clicked=true;log('切换到 '+config.label+'');await wait(900)}
   return
  }
  const jobs=await call(id,'list',null,null,null,deadline)
  if(!jobs?.length){prev='';return}
  const token=JSON.stringify(jobs)
  if(prev===token){globalThis.dashboard?.source(id);return jobs}
  prev=token
 },'无法确认 '+config.label+'已选中且列表已更新，请核对页面')}
 catch(e){
  if(missing&&!returning&&e.message.includes('等待 10 秒超时'))throw Error('等待 10 秒仍未找到「'+config.label+'」，请核对职位页的求职期望与插件基本信息是否一致。')
  throw e
 }
}
let reports=[]
function displayReport(){
 const b=reports[Number($('batch').value)]
 if(!b)return
 $('issues').textContent=[b.status+(['逐岗投递','逐岗投递（AI）','关键词投递'].includes(b.mode)?' · 点击 '+b.clicks+(b.mode==='关键词投递'?'':' · AI 跳过 '+b.declined)+' · 点击待核实 '+b.uncertain:'')+' · '+(b.deliveryGoal?'已投递 '+b.verified:b.processed)+'/'+(b.whole?'整个列表':b.limit)+' · 异常 '+b.issues.length,
 ...(b.fallbacks||[]).map(x=>x.company+' · '+x.title+' · 文案回退 · '+x.reason),
 ...(b.decisions||[]).map(d=>d.company+' · '+d.title+' · '+d.score+' 分 · '+(d.pass?'通过':'跳过')+' · '+d.reason),
 ...b.issues.map((x,i)=>(i+1)+'. '+[x.company,x.title,x.name,x.area].filter(Boolean).join(' · ')+'\n'+x.step+' · '+x.reason+(x.audit?' · 复核 '+x.audit:'')+(x.detail?' · '+x.detail:'')+'\n简介 '+x.text+' · 图片 '+x.image+' · '+(x.ms/1000).toFixed(1)+' 秒')].join('\n\n')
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
loadReports().catch(e=>{$('issues').textContent='读取异常报告失败';log(e.message)})
async function saveReport(b,finish=false){
 const old=(await chrome.storage.local.get('reports')).reports||[]
 const list=[b,...old.filter(x=>x.start!==b.start)]
 await chrome.storage.local.set({reports:list})
 if(finish){
  await loadReports()
  globalThis.dashboard?.finish(b)
  log(b.status+' · 已点击 '+(b.clicks||0)+' · 发送已核实 '+b.verified+' · 异常 '+b.issues.length+' · 文案回退 '+(b.fallbacks?.length||0)+'（已保存报告）')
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
// 只在原标签页读取 JD。一次分析最多六岗，结果按原顺序消费。
async function planGroup(id,jobs,failed,skipped,history,today,handled,size){
 const rows=[],seen=new Set(),tasks=[]
 let failure
 try{
 for(const card of jobs){
  if(failure)throw failure
  if(rows[0]?.verdict)break
  if(failed.has(cardId(card)))continue
  const job=await nextJob(id,[card],skipped)
  if(!job)continue
  const who=readCards.get(cardId(job))
  const link=detailURL(job.link)
  let reason=!link||new URL(link).pathname!==job.id?'缺少可核对的独立职位链接':
   !who.name?'未识别招聘人':!canChat(who.action)?'页面无可点击的沟通入口':screening(job,who)
  if(!reason){
   const key=applicationKey(who)
   reason=applicationStatus(history,who).reason
   if(!reason&&(today.has(key)||handled.has(key)||seen.has(key)))reason='本轮重复或今日已尝试'
   seen.add(key)
  }
  if(reason){initialSkip(who,reason);continue}
  if(failure)throw failure
  const row={job,who}
  tasks.push(requestVerdict([row],true,rows.length).then(v=>{row.verdict=v},e=>{failure??=e;abortJudgments()}))
  rows.push(row)
  $('liveJob').textContent='AI 并行判断 · '+rows.length+' 岗'
  if(rows.length>=size||rows[0].verdict)break
 }
 if(!rows.length)return []
 $('liveJob').textContent='AI 逐岗判断 · '+rows.length+' 个岗位'
 log('本组 '+rows.length+' 个岗位 · 保留原列表，按顺序沟通')
 await Promise.all(tasks)
 if(failure)throw failure
 return rows
 }catch(e){abortJudgments();throw e}
}
const chatURL=url=>/^https:\/\/(?:www\.)?zhipin\.com\/web\/geek\/chat(?:[/?#]|$)/.test(url||'')
async function releaseJobTabs(listId,workId,chatId,link){
 if(!workId||workId===listId)return
 for(const tid of new Set([chatId,workId])){
  if(!tid||tid===listId)continue
  try{
   const tab=await chrome.tabs.get(tid)
   const url=tab.pendingUrl||tab.url
   const sameJob=detailURL(url)&&new URL(url).pathname===new URL(link).pathname
   if(tid===workId?sameJob||chatURL(url):tab.openerTabId===workId&&chatURL(url))await chrome.tabs.remove(tid)
  }catch{}
 }
 try{await chrome.tabs.update(listId,{active:true})}catch{}
}
async function keepPanelVisible(sourceId,windows=chrome.windows){
 const idle={restore:async()=>{},dispose(){}}
 if(!Number.isInteger(sourceId)||!windows?.onFocusChanged)return idle
 try{
  const panel=await windows.getCurrent()
  if(panel.type!=='popup'||panel.id===sourceId)return idle
  let alive=true
  async function restore(){
   try{
    const [popup,source]=await Promise.all([windows.get(panel.id),windows.get(sourceId)])
    if(alive&&source.focused&&popup.state!=='minimized'&&!popup.focused)
     await windows.update(panel.id,{focused:true})
   }catch{} // 窗口被关闭时不影响投递和记录
  }
  const changed=id=>{if(id===sourceId)return restore()}
  windows.onFocusChanged.addListener(changed)
  return {restore,dispose(){alive=false;windows.onFocusChanged.removeListener(changed)}}
 }catch{return idle}
}
async function runDelivery(mode,resume=null){
 if(editingDraft||sendingBatch||reviewing||!['auto','selected'].includes(mode))return
 await libraryReady
 if(!validPay()){dashboard.go('extraRules');payField.focus();return log('请先填写最低可接受月薪')}
 if(!validGreeting())return log('请检查生成字数范围')
 const saved=await vault('checkpoint')
 if(saved&&!resume)return log('请先继续或放弃未完成批次')
 if(resume&&saved?.batch.start!==resume.batch.start)return log('批次已变更，请重新打开助手')
 const auto=mode==='auto'
 const manual=!auto
 const ai=auto&&$('aiMode').checked
 if(manual&&!$('aiMode').checked)return log('请先开启二级 AI 判断')

 if(!validPolicy())return log('请检查每日上限和预选分数')
 const queue=resume?resume.queue.map(r=>({...r,box:{},note:{}})):manual?chosenJobs().sort((a,b)=>b.score-a.score||a.order-b.order):[]
 if(queue.some(r=>r.unsaved))return log('请先保存或取消岗位文案修改')
 if(!await scan()){
  $('phase').textContent=resume?'等待选择职位页 · 已保留进度':'未启动 · 请选择职位页'
  $('task').open=true
  $('source').scrollIntoView({block:'center'})
  return
 }
 if(manual&&!resume&&(!queue.length||reviewKey()!==sourceKey))return log('请按当前页面和筛选条件重新分析并勾选')

 if(!await settingsReady||$('prefs').disabled)return log('请等设置加载完成再试')
 $('prefs').disabled=true
 try{
  if(ai||manual)await profileReady
  if(resume&&resume.settings!==await settingsStamp(ai||manual,readOptions()))throw Error('设置或发送内容已变化，请恢复原设置或放弃旧批次')
  await saveOptions()
 }catch(e){status(e.message,true);$('prefs').disabled=false;globalThis.dashboard?.navigate('preferences');$('notice').scrollIntoView({block:'center'});return log(e.message)}
 $('prefs').disabled=false
 const whole=ai&&(resume?!!resume.batch.whole:$('wholeList').checked)
 const id=Number($('tabs').value),limit=whole?Infinity:resume?resume.batch.limit:manual?queue.length:Number($('num').value)
 const t=pages.find(t=>t.id===id)
 if(!t||(!whole&&(!Number.isSafeInteger(limit)||limit<1||limit>100)))return log('请先选择标签页并填写 1–100 的整数。')
 stop=false
 const delay=readTaskDelay()
 if(!delay){$('delayError').scrollIntoView({block:'center'});return log($('delayError').textContent)}
 sendingBatch=true
 let count=0,verified=0,batch=null,ctx=null
 // 保留检查序号供断点恢复使用。
 const goal=auto&&!whole
 const done=()=>goal?verified:count
 const audited=new Set()
 const rescreen=resume&&!manual&&!resume.screenV2&&!resume.batch.processed&&!resume.batch.clicks&&!resume.batch.uncertain
 const failed=new Set(rescreen?[]:resume?.failed)
 let cursor=resume?.cursor||0
 const state=resume||{mode,queue:queue.map(({job,who,score,reason,safe,decision,focus,draft})=>({job,who,score,reason,safe,decision,focus,draft})),settings:await settingsStamp(ai||manual)}
 const checkpoint=async()=>{
  Object.assign(batch,{clicks,uncertain,declined,processed:count,verified})
  await vault('checkpoint',{...state,screenV2:true,batch,cursor,failed:[...failed],rows:outcomes.filter(x=>x.badge!=='初筛')})
 }
 function issue(reason){
  const {since,...fields}=ctx||{since:Date.now(),step:'任务初始化',text:'未发送',image:'未发送'}
  mergeIssue(batch,{...fields,reason,time:Date.now(),ms:Date.now()-since})
  log('异常 · '+[fields.company,fields.title,fields.step,reason].filter(Boolean).join(' · '))
 }
 function step(label){ctx.step=label;ctx.since=Date.now();$('liveJob').textContent=[ctx.title,label].filter(Boolean).join(' · ')}
 let clicks=0,declined=0,uncertain=0
 const progress=()=>{progressUI(done(),limit,goal?'已投递':'处理中');if(auto){$('progress').textContent=(goal?'已投递 ':'任务 ')+done()+' / '+(whole?'整个列表':limit)+' · 已点击 '+clicks+(ai?' · AI 跳过 '+declined:'')+' · 已检查 '+count+' · 已核实 '+verified+' · 点击待核实 '+uncertain;return}
$('progress').textContent='已处理 '+count+' / '+limit+(config.useImage?' · 图片已送达 ':' · 文字已回显 ')+verified+' · 未核实 '+(count-verified)}
 footerState()
 $('prefs').disabled=true
 let panelVisibility
 freezeOptions(true)
 try{
 if((await chrome.tabs.get(id)).url!==t.url)throw Error('页面网址已变化，请重新查找。')
 const history=await historyMap()
 const handled=new Set()
 const skipped=new Set()
 const fixed=config.useText?config.text:''
 const summary=[config.label+' · '+(config.areas.join('、')||'不限地区'),describe(config),customGreeting()?greetingLabel()+' · '+greetingPrefs[greetingMode()].join('–')+' 字。仅使用已启用经历，生成失败使用固定文案。':fixed?'固定文案 · '+fixed.slice(0,100):'不发文字',config.useImage?'图片 · '+config.file.name:'不发图片','共 '+limit+' 次，异常岗位占用一次名额。确认开始？']
 const day=new Date().toLocaleDateString('sv-SE')
 const today=await dailyKeys(history,day)
 const cap=dailyLimit()
 if(resume){
  if(/login|verify|security/.test(t.url))throw Error('请先完成登录或验证')
  ;({processed:count,verified,clicks,uncertain,declined}=resume.batch)
 }
 if(manual&&today.size+queue.length-cursor>cap)throw Error('本地今日已记录 '+today.size+' 个岗位，最多再选 '+Math.max(0,cap-today.size)+' 个')
 summary.unshift('本地今日已记录 '+today.size+' / '+cap+'，请同时核对平台剩余额度')
 const quotaNotice='跳过和未核实不计成功。已点击仍占每日额度，实际沟通可能超过目标，最多再尝试 '+Math.max(0,cap-today.size)+' 次。确认开始？'
 if(auto){
  if(done()<limit&&today.size>=cap)throw Error('今日额度已用完')
  const target=whole?'遍历整个列表':'目标投递成功 '+limit+' 个岗位'
  if(!ai)summary.splice(-1,1,'关键词投递 · '+target+'。按关键词、地区、投递限制及历史去重筛选，自动沟通并发送。'+quotaNotice)
  else summary.splice(-1,1,'逐岗自动投递 · '+target+'。按「'+policyText()+'」并行分析，每组最多 6 个，合适的逐一新开标签页自动沟通并发送。'+quotaNotice)
 }
 if(manual)summary.splice(-1,0,...queue.slice(cursor).map(r=>r.job.title+' · '+r.job.company+' · '+r.who.name))
 if(resume)summary.push(whole?'继续遍历整个列表，仍受每日沟通上限限制。':manual?'继续处理所选 '+(queue.length-cursor)+' 岗。':'继续投递，还需核实成功 '+Math.max(0,limit-verified)+' 岗。'+quotaNotice)
 if(resume)summary.splice(1,summary.length-2,config.label+' · '+resume.batch.mode+(goal?' · 已投递 '+verified:' · 已处理 '+count)+'。请确认 BOSS 登录账号与原批次一致。',...queue.slice(cursor).map(r=>r.job.title+' · '+r.job.company+' · '+r.who.name))
 if(rescreen)summary.push('将按新规则重新检查当前列表。')
 if(paySwitch.checked)summary.push('仅投月薪上限达到 '+rules.monthlyK+'K 的岗位，面议或区间不明跳过。')
 summary.push('同一岗位近 72 小时内已投递则跳过，超过 72 小时可再次发送文案及已启用的图片。')
 if(ai||customGreeting())summary.push('AI 功能将把岗位与相关脱敏资料发送至设置中的 LLM API，按实际用量计费。')
 if(delay.enabled)summary.push('每次沟通后随机等待 '+delay.min+'–'+delay.max+' 秒再继续。')
 if(!confirm(summary.join('\n')))return
 panelVisibility=await keepPanelVisible(t.windowId)
 const media=await payload(config)
 const photo=await photoStamp(config.file)
 $('task').open=true
 $('phase').textContent='检查职位列表'
 log('正在确认「'+config.label+'」和职位列表，最多等待 10 秒。')
 let jobs=await freshList(id),moves=0
 check()
 resetRun();progress()
 batch=resume?.batch||{version:'2.6.3',greeting:greetingLabel(),fallbacks:[],decisions:[],filters:filters(),useText:config.useText,useImage:config.useImage,start:Date.now(),mode:auto?(ai?'逐岗投递（AI）':'关键词投递'):'投递',whole,limit:whole?0:limit,processed:0,verified:0,status:'运行中',issues:[]}
 batch.deliveryGoal=goal
 batch.usageId=aiUsage.begin(batch.usageId,manual)
 batch.status='运行中'
 outcomes=resume?.rows||[]
 await checkpoint()
 if(auto){
  results=[];sourceKey='';$('choices').replaceChildren();$('log').textContent=''
  if(ai&&done()<limit)await classifyJobs([])
 }
 let planned=[],pauseDue=false
 const audit=async()=>{
  ctx={step:'批末复核',since:Date.now()}
  $('liveJob').textContent='复核中 · 仅检查已有会话'
  try{await auditBatch(batch,history,audited)}
  finally{verified=batch.verified;progress();await checkpoint()}
 }
 while(done()<limit&&(!manual||cursor<queue.length)){
  if(goal&&config.useImage&&clicks>=limit){
   const pending=pendingRows(batch,history).filter(r=>r.pending&&!audited.has(applicationKey(r)))
   if(verified+pending.length>=limit){
    await audit()
    if(verified>=limit)break
   }
  }
  check()
  if(auto&&today.size>=Math.min(cap,dailyLimit())){batch.status='已达每日上限';break}
  if(pauseDue){
   ctx=null
   pauseDue=false
   await pauseBetweenJobs(delay)
   check()
  }
  if(dayKey()!==day)throw Error('日期变化，请重新启动')
  t.url=(await chrome.tabs.get(id)).url
  ctx=null
  if(ai&&!planned.length){
   ctx={step:'分组判断',since:Date.now(),title:'职位列表',company:'',name:''}
   planned=await planGroup(id,jobs,failed,skipped,history,today,handled,Math.min(6,limit-done(),cap-today.size))
   check()
  }
  const ready=planned.shift()
  let j=ai?ready?.job:manual?queue[cursor].job:await nextJob(id,jobs.filter(x=>!failed.has(cardId(x))),skipped)
  if(!j){
   if(++moves>100){log('连续加载后仍无合适职位，结束本轮。');break}
   await call(id,'more')
   const fingerprint=list=>JSON.stringify(list.map(cardId))
   const before=fingerprint(jobs)
   for(let i=0;i<5;i++){
    await wait(500)
    const next=await call(id,'list')
    if(next?.length&&fingerprint(next)!==before){jobs=next;break}
   }
   if(fingerprint(jobs)===before){log('当前列表没有更多合适岗位，已停止。');break}
   continue
  }
  const key=jobKey(j)
  log((titleTier(j.title)===1?'[优先] ':'[匹配] ')+(j.area||'地区不限')+' · '+j.company+' · '+j.title)
  // Keep the recorder available after the per-job try/catch. It is assigned before started becomes true.
  let record
  let intro=fixed,combinedDraft
  let snapshot={...j},stageLabel='',fault='',clickedOK=false
  let listUrl=t.url,workId=id,chat=null,started=false,identity=null
  ctx={step:'选择岗位',since:Date.now(),title:j.title,company:j.company,area:j.area,name:'未识别',text:'未发送',image:'未发送',position:j.index+1}
  try{
  $('latest').textContent='核对职位 · '+j.title+' · '+j.company
  if(auto)moves=0
  if(manual)j=await locateReviewed(id,jobs,j)
  let info=ready?.who
  if(!ai){
  if(!await call(id,'pick',j))throw Error('职位已变化或无法唯一定位')
  step('核对职位详情')
  await wait(850)
  info=await until(async()=>{
   const v=await call(id,'detail',j)
   return v?.jd?.trim()?v:null
  },'详情或 JD 未匹配',9150)
  }
  const who={...info,title:j.title}
  Object.assign(snapshot,who,{salary:who.salary||j.salary||'',salaryImage:who.salaryImage||j.salaryImage||''})
  ctx.salary=snapshot.salary
  if(manual){const {score,reason}=queue[cursor];Object.assign(snapshot,{score,reason,pass:eligible(queue[cursor])})}
  ctx.name=info.name
  if(manual){
   const r=queue[cursor]
   if(applicationKey(who)!==applicationKey(r.who)||!info.jd||info.jd!==r.who.jd)throw Error('招聘人或 JD 已变化，未发送')
   if(who.recruiter!==r.who.recruiter)throw Error('招聘人标识变化')
  }
  identity=applicationKey(who)
  log(info.name+' · '+info.action)
  const skip=async reason=>{
   initialSkip(snapshot,reason);log('跳过 · '+reason)
   skipped.add(key)
   failed.add(cardId(j))
   if(manual){queue[cursor].used=true;queue[cursor++].box.checked=false;batch.filtered=(batch.filtered||0)+1}
   await checkpoint()
   // 此时仍在原职位列表，下一次选择前再次核对卡片身份。
   if(!manual||cursor<queue.length){
    try{jobs=await call(id,'list')||[]}catch(e){if(stop||/页面提示限制/.test(e.message))throw e;jobs=[]}
   }
  }
  const why=screening(j,who,history)||await checkJobPay(j,who)
  check()
  if(who.salary)snapshot.salary=who.salary
  if(why){await skip(why);continue}
  const duplicate=applicationStatus(history,who).reason
  if(duplicate){await skip(duplicate);continue}
  if(handled.has(identity)||(auto&&today.has(identity))){
   await skip('本轮重复或今日已尝试');continue
  }
  if(!canChat(info.action)){await skip('页面无可点击的沟通入口');continue}
  if(ai){
   handled.add(identity)
   step('AI 判断')
   log('检查第 '+(count+1)+' 岗 · 读取判断结果 '+j.title)
   const verdict=ready.verdict
   check()
   combinedDraft=verdict.draft
   const pass=eligible(verdict)
   verdict.reason=decisionReason(verdict)
   Object.assign(snapshot,{score:verdict.score,reason:verdict.reason,pass})
   batch.decisions.push({title:j.title,company:j.company,name:who.name,score:verdict.score,reason:verdict.reason,pass})
   log(verdict.score+' 分 · '+(pass?'通过':'跳过')+' · '+verdict.reason)
   if(!pass){
    outcome(snapshot,'skips','AI 跳过',verdict.reason)
    failed.add(cardId(j));count++;declined++;progress();await checkpoint()
    if(done()<limit&&!planned.length)jobs=await call(id,'list')||[]
    continue
   }
  }
  if(config.useText){
   step('准备打招呼文案')
   const target={job:j,who}
   if(manual)target.draft=queue[cursor].draft||fixedDraft('旧批次沿用固定文案')
   else if(customGreeting()&&!who.jd)target.draft=fixedDraft('未取得岗位描述')
   else if(ai)target.draft=combinedDraft||fixedDraft("缺少文案")
   else await composeRows([target])
   check()
   const {text,source,why,refs,revision}=target.draft
   if(!text?.trim())throw Error('无可用文案，未沟通')
   intro=text
   Object.assign(snapshot,{intro,writingSource:source,writingReason:why||'',references:refs||[],libraryVersion:revision||0})
   log(source+(why?' · '+why:''))
   if(why)(batch.fallbacks??=[]).push({company:j.company,title:j.title,reason:why})
  }
  {
   step('点击前复核')
   let again
   if(ai){
    if((await chrome.tabs.get(id)).url!==listUrl)throw Error('原职位列表已变化')
    const current=await call(id,'list')
    const matches=current?.filter(v=>cardId(v)===cardId(j))
    if(matches?.length!==1)throw Error('原列表职位已变化，未打开沟通')
    const link=detailURL(matches[0].link)
    if(!link||new URL(link).pathname!==j.id)throw Error('职位链接已变化')
    j={...j,link}
    step('新标签页核对职位')
    const tab=await chrome.tabs.create({windowId:t.windowId,openerTabId:id,url:link,active:true})
    await panelVisibility.restore()
    workId=tab.id
    const pay=await until(async()=>{
     const active=await chrome.tabs.get(workId)
     if(active.status==='loading')return null
     if(/login|security|verify/.test(active.url||''))throw Error('请先完成登录或验证')
     return call(workId,'inspectJob',j,who)
    },'无法核对独立职位详情')
    if(pay.blocked)throw Error(pay.blocked)
    again={...who,salary:pay.salary||'',salaryImage:pay.salaryImage||''}
   }else{
   again=await call(id,'detail',j)
   if(!again||again.action!==who.action||((ai||manual||customGreeting())&&again.jd!==who.jd)||again.recruiter!==who.recruiter||again.name!==who.name||again.company!==who.company)throw Error('职位信息变化，未沟通')
   }
   const latest=await historyMap()
   const status=applicationStatus(latest,who)
   who.repeatDelivery=status.repeat
   const deny=status.reason||screening(j,again,latest)||await checkJobPay(j,again)
   check()
   if(paySwitch.checked){
    who.payGuard={salary:again.salaryImage?'':again.salary||'',image:again.salaryImage||''}
    if(again.salary)snapshot.salary=again.salary
   }
   if(deny){await skip(deny);continue}
  }
  if(ai&&(await chrome.tabs.get(id)).url!==listUrl)throw Error('原职位列表已变化')
  listUrl=(await chrome.tabs.get(id)).url
  const old=(await tabs()).map(t=>t.id)
  const proof={batch:batch.start,slot:count,recruiter:who.recruiter||'',clicked:false}
  const previous=history.get(identity),attemptTime=Date.now()
  record=async (stage,extra={})=>{
   const row={name:who.name,company:who.company,title:j.title,time:attemptTime,stage,...proof,text:ctx.text,image:ctx.image}
   Object.assign(snapshot,proof,{intro,ratio:media.ratio,photoStamp:photo})
   stageLabel=stage
   if(snapshot.salary)row.salary=snapshot.salary
   row.snapshot='job:'+identity+':'+attemptTime
   snapshot.time=row.time
   history.set(identity,row)
   await chrome.storage.local.set({applications:Object.fromEntries(history),...extra})
   try{await vault(row.snapshot,{...snapshot,stage,text:ctx.text,image:ctx.image})}catch{log('岗位快照保存失败，已保留沟通记录')}
   log(stage)
   if($('history').open)await showHistory()
  }
  step('打开沟通页')
  if(new Date().toLocaleDateString('sv-SE')!==day)throw Error('日期变化，请重新筛选')
  if(today.has(identity))throw Error('本日已有沟通尝试')
  if(today.size>=Math.min(cap,dailyLimit()))throw Error('已达每日上限')
  today.add(identity)
  await checkpoint()
  await record('点击状态待核实，禁止自动重复沟通',{jdAttempts:{day,keys:[...today]}})
  check()
  usedToday=today;quotaDay=day;updateCount()
  if(manual){queue[cursor].used=true;queue[cursor].note.textContent='已尝试沟通，请查阅记录'}
  started=true
  log('准备沟通')
  uncertain++
  let clicked
  try{clicked=await call(workId,ai?'openChat':'start',j,who)}
  catch(e){
   await record('点击状态待核实，禁止自动重复沟通')
   throw e
  }
  if(!clicked||clicked.blocked){
   started=false;uncertain--;today.delete(identity)
   if(previous)history.set(identity,previous)
   else history.delete(identity)
   await chrome.storage.local.set({applications:Object.fromEntries(history),jdAttempts:{day,keys:[...today]}})
   updateCount()
   throw Error(clicked?.blocked||'未能确认沟通入口')
  }
  uncertain--;clicks++;clickedOK=true;ctx.clicked=true;proof.clicked=true;progress()
  await record('已点击'+info.action)
  step('核对会话')
  if(!ai)await wait(900)
  let opened=false,selected=false,lastState=""
  log("等待会话 · "+who.name+" · "+who.company)
  chat=await until(async()=>{
   for(const tab of await tabs()){
    if(tab.id!==workId&&(old.includes(tab.id)||tab.openerTabId!==workId))continue
    if(ai&&tab.id!==workId&&!chatURL(tab.url))continue
    if(ai&&tab.id!==workId)chat=tab.id
    if(tab.status==='loading')continue
    let state
    try{state=await call(tab.id,'contact',j,who,!selected)}
    catch(e){if(/Frame|document|页面已切换/i.test(e.message))continue;throw e}
    if(state?.state==='ready'){
     if(state.salary&&(!snapshot.salary||state.salary.includes('薪'))){
      ctx.salary=snapshot.salary=state.salary; snapshot.salaryImage=''
      await record('已点击'+info.action)
     }
     return tab.id
    }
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
   if(!selected&&!lastState&&!opened&&(await chrome.tabs.get(workId)).status==='complete')opened=await call(workId,'go',j,who)
  },'无法核对聊天对象',9100)
  await panelVisibility.restore()
  delete ctx.detail
  const act=(op,data,end)=>call(chat,op,j,who,data,end)
  if(config.useText){
  step('填写文案')
  await act('fill',intro);await wait(400)
  step('发送简介')
  ctx.text='发送状态未知'
  await record('简介发送状态未知')
  await act('send',intro)
  step('等待简介回显')
  const echo=await until(()=>act('echo',intro),'未看到简介回显')
  proof.textId=echo.textId||''
  ctx.text='已回显'
  if(config.useImage)await record('简介已回显')
  }else ctx.text='未启用'
  if(!config.useImage){
   ctx.image='未启用'
   proof.verified=true
   await record('简介已回显')
   verified++
  }else{
  step('上传图片')
  ctx.image='上传状态未知'
  proof.pending=true
  await record('图片待核实')
  const upload=await act('upload',{...media,intro})
  if(upload.existing)proof.noUpload=true
  ctx.image=upload.existing?'已有相似图片，未重发':'已提交，待核实'
  step('核对图片送达')
  const result=await waitReceipt(act,upload,media.ratio,intro)
  Object.assign(proof,result)
  ctx.detail=result.receipt
  ctx.image=result.verified?'已送达':result.receipt
  if(result.verified){
   await record('已核对图片和送达标记')
   verified++
  }else{
   await record(result.receipt)
   issue(result.receipt)
  }
  }
  }catch(e){
   if(stop||/请先完成登录|日期变化|页面提示限制|已离开 BOSS|QUOTA|quota|Extension context invalidated/.test(e.message))throw e
   if(ctx.step==='AI 判断')throw e
   issue(e.message)
   fault=e.message
   if(identity)handled.add(identity)
   skipped.add(key)
  }finally{
   if(ai&&workId!==id)await releaseJobTabs(id,workId,chat,j.link)
   if(ai&&workId!==id)await panelVisibility.restore()
  }
  const reason=fault||batch.issues.find(x=>x.title===j.title&&x.company===j.company&&x.name===ctx.name)?.reason
  if(started&&fault)await record((clickedOK?'已点击 · ':'点击待核实 · ')+fault)
  if(!snapshot.jd&&snapshot.jdKey)snapshot.jd=readCards.get(cardId(j))?.jd
  Object.assign(snapshot,{text:ctx.text,image:ctx.image,failedStep:reason?ctx.step:''})
  outcome(snapshot,clickedOK?'sent':'faults',stageLabel||reason||'未沟通',reason)
  if(manual){const r=queue[cursor];r.used=true;r.box.checked=false;r.note.textContent=batch.issues.some(v=>v.title===r.job.title&&v.company===r.job.company)?'异常 · 详见报告':'已处理'}
  failed.add(cardId(j))
  if(manual)cursor++
  count++
  pauseDue=delay.enabled&&started
  progress()
  await checkpoint()
  if(batch.issues.length)await saveReport(batch)
  moves=0
  check()
  if(ai){
   if(!planned.length&&done()<limit)jobs=await call(id,'list')||await freshList(id,true)
   continue
  }
  if(!started){
   if(done()<limit&&(!manual||cursor<queue.length))jobs=await freshList(id,true)
   continue
  }
  step('返回职位列表')
  skipped.clear()
  jobs=await restoreJobs(id,listUrl,chat)
  await panelVisibility.restore()
  t.url=(await chrome.tabs.get(id)).url
 }
 await audit()
 if(batch.status==='运行中'||goal&&verified>=limit)batch.status=(done()>=limit||manual&&cursor===queue.length)?'已结束':'无更多合适岗位'
 log('任务结束 · '+$('progress').textContent)
 }catch(e){
  if(batch){
   if((!stop||ctx?.clicked||ctx?.text==='发送状态未知')&&ctx&&ctx.step!=='返回职位列表'&&ctx.step!=='批末复核')outcome(ctx,ctx.clicked?'sent':'faults',ctx.step,stop?'手动停止，请核对沟通状态':e.message)
   batch.status=stop?'手动停止':'中断 · '+e.message
   if(!stop||ctx?.text==='发送状态未知')issue(e.message)
   try{await checkpoint()}catch{log('保留上次成功保存的进度')}
  }
  if(!batch){
   $('phase').textContent=resume?'未能继续 · 已保留进度':'未启动'
   $('task').open=true
  }
  log((batch?'停止':$('phase').textContent)+' · '+e.message)
 }
 finally{
 if(panelVisibility){await panelVisibility.restore();panelVisibility.dispose()}
 if(batch){
  $('liveJob').textContent=''
  $('phase').textContent=batch.status+(goal?' · 已投递 ':' · ')+done()+' / '+(whole?'整个列表':limit);renderRun()
  Object.assign(batch,{clicks,uncertain,declined,end:Date.now(),processed:count,verified})
  try{
   await saveReport(batch,true)
   if(!/^(手动停止|中断|已达每日上限)/.test(batch.status))await vault('checkpoint',null)
  }catch(e){log('报告写入失败 · '+e.message)}
 }
 $('prefs').disabled=false
 freezeOptions(false);sendingBatch=false;
 if(manual&&batch&&cursor===queue.length){results=[];sourceKey='';$('choices').replaceChildren();$('choices').hidden=true}
 if(batch&&$('jdArchive').open)await showJD()
 await refreshQuota();updateCount();await showRecovery()}
}
$('autoRun').onclick=()=>navigator.locks.request('boss-send',{ifAvailable:true},lock=>lock?runDelivery('auto'):log('已有发送任务运行中'))
$('send').onclick=()=>navigator.locks.request('boss-send',{ifAvailable:true},lock=>lock?runDelivery('selected'):log('已有发送任务运行中'))
scan()

showHistory().catch(e=>log(e.message))
