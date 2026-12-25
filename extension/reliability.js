// 投递前检查。只使用页面明确提供的身份和薪资，不从图片猜测数字。
const ruleKey='deliveryRules1'
let rules=JSON.parse(localStorage.getItem(ruleKey)||'null')||{blocks:[],agency:false,outsourcing:false}
function persistRules(){
 localStorage.setItem(ruleKey,JSON.stringify(rules))
 $('ruleSummary').textContent=(rules.monthlyK?'上限 ≥ '+rules.monthlyK+'K · ':'')+'黑名单 '+rules.blocks.length+[rules.agency?'跳过猎头':'',rules.outsourcing?'排除外包':''].filter(Boolean).map(s=>' · '+s).join('')
}
function drawRules(){
 for(const k of ['agency','outsourcing'])$(k).checked=rules[k]
 $('blockList').replaceChildren(...rules.blocks.map((r,i)=>{
  const row=node('div','','line'),input=node('input'),select=node('select')
  input.value=r.name;input.setAttribute('aria-label','公司名')
  select.add(new Option('完整匹配','exact'));select.add(new Option('包含匹配','contains'))
  select.value=r.kind
  select.onchange=()=>{r.kind=select.value;persistRules()}
  input.onchange=()=>{r.name=input.value.trim()||r.name;input.value=r.name;persistRules()}
  row.append(input,select,action('移除',()=>{rules.blocks.splice(i,1);drawRules()}))
  return row
 }))
 persistRules()
}
function addCompany(name){
 if(sendingBatch||reviewing||!name.trim())return
 if(!rules.blocks.some(b=>b.name===name.trim()))rules.blocks.push({name:name.trim(),kind:'exact'})
 $('companyRule').value='';drawRules();globalThis.dashboard?.go('extraRules')
}
$('addCompany').onclick=()=>addCompany($('companyRule').value)
for(const [id,key] of [['agency','agency'],['outsourcing','outsourcing']])$(id).onchange=()=>{rules[key]=$(id).checked;persistRules();updateCount()}
// 区间覆盖目标或整体更高，等价于月薪上限达到目标，统一按元比较。关闭时不改变旧批次的设置签名。
const payField=$('monthlyTarget'),paySwitch=$('payEnabled')
paySwitch.checked=Object.hasOwn(rules,'monthlyK')
payField.value=paySwitch.checked?(rules.monthlyK??''):(localStorage.getItem('lastMonthlyK')??'')
function validPay(){
 return !paySwitch.checked||(payField.validity.valid&&payField.valueAsNumber>0)
}
function changePay(event){
 event?.stopPropagation()
 payField.disabled=!paySwitch.checked
 if(!paySwitch.checked)delete rules.monthlyK
 else{
  rules.monthlyK=validPay()?payField.valueAsNumber:null
  if(validPay())localStorage.setItem('lastMonthlyK',payField.value)
 }
 $('payError').hidden=validPay()
 payField.setAttribute('aria-invalid',String(!validPay()))
 persistRules()
 globalThis.dashboard?.brief()
}
paySwitch.onchange=changePay
paySwitch.oninput=e=>e.stopPropagation()
payField.oninput=changePay
$('payError').hidden=validPay()
payField.disabled=!paySwitch.checked
function monthlyRange(raw){
 const s=String(raw||'').normalize('NFKC').replace(/\s+/g,'').toUpperCase()
 const m=s.match(/^(\d+(?:\.\d+)?)(K|千|万|元)?[-~至–—](\d+(?:\.\d+)?)(K|千|万|元)(?:元)?(?:\/月)?(?:[·•*×]\d+薪)?$/)
 if(!m)return null
 const scale={K:1000,千:1000,万:10000,元:1}
 const lo=Math.round(Number(m[1])*scale[m[2]||m[4]]),hi=Math.round(Number(m[3])*scale[m[4]])
 return lo>0&&hi>=lo&&Number.isSafeInteger(hi)?[lo,hi]:null
}
const payCacheLocal=new Map()
async function salaryReason(row){
 if(!paySwitch.checked)return ''
 if(!validPay())return '薪资设置无效'
 const image=row.salaryImage
 if(!row.salary&&image?.startsWith('data:image/png;base64,')){
  try{
   if(!payCacheLocal.has(image)){
    const {text}=await greetingRequest('extract',{kind:'png',data:image.split(',')[1]},AbortSignal.timeout(9000))
    // Windows OCR 常将区间横线识别为间隔点。保留小数点，只修复数值间的间隔点和多薪后缀。
    const raw=text.normalize('NFKC').replace(/\s/g,'')
     .replace(/([kK千万])\.(?=\d{2}薪$)/,'$1·')
     .replace(/^(\d+(?:\.\d+)?[kK千万]?)[·•−](?=\d)/,'$1-')
    if(!monthlyRange(raw))return '薪资未识别 · 图片未读出完整月薪区间'
    if(payCacheLocal.size>=250)payCacheLocal.clear()
    payCacheLocal.set(image,raw)
   }
   row.salary=payCacheLocal.get(image)
  }catch{return '薪资未识别 · 请检查本机 JD-Start.cmd 图片识别服务'}
 }
 const range=monthlyRange(row.salary)
 if(!range)return row.salary==='面议'?'薪资面议 · 无法核对区间':row.salary?'非月薪或区间不完整 · '+row.salary:'薪资未识别 · 未找到月薪区间'
 const target=Math.round(rules.monthlyK*1000)
 return range[1]>=target?'':'薪资不符 · '+row.salary+' 上限低于 '+rules.monthlyK+'K'
}
async function checkJobPay(job,detail){
 if(!paySwitch.checked)return ''
 const current=detail.salary||detail.salaryImage?detail:job
 return salaryReason(current)
}

drawRules()
function blockedCompany(j){
 const n=normalize(j.company)
 const hit=rules.blocks.find(b=>b.kind==='contains'?n.includes(normalize(b.name)):n===normalize(b.name))
 if(hit)return '公司黑名单 · '+(hit.kind==='contains'?'包含匹配':'完整匹配')+'「'+hit.name+'」'
 if(rules.agency&&j.agency)return '猎头标记'
 if(rules.outsourcing&&/外包/.test(j.title+' '+j.company))return '岗位或公司标注外包'
 return ''
}
function screening(j,who){
 return blockedCompany(j)||blockedCompany(who)||''
}

async function settingsStamp(ai,options=config){
 const {file,...rest}=options
 const data=JSON.stringify([rest,rules,ai?[profile,policyText()]:null,...(customGreeting()?[greetingSignature()]:[])])
 const bytes=await new Blob([data,file||'']).arrayBuffer()
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.')
}
function mergeIssue(b,x){
 const prior=b.issues.find(y=>y.title===x.title&&y.company===x.company&&y.name===x.name)
 if(!prior){b.issues.push({...x,events:[x]});return}
 ;(prior.events??=[]).push(x)
 prior.reason+=' → '+x.reason
}
async function recoveryState(){
 const s=await vault('checkpoint')
 if(!s)return
 const b=s.batch
 const current=reports.find(v=>v.start===b.start)
 if(current)for(const i of b.issues){
  const check=current.issues.find(v=>v.name===i.name&&v.company===i.company&&v.title===i.title)
  if(check?.audit)Object.assign(i,{audit:check.audit,checks:check.checks})
 }
 const rows=[...(await historyMap()).values()].filter(r=>r.batch===b.start)
 // 页面可在本地预留额度和下一次进度保存之间关闭。
 const active=rows.find(r=>r.slot===b.processed)
 if(active){
  b.processed++
  if(s.mode==='selected')s.cursor++
  s.rows=s.rows.filter(v=>!(v.name===active.name&&v.title===active.title&&v.company===active.company))
  if(!active.verified)mergeIssue(b,{...active,step:'恢复进度',reason:'操作中断 · '+active.stage,ms:0})
  s.rows.unshift({...active,type:active.clicked?'sent':'faults',badge:active.verified?'已核实':'待核实'})
 }
 b.clicks=rows.filter(r=>r.clicked).length
 b.uncertain=rows.length-b.clicks
 b.verified=rows.filter(r=>r.verified).length
 for(const item of s.rows){
  const r=rows.find(r=>r.time===item.time&&r.name===item.name&&r.title===item.title&&r.company===item.company)
  if(r?.verified)Object.assign(item,r,{error:'',badge:r.image==='已送达'?'图片已送达':'已核实'})
 }
 s.pending=rows.filter(r=>!r.verified).length
 return s
}
async function showRecovery(){
 const s=await recoveryState()
 $('recovery').hidden=!s
 globalThis.dashboard?.footer()
 if(!s)return
 const b=s.batch
 $('resumeInfo').textContent=(b.status==='运行中'?'上次任务未结束':b.status)+' · '+new Date(b.start).toLocaleString('zh-CN')+' · '+b.mode+(s.mode==='auto'&&!b.whole?' · 已投递 '+b.verified:' · 已处理 '+b.processed)+(b.whole?' · 遍历整个列表':' · 剩余 '+(s.mode==='selected'?s.queue.length-s.cursor:Math.max(0,b.limit-b.verified)))+' · 待复核 '+s.pending
}
function exclusive(fn){
 return navigator.locks.request('boss-send',{ifAvailable:true},async lock=>{
  if(!lock||sendingBatch||reviewing)return log('请先结束当前任务')
  try{await fn()}catch(e){log(e.message)}
 })
}
$('resume').onclick=()=>exclusive(async()=>{
 const s=await recoveryState()
 if(!s)return showRecovery()
 $('aiMode').checked=s.batch.mode!=='关键词投递';showMode()
 await runDelivery(s.mode,s)
})
$('discard').onclick=()=>exclusive(async()=>{
 const s=await recoveryState()
 if(!s||!confirm('结束未完成批次？保留沟通记录与待复核状态。'))return
 s.batch.status='已放弃';s.batch.end=Date.now()
 await saveReport(s.batch,true)
 await vault('checkpoint',null);await showRecovery()
})
showRecovery().catch(e=>log(e.message))

async function waitReceipt(act,upload,ratio,intro){
 if(upload.existing)return {pending:true,receipt:'已有相似图片，未重复上传'}
 const deadline=Date.now()+10000
 const labels={failed:'图片明确失败',missing:'未找到新图片',pending:'缩略图已出现，未见回执',uploading:'仍在上传',sidebarBusy:'仍在上传',delivered:'当前联系人图片回执',imageReceipt:'图片消息回执'}
 let last='',stable=0,confirmed=false,imageId=''
 while(Date.now()<deadline){
  check()
  let res
  try{res=await act('picture',{before:upload.before,stale:upload.stale,ratio,intro},deadline)}
  catch(e){if(!stop&&Date.now()>=deadline)break;throw e}
  const state=res.state||res
  if(state!==last||imageId!==(res.imageId||''))stable=0
  imageId=res.imageId||''
  last=state
  if(state==='failed')return {imageId,receipt:labels.failed,failed:true,pending:true}
  if(['delivered','imageReceipt'].includes(state)&&++stable>=3)
   return {imageId,receipt:labels[state],verified:true,pending:false}
  if(!confirmed&&state==='missing'&&Date.now()<deadline){
   try{confirmed=await act('confirm',null,deadline)}
   catch(e){if(!stop&&Date.now()>=deadline)break;throw e}
  }
  await wait(Math.max(0,Math.min(450,deadline-Date.now())))
 }
 return {imageId,pending:true,receipt:'图片超时未核实 · '+(labels[last]||'未见回执')}
}
function pendingRows(b,history){
 return [...history.values()].filter(r=>{
  if(r.verified||/已核对图片|已核对简历图片/.test(r.stage))return false
  if(r.batch)return r.batch===b.start
  return r.time>=b.start&&r.time<=b.end&&b.issues.some(x=>x.name===r.name&&x.company===r.company&&x.title===r.title)
 })
}
async function existingChat(tab,r,x){
 await until(async()=>{
  if((await chrome.tabs.get(tab)).status!=='complete')return false
  return call(tab,'selectExisting',null,r)
 },'未找到唯一的已有联系人')
 await until(()=>call(tab,'chat',null,r),'会话姓名、公司或岗位不匹配')
 const evidence={time:r.time,ratio:x.ratio,intro:x.intro,textId:x.textId,imageId:x.imageId}
 let a
 for(let i=0;i<4;i++){
  await wait(350)
  a=await call(tab,'audit',null,r,evidence)
  if(a&&['imageReceipt','failed'].includes(a.state))break
 }
 return a||{state:'unbound'}
}
async function updateAudit(b,history,r,x,changes){
 Object.assign(r,changes)
 const key=applicationKey(r)
 history.set(key,r)
 await chrome.storage.local.set({applications:Object.fromEntries(history)})
 if(r.snapshot)await vault(r.snapshot,{...x,...r})
 if(r.batch===b.start)b.verified=[...history.values()].filter(v=>v.batch===b.start&&v.verified).length
 const issue=b.issues.find(i=>i.title===r.title&&i.name===r.name&&i.company===r.company)
 if(!issue&&!r.verified)mergeIssue(b,{name:r.name,title:r.title,company:r.company,time:r.time,step:'批末复核',reason:r.stage,ms:0,text:r.text,image:r.image,audit:r.audit})
 if(issue){
  issue.audit=r.audit
  ;(issue.checks??=[]).push({time:Date.now(),result:r.audit})
 }
 const item=outcomes.find(v=>v.time===r.time&&v.title===r.title&&v.company===r.company)
 if(item)Object.assign(item,r,r.verified?{error:'',badge:'图片已送达'}:{error:r.audit||item.error})
 $('outcomes')._tab=null;renderRun()
 log(r.title+' · '+r.audit)
}
async function auditBatch(b,shared,audited){
 const history=shared||await historyMap()
 // 旧记录没有图片标识，仅尝试以同一段简介、发送时间和当前图片比例核对。
 const legacy=!/^2\.[12]\./.test(b.version||'')&&config.useImage&&config.file?await payload(config):null
 const list=pendingRows(b,history).filter(r=>!audited?.has(applicationKey(r)))
 if(!list.length)return log('本批没有待复核记录')
 let tab
 try{
  for(const [i,r] of list.entries()){
   check()
   $('busyText').textContent='只读复核 '+(i+1)+' / '+list.length
   const x=(r.snapshot&&await vault(r.snapshot))||{}
   const old=!!(!r.batch&&legacy&&config.useText&&config.text&&x.text==='已回显'&&/图片超时|未核实/.test(r.stage))
   const evidence=old?{...x,intro:config.text,ratio:legacy.ratio}:x
   let changes={audit:'缺少本次发送凭据，需人工核对',canRetry:false}
   try{
    tab??=await chrome.tabs.create({url:'https://www.zhipin.com/web/geek/chat',active:false})
    const a=await existingChat(tab.id,r,evidence)
    const bound=old?a.anchor:r.pending&&x.ratio&&(!b.useText||r.text==='已回显')
    if(a.state==='imageReceipt'&&!r.noUpload&&bound){
     if(old)b.verified=(b.verified||0)+1
     changes={audit:'复核已送达',verified:true,pending:false,receipt:'原会话图片回执',image:'已送达',stage:'已核对图片和送达标记',canRetry:false}
    }else if(x.ratio){
     const failed=a.state==='failed'
     changes={audit:({unbound:'图片与本次发送时间无法对应',missing:'未找到本次图片',failed:'图片明确失败',pending:'未见图片回执',uploading:'仍在上传'})[a.state]||'无法核实',
      canRetry:!!(!r.noUpload&&a.anchor&&r.text==='已回显'&&(failed||(!r.pending&&r.image==='未发送'&&a.state==='missing')))}
    }
   }catch(e){
    if(stop||/页面提示限制/.test(e.message))throw e
    changes.audit='待人工核对 · '+e.message
   }
   await updateAudit(b,history,r,x,changes)
   audited?.add(applicationKey(r))
   await saveReport(b)
  }
 }finally{
  if(tab)await closeAudit(tab.id)
 }
}
async function closeAudit(id){
 try{if(/^https:\/\/www\.zhipin\.com\/web\/geek\/chat(?:[/?#]|$)/.test((await chrome.tabs.get(id)).url))await chrome.tabs.remove(id)}catch{}
}
function manualCheck(fn){
 return exclusive(async()=>{
  stop=false;sendingBatch=true;freezeOptions(true);footerState()
  try{await fn()}finally{
   sendingBatch=false;freezeOptions(false);footerState()
   await showHistory();await showRecovery()
  }
 })
}
$('recheck').onclick=()=>manualCheck(async()=>{
 const b=reports[Number($('batch').value)]
 if(!b)return
 try{await auditBatch(b)}finally{
  await saveReport(b);await loadReports()
  $('reports').open=true
 }
})
function retryPicture(row){
 return manualCheck(async()=>{
  const history=await historyMap(),r=history.get(applicationKey(row))
  const b=reports.find(v=>v.start===r?.batch)
  if(!r?.canRetry||r.verified||!b)throw Error('请先重新复核原批次')
  const x=await vault(r.snapshot)
  const media=await payload(readOptions())
  if(!media.ratio||media.ratio!==x.ratio||!x.photoStamp||x.photoStamp!==await photoStamp(readOptions().file))throw Error('请选择原投递图片')
  const tab=await chrome.tabs.create({url:'https://www.zhipin.com/web/geek/chat',active:true})
  try{
   const a=await existingChat(tab.id,r,x)
   if(!a.anchor||!(a.state==='failed'||(!r.pending&&r.image==='未发送'&&a.state==='missing')))throw Error('无法确认原图失败或未提交，取消补图')
   if(!confirm([r.company,r.title,r.name,media.filename,'仅补发这一张图片？'].join('\n')))return
   const final=await call(tab.id,'audit',null,r,{time:r.time,ratio:x.ratio,intro:x.intro,textId:x.textId,imageId:x.imageId})
   if(!final?.anchor||a.state!==final.state||a.imageId!==final.imageId)throw Error('会话发生变化，已取消补图')
   await updateAudit(b,history,r,x,{canRetry:false,pending:true,verified:false,imageId:'',audit:'补图状态待核实',image:'补图待核实'})
   const act=(op,data,end)=>call(tab.id,op,null,r,data,end)
   const upload=await act('upload',{...media,intro:x.intro,retry:true})
   const result=await waitReceipt(act,upload,media.ratio,x.intro)
   await updateAudit(b,history,r,x,{...result,audit:'手动补图 · '+result.receipt,image:result.verified?'已送达':result.receipt,stage:result.verified?'已核对图片和送达标记':'补图待核实'})
  }finally{await saveReport(b,true)}
 })
}
async function photoStamp(file){
 return file?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).join('.'):''
}
