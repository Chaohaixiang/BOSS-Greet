chrome.action.onClicked.addListener(async tab=>{
 const url=chrome.runtime.getURL('index.html')
 const existing=(await chrome.runtime.getContexts({contextTypes:['TAB']})).find(c=>c.documentUrl.startsWith(url))
 if(existing){await chrome.windows.update(existing.windowId,{focused:true});return}
 await chrome.windows.create({type:'popup',url:url+'#'+tab.id,width:610,height:860})
})
