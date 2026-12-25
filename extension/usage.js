// 服务端按实际进程记账，本机只补充文案核验结果。统计故障不影响投递。
const aiUsage=(()=>{
 let batch='',partial=false,revision=0
 try{batch=localStorage.getItem('aiBatch24')||''}catch{partial=true}
 function begin(saved,keep=false){
  batch=saved||(keep&&batch)||crypto.randomUUID()
  try{localStorage.setItem('aiBatch24',batch)}catch{partial=true}
  return batch
 }
 const request=(external=false)=>({batchId:external?'':batch,requestId:crypto.randomUUID()})
 function outcome(meta,drafts,writing,plans,review,regen=false,comparable=true){
  const reasons=drafts.filter(d=>d.why).map(d=>d.why)
  const opening=writing?.mode==='opening'&&drafts.length>0
  const candidates=opening&&Array.isArray(plans)&&plans.some(p=>p?.options?.some?.(o=>o?.text&&o.anchor&&o.text.includes?.(o.anchor)&&Array.isArray(o.refs)))
  const baseline=!comparable||!plans||opening&&!candidates?null:Number(review)+Number(drafts.length>0)+Number(!!candidates)
  const result={requested:regen?0:drafts.length,reasons:regen?[]:reasons,baseline}
  if(!plans&&!regen)localFallback(drafts,meta)
  vault('usage-'+meta.requestId,result).catch(()=>{partial=true})
 }
 // 未能启动服务和无经历的回退只计岗位，不虚增 AI 调用。
 function localFallback(drafts,meta=request()){
  const reasons=drafts.filter(d=>d.why).map(d=>d.why)
  if(!reasons.length)return
  const start=Date.now()
  vault('fallback24-'+start+'-'+meta.requestId,{start,batch:meta.batchId,request:meta.requestId,reasons}).catch(()=>{partial=true})
 }
 async function fallbackRows(start){
  const db=await dbReady
  return new Promise((resolve,reject)=>{
   const r=db.transaction('options').objectStore('options').getAll(IDBKeyRange.bound('fallback24-'+start,'fallback24-~'))
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
  })
 }
 const day=t=>new Date(t).toLocaleDateString('sv-SE')
 const fmt=n=>n.toLocaleString('zh-CN')
 const percent=(n,d)=>d?Math.round(n*100/d)+'%':'—'
 function stats(rows){
  let requests=0,failed=0,tokens=0,known=0,saved=0,compared=0
  const reasons=new Map()
  for(const r of rows){
   if(r.tokens){known++;tokens+=r.tokens.input+r.tokens.output}
   if(!r.audit)continue
   requests+=r.audit.requested
   failed+=r.audit.reasons.length
   for(const cause of r.audit.reasons)reasons.set(cause,(reasons.get(cause)||0)+1)
   if(r.audit.baseline!=null&&r.status==='完成'){compared++;saved+=r.audit.baseline-1}
  }
  return {requests,failed,rate:percent(requests-failed,requests),known,tokens,saved,compared,reasons}
 }
 async function refresh(){
  const seq=++revision,range=$('usageRange').value,host=$('usageBody')
  const start=new Date()
  start.setDate(start.getDate()-(Number(range)||1)+1);start.setHours(0,0,0,0)
  let data,offline=false
  try{
   data=await greetingRequest('usage',{},AbortSignal.timeout(4500))
   if(!Array.isArray(data?.rows))throw Error()
   data.sync=Date.now()
   vault('usageCache24',data).catch(()=>{partial=true})
  }catch{
   offline=true
   data=await vault('usageCache24').catch(()=>null)
  }
  if(seq!==revision)return
  const local=await fallbackRows(range==='batch'?Date.now()-31*86400000:start.getTime()).catch(()=>{partial=true;return []})
  if(seq!==revision)return
  const ids=new Set((data?.rows||[]).map(r=>r.request))
  const extra=local.filter(r=>!ids.has(r.request)&&(range!=='batch'||r.batch===batch)).flatMap(r=>r.reasons)
  const localNote=extra.length?'另有 '+extra.length+' 岗回退，未关联到调用记录 · '+[...new Set(extra)].join('、'):''
  if(!data){host.textContent='暂时无法读取用量。请启动新版 JD-Start.cmd 后刷新。'+localNote;return}
  const rows=data.rows.filter(r=>range==='batch'?batch&&r.batch===batch:r.start>=start).sort((a,b)=>b.start-a.start)
  await Promise.all(rows.map(async r=>{
   if(r.request&&r.kind!=='简历分析')r.audit=await vault('usage-'+r.request).catch(()=>null)
  }))
  if(seq!==revision)return
  host.replaceChildren()
  if(offline)host.append(node('p','服务离线 · 缓存于 '+new Date(data.sync).toLocaleString(),'warn'))
  if(partial||data.incomplete||rows.some(r=>r.kind!=='简历分析'&&!r.audit))host.append(node('p','部分统计不完整，缺失项未计入文案通过率和节省估算。','warn'))
  if(localNote)host.append(node('p',localNote,'warn'))
  if(!rows.length){host.append(node('p','所选范围暂无 AI 调用记录。'));return}
  const a=stats(rows),grid=node('div','','usageGrid')
  function metric(label,value,note){
   const cell=node('div')
   cell.append(node('small',label),node('strong',value),node('small',note))
   grid.append(cell)
  }
  metric('AI 调用',fmt(rows.length)+' 次','含失败、中止和手动操作')
  metric('预计减少',a.compared?fmt(a.saved)+' 次':'—',a.compared+' 次可与旧版比较')
  metric('文案通过率',a.rate,'通过 '+(a.requests-a.failed)+' / '+a.requests+' 岗')
  metric('Token 用量',a.known?fmt(a.tokens):'未知','有数据 '+a.known+' / '+rows.length+' 次')
  host.append(grid)
  const details=title=>{
   const d=node('details');d.append(node('summary',title));host.append(d);return d
  }
  const why=details('固定文案回退 · '+a.failed+' 岗')
  for(const [reason,count] of a.reasons)why.append(node('p',reason+' · '+count+' 岗'))
  if(!a.failed)why.append(node('p','所选范围无已记录的回退。'))
  const groups=new Map()
  for(const r of rows){
   const key=day(r.start)
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(r)
  }
  const peak=Math.max(...Array.from(groups.values(),g=>g.length))
  host.append(node('h3','每日调用与文案通过率'))
  for(const [date,g] of groups){
   const line=node('div','','usageTrend'),bar=node('progress')
   bar.max=peak;bar.value=g.length;bar.setAttribute('aria-label',date+' 调用次数')
   line.append(node('span',date.slice(5)),bar,node('span',g.length+' 次'),node('span',stats(g).rate))
   host.append(line)
  }
  const log=details('调用明细 · '+rows.length+' 次')
  let offset=0
  const more=action('查看更多',draw)
  function draw(){
   more.remove()
   for(const r of rows.slice(offset,offset+30)){
    const line=node('article'),t=r.tokens
    line.append(node('b',(r.model||'Codex')+' · '+r.kind+(r.size?' · '+r.size+' 岗':'')),node('span',r.status+' · '+(r.ms==null?'—':(r.ms/1000).toFixed(1)+' 秒')))
    line.append(node('small',new Date(r.start).toLocaleString()+(t?' · 输入 '+fmt(t.input)+'（含缓存 '+(t.cached??'未知')+'） · 输出 '+fmt(t.output):' · Token 未知')))
    log.append(line)
   }
   offset+=30
   if(offset<rows.length)log.append(more)
  }
  draw()
  host.append(node('p','仅统计新版本地服务的调用。文案通过率按首次生成的岗位计算，手动重生成和简历分析单列。节省次数仅估算可比流程，手动并发筛选不参与估算，不代表账户余额。'))
 }
 function show(){refresh().catch(()=>{$('usageBody').textContent='用量读取失败，请刷新重试。'})}
 $('usageRange').onchange=show
 $('usageRefresh').onclick=show
 return {begin,request,outcome,localFallback,show,stats}
})()
