// 仅保存从当前职位页读取的内容，与沟通记录分开。
const jdPrefix='description:'
const readCards=new Map()
let jdWrites=Promise.resolve()
function detailURL(link){
 try{
  const u=new URL(link)
  if(!['https://www.zhipin.com','https://zhipin.com'].includes(u.origin)||u.username||u.password||!/^\/job_detail\/[\w~-]+(?:\.html)?\/?$/.test(u.pathname))return ''
  return u.href
 }catch{return ''}
}
function jdStatus(text){el('jdCount').textContent=text}
function rememberJD(r){
 if(!r.title||!r.company)return
 r.jdKey??=jdPrefix+r.time+':'+cardId(r)
 const {title,company,area,location,link,name,salary,experience,degree,time,stage,skip,jd,jdKey}=r
 const item={title,company,area,location,link:detailURL(link),name,salary,experience,degree,time,stage,skip,jd,jdKey}
 if(!jd)item.jdNote=r.jdNote||'未取得职位描述'
 const write=jdWrites.then(()=>vault(jdKey,item))
 jdWrites=write.catch(()=>jdStatus('JD 保存失败，请检查本机空间'))
 return write
}
async function listJD(){
 await jdWrites
 const db=await dbReady
 return new Promise((resolve,reject)=>{
  const req=db.transaction('options').objectStore('options').getAll(IDBKeyRange.bound(jdPrefix,jdPrefix+'\uffff'))
  req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.time-a.time))
  req.onerror=()=>reject(req.error)
 })
}
async function showJD(){
 let rows
 try{rows=await listJD()}catch{el('jdRows').textContent='读取 JD 失败，请重新打开助手';return}
 const q=normalize(el('jdSearch').value)
 el('jdCount').textContent='已记录 '+rows.filter(r=>r.jd).length+' / '+rows.length
 drawList(el('jdRows'),rows.filter(r=>normalize([r.title,r.company,r.skip,r.jd].join(' ')).includes(q)),q?'没有符合查询条件的 JD':'暂无 JD 记录')
}
el('jdArchive').ontoggle=()=>{if(el('jdArchive').open)showJD()}
el('jdSearch').oninput=showJD

async function readBeforeScreen(id,job){
 const key=cardId(job)
 if(readCards.has(key))return readCards.get(key)
 const row={...job,time:Date.now(),stage:'初筛前读取'}
 el('latest').textContent='读取 JD · '+job.company+' · '+job.title
 try{
  if(!await call(id,'pick',job,null,'readJD'))throw Error('职位卡片已变化')
  await wait(650)
  const info=await until(async()=>{
   const detail=await call(id,'detail',job,null,'readJD')
   return detail?.jd?.trim()?detail:null
  },'未取得匹配的 JD',9300)
  Object.assign(row,info,{link:info.link||job.link,salary:info.salary||job.salary,salaryImage:info.salaryImage||job.salaryImage})
 }catch(e){
  if(stop||/请先完成登录|页面提示限制|求职期望|已离开 BOSS|Extension context invalidated/.test(e.message))throw e
  row.jdNote=e.message
 }
 check()
 await rememberJD(row)
 check()
 readCards.set(key,row)
 jdStatus('本批已读取 '+readCards.size+' 个岗位')
 return row
}
