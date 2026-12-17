const $=id=>document.getElementById(id)
const log=s=>{$('log').textContent+=s+'\n';$('log').scrollTop=$('log').scrollHeight}
const urls=['https://www.zhipin.com/*','https://zhipin.com/*']
const tabs=()=>chrome.tabs.query({url:urls})
let pages=[],stop=false
async function scan(){
 const prev=Number($('tabs').value||location.hash.slice(1))
 pages=await tabs()
 $('tabs').replaceChildren(new Option('请选择职位页',''),...pages.map(t=>new Option('#'+t.id+'  '+t.title+'  '+new URL(t.url).pathname,t.id)))
 const target=pages.find(t=>t.id===prev)||(pages.length===1&&pages[0])
 if(target)$('tabs').value=target.id
 $('log').textContent=''
 log(pages.length?'找到 '+pages.length+' 个页面，请核对选择后先预览。':'请在本浏览器打开 BOSS 职位列表，再点重新查找。')
}
$('scan').onclick=scan
$('match').onclick=async()=>{
 const pasted=$('url').value.trim()
 await scan()
 $('tabs').value=''
 let url
 try{url=new URL(pasted).href}catch{return log('请粘贴完整网址。')}
 const matches=pages.filter(t=>t.url===url)
 if(matches.length!==1)return log(matches.length?'有多个同网址页面，请从下拉框手动选择。':'没有匹配的已打开页面。请在相同浏览器中复制当前网址。')
 $('tabs').value=matches[0].id
 log('已匹配 #'+matches[0].id+' '+matches[0].title)
}
$('tabs').onchange=()=>{$('url').value=''}
$('url').oninput=()=>{$('tabs').value=''}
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
 $('total').textContent='本地投递记录（'+rows.length+'）'
 $('records').textContent=rows.map(r=>[new Date(r.time).toLocaleString('zh-CN'),r.name,r.title,r.company,r.stage].join(' · ')).join('\n')||'暂无包含完整三项信息的投递记录'
}
$('history').ontoggle=()=>{if($('history').open)showHistory()}

function nextJob(jobs,skipped){
 let fallback,best=Infinity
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
 $('issues').textContent=[b.status+' · '+b.processed+'/'+b.limit+' · 异常 '+b.issues.length,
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
  $('reports').open=true
  log('本批异常 '+b.issues.length+' 条，已保存至本地异常报告')
  $('reports').scrollIntoView({block:'nearest'})
 }
}
async function run(live){
 if(!await settingsReady||$('prefs').disabled)return log('请等设置加载完成再试')
 $('prefs').disabled=true
 try{await saveOptions()}catch(e){status(e.message,true);$('prefs').disabled=false;return log(e.message)}
 $('prefs').disabled=false
 const id=Number($('tabs').value),limit=Number($('num').value)
 const t=pages.find(t=>t.id===id)
 if(!t||!Number.isSafeInteger(limit)||limit<1||limit>100)return log('请先选择标签页并填写 1–100 的整数。')
 stop=false
 let count=0,verified=0,batch=null,ctx=null
 const failed=new Set()
 function issue(reason){
  const {since,...fields}=ctx||{since:Date.now(),step:'任务初始化',text:'未发送',image:'未发送'}
  batch.issues.push({...fields,reason,time:Date.now(),ms:Date.now()-since})
  log('异常 · '+[fields.company,fields.title,fields.step,reason].filter(Boolean).join(' · '))
 }
 function step(label){ctx.step=label;ctx.since=Date.now()}
 const progress=()=>{$('progress').textContent=(live?'已处理 ':'预览匹配 ')+count+' / '+limit+(live?(config.useImage?' · 图片已送达 ':' · 文字已回显 ')+verified+' · 未核实 '+(count-verified):'')}
 progress()
 $('prefs').disabled=true
 document.querySelectorAll('button,input,select').forEach(e=>e.disabled=e.id!=='stop')
 try{
 if((await chrome.tabs.get(id)).url!==t.url)throw Error('页面网址已变化，请重新查找。')
 const history=await historyMap()
 const previewed=new Set()
 const skipped=new Set()
 const intro=config.useText?config.text:''
 const summary=[config.label+' · '+(config.areas.join('、')||'不限地区'),describe(config),intro?'文字 · '+intro.slice(0,100)+(intro.length>100?'…':''):'不发文字',config.useImage?'图片 · '+config.file.name:'不发图片','共 '+limit+' 次，异常岗位占用一次名额。确认开始？']
 if(live&&!confirm(summary.join('\n')))return
 const media=live?await payload(config):{}
 batch={version:'1.3.0',filters:filters(),useText:config.useText,useImage:config.useImage,start:Date.now(),mode:live?'投递':'预览',limit,processed:0,verified:0,status:'运行中',issues:[]}
 let jobs=await freshList(id),moves=0
 while(count<limit){
  check()
  t.url=(await chrome.tabs.get(id)).url
  ctx=null
  const fingerprint=x=>JSON.stringify([x.id,x.title,x.company,x.area,x.id?'':x.index])
  const j=nextJob(jobs.filter(x=>!failed.has(fingerprint(x))),skipped)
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
  let listUrl=t.url,chat=null,started=false,identity=null
  ctx={step:'选择岗位',since:Date.now(),title:j.title,company:j.company,area:j.area,name:'未识别',text:'未发送',image:'未发送',position:j.index+1}
  try{
  if(!await call(id,'pick',j))throw Error('职位已变化或无法唯一定位')
  step('核对职位详情')
  await wait(850)
  const info=await until(()=>call(id,'detail',j),'详情未匹配',9150)
  const who={...info,title:j.title}
  ctx.name=info.name
  identity=applicationKey(who)
  log(info.name+' · '+info.action)
  if(history.has(identity)||previewed.has(identity)){
   log(history.has(identity)?'跳过 · 招聘人、岗位和公司与本地投递记录一致':'跳过 · 本轮已预览')
   skipped.add(key)
   jobs=await freshList(id)
   continue
  }
  if(info.action!=='立即沟通'||!live){
   skipped.add(key)
   if(info.action==='立即沟通'){previewed.add(identity);count++;progress()}
   jobs=await freshList(id)
   t.url=(await chrome.tabs.get(id)).url
   continue
  }
  listUrl=(await chrome.tabs.get(id)).url
  const old=(await tabs()).map(t=>t.id)
  const record=async stage=>{
   const row={name:who.name,company:who.company,title:j.title,time:history.get(identity)?.time||Date.now(),stage}
   history.set(identity,row)
   await chrome.storage.local.set({applications:Object.fromEntries(history)})
   log(stage)
   if($('history').open)await showHistory()
  }
  step('打开沟通页')
  started=true
  log('准备沟通')
  if(!await call(id,'start',j,who))throw Error('未能确认沟通入口')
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
   if(stop||/页面提示限制|已离开 BOSS|QUOTA|quota|Extension context invalidated/.test(e.message))throw e
   issue(e.message)
   failed.add(fingerprint(j))
   if(identity)previewed.add(identity)
   skipped.add(key)
  }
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
  log('正在返回职位列表并重新选择 '+config.label+'')
  const current=await chrome.tabs.get(id)
  if(!urls.some(pattern=>current.url?.startsWith(pattern.slice(0,-1))))throw Error('原标签页已离开 BOSS，停止返回')
  check()
  if(!chat||chat===id||current.url!==listUrl){
   await chrome.tabs.update(id,{url:listUrl,active:true})
   await wait(950)
  }else{
   await chrome.tabs.update(id,{active:true})
  }
  skipped.clear()
  jobs=await freshList(id,true)
  t.url=(await chrome.tabs.get(id)).url
 }
 batch.status=count===limit?'已结束':'无更多合适岗位'
 log(live?'任务结束 · '+$('progress').textContent:'预览可沟通职位 '+count+' / '+limit)
 }catch(e){
  if(batch){
   batch.status=stop?'手动停止':'中断 · '+e.message
   if(!stop||ctx?.text==='发送状态未知')issue(e.message)
  }
  log('停止 · '+e.message)
 }
 finally{
 if(batch){
  Object.assign(batch,{end:Date.now(),processed:count,verified})
  try{await saveReport(batch,true)}catch(e){log('报告写入失败 · '+e.message)}
 }
 $('prefs').disabled=false
 document.querySelectorAll('button,input,select').forEach(e=>e.disabled=e.id==='stop')}
}
$('preview').onclick=()=>run(false)
$('send').onclick=()=>navigator.locks.request('boss-send',{ifAvailable:true},lock=>lock?run(true):log('已有发送任务运行中'))
scan()
