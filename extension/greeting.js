// 独立于岗位评分。只把用户确认启用的事实交给文案服务。
const greetingPrefs=JSON.parse(localStorage.getItem('greeting22')||'null')||
 {keyword:false,mode:'full',full:[150,200],opening:[40,60]}
let library={revision:0,entries:[]},libraryBusy=false,editingDraft=false
const libraryReady=vault('facts22').then(x=>{if(x)library=x;showGreeting();return true}).catch(()=>false)
const greetingMode=()=>!$('useText').checked?'off':!$('aiMode').checked&&!greetingPrefs.keyword?'fixed':greetingPrefs.mode
const customGreeting=()=>['opening','full'].includes(greetingMode())
const greetingLabel=()=>({full:'AI 完整定制',opening:'AI 开场白＋固定文案',fixed:'固定文案',off:'不发文字'})[greetingMode()]
const greetingSignature=()=>customGreeting()?[greetingMode(),greetingPrefs[greetingMode()],library.revision]:[greetingMode()]
function showGreeting(){
 const mode=greetingMode(),range=greetingPrefs[mode]
 $('keywordSwitch').hidden=$('aiMode').checked||mode==='off'
 $('keywordAI').checked=greetingPrefs.keyword
 $('writing').hidden=mode==='off'
 $('styleLine').hidden=!$('aiMode').checked&&!greetingPrefs.keyword
 $('styleChoice').value=greetingPrefs.mode
 $('lengthLine').hidden=!range
 if(range){
  $('lengthLabel').textContent=mode==='opening'?'开场字数':'定制字数'
  $('gmin').value=range[0];$('gmax').value=range[1]
 }
 const n=library.entries.filter(e=>e.enabled).length
 $('libraryInfo').textContent='个人经历 · 已启用 '+n+' 项'
 $('greetSummary').textContent=greetingLabel()+($('useImage').checked?' · 图片':'')
 $('writeHelp').textContent=!range?'':(n?'请开启 JD-Start.cmd。生成失败时使用下方固定文案。':'尚无已确认经历，将使用固定文案。')+(mode==='opening'?' 按岗位匹配情况突出经历、可迁移能力或业务兴趣。字数仅作生成参考，开场白直接拼接固定文案发送。':'')
}
function validGreeting(){
 if(!customGreeting())return true
 const [min,max]=greetingPrefs[greetingMode()]
 return Number.isInteger(min)&&Number.isInteger(max)&&min>=1&&max>=min&&max<=2000
}
for(const id of ['keywordAI','styleChoice','gmin','gmax']){
 $(id).oninput=e=>{
  e.stopPropagation()
  if(id==='gmin'||id==='gmax'){
   greetingPrefs[greetingMode()]=[+$('gmin').value,+$('gmax').value]
  }else{
   greetingPrefs.keyword=$('keywordAI').checked
   greetingPrefs.mode=$('styleChoice').value
  }
  if(!validGreeting()){$('writeHelp').textContent='请输入 1–2000 的整数，最少字数不能超过最多字数';return}
  localStorage.setItem('greeting22',JSON.stringify(greetingPrefs));showGreeting()
 }
}
$('useText').addEventListener('input',showGreeting)
$('useImage').addEventListener('input',showGreeting)
settingsReady.then(showGreeting)
function redactText(value){
 return String(value||'').replace(/[０-９Ａ-Ｚａ-ｚ＠．]/g,c=>c.normalize('NFKC')).replace(/[\u200b-\u200f\ufeff]/g,'')
  .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu,'')
  .replace(/(?:姓名|真实姓名|联系地址|家庭住址|详细地址|居住地址|地址|身份证号?|微信号?|联系电话|手机号码?|联系邮箱|邮箱|QQ)\s*[:：]?\s*[^\n，;；]+/gi,'[已隐藏]')
  .replace(/[\w.+-]+(?:\s*\.\s*[\w-]+)*\s*@\s*[\w-]+(?:\s*\.\s*[\w-]+)+/g,'[已隐藏]')
  .replace(/(?:https?:\/\/|www\.)\S+/gi,'[已隐藏]')
  .replace(/(?:\+?86[\s-]*)?(?:\d[\s()-]*){7,17}[\dXx]/g,'[已隐藏]')
  .replace(/(?:联系人|电话|联系我|WeChat|微信|VX)\s*[:：]?\s*\S+/gi,'[已隐藏]').trim()
}
async function greetingRequest(route,body,signal){
 const response=await fetch('http://127.0.0.1:17863/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
 if(!response.ok)throw Error(response.status===403?'本机服务拒绝请求，请关闭旧服务后运行当前插件目录的 JD-Start.cmd，仍失败请核对扩展 ID':response.status===409?'服务忙，请稍后再试':(await response.json()).error||'本机服务请求失败')
 return response.json()
}
function factRow(entry={}){
 const item=node('article'),line=node('div','','line'),enabled=node('input'),kind=node('select'),name=node('input'),body=node('textarea')
 enabled.type='checkbox';enabled.checked=entry.enabled!==false;enabled.setAttribute('aria-label','允许引用')
 for(const k of ['项目','工作','简介','技能'])kind.add(new Option(k,k))
 kind.value=entry.kind||'项目';kind.setAttribute('aria-label','经历类型')
 name.value=entry.label||'';name.placeholder='标题';name.maxLength=60;name.setAttribute('aria-label','标题')
 body.rows=3;body.value=entry.text||'';body.maxLength=2000;body.placeholder='本人负责的工作及成果';body.setAttribute('aria-label','经历内容')
 line.append(enabled,kind,name,action('移除',()=>item.remove()))
 item.append(line,body)
 item.read=()=>({enabled:enabled.checked,kind:kind.value,label:name.value.trim(),text:body.value.trim()})
 $('entries').append(item)
 return body
}
function factsStatus(msg){
 const el=$('factsStatus')
 el.textContent=msg
 if(msg&&$('library').open)el.scrollIntoView({block:'nearest'})
}
function clearImport(){
 $('localText').value=$('masked').value=''
 $('importArea').hidden=$('maskedArea').hidden=true
}
function importStructured(raw){
 const blocks=raw.trim().split(/\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*/)
 const header=/^(?:AI\s*产品经理)?(个人简介|工作经历|项目经历|专业技能)\s*[｜|]/
 if(!blocks.some(b=>header.test(b.trim())))return false
 const kinds={个人简介:'简介',工作经历:'工作',项目经历:'项目',专业技能:'技能'}
 const rows=[]
 const seen=new Set([...$('entries').children].map(r=>r.read().text))
 for(const block of blocks){
  const [title,...lines]=block.trim().split(/\r?\n/)
  const match=title.match(header),label=title.replace(header,'').trim(),body=lines.join('\n').trim()
  if(!match||!label||!body||label.length>60||body.length>2000||lines.some(s=>header.test(s.trim()))){
   factsStatus('请检查 TXT 格式。每段首行写“项目经历｜标题”，正文另起一行，段落间空一行。标题限 60 字，正文限 2000 字。')
   return true
  }
  if(!seen.has(body))rows.push({kind:kinds[match[1]],label:redactText(label),text:redactText(body)})
  seen.add(body)
 }
 rows.forEach(factRow)
 clearImport()
 factsStatus('已在本机新增 '+rows.length+' 条草稿，重复 '+(blocks.length-rows.length)+' 条。请核对勾选项，再点「确认并保存档案」。')
 return true
}
$('manageFacts').onclick=async()=>{
 if(!await libraryReady)return log('经历库读取失败，请重新打开助手')
 $('entries').replaceChildren()
 library.entries.forEach(factRow)
 $('importArea').hidden=$('maskedArea').hidden=true
 factsStatus('');$('library').showModal()
}
$('exitFacts').onclick=$('cancelFacts').onclick=()=>{if(!libraryBusy)$('library').close()}
$('library').oncancel=e=>{if(libraryBusy)e.preventDefault()}
$('library').onclose=()=>{
 $('localText').value=$('masked').value=$('resumeSource').value=''
 $('entries').replaceChildren()
}
$('addFact').onclick=()=>factRow().focus()
$('saveFacts').onclick=async()=>{
 if(libraryBusy)return
 const pending=$('localText').value.trim()||$('masked').value.trim()
 if(pending){
  if(!importStructured(pending))factsStatus('还有文字未转成经历，档案未保存。请完成脱敏分析，或清空待处理文字后手动添加。')
  return
 }
 const entries=[...$('entries').children].map(r=>r.read())
 if(!entries.length){
  if(!library.entries.length)return factsStatus('没有可保存的经历，请先导入或添加经历。')
  if(!confirm('确定清空本机全部个人经历？'))return
 }
 if(entries.some(e=>!e.label||!e.text))return factsStatus('请补齐经历标题和内容，或移除空白条目')
 if(entries.some(e=>e.enabled&&redactText(e.text+' '+e.label).includes('[已隐藏]')))return factsStatus('已启用经历含疑似个人信息，请删去联系方式或隐藏标记')
 if(JSON.stringify(entries).length>30000)return factsStatus('档案过长，请精简到 3 万字以内')
 const next={revision:Date.now(),entries}
 await withLibraryBusy('正在保存到本机…',async()=>{
  try{await vault('facts22',next)}catch{throw Error('保存失败，请保留窗口并重试')}
  library=next;showGreeting();$('library').close()
 })
}
function previewText(){
 if(importStructured($('localText').value))return
 $('importArea').hidden=$('maskedArea').hidden=false
 $('masked').value=redactText($('localText').value).replace(/^(?:[\u4e00-\u9fff][· ]?){2,4}(?=\s*(?:[|｜·]|$|\d{2}岁|[男女]\s))/u,'[已隐藏]')
 $('localText').value=''
 $('masked').focus();factsStatus('仅在本机处理。请检查识别结果，删除遗漏的个人信息。')
}
$('redact').onclick=previewText
$('localText').oninput=()=>{$('maskedArea').hidden=true;$('masked').value=''}
$('discardImport').onclick=()=>{clearImport();factsStatus('已取消导入，保留现有经历。')}
$('pasteResume').onclick=()=>{$('importArea').hidden=false;$('maskedArea').hidden=true;$('localText').focus()}
$('fromIntro').onclick=()=>{$('localText').value=$('message').value;previewText()}
$('pickResume').onclick=()=>$('resumeSource').click()
async function withLibraryBusy(label,task){
 if(libraryBusy)return
 libraryBusy=true;factsStatus(label)
 const controls=[...$('library').querySelectorAll('button,input,select,textarea')]
 controls.forEach(e=>e.disabled=true)
 try{await task()}catch(e){factsStatus(e.name==='TypeError'?'本机服务未连接，请重启 JD-Start.cmd 或手动添加经历':e.message)}
 finally{libraryBusy=false;controls.forEach(e=>e.disabled=false)}
}
$('resumeSource').onchange=async()=>{
 const file=$('resumeSource').files[0]
 $('resumeSource').value=''
 if(!file)return
 await withLibraryBusy('本机识别中，请稍候…',async()=>{
  const pdf=/\.pdf$/i.test(file.name)
  let blob=file
  if(file.size>16*1024**2)throw Error('文件超过 16 MB，请拆分或粘贴文字')
  if(/\.txt$/i.test(file.name)){
   const raw=await file.text()
   if(!raw.trim()||raw.length>30000||raw.includes('\uFFFD'))throw Error('请选择非空、3 万字以内的 UTF-8 文本')
   clearImport();$('importArea').hidden=false;$('localText').value=raw
   previewText();return
  }
  if(!pdf&&file.type!=='image/png'){
   const bitmap=await createImageBitmap(file)
   try{
    if(bitmap.width*bitmap.height>50000000)throw Error('图片过大，请拆分')
    const canvas=new OffscreenCanvas(bitmap.width,bitmap.height)
    canvas.getContext('2d').drawImage(bitmap,0,0)
    blob=await canvas.convertToBlob({type:'image/png'})
   }finally{bitmap.close()}
  }
  if(blob.size>16*1024**2)throw Error('转换后图片过大，请拆分或粘贴文字')
  const data=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>no(reader.error);reader.readAsDataURL(blob)})
  const {text}=await greetingRequest('extract',{kind:pdf?'pdf':'png',data},AbortSignal.timeout(95000))
  if(!text||text.length>30000)throw Error('识别为空或超过 3 万字，可分段粘贴')
  $('localText').value=text;previewText()
 })
}
$('parseFacts').onclick=()=>withLibraryBusy('LLM 正在整理脱敏经历…',async()=>{
 if(importStructured($('masked').value))return
 const text=redactText($('masked').value)
 if(!text)throw Error('请先添加简历文字')
 if(text!==$('masked').value.trim()){$('masked').value=text;throw Error('已再次隐藏疑似个人信息，请检查并重新确认')}
 const {entries}=await greetingRequest('profile',{version:4,text,...aiUsage.request(true)},AbortSignal.timeout(156000))
 if(!Array.isArray(entries))throw Error('分析结果无效，请手动添加')
 let count=0
 for(const e of entries.slice(0,25)){
  if(!['项目','工作','简介','技能'].includes(e?.kind)||typeof e.text!=='string'||!e.text.trim()||e.text.length>2000||
   !normalize(text).includes(normalize(e.text))||e.text.includes('[已隐藏]'))continue
  factRow({kind:e.kind,label:redactText(e.label||e.kind).slice(0,60),text:e.text});count++
 }
 factsStatus('新增 '+count+' 项草稿。请核对后保存，未引用的内容可手动补充。')
 if(count)clearImport()
})

function fixedDraft(why=''){
 return {text:$('useText').checked?$('message').value.trim():'',source:why?'固定文案回退':greetingLabel(),why}
}
function chooseOpening(plan,facts){
 // 字数和措辞仅用于引导生成。引用信息仅用于展示，不影响发送。
 const options=Array.isArray(plan.options)?plan.options:[]
 const option=[...options,plan].find(o=>typeof (o?.text??o)==='string'&&(o.text??o).trim())
 if(!option)throw Error('未返回开场白')
 const text=(option.text??option).trim()
 const strategy=new Map([['direct','相关经历'],['transfer','能力迁移'],['interest','业务兴趣']]).get(option.strategy)
 const ids=Array.isArray(option.refs)?option.refs.filter(Number.isInteger):[]
 const refs=[...new Set([strategy,...ids.map(id=>facts[id]?.label)].filter(Boolean))]
 return {text:text+'\n\n'+$('message').value.trim(),source:greetingLabel(),
  length:Array.from(text.replace(/\s/g,'')).length,revision:library.revision,refs}
}
function assembleGreeting(plan,job,facts,mode,min,max){
 if(mode==='opening')return chooseOpening(plan,facts)
 if(typeof plan?.topic!=='string'||!Array.isArray(plan.parts)||!plan.parts.length||plan.parts.length>4)throw Error('缺少匹配证据')
 const topic=plan.topic.trim()
 if(!/^[\p{L}\d /+·-]{2,22}$/u.test(topic)||![job.title,job.jd].some(t=>t.includes(topic)))throw Error('岗位依据不明确')
 const refs=[],parts=[]
 for(const p of plan.parts){
  const fact=facts[p?.index],q=typeof p?.quote==='string'?p.quote.trim().replace(/[。，；;]+$/,''):''
  if(!Number.isInteger(p?.index)||!fact||q.length<3||!fact.text.includes(q)||parts.includes(q))throw Error('个人经历无法核实')
  const i=fact.text.indexOf(q)
  if((i&&!/[，。；;、,：:\n]/.test(fact.text[i-1]))||
    (fact.text[i+q.length]&&!/[，。；;、,\n]/.test(fact.text[i+q.length])))throw Error('经历引用不完整')
  refs.push(fact.label);parts.push(q)
 }
 const prefix='您好，'+(plan.lead==='role'?'看到岗位提到「'+topic+'」。':plan.lead==='interest'?'我对贵司的'+topic+'很感兴趣。':'关注到贵司的'+topic+(/方向$/.test(topic)?'。':'方向。'))
 const body=parts.join('。')+'。'
 const endings=['希望有机会进一步交流。','期待与您交流。','希望有机会和您聊聊岗位的具体需求，感谢您的时间。']
 if(mode==='full'&&plan.closing==='topic')endings.unshift('想了解一下团队在'+topic+'方面目前最关注的问题，期待交流。')
 for(const ending of endings){
  const generated=prefix+body+ending
  const length=Array.from(generated.replace(/\s/g,'')).length
  if(length<min||length>max)continue
  const text=generated
  return {text,source:greetingLabel(),refs:[...new Set(refs)],revision:library.revision,length}
 }
 throw Error('生成字数超出设置范围')
}
// 评分与文案独立，评分未通过不会因生成失败改为投递。
// 每类最多命中一次。场景/职责优先，相同事实只取一次。
const relevance=[
 [4,/医疗|医学|诊断|科研|工伤|病历|待遇核算/,/安全|风险|隐患|巡检|低空|无人机/,/电商|零售|交易|消费品/,/教育|培训|课程|教研/,/政务|政府|公共服务|g端/,/社交|音视频|直播|短视频|多模态/,/客服|咨询|问答/],
 [3,/问答|知识库|检索|rag|查找/,/识别|核验|审核|材料|审核/,/交付|上线|试点|迭代|需求调研|用户反馈|产品规划/,/生成|创作|内容生产/,/数据分析|增长|留存|活跃|转化/,/流程|自动化|编排|工作流/,/模型评测|调优|效果评估/],
 [2,/agent|智能体|数字员工/,/saas|b端|企业级|企业服务/,/智能硬件|机器人|具身智能/,/c端|消费端|用户端/],
 [1,/dify/,/coze/,/python/,/sql/,/axure/,/figma/,/大模型|llm/]
]
function matchFacts(job,all){
 const norm=t=>t.toLowerCase().replace(/\s/g,'')
 const jd=norm(job.title+' '+job.jd)
 const terms=new Set(jd.match(/[a-z]{4,}/g)||[])
 for(const m of jd.matchAll(/(?=([\u4e00-\u9fff]{4}))/g))terms.add(m[1])
 const ranked=all.map(f=>{
  const t=norm(f.label+' '+f.text)
  let score=0
  const signals=new Set()
  for(const [weight,...patterns] of relevance){
   const hits=patterns.filter(p=>p.test(jd)&&p.test(t))
   if(hits.length)score+=weight
   hits.forEach(p=>signals.add(p))
  }
  // 补足词表外的具体业务名称。

  for(const word of terms)if(!/产品经理|岗位职责|任职要求|工作经验|产品设计|工作内容|负责产品|产品需求|项目经验|相关经验/.test(word)&&t.includes(word)){
   if(!score)score=3
   signals.add(word)
  }
  return {f,score,signals,key:norm(f.text).replace(/\p{P}/gu,'')}
 }).filter(r=>r.score).sort((a,b)=>b.score-a.score||b.signals.size-a.signals.size||a.f.index-b.f.index)
 const seen=new Set(),picked=[]
 for(const row of ranked){
  if(picked.some(r=>r.key.includes(row.key)||row.key.includes(r.key)))continue
  if(picked.length>=3&&![...row.signals].some(x=>!seen.has(x)))continue
  picked.push(row);row.signals.forEach(x=>seen.add(x))
  if(picked.length===5)break
 }
 return picked.map(r=>r.f.index)
}
function prepareWriting(items){
 if(!customGreeting()||!items.length)return null
 const all=library.entries.map(({text,label,enabled},index)=>({index,text:redactText(text),label:redactText(label),enabled})).filter(e=>e.enabled&&e.text)
 if(!all.length)return null
 const mode=greetingMode(),[min,max]=greetingPrefs[mode]
 for(const item of items)item.factIds=matchFacts(item,all)
 const used=new Set(items.flatMap(item=>item.factIds))
 const facts=all.filter(f=>used.has(f.index)).map(({index,text})=>({index,text}))
 return {mode,min,max,facts,bio:redactText(profile.bio).slice(0,600)}
}
function checkedDraft(plan,item,writing){
 if(!customGreeting())return fixedDraft()
 if(!writing)return fixedDraft('无已确认经历')
 try{
  if(plan?.id!==item.id)throw Error('文案与岗位不匹配')
  const facts=[]
  for(const f of writing.facts)if(item.factIds.includes(f.index))facts[f.index]={...f,label:library.entries[f.index].label}
  return assembleGreeting(plan,item,facts,writing.mode,writing.min,writing.max)
 }catch(e){return fixedDraft(e instanceof TypeError?'文案结构无效':e.message)}
}
async function composeRows(rows,regen=false){
 if(!rows.length)return
 const items=rows.map(({job,who},id)=>({id,title:redactText(job.title),jd:redactText(who.name?who.jd?.replaceAll(who.name,'[招聘人]'):who.jd).slice(0,6000)}))
 const writing=prepareWriting(items)
 if(!writing){
  for(const r of rows)r.draft=checkedDraft(null,null,null)
  if(customGreeting()&&!regen)aiUsage.localFallback(rows.map(r=>r.draft))
  return
 }
 const ctrl=new AbortController(),meta=aiUsage.request()
 controller=ctrl
 const timer=setTimeout(()=>ctrl.abort(),155000)
 let plans
 try{
  plans=await greetingRequest('v4/compose',{...meta,version:4,...writing,items,regen},ctrl.signal)
  if(stop&&(reviewing||sendingBatch))throw Error('已停止')
  rows.forEach((r,i)=>{
   const selected=plans.filter(v=>v?.id===i)
   r.draft=checkedDraft(selected.length===1?selected[0]:null,items[i],writing)
  })
 }catch(e){
  if(stop&&(reviewing||sendingBatch))throw Error('已停止')
  for(const r of rows)r.draft=fixedDraft(ctrl.signal.aborted?'生成超时':e.message?.startsWith('LLM')?e.message:'文案服务不可用')
 }finally{clearTimeout(timer);if(controller===ctrl)controller=null}
 aiUsage.outcome(meta,rows.map(r=>r.draft),writing,plans,false,regen)
}
function draftEditor(r){
 const root=node('details','','draftEditor'),summary=node('summary'),note=node('small'),input=node('textarea'),line=node('div','','line')
 input.rows=6;input.setAttribute('aria-label','该岗位打招呼文案')
 const render=()=>{
  const d=r.draft
  summary.textContent='查看与修改文案 · '+d.source+' · '+Array.from(d.text).length+' 字'
  input.value=d.text
  note.textContent=d.why||d.refs?.join('、')||'仅用于当前岗位'
  delete r.unsaved;delete r.editBuffer
 }
 input.oninput=()=>{r.unsaved=input.value!==r.draft.text;r.editBuffer=input.value}
 const save=action('保存修改',()=>{
  if(!input.value.trim()){note.textContent='文字不能为空';return}
  r.draft={...r.draft,source:'手动修改',text:input.value.trim()};render()
 })
 const regen=action('重新生成',async()=>{
  if(editingDraft||sendingBatch||reviewing||reviewKey()!==sourceKey)return log('请先完成当前操作或重新筛选')
  if((r.unsaved||r.draft.source==='手动修改')&&!confirm('重新生成将替换当前修改，是否继续？'))return
  const row={job:r.job,who:r.who}
  editingDraft=true;freezeOptions(true);$('choices').inert=true;note.textContent='生成中…'
  try{
   await composeRows([row],true)
   if(row.draft.why){note.textContent=row.draft.why+'，已保留当前文案';return}
   r.draft=row.draft;render()
  }finally{editingDraft=false;freezeOptions(false);$('choices').inert=false}
 })
 regen.hidden=!customGreeting()
 line.append(save,action('取消修改',render),regen)
 const pending=r.unsaved?r.editBuffer:null
 root.append(summary,note,input,line);render()
 if(pending!=null){input.value=pending;input.oninput();root.open=true}
 return root
}
