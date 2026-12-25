globalThis.bossTask = function(op,j,who,data,scope){
const cards = '.job-card-box,.job-card-wrapper,.job-card-item,.job-list-box > li,.job-list-container li:has(.job-name)'
const editor = '#chat-input,.chat-input [contenteditable=true],.chat-editor [contenteditable=true],.chat-conversation textarea,[contenteditable=true][role=textbox]'
const clean = s=>s.normalize('NFKC').replace(/\s/g,'')

const all=(s,d=document)=>Array.from(d.querySelectorAll(s))
const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden'
// 只在列表页读取 JD，独立标签页不等待或比对正文。
function jdText(root){
 for(const selector of ['.job-sec-text,.job-detail-description,.job-desc',
   '.job-description .text,.job-detail-content .text,.job-detail-section .text,.job-sec .text',
   '.job-description']){
  const block=all(selector,root).find(e=>visible(e)&&e.innerText.trim()&&!e.closest('.job-boss-info,.boss-info,.job-boss,.job-tags,.job-label-list,.job-keyword-list'))
  if(!block)continue
  let raw=block.innerText.trim()
  // 只移除开头真实标签节点，不按关键词删除正文中的句子。
  for(const tag of all('.job-tags,.job-label-list,.job-keyword-list,.job-tag-list,.job-labels,.tag-list',block)){
   const prefix=tag.innerText.trim()
   if(visible(tag)&&prefix&&raw.startsWith(prefix)&&raw.length>prefix.length)raw=raw.slice(prefix.length).trimStart()
  }
  return raw
 }
 return ''
}
// Salary may use site-specific glyphs. Preserve only the salary field, never surrounding page content.
function payText(value){
 const s=(value||'').normalize('NFKC').replace(/\s+/g,'')
 return s.match(/(?:薪资|薪酬)?(面议|(?:\d+(?:\.\d+)?[kK万千元]?[-~至–—])?\d+(?:\.\d+)?(?:[kK万千](?:元)?(?:\/(?:小时|[月年天时日周]))?|元(?:\/(?:小时|天|月|年|时|日|周))?)(?:[·•*×]\d+(?:\.\d+)?薪)?)/)?.[1]||''
}
const payCache=globalThis.bossPayCache??=new Map()
function salaryImage(el,raw){
 if(!/[\uE000-\uF8FF\u{F0000}-\u{10FFFF}]/u.test(raw)||raw.length>32||
    !/^[\p{Co}\d.,·•×*千万元年月天小时薪kK\/~至–—-]+$/u.test(raw))return ''
 try{
  const style=getComputedStyle(el),font=style.fontWeight+' 32px '+style.fontFamily
  const key=font+'|'+raw
  if(payCache.has(key))return payCache.get(key)
  if(!document.fonts.check(font,raw))return ''
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  ctx.font=font
  canvas.width=Math.ceil(ctx.measureText(raw).width)+8;canvas.height=48
  const render=f=>{
   ctx.clearRect(0,0,canvas.width,48);ctx.fillStyle='#385553';ctx.font=f;ctx.fillText(raw,4,36)
   return canvas.toDataURL()
  }
  // If the page font is unavailable, don't save a line of missing-glyph boxes.
  const glyph=raw.match(/\p{Co}/u)[0]
  const sample=f=>{ctx.clearRect(0,0,canvas.width,48);ctx.font=f;ctx.fillText(glyph,4,36);return canvas.toDataURL()}
  if(sample(font)===sample(style.fontWeight+' 32px sans-serif'))return ''
  const url=render(font)
  if(payCache.size>=250)payCache.clear()
  payCache.set(key,url)
  return url
 }catch{return ''}
}
function readPay(root,header=''){
 let image='',text=''
 const sel='.job-salary,.salary,.salary-text,.job-pay,.job-salary-text,.job-card-salary,.red,[class*="salary"]'
 for(const el of all(sel,root)){
  if(!visible(el)||el.closest('.job-description,.job-sec-text,.job-desc,.message-list,.message-item'))continue
  const raw=clean(el.innerText||'')
  for(const value of [el.getAttribute('aria-label'),el.title,el.getAttribute('data-salary'),raw]){
   if(!value||value.length>48||/\p{Co}|[□�]/u.test(value))continue
   const found=payText(value)
   if(found&&(!text||found.includes('薪')))text=found
  }
  if(!text&&!image)image=salaryImage(el,raw)
 }
 const fallback=/[\p{Co}□�]/u.test(header)?'':payText(header)
 return {salary:text||fallback,salaryImage:text||fallback?'':image}
}
const button=(d,re)=>all('button,a,span,div',d).filter(e=>visible(e)&&re.test(e.innerText.trim())&&!all('button,a,span,div',e).some(x=>visible(x)&&re.test(x.innerText.trim())))
const one=arr=>arr.length===1?arr[0]:null
if(/今日沟通人数已达|操作过于频繁|请完成验证/.test(document.body.innerText))throw Error('页面提示限制或异常，请人工检查')
// 独立详情页与列表侧栏结构不同。只允许当前职位主区域内的沟通按钮。
if(op==='inspectJob'||op==='openChat'){
 const blocked=reason=>({blocked:reason})
 const url=new URL(j.link)
 if(!/^\/job_detail\/[\w~-]+(?:\.html)?\/?$/.test(location.pathname)||url.pathname!==location.pathname||
    !['https://www.zhipin.com','https://zhipin.com'].includes(location.origin))return blocked('职位链接已变化')
 if(all('.btn-login,a[href*="/login"]').some(e=>visible(e)&&/登录/.test(e.innerText)))throw Error('请先完成登录或验证')
 const banner=all('.job-banner,.job-primary,.job-detail-header').find(e=>visible(e)&&e.querySelector('h1,.job-title,.name'))
 const boss=all('.job-boss-info,.boss-info,.job-boss').find(e=>visible(e)&&!e.closest(cards))
 if(!banner||!boss)return null
 const field=(root,sel,value)=>all(sel,root).some(e=>visible(e)&&[e.innerText,e.title,e.firstChild?.textContent].some(t=>t&&clean(t)===clean(value)))
 if(!field(banner,'h1,.job-title,.name,.name span',j.title))return blocked('详情页岗位名不符')
 if(!field(boss,'h2,h3,.boss-name,.name,.boss-title,span',who.name))return blocked('详情页招聘人不符')
 const companyOK=all('.sider-company,.company-info,.company-name,.job-company,.job-company-info,.job-boss-info,.boss-info').some(e=>
   visible(e)&&!e.closest(cards)&&(clean(e.innerText)===clean(who.company)||field(e,'a,span,h3,.company-name,.name',who.company)||
   e.innerText.split(/[·｜|\n]/).some(t=>clean(t)===clean(who.company))))
 if(!companyOK)return blocked('详情页公司不符')
 const recruiter=boss.dataset.encryptBossId||boss.dataset.bossId||boss.dataset.bossid
 if(recruiter&&who.recruiter&&recruiter!==who.recruiter)return blocked('招聘人标识已变化')
 const links=button(banner,/^(立即沟通|继续沟通)$/)
 const b=one(links)
 if(!b)return links.length?blocked('沟通按钮不唯一'):null
 if(b.innerText.trim()!==who.action||b.closest('[disabled],[aria-disabled=true],.disabled'))return blocked('沟通入口已变化')
 const pay=readPay(banner,banner.innerText)
 if(op==='inspectJob')return pay
 if(who.payGuard&&(pay.salary!==who.payGuard.salary||pay.salaryImage!==who.payGuard.image))return blocked('详情页薪资已变化')
 b.click()
 return true
}
const listOp=['target','list','more','pick','detail','start'].includes(op)
if(listOp){
 const exact=(s)=>all('a,button,span,div,li,p,label,strong,h2,h3,em,i').filter(e=>e.textContent.length<80&&clean(e.textContent)===s&&!e.closest(cards)&&visible(e)).filter((e,_,a)=>!a.some(x=>e!==x&&e.contains(x)))
 const tab=one(exact(clean(scope.label)))
 const rec=exact('推荐')[0]
 function selected(el){
  for(let e=el;e&&e!==document.body&&clean(e.textContent)===clean(el.textContent);e=e.parentElement){
   if(e.matches('[aria-selected=true],[aria-current=page],[data-active=true]')||/(^|[\s_-])(active|selected|current|cur|on|checked)($|[\s_-])/i.test(e.className))return true
  }
  const [r,g,b]=getComputedStyle(el).color.match(/\d+/g)?.map(Number)||[]
  return g>r+45&&b>r+40&&Math.abs(g-b)<65
 }
 const active=tab&&selected(tab)&&!(rec&&rec!==tab&&selected(rec))
 if(op==='target'){
  if(/login|verify|security/.test(location.pathname)||all('a[href*="/login"],.btn-login').some(e=>visible(e)&&/登录/.test(e.innerText)))throw Error('请先完成登录或验证')
  if(!tab)return 'missing'
  if(active)return 'ready'
  if(data){globalThis.previousCards=all(cards).map(e=>[e,e.innerText]);tab.click()}
  return 'switch'
 }
 if(!active)throw Error('未选中指定的求职期望标签')
 if(op==='list'&&globalThis.previousCards){
  if(globalThis.previousCards.length&&globalThis.previousCards.every(([e,s])=>e.isConnected&&e.innerText===s))return null
  globalThis.previousCards=null
 }
 if(all('.job-list-box [aria-busy=true],.job-list-container .loading,.job-list-box .loading').some(visible)){
  if(op==='start')return {blocked:'列表正在更新，已取消此次沟通'}
  return null
 }
}
const items=((nodes,sel)=>nodes.flatMap(n=>{
    if(!n.getClientRects().length || n.parentElement.closest(sel))return []
    const get=s=>n.querySelector(s)?.innerText?.trim()
    const title=get('.job-name') || get('.job-title,.job-info .name,h3')
    const company=get('.company-name,.company-info .name,.brand-name,.job-card-footer .name,.company-info .company-text') || get('.boss-name')
    const linkNode=n.closest('a[href*="/job_detail/"]')||n.querySelector('a[href*="/job_detail/"]')
    const id=linkNode?.pathname || n.getAttribute('data-jobid') || ''
    const address=get('.job-area,.job-location,.job-address,.area,.location,.job-card-footer .address,.job-card-bottom .address,.job-area-wrapper')
    const location=address||n.innerText.split(/\s+/).find(s=>s!==company&&s!==title&&/^[\u4e00-\u9fa5]{2,8}市?[·•・]/.test(s))||''
    const parts=clean(location).split(/[·•・\-\/,]/).filter(Boolean)
    // 杭州列表有时只给出商圈，已有行政区时不覆盖。
    if(parts.length===2&&/^杭州市?$/.test(parts[0])&&parts[1]==='西溪')parts.splice(1,0,'西湖区')
    const area=scope?.areas?.length?(scope.areas.some(word=>{
      if(typeof word==='object'){
       const matches=(name,part)=>name===part||name.replace(/省$|市$|区$|县$/,'')===part||name.replace(/(壮族|回族|维吾尔)?自治区$|特别行政区$/,'')===part
       const local=word.province&&matches(word.province,parts[0])&&parts.length>1&&word.province!==word.places[0]?parts.slice(1):parts
       const district=word.district
       return word.places.some(place=>{
        const city=place.replace(/市$/,'')
        if(matches(place,local[0]))return !district||matches(district,local[1])
        if(local[0]?.startsWith(place)&&place.endsWith('市'))return !district||matches(district,local[0].slice(place.length))
        if(/直辖县|直辖行政/.test(city)&&district)return matches(district,local[0])
        return false
       })
      }
      const key=clean(word)
      return parts.some(part=>part===key||part===key+'区'||part===key+'市'||part===key+'县'||
       (part.includes('市')&&part.split('市').at(-1)===key+'区'))
    })?location:''):location
    return title && company ? [{title,company,id,agency:/猎头/.test(n.innerText),area:area||'',location,
     ...(op==='list'?readPay(n):{}),
     link:linkNode?.href||'',
     index:nodes.indexOf(n)}] : []
  }))(all(cards),cards)
if(op==='list')return items
if(op==='more'){
 const last=all(cards).at(-1)
 last?.scrollIntoView({block:'end'})
 return !!last
}
if(['pick','detail','start'].includes(op)){
 const item=one(items.filter(i=>i.index===j.index&&i.id===j.id&&i.title===j.title&&i.company===j.company&&i.area===j.area&&((data==='readJD'&&op!=='start')||!scope.areas.length||i.area)))
 if(!item){if(op==='start')return {blocked:'岗位或地区变化'};if(op==='pick')return false;throw Error('当前职位或地区已变化')}
 if(op==='pick'){
 const el=all(cards)[item.index]
 el.scrollIntoView({block:'center'})
 el.click()
 return true
 }
}
if(op==='detail'||op==='start'){
 const info=(({j,cards})=>{
    const norm=s=>s.normalize('NFKC').replace(/\s/g,'')
    const company=norm(j.company).replace(/\.+$/,'')
    if(company.length<2)return
    for(const b of document.querySelectorAll('a,button,span,div')){
      if(b.children.length>2 || b.closest(cards) || !b.offsetWidth)continue
      const action=b.innerText.trim()
      if(!['立即沟通','继续沟通','已沟通'].includes(action))continue
      for(let d=b.parentElement;d && d!==document.body && !d.querySelector(cards);d=d.parentElement){
        const txt=norm(d.innerText)
        if(!txt.includes(company)||!Array.from(d.querySelectorAll('h1,h2,h3,a,span,div,strong')).some(e=>norm(e.innerText||'')===norm(j.title)))continue
        const name=d.querySelector('.boss-name,.boss-info h2,.boss-info .name,.job-boss-info h2,.boss-info h3,.boss-info .boss-title')?.innerText?.trim().split(/\s/)[0]
          || d.innerText.match(/(?:^|\n)\s*([^\s]{1,5}(?:先生|女士))/)?.[1]
        if(!name&&data!=='readJD')continue
        const block=jdText(d)
        const raw=block||d.innerText.split(/职位描述|岗位描述/)[1]||''
        const jd=(block?raw:raw.split(/\n\s*(?:工作地址|公司介绍|工商信息|与BOSS随时沟通)(?:\s|$)/)[0].split('\n'+name)[0]).trim()
        const top=d.innerText.split(/职位描述|岗位描述/)[0]
        const ids=new Set(all('[data-boss-id],[data-bossid],[data-encrypt-boss-id]',d)
          .map(e=>e.dataset.encryptBossId||e.dataset.bossId||e.dataset.bossid)
          .filter(s=>/^[\w-]{3,128}$/.test(s)&&!/^0+$|^null$|^undefined$/.test(s)))
        const recruiter=ids.size===1?[...ids][0]:''
        return {action,name,company,recruiter,jd:/^(加载中|暂无描述|展开全部)/.test(jd)?'':jd,
          ...readPay(d,top),
         degree:top.match(/博士|硕士|本科|大专|高中|中专|学历不限/)?.[0]||'',
         experience:top.match(/经验不限|应届生|\d+(?:[-~]\d+)?年(?:以上|以内)?/)?.[0]||'',
         link:j.link||d.querySelector('a[href*="/job_detail/"]')?.href||''}
      }
    }
  })({j,cards})
 if(info&&!info.salary&&!info.salaryImage){
  const card=all(cards)[j.index]
  if(card)Object.assign(info,readPay(card))
 }
 if(op==='detail')return info
 if(who?.payGuard&&(info?.salary!==who.payGuard.salary||info?.salaryImage!==who.payGuard.image))return {blocked:'薪资信息已变化，未点击沟通'}
 if(who?.jd&&info?.jd!==who.jd)return {blocked:'岗位描述已变化'}
 if(!info||info.recruiter!==(who.recruiter||"")||!['立即沟通','继续沟通'].includes(info.action)||info.action!==who.action||info.name!==who.name||info.company!==who.company)return {blocked:'职位详情变化'}
 const b=one(button(document,info.action==='继续沟通'?/^继续沟通$/:/^立即沟通$/))
 if(!b)return {blocked:'沟通按钮不唯一'}
 b.click()
 return true
}
if(op==='go'){
 const go=one(button(document,/^(进入聊天|继续畅聊|去聊天|立即畅聊|进入沟通|去沟通)$/))||one(button(document,/^继续沟通$/).filter(b=>b.closest('.dialog-wrap,.dialog-container,[role=dialog]')))
 go?.click()
 return !!go
}
const input=one(all(editor).filter(visible))
 const selectors='.user-list li,.chat-list li,.friend-list li,.contact-list li,.user-item,.friend-item,.chat-item,.contact-item,.geek-item,.user-list > div,.chat-list > div,li[role=option],.user-list-item,.chat-list-item,.friend-list-item,.contact-list-item,.conversation-item,.session-item,.chat-user,.user-list [aria-selected],li.active,li.selected,li.current'
 const exact=(row,s)=>row.innerText.normalize('NFKC').split(/[\s|｜]+/).includes(clean(s))||
   all('span,div,p,b,strong,h3,h4',row).some(x=>visible(x)&&clean(x.innerText)===clean(s))

function selectedContact(w){
 const selected=e=>e.matches('[aria-selected=true],[aria-current=true],[data-active=true]')||
   /(^|[\s_-])(active|selected|current|cur|checked|on)($|[\s_-])/i.test(e.className)
 const rows=all(selectors).filter(row=>visible(row)&&!row.contains(input)&&row.innerText.length<240&&
   (selected(row)||all('[class],[aria-selected],[aria-current],[data-active]',row).some(x=>visible(x)&&selected(x)&&exact(x,w.name)&&exact(x,w.company))))
 const row=one(rows.filter(r=>!rows.some(other=>r!==other&&r.contains(other))))
 if(!row)return false
 // 排除会话摘要，避免把消息正文里的公司当成当前公司。
 const summary=row.querySelector('.last-msg,.last-message,.message-preview,.msg-text,.user-msg,.message-text')
 const meta=row.querySelector('.user-info-top,.user-name-wrap,.user-title,.contact-title,.user-info-head')
 const identity=meta&&exact(meta,w.name)&&exact(meta,w.company)?meta:row
 if(summary&&clean(summary.innerText).includes(clean(w.company))&&identity===row)return false
 return exact(identity,w.name)&&exact(identity,w.company)?row:null
}
function activeContact(w){return !!selectedContact(w)}
let chatPay=''
let mismatch='different'
const levels=input&&((el,w)=>{
    const norm=s=>s.normalize('NFKC').replace(/\s/g,'')
    for(let d=el.parentElement,i=1;d&&d!==document.body;d=d.parentElement,i++){
      const marker=d.innerText.indexOf('查看职位')
      const head=d.querySelector('.chat-header,.chat-info,.chat-top,.conversation-header')
      const header=marker>=0?d.innerText.slice(0,marker):head?.innerText
      if(!header||header.length>300)continue
      if(d.querySelector('.user-list,.chat-list,.friend-list,.contact-list'))break
      const lines=header.normalize('NFKC').split(/\s+/)
      const exact=s=>lines.some(line=>norm(line)===norm(s))||Array.from(d.querySelectorAll('span,div,a,h2,h3,strong')).some(e=>norm(e.innerText||'')===norm(s)&&!e.closest('.message-list,.message-item,.chat-record'))
      if(![w.name,w.title].every(s=>norm(header).includes(norm(s)))||!exact(w.title)||!exact(w.name))continue
      chatPay=payText(header.slice(header.indexOf(w.title)+w.title.length))
      if(norm(header).includes(norm(w.company))&&exact(w.company))return i
      // 右侧有些会话仅显示姓名、角色及职位。仅允许左侧唯一选中行补充公司。
      const top=norm(header).split(norm(w.title))[0]
      const rest=top.replace(norm(w.name),'').replace(/招聘者|招聘专员|招聘经理|HRBP|HR|猎头顾问|在线|刚刚活跃|更多|[|·•]/gi,'')
      if(rest){mismatch='companyConflict';continue}
      if(activeContact(w))return i
      mismatch='noSelectedCompany'
    }
    return 0
  })(input,who)
if(op==='chat')return !!levels
if(op==='selectExisting'){
 const matches=all(selectors).filter(r=>visible(r)&&!r.contains(input)&&r.innerText.length<240&&exact(r,who.name)&&exact(r,who.company))
 const hits=matches.filter(r=>!matches.some(o=>o!==r&&r.contains(o)))
 if(hits.length>1)throw Error('联系人不唯一')
 if(!hits.length)return false
 if(!selectedContact(who))hits[0].click()
 return true
}
if(op==='contact'){
 if(levels)return chatPay?{state:'ready',salary:chatPay}:'ready'
 if(input||all(editor).some(visible))return mismatch
 const blank=/与您进行过沟通的Boss都会在左侧列表中显示/i.test(clean(document.body.innerText))
 const search=all('input[placeholder*="联系人"]').find(visible)
 if(!blank&&!search)return 'waiting'
 const rows=all(selectors).filter(row=>visible(row)&&row.innerText.length<240&&
   !row.querySelector('input,textarea,[contenteditable=true]')&&exact(row,who.name)&&exact(row,who.company))
 const hits=rows.filter(row=>!rows.some(other=>row!==other&&row.contains(other)))
 if(hits.length>1)return 'ambiguous'
 if(!hits.length)return 'empty'
 if(!data)return 'found'
 hits[0].click()
 return 'clicked'
}
if(!levels)throw Error('无法核对当前会话')
let box=input
for(let i=0;i<levels;i++)box=box.parentElement
const value=()=>clean(input.value??input.innerText)
const messageSel='.message-item,.chat-message,.message-card,.msg-item,.message,[data-message-id],.message-list li,.chat-record li'
const mine=n=>!n.closest('.incoming,.message-left,.message-received,.other,[data-self=false]')&&
 (!!n.closest('.self,.mine,.outgoing,.message-right,.message-send,.message-sent,.message-self,.item-myself,[data-self=true]')||
 n.getBoundingClientRect().right>box.getBoundingClientRect().right-box.clientWidth*.15)
const textRows=text=>all(messageSel,box).filter(r=>visible(r)&&!r.contains(input)&&mine(r)&&clean(r.innerText).includes(clean(text)))
const msgId=r=>r?.closest('[data-message-id],[data-msg-id]')?.dataset.messageId||r?.closest('[data-msg-id]')?.dataset.msgId||''
if(op==='fill'){
 if(value()||(!who.repeatDelivery&&clean(box.innerText).includes(clean(data))))throw Error('有草稿或已发过简介')
 input.focus()
 if(input.isContentEditable)input.innerText=data
 else input.value=data
 input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data}))
 return true
}
if(op==='send'){
 if(value()!==clean(data))throw Error('简介不完整')
 const send=one(button(box,/^发送$/))
 if(!send||send.disabled)throw Error('未识别到可用的发送按钮')
 if(!who.repeatDelivery&&textRows(data).length)throw Error('会话中已有相同简介')
 globalThis.bossTextBase=new WeakSet(all(messageSel,box))
 send.click()
 return true
}
if(op==='echo'){
 const r=textRows(data).find(x=>globalThis.bossTextBase&&!globalThis.bossTextBase.has(x))
 if(!r||value())return false
 if(/发送失败|消息未发送/.test(r.innerText)||r.querySelector('.send-fail,.retry'))throw Error('简介发送失败')
 return {textId:msgId(r)}
}
// 图片气泡可能只是上传中的本地预览，不能单独作为送达依据。
const picSelector='.message-item img,.message-content img,.chat-message img,.message-list img,.message-card img,.message-body img,.chat-record img,.msg-content img,.message img,.chat-message-list img,.msg-item img'
const pics=()=>all(picSelector,box).filter(n=>visible(n)&&n.complete&&n.naturalWidth>40&&
 !n.closest('[role=dialog],.dialog-wrap,.dialog-container,.image-preview,.avatar,.upload-preview,.incoming,.message-left,.message-received'))
const delivered=()=>{
 let row=selectedContact(who)
 if(!row){
  // 右侧已验证姓名、公司、职位。左侧若没有标准选中样式，仅接受唯一同名同公司的联系人。
  const matches=all(selectors+',li,[role=listitem],.user-list-item-content,.chat-user-item,.friend-content,.name-box').filter(e=>
   visible(e)&&!box.contains(e)&&!e.contains(box)&&e.innerText.length<240&&exact(e,who.name)&&exact(e,who.company))
  row=one(matches.filter(e=>!matches.some(other=>e!==other&&e.contains(other)&&
   /图片|送达|已读/.test(other.innerText))))
  if(!row){
   const candidates=matches.filter(e=>/图片|送达|已读/.test(e.innerText))
   row=one(candidates.filter(e=>!candidates.some(other=>e!==other&&e.contains(other))))
  }
 }
 if(!row)return false
 const status=clean(row.innerText).replace(/[\u200b-\u200f\ufeff]/g,'').replace(/【/g,'[').replace(/】/g,']')
 return /(?:^|[^未])\[?(?:已送达|送达|已读)\]?\[图片\]/.test(status)&&!/未送达|未读|失败/.test(status)
}
// 只承认这张新图所属消息的回执，排除简介、相邻消息和旧状态。
const receipts=()=>{
 const result=[]
 const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT)
 for(let n=walker.nextNode();n;n=walker.nextNode()){
  if(!/^\[?(?:已送达|送达|已读)\]?$/.test(clean(n.nodeValue)))continue
  if(!visible(n.parentElement)||n.parentElement.closest('[contenteditable=true],.incoming,.message-left,.message-received'))continue
  result.push(n)
 }
 return result
}
function besideImage(image,review=false){
 const rect=image.getBoundingClientRect()
 const messages='.message-item,.chat-message,.message-card,.msg-item,.message,li,[data-message-id]'
 const own=image.closest(messages)
 return receipts().some(node=>{
  if(!review&&globalThis.bossPriorReceipts?.has(node))return false
  const status=node.parentElement
  const other=status.closest(messages)
  if(other&&other!==own&&!other.contains(image))return false
  const range=document.createRange()
  range.selectNodeContents(node)
  const r=range.getBoundingClientRect()
  if(!r.width||!r.height)return false
  // 独立图片行内没有别的消息正文时，允许回执在图片的外层或下方。
  for(let el=image.parentElement;el&&el!==box;el=el.parentElement){
   if(el.matches('.message-list,.chat-message-list,.chat-record')||el.contains(input))break
   if(el.contains(node)){
    if(el.querySelectorAll('img').length===1&&/^\[?(?:送达|已送达|已读)\]?$/.test(clean(el.innerText)))return true
    break
   }
  }
  // 部分布局把状态和图片分开渲染，要求状态紧贴图片左下角。
  const gap=rect.left-r.right
  return gap>=-3&&gap<=48&&Math.abs(rect.bottom-r.bottom)<=18&&r.top>=rect.top
 })
}
function imageState(image,review=false){
 const row=image.closest(messageSel)
 if(!row||!mine(image))return 'missing'
 if(/发送失败|上传失败|重新发送/.test(row.innerText)||all('.send-fail,.retry,.upload-failed',row).some(visible))return 'failed'
 if(/上传中|发送中/.test(row.innerText)||all('.sending,.loading,.uploading,.spinner,[aria-busy=true]',row).some(visible))return 'uploading'
 if(besideImage(image,review))return 'imageReceipt'
 return 'pending'
}
if(op==='audit'){
 if(!selectedContact(who))return null
 const timed=r=>{
  const e=r.closest('[data-timestamp],[data-time]')||r.querySelector('time[datetime]')
  const raw=e?.dataset.timestamp||e?.dataset.time||e?.dateTime
  const t=/^\d{10,13}$/.test(raw)?Number(raw)*(raw.length===10?1000:1):Date.parse(raw)
  return t>=data.time-2000&&t<=Math.min(Date.now()+2000,data.time+120000)
 }
 const texts=data.intro?textRows(data.intro).filter(r=>data.textId?msgId(r)===data.textId:timed(r)):[]
 const anchor=one(texts.filter(r=>!texts.some(o=>o!==r&&r.contains(o))))
 const images=pics().filter(n=>mine(n)&&Math.abs(n.naturalHeight/n.naturalWidth/data.ratio-1)<.06)
 const image=one(images.filter(n=>{
  const r=n.closest(messageSel)
  if(!r)return false
  if(data.imageId&&msgId(r)===data.imageId)return true
  if(anchor&&!(anchor.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))return false
  return timed(r)&&(!data.imageId||!!anchor)
 }))
 if(!image)return {state:images.length?'unbound':'missing',anchor:!!anchor}
 return {state:imageState(image,true),anchor:!!anchor,imageId:msgId(image)}
}
if(op==='upload'){
 const file=one(all('input[type=file][accept*="image"],input[type=file][accept*="png"],.btn-img input[type=file],.icon-img input[type=file]',box))
 if(!file)throw Error('未找到唯一图片上传入口，请核对该会话')
 const {base64,ratio,intro}=data
 if(!intro&&value())throw Error('当前会话有草稿，已取消上传')
 if(intro&&!clean(box.innerText).includes(clean(intro)))throw Error('当前会话未找到刚发送的简介')
 // 左侧摘要可能比右侧消息更新晚，不能单凭它认定简历已发。
 const stale=delivered()
 const existing=pics().some(n=>mine(n)&&Math.abs(n.naturalHeight/n.naturalWidth/ratio-1)<0.06)
 if(existing&&!data.retry&&!who.repeatDelivery)return {existing:true}
 globalThis.bossImageBase=new WeakSet(pics())
 globalThis.bossPriorReceipts=new WeakSet(receipts())
 const before=pics().map(n=>n.currentSrc||n.src)
 const dt=new DataTransfer()
 dt.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],data.filename,{type:data.mime}))
 file.files=dt.files
 file.dispatchEvent(new Event('change',{bubbles:true}))
 return {before,stale}
}
if(op==='picture'){
 const {before,ratio,intro}=data
 if(!clean(box.innerText).includes(clean(intro)))return 'missing'
 const image=pics().find(n=>mine(n)&&globalThis.bossImageBase&&!globalThis.bossImageBase.has(n)&&!before.includes(n.currentSrc||n.src)&&Math.abs(n.naturalHeight/n.naturalWidth/ratio-1)<0.06)
 if(!image)return 'missing'
 let state=imageState(image)
 if(state==='pending'&&!data.stale&&selectedContact(who)&&delivered())state='delivered'
 return {state,imageId:msgId(image)}
}
if(op==='confirm'){
 const dlg=one(all('[role=dialog],.dialog-wrap,.dialog-container,.image-preview').filter(d=>visible(d)&&d.querySelector('img')))
 const btn=dlg&&one(button(dlg,/^(发送|确定发送|发送图片)$/))
 btn?.click()
 return !!btn
}
}
void 0
