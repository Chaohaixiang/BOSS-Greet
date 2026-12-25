// 仅切换视图，保留表单节点、勾选、滚动位置和未提交的文案。
globalThis.dashboard=(()=>{
 const main=document.querySelector('main')
 const routes=['home','preferences','archiveView'], categories=['history','jdArchive','reports','runLog','usageView']
 const offsets=new Map()
 let route='home',category='history',lastBatch=null,checked='',serviceKey='',serviceState=null
 const current=()=>route==='archiveView'?category:route
 function navigate(id,focus=false){
  offsets.set(current(),main.scrollTop)
  if(categories.includes(id)){category=id;id='archiveView'}
  route=id
  for(const name of routes)$(name).hidden=name!==route
  for(const name of categories)$(name).hidden=name!==category
  if(route==='archiveView')$(category).open=true
  if(current()==='usageView')aiUsage.show()
  for(const btn of document.querySelectorAll('[data-view]')){
   const active=[route,category].includes(btn.dataset.view)
   btn.setAttribute('aria-pressed',active)
   if(focus&&btn.dataset.view===id)btn.focus({preventScroll:true})
  }
  footerState()
  main.scrollTop=offsets.get(current())||0
 }
 function go(id){
  navigate('preferences',true)
  if($(id).hidden)id='aiTip'
  const target=$(id)
  if(target.tagName==='DETAILS')target.open=true
  const control=target.querySelector('summary')||target
  control.focus({preventScroll:true})
  target.scrollIntoView({block:'start'})
 }
 document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>navigate(btn.dataset.view))
 document.querySelectorAll('[data-go]').forEach(btn=>btn.onclick=()=>go(btn.dataset.go))
 $('returnHome').onclick=()=>navigate('home',true)
 $('thisReport').onclick=()=>{
  const i=reports.findIndex(r=>r.start===lastBatch?.start)
  if(i<0)return log('未找到本批报告')
  navigate('reports',true);$('batch').value=i;displayReport();main.scrollTop=0
 }
 $('wholeList').onchange=()=>footer()
 function footer(){
  const busy=reviewing||sendingBatch,recover=!$('recovery').hidden&&!busy
  const away=route!=='home'
  $('returnHome').hidden=!away||busy
  $('resume').hidden=away||!recover
  if(recover)$('choices').hidden=true
  if(away||recover)for(const id of ['autoRun','stepper','send','back'])$(id).hidden=true
  $('recovery').inert=busy
  document.body.classList.toggle('busy',busy)
  $('quick').hidden=busy||recover||!$('choices').hidden
  $('policyBar').inert=busy
  $('stateTag').textContent=reviewing?'筛选中':sendingBatch?'执行中':recover?'待继续':!$('choices').hidden?'待确认':lastBatch?'已结束':'待开始'
  $('aiTip').hidden=$('aiMode').checked
  $('limitLink').textContent=$('daily').value||'—'
  health()
  $('thisReport').hidden=busy||!lastBatch
  $('overlap').hidden=!outcomes.some(r=>r.type==='sent'&&r.error)
  if(!busy&&!recover&&lastBatch)$('autoRun').textContent='开始新任务'
  else $('autoRun').textContent=$('aiMode').checked?'开始逐岗投递':'开始投递'
  if(!busy&&!recover&&$('aiMode').checked&&$('wholeList').checked)$('autoRun').textContent='遍历整个列表'
 }
 function brief(){
  $('copyBrief').textContent=$('greetSummary').textContent
  $('filterBrief').textContent=[rules.monthlyK?'月薪上限 ≥ '+rules.monthlyK+'K':'',$('basicInfo').textContent,$('rules').children.length+' 组关键词'].filter(Boolean).join(' · ')
  $('filterBrief').title=$('keywordInfo').textContent
  $('modeLink').textContent=$('aiMode').checked?'AI 判断设置 ›':'关键词投递 ›'
  $('modeLink').dataset.go=$('aiMode').checked?'aiSettings':'basic'
  const key=[$('aiMode').checked,customGreeting()].join('/')
  if(serviceKey!==key){
   serviceKey=key
   if($('aiMode').checked||customGreeting())checkService()
  }
  health()
 }
 function health(){
  const ai=$('aiMode').checked,copy=customGreeting(),tab=$('tabs').value
  const alerts=[]
  $('connected').textContent=!tab?'待选择职位页':checked===tab?'● 职位列表已就绪':'● 已选职位页'
  if(!tab)alerts.push(pages.length?'请选择要使用的职位列表。':'请登录 BOSS 并进入「职位」，再重新检测。')
  if(ai||copy){
   const n=library.entries.filter(x=>x.enabled).length
   if(copy&&!n)alerts.push('未启用个人经历，文案将使用固定内容。')
   if(serviceState===false&&ai)alerts.push('AI 判断服务未连接，逐岗判断不可用。')
   if(serviceState!==null&&copy&&!serviceState?.greeting)alerts.push('AI 文案服务不可用，生成失败时使用固定文案。')
   if(serviceState!==null&&(ai&&!serviceState||copy&&!serviceState?.greeting))alerts.push('请启动新版 JD-Start.cmd 后重新检测。')
   $('aiHealth').textContent=[serviceState===null?'检测 AI 中':!serviceState||copy&&!serviceState.greeting?'AI 需检查':'AI 已连接',copy?'经历 '+n+' 项':''].filter(Boolean).join(' · ')
  }else $('aiHealth').textContent=''
  $('diagnosis').textContent=alerts.join(' ')
  $('attention').hidden=!alerts.length||sendingBatch||reviewing
  $('fixConfig').hidden=!copy
  $('aiHealth').title=copy?'AI 文案仅在生成成功时生效，失败使用固定文案。':''
 }
 $('fixConfig').onclick=()=>go('greetings')
 $('retryCheck').onclick=async()=>{
  await scan()
  if($('aiMode').checked||customGreeting())await checkService()
  health()
 }
 const observer=new MutationObserver(brief)
 for(const id of ['basicInfo','keywordInfo','greetSummary','libraryInfo'])observer.observe($(id),{childList:true})
 $('source').addEventListener('toggle',()=>{
  if($('source').open&&!$('tabs').value)$('current').textContent='登录 BOSS 后选择职位页'
 })
 $('targetLabel').addEventListener('input',()=>{checked='';health()})
 $('aiMode').addEventListener('change',brief)
 $('recovery').addEventListener('click',()=>{ $('task').open=true })
 return {navigate,go,brief,footer,health,source(id=''){checked=String(id);health()},
  service(value){serviceState=value;health()},
  finish(b){lastBatch=b;footer()},
  reset(){lastBatch=null;$('liveJob').textContent='';footer()}}
})()
dashboard.brief()
footerState()
