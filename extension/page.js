globalThis.bossTask = function(op,j,who,data,scope){
const cards = '.job-card-box,.job-card-wrapper,.job-card-item,.job-list-box > li,.job-list-container li:has(.job-name)'
const editor = '#chat-input,.chat-input [contenteditable=true],.chat-editor [contenteditable=true],.chat-conversation textarea,[contenteditable=true][role=textbox]'
const clean = s=>s.normalize('NFKC').replace(/\s/g,'')

const all=(s,d=document)=>Array.from(d.querySelectorAll(s))
const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden'
const button=(d,re)=>all('button,a,span,div',d).filter(e=>visible(e)&&re.test(e.innerText.trim())&&!all('button,a,span,div',e).some(x=>visible(x)&&re.test(x.innerText.trim())))
const one=arr=>arr.length===1?arr[0]:null
if(/今日沟通人数已达|操作过于频繁|请完成验证/.test(document.body.innerText))throw Error('页面提示限制或异常，请人工检查')
if(!['list','more','target','pick','detail','start'].includes(op)&&/发送失败|消息未发送/.test(document.body.innerText))throw Error('页面提示消息发送失败')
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
    const id=n.querySelector('a[href*="/job_detail/"]')?.pathname || n.getAttribute('data-jobid') || ''
    const address=get('.job-area,.job-location,.job-address,.area,.location,.job-card-footer .address,.job-card-bottom .address,.job-area-wrapper')
    const location=address||n.innerText.split(/\s+/).find(s=>s!==company&&s!==title&&/^[\u4e00-\u9fa5]{2,8}市?[·•・]/.test(s))||''
    const parts=clean(location).split(/[·•・\-\/,]/).filter(Boolean)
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
    return title && company ? [{title,company,id,area:area||'',location,
     salary:get('.job-salary,.salary,.red,.job-pay')||'',
     link:n.querySelector('a[href*="/job_detail/"]')?.href||'',
     index:nodes.indexOf(n)}] : []
  }))(all(cards),cards)
if(op==='list')return items
if(op==='more'){
 const last=all(cards).at(-1)
 last?.scrollIntoView({block:'end'})
 return !!last
}
if(['pick','detail','start'].includes(op)){
 const item=one(items.filter(i=>i.index===j.index&&i.id===j.id&&i.title===j.title&&i.company===j.company&&i.area===j.area&&(!scope.areas.length||i.area)))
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
        if(!name)continue
        const block=d.querySelector('.job-sec-text,.job-detail-description,.job-description,.job-desc,.job-detail-content .text,.job-detail-section .text')
        const raw=block?.innerText||d.innerText.split(/职位描述|岗位描述/)[1]||''
        const jd=raw.split(/工作地址|公司介绍|工商信息|与BOSS随时沟通/)[0].split(name)[0].trim()
        const top=d.innerText.split(/职位描述|岗位描述/)[0]
        return {action,name,company,jd:jd.length>=30?jd:'',
         salary:top.match(/\d+(?:\.\d+)?[-~]\d+(?:\.\d+)?[kK万千](?:·\d+薪)?|面议/)?.[0]||j.salary||'',
         degree:top.match(/博士|硕士|本科|大专|高中|中专|学历不限/)?.[0]||'',
         experience:top.match(/经验不限|应届生|\d+(?:[-~]\d+)?年(?:以上|以内)?/)?.[0]||'',
         link:j.link||d.querySelector('a[href*="/job_detail/"]')?.href||''}
      }
    }
  })({j,cards})
 if(op==='detail')return info
 if(who?.jd&&info?.jd!==who.jd)return {blocked:'岗位描述已变化'}
 if(!info||info.action!=='立即沟通'||info.name!==who.name||info.company!==who.company)return {blocked:'职位详情变化'}
 const b=one(button(document,/^立即沟通$/))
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
      if(norm(header).includes(norm(w.company)))return i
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
if(op==='contact'){
 if(levels)return 'ready'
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
if(op==='fill'){
 if(value()||clean(box.innerText).includes(clean(data)))throw Error('有草稿或已发过简介')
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
 send.click()
 return true
}
if(op==='echo')return !value()&&clean(box.innerText).includes(clean(data))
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
function besideImage(image){
 const rect=image.getBoundingClientRect()
 const messages='.message-item,.chat-message,.message-card,.msg-item,.message,li,[data-message-id]'
 const own=image.closest(messages)
 return receipts().some(node=>{
  if(globalThis.bossPriorReceipts?.has(node))return false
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
if(op==='upload'){
 const file=one(all('input[type=file][accept*="image"],input[type=file][accept*="png"],.btn-img input[type=file],.icon-img input[type=file]',box))
 if(!file)throw Error('未找到唯一图片上传入口，请核对该会话')
 const {base64,ratio,intro}=data
 if(!intro&&value())throw Error('当前会话有草稿，已取消上传')
 if(intro&&!clean(box.innerText).includes(clean(intro)))throw Error('当前会话未找到刚发送的简介')
 // 左侧摘要可能比右侧消息更新晚，不能单凭它认定简历已发。
 const stale=delivered()
 const existing=pics().some(n=>Math.abs(n.naturalHeight/n.naturalWidth/ratio-1)<0.06)
 if(existing)return {existing:true}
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
 const image=pics().find(n=>!before.includes(n.currentSrc||n.src)&&Math.abs(n.naturalHeight/n.naturalWidth/ratio-1)<0.06)
 if(!image)return 'missing'
 const row=image.closest('.message-item,.chat-message,.message-card,.msg-item,.message')
 if(row&&(/发送失败|上传失败|重新发送/.test(row.innerText)||all('.send-fail,.retry,.upload-failed',row).some(visible)))return 'failed'
 if(besideImage(image))return 'imageReceipt'
 const busy=row&&(/上传中|发送中/.test(row.innerText)||all('.sending,.loading,.uploading,.spinner,[aria-busy=true]',row).some(visible))
 if(!data.stale&&delivered())return busy?'sidebarBusy':'delivered'
 return busy?'uploading':'pending'
}
if(op==='confirm'){
 const dlg=one(all('[role=dialog],.dialog-wrap,.dialog-container,.image-preview').filter(d=>visible(d)&&d.querySelector('img')))
 const btn=dlg&&one(button(dlg,/^(发送|确定发送|发送图片)$/))
 btn?.click()
 return !!btn
}
}
void 0
