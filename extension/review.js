let reviewing=false,controller,results=[],sourceKey=''
const cardId=j=>JSON.stringify([j.id,j.company,j.title,j.area])
const reviewKey=()=>JSON.stringify([$('tabs').value,filters(),profile])
function chosenJobs(){return results.filter(x=>x.box?.checked&&!x.used)}
let usedToday=null,quotaDay='',sendingBatch=false
const dayKey=()=>new Date().toLocaleDateString('sv-SE')
const dailyLimit=()=>Number(localStorage.getItem('dailyLimit')||150)
function loadPolicy(){
 $('daily').value=dailyLimit()
 $('custom').checked=localStorage.getItem('custom')==='true'
 $('low').value=localStorage.getItem('low')||70
 $('threshold').value=localStorage.getItem('threshold')||80
 $('priority').checked=localStorage.getItem('priority')!=='false'
}
function validPolicy(){
 return (!customScoring()||!$('priority').checked||+$('low').value<=+$('threshold').value)&&(['daily',...customScoring()?['threshold',...$('priority').checked?['low']:[]]:[]]).every(k=>$(k).value!==''&&$(k).validity.valid&&Number.isSafeInteger(Number($(k).value)))
}
async function dailyKeys(history,day){
 const {jdAttempts:a}=await chrome.storage.local.get('jdAttempts')
 const keys=new Set(a?.day===day?a.keys:[])
 for(const [key,row] of history)if(new Date(row.time).toLocaleDateString('sv-SE')===day)keys.add(key)
 return keys
}
async function refreshQuota(){
 const day=dayKey()
 try{
  const keys=await dailyKeys(await historyMap(),day)
  if(!sendingBatch){quotaDay=day;usedToday=keys;preselect()}
 }catch{usedToday=null;updateCount()}
}
function remaining(){
 return usedToday&&quotaDay===dayKey()&&validPolicy()?Math.max(0,Number($('daily').value)-usedToday.size):0
}
function customScoring(){return $('aiMode').checked&&$('custom').checked}
function eligible(r){
 if(r.safe!==true)return false
 if(!customScoring())return r.decision==='apply'
 return r.score>=Number($('threshold').value)||($('priority').checked&&r.focus===true&&r.score>=Number($('low').value))
}
function decisionReason(r){
 if(r.safe&&customScoring()&&!eligible(r))return '未达到'+(r.focus&&$('priority').checked?$('low').value:$('threshold').value)+'分 · '+r.reason
 return r.reason
}
function preselect(){
 if(sendingBatch)return
 let slots=remaining()
 for(const r of results){
  if(!r.box)continue
  r.box.checked=!r.used&&r.manual===true
  if(r.box.checked)slots--
 }
 for(const r of [...results].sort((a,b)=>b.score-a.score||a.order-b.order)){
  if(r.box&&!r.used&&r.manual===undefined&&slots>0&&eligible(r)){
   r.box.checked=true;slots--
  }
 }
 updateCount()
}
function updateCount(){
 const n=chosenJobs().length,left=remaining(),busy=reviewing||sendingBatch
 $('quota').textContent=!validPolicy()?'请检查上限与分数范围':!usedToday?'核对中':!left?'今日额度已用完':n>left?'请减少勾选':'剩余 '+left+' 次'
 footerState()
 $('send').textContent='确认投递（'+n+'）'
 $('autoRun').disabled=busy||!left
 $('send').disabled=busy||!n||n>left
 for(const r of results)if(r.box)r.box.disabled=busy||!!r.used
}
function showMode(){
 const ai=$('aiMode').checked
 for(const id of ['aiSettings','review','send','choices'])$(id).hidden=!ai
 $('keywordHint').hidden=ai
 $('autoRun').textContent=ai?'开始逐岗投递':'开始投递'
 updateCount()
}
$('aiMode').checked=false
$('aiMode').onchange=()=>{showMode();if($('aiMode').checked)checkService()}
loadPolicy()
showMode()
for(const id of ['daily','threshold','priority','low','custom'])$(id).oninput=()=>{
 if(validPolicy()){
  localStorage.setItem('dailyLimit',$('daily').value)
  if($('threshold').validity.valid)localStorage.setItem('threshold',$('threshold').value)
  localStorage.setItem('custom',String($('custom').checked))
  if($('low').validity.valid)localStorage.setItem('low',$('low').value)
  localStorage.setItem('priority',String($('priority').checked))
  if(results.length&&id!=='daily')paint();else preselect()
 }else updateCount()
}
window.addEventListener('storage',()=>{loadPolicy();preselect()})
setInterval(()=>{if(quotaDay!==dayKey()&&!sendingBatch)refreshQuota()},30000)
refreshQuota()
function paint(){
 const host=$('choices')
 host.replaceChildren()
 for(const r of results)if(r.safe)r.level=eligible(r)?'可投递':'疑似可投递'
 results.sort((a,b)=>['可投递','疑似可投递','跳过'].indexOf(a.level)-['可投递','疑似可投递','跳过'].indexOf(b.level)||b.score-a.score||a.order-b.order)
 for(const level of ['可投递','疑似可投递','跳过']){
  const group=results.filter(x=>x.level===level)
  const section=document.createElement('details')
  section.open=level!=='跳过'
  const summary=document.createElement('summary')
  summary.textContent=level+' · '+group.length
  section.append(summary)
  if(group.length&&level!=='跳过'){
   const toggle=document.createElement('button')
   toggle.textContent='全选 / 取消本组'
   toggle.onclick=()=>{
    const rows=group.filter(r=>!r.used)
    const value=rows.some(r=>!r.box.checked)
    let slots=remaining()-chosenJobs().length
    for(const r of rows){
     if(value&&!r.box.checked&&slots--<=0)continue
     r.manual=value;r.box.checked=value
    }
    updateCount()
   }
   toggle.disabled=reviewing
   section.append(toggle)
  }
  for(const r of group){
   const row=document.createElement('article'),label=document.createElement('label')
   if(level!=='跳过'){
    r.box=document.createElement('input')
    r.box.type='checkbox';r.box.onchange=()=>{r.manual=r.box.checked;updateCount()};label.append(r.box)
   }
   label.append(r.score+' 分 · '+r.job.title)
   const meta=document.createElement('small'),reason=document.createElement('p')
   meta.textContent=[r.job.company,r.job.area,r.who.name].join(' · ')
   reason.textContent=decisionReason(r)
   const full=document.createElement('details'),title=document.createElement('summary'),body=document.createElement('div')
   title.textContent='查看 JD';body.textContent=r.who.jd
   full.append(title,body)
   r.note=document.createElement('strong')
   row.append(label,meta,reason,full,feedback({...r.job,...r.who,pass:eligible(r)}),r.note);section.append(row)
  }
  host.append(section)
 }
 preselect()
}
async function classifyJobs(items,single=false){
 controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),160000)
 const mask=s=>s.replace(/[\w.+-]+@[\w.-]+|(?:\+?86)?1[3-9][\d -]{9,14}|https?:\/\/\S+|(?:微信|电话|联系人|邮箱|联系我)[：:\s]*\S+/gi,'[已隐藏]')
 try{
  await profileReady
  if(!profile.focus.length&&!profile.accept.length)throw Error('请先在逐岗投递设置中添加优先或可投方向')
  if(!profileOK)throw Error('档案读取失败')
  const payload=items.map(({job,who},id)=>({id,title:mask(job.title),jd:mask(who.jd.replaceAll(who.name,'[招聘人]')).slice(0,6000),
   cases:related(job).map(x=>({...x,title:mask(x.title),jd:mask(x.jd)}))}))
  const body=JSON.stringify({version:2,items:payload,profile:items.length?{...profile,bio:mask(profile.bio),extra:mask(profile.extra)}:null})
  const response=await fetch('http://127.0.0.1:17863/review',{method:'POST',headers:{'Content-Type':'application/json'},body,signal:controller.signal})
  const data=await response.json()
  if(!response.ok||!Array.isArray(data)||data.length!==items.length)throw Error(data.error||'服务版本不匹配，请重启 JD-Start.cmd')
  check()
  if(data.some((v,i)=>v?.id!==i||typeof v.safe!=='boolean'||typeof v.focus!=='boolean'||!Number.isInteger(v.score)||v.score<0||v.score>100||!['apply','skip'].includes(v.decision)||typeof v.reason!=='string'||!v.reason.trim()))throw Error('AI 结果无效，不放行岗位')
  if(single)return data[0]
  items.forEach((r,i)=>{
   const v=data[i]
   const level=!v.safe&&!v.uncertain?'跳过':eligible(v)?'可投递':'疑似可投递'
   results.push({...r,...v,level})
  })
 }catch(e){throw Error(stop?'已停止':e.name==='TypeError'?'请先双击项目中的 JD-Start.cmd 并保持窗口打开':e.name==='AbortError'?'模型分析超时':e.message)}
 finally{clearTimeout(timer);controller=null}
}
async function review(){
 if(!$('aiMode').checked)return log('请先开启二级 AI 判断')
 if(!validPolicy())return log("请检查每日上限与预选分数")
 if(sendingBatch||reviewing||!await settingsReady||$('prefs').disabled)return
 const id=Number($('tabs').value),limit=Number($('num').value)
 if(!id||!Number.isInteger(limit)||limit<1||limit>100)return log('请选择职位页并填写 1–100 的整数')
 const c=filters()
 if(!c.label||c.rules.some(g=>g.conditions.some(t=>!t.word)))return log('请填写标签和岗位条件')
 reviewing=true;resetRun();footerState();stop=false;results=[];sourceKey=reviewKey()
 config={...config,...c}
 $('log').textContent='';$('choices').replaceChildren()
 freezeOptions(true)
 const seen=new Set(),ids=new Set(),pending=[]
 let total=0,errors=0
 const show=msg=>{progressUI(total,limit,'筛选中');$('latest').textContent=msg;$('progress').textContent='已读取 '+total+' / '+limit+' · 已分析 '+results.length+' · '+msg}
 async function flush(){
  if(!pending.length)return
  show('Codex 分析中')
  await classifyJobs(pending.splice(0));paint()
 }
 try{
  await refreshQuota();show('连接本地服务');await classifyJobs([])
  const history=await historyMap()
  let jobs=await freshList(id)
  for(let turns=0;total<limit&&turns<500;turns++){
   check();show('筛选职位')
   const job=nextJob(jobs.filter(x=>!seen.has(cardId(x))),new Set())
   if(!job){
    const before=JSON.stringify(jobs)
    await call(id,'more')
    for(let n=0;n<5;n++){
     await wait(500)
     const list=await call(id,'list')
     if(list?.length&&JSON.stringify(list)!==before){jobs=list;break}
    }
    if(before===JSON.stringify(jobs))break
    continue
   }
   seen.add(cardId(job));$('latest').textContent='读取 · '+job.title+' · '+job.company
   try{
    if(!await call(id,'pick',job))throw Error('卡片已变化')
    await wait(850)
    const info=await until(async()=>{
     const v=await call(id,'detail',job)
     return v&&(v.action!=='立即沟通'||v.jd)?v:null
    },'未能读取匹配的职位描述',9150)
    const who={...info,title:job.title},key=applicationKey(who)
    if(info.action==='立即沟通'&&!history.has(key)&&!usedToday?.has(key)&&!ids.has(key)){
     ids.add(key);pending.push({job,who,order:total++})
    }else initialSkip({...job,...who},'历史已沟通或本轮重复')
   }catch(e){
    if(stop||/页面提示限制|求职期望/.test(e.message))throw e
    errors++;outcome(job,'faults','读取异常',e.message);log(job.title+' · '+job.company+' · '+e.message)
   }
   if(pending.length===6||total===limit)await flush()
   if(total<limit)jobs=await call(id,'list')||await freshList(id)
  }
  await flush()
  show('读取异常 '+errors+' · 请核对预选岗位')
 }catch(e){show(e.message);log(e.message)}
 finally{
  reviewing=false;$('phase').textContent=stop?'已停止':results.length?'待确认':'筛选结束';renderRun()
  freezeOptions(false);paint()
  updateCount()
 }
}
async function locateReviewed(id,jobs,wanted){
 const end=Date.now()+9500
 while(true){
  check()
  const candidates=jobs.filter(j=>cardId(j)===cardId(wanted))
  if(candidates.length>1)throw Error('相同卡片不唯一')
  if(candidates.length)return candidates[0]
  if(Date.now()>=end)throw Error('刷新后未找到原岗位，不补投')
  await call(id,'more');await wait(650)
  jobs=await call(id,'list')||[]
 }
}
$('review').onclick=review
$('stop').addEventListener('click',()=>controller?.abort())
updateCount()
