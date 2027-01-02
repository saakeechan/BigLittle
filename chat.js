const chat=(()=>{
 let session
 const day=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'})
 const clock=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})
 function timestamp(value,includeTime=false){
   const date=new Date(value)
   const label=day.format(date)
   if(label===day.format(new Date()))return clock.format(date)
   return includeTime?label+' · '+clock.format(date):label
 }
 function category(id){
   if(typeof id==='number')return 'Connections'
   return id.startsWith('s')?'Study Groups':'Projects'
 }
 function title(c){
   return c.name||people[c.id]?.name||'Member'
 }
 function picture(id){
   return typeof id==='number'?avatar(id):'<span class="initials">'+icon(category(id))+'</span>'
 }
 function messageRequest(op,id,params){
   return typeof id==='number'?supabase.chat(op,id,params):supabase.room(op,id,params)
 }
 function close(){
   if(!session)return
   clearTimeout(session.timer)
   session=null
 }
 function open(peer){
   const contacts=state.people.filter(p=>isConnected(p.id)).map(p=>({id:p.id,pinned:false}))
   const current={contacts,requested:peer,thread:null,drafts:new Map()}
   session=current
   $('#results').innerHTML=`
     <div class="chat-layout">
       <section class="chat-sidebar">
         <h2>Messages <span id="chatCount" class="count"></span></h2>
         <select id="chatFilter" aria-label="Filter messages"><option value="">All messages</option><option>Study Groups</option><option>Connections</option><option>Projects</option></select>
         <div class="search">${icon('search')}<input type="search" id="chatSearch" aria-label="Search conversations" placeholder="Search conversations"></div>
         <small id="chatNotice" role="status"></small>
         <div id="contacts"></div>
       </section>
       <section id="conversation" aria-label="Conversation"></section>
     </div>`
   $('#chatSearch').oninput=()=>drawContacts(current)
   $('#chatFilter').onchange=()=>{
     current.requested=null
     select(current,null)
   }
   select(current,null)
   poll(current)
 }
 function drawContacts(current){
   const term=$('#chatSearch').value.trim().toLowerCase()
   const filter=$('#chatFilter').value
   const filtered=current.contacts.filter(c=>(!filter||category(c.id)===filter)&&title(c).toLowerCase().includes(term))
   $('#chatCount').textContent=filtered.length
   const groups=[true,false].map(pinned=>{
     const rows=filtered.filter(c=>c.pinned===pinned).map(c=>{
       const name=escape(title(c))
       const subtitle=c.last?(c.mine?'You sent a message':'Received a message'):'Start a conversation'
       return `<div class="contact ${current.thread?.id===c.id?'chosen':''}">
         <button data-contact="${c.id}">${picture(c.id)}
           <span><strong>${name}</strong><small>${typeof c.id==='number'?subtitle:category(c.id)}</small></span>
           <small>${c.sent?timestamp(c.sent):''}</small>
         </button>
         ${typeof c.id==='number'?`<button data-pin="${c.id}" ${current.ready?'':'disabled'} aria-pressed="${pinned}" aria-label="${pinned?'Unpin':'Pin'} ${name}" title="${pinned?'Unpin':'Pin'}">${icon('pin')}</button>`:''}
       </div>`
     }).join('')
     return rows?`<h3>${pinned?'Pinned':'Recent'}</h3>${rows}`:''
   }).join('')
   const list=$('#contacts')
   list.innerHTML=groups||(term?'<p>No conversations found.</p>':
     '<p>Your connections and group chats appear here.</p><button class="outline" onclick="go(\'People\')">Find people</button>')
   for(const button of list.querySelectorAll('[data-contact]')){
     button.onclick=()=>select(current,Number(button.dataset.contact)||button.dataset.contact)
   }
   for(const button of list.querySelectorAll('[data-pin]')){
     button.onclick=async()=>{
       button.disabled=true
       try{
         await supabase.chat(button.getAttribute('aria-pressed')==='true'?'unpin':'pin',Number(button.dataset.pin))
         poll(current)
       }catch{
         if(session===current)$('#chatNotice').textContent='Could not save pin. Try again.'
       }finally{button.disabled=false}
     }
   }
 }
 async function poll(current){
   if(session!==current)return
   clearTimeout(current.timer)
   if(current.loading){current.again=true;return}
   current.loading=true
   try{
     const [direct,rooms]=await Promise.all([supabase.chat('list'),supabase.room('list').catch(()=>null)])
     const contacts=[...direct,...(rooms||current.contacts.filter(c=>typeof c.id==='string'))]
     contacts.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Date.parse(b.sent||0)-Date.parse(a.sent||0))
     if(session!==current)return
     if(direct.some(c=>!people[c.id])){
       // A new account can connect while this directory is open.
       const snapshot=await supabase.load()
       if(session!==current||snapshot.viewer!==viewer)return
       for(const p of snapshot.people)if(!people[p.id])people[p.id]=p
     }
     $('#chatNotice').textContent=rooms?'':'Group messages unavailable. Retrying…'
     if(!current.ready||JSON.stringify(contacts)!==JSON.stringify(current.contacts)){
       current.ready=true
       current.contacts=contacts
       drawContacts(current)
     }
     if(current.requested!=null&&contacts.some(c=>c.id===current.requested)){
       select(current,current.requested)
       current.requested=null
     }
     const thread=current.thread
     if(thread){
       const contact=contacts.find(c=>c.id===thread.id)
       if(!contact)select(current,null)
       else if(!thread.ready||contact.last>thread.last)await loadMessages(current,thread)
     }
   }catch(error){
     if(session===current){
       const pending=error.message.includes('biglittle_chat')
       const notice=pending?'Chat setup is pending.':'Could not refresh messages. Retrying…'
       $('#chatNotice').textContent=notice
       if(current.thread)$('#readStatus').textContent=notice
     }
   }finally{
     current.loading=false
     if(session===current){
       current.timer=setTimeout(()=>{if(!document.hidden)poll(current)},current.again?0:4500)
       current.again=false
     }
   }
 }
 document.addEventListener('visibilitychange',()=>{
   if(session&&!document.hidden)poll(session)
 })
 function select(current,id){
   const panel=$('#conversation')
   current.thread=null
   $('.chat-layout').classList.toggle('chat-open',id!=null)
   if(id==null){
     panel.innerHTML=`<div class="chat-empty">${icon('Messages')}<h3>Select a conversation</h3><p>Choose a connection, study group, or project.</p></div>`
   }else{
     const thread={id,last:0}
     current.thread=thread
     const name=escape(title(current.contacts.find(c=>c.id===id)))
     panel.innerHTML=`<div class="chat-heading">
         <button id="chatBack" aria-label="Back to messages">${icon('arrow')}</button>
         <button id="chatProfile">${picture(id)}<span>${name}</span></button>
         <small title="Messages use HTTPS and are encrypted in storage. The server decrypts them for participants.">${icon('lock')} Encrypted in storage</small>
       </div>
       <div id="history"><button id="older" hidden>Load older messages</button>
         <div id="messages" role="log" aria-label="Messages"></div>
       </div>
       <div id="readStatus" role="status">Loading conversation…</div>
       <form id="composer">
         <textarea aria-label="Message" rows="2" maxlength="4000" placeholder="Message ${name}" required></textarea>
         <button class="primary" disabled>Send ${icon('arrow')}</button>
       </form><small id="sendStatus" role="status"></small>`
     $('#chatBack').onclick=()=>select(current,null)
     $('#chatProfile').onclick=async()=>{
       if(typeof id==='number')return openItem(id)
       const key=Number(id.slice(1))
       if(id.startsWith('s'))return study.details(key)
       try{
         await refresh()
         if(session===current&&current.thread===thread&&state.projects[key])viewProject(key)
       }catch(error){alert(error.message)}
     }
     $('#older').onclick=()=>loadMessages(current,thread,true)
     composer(current,thread)
     if(current.ready)loadMessages(current,thread)
   }
   drawContacts(current)
 }
 async function loadMessages(current,thread,older=false){
   if(thread.loading)return
   thread.loading=true
   const history=$('#history')
   const list=$('#messages')
   try{
     const initial=!thread.ready
     const cursor_id=older?thread.first:thread.last||null
     const op=initial||older?'history':'since'
     const rows=String(thread.id).startsWith('s')?await messageRequest(op,thread.id,{cursor_id}):
       await meetings.history(op,thread.id,cursor_id)
     if(session!==current||current.thread!==thread)return
     const stick=initial||history.scrollHeight-history.scrollTop-history.clientHeight<70
     const height=history.scrollHeight
     const html=rows.map(m=>`<div data-message="${m.id}" class="chat-line ${m.mine?'outbound':''}">
       ${m.sender&&!m.mine?'<strong>'+escape(m.sender)+'</strong>':''}
       <div>${escape(m.text)}</div>
       <time datetime="${escape(m.sent)}">${escape(timestamp(m.sent,true))}</time>
     </div>`).join('')
     list.insertAdjacentHTML(older?'afterbegin':'beforeend',html)
     for(const row of rows){
       if(!row.meeting)continue
       const previous=list.querySelector(`[data-meeting="${row.meeting.id}"]`)
       if(previous){
         previous.querySelector('.meeting-card').remove()
         previous.querySelector('div').hidden=false
         delete previous.dataset.meeting
       }
       const line=list.querySelector(`[data-message="${row.id}"]`)
       line.dataset.meeting=row.meeting.id
       line.querySelector('div').hidden=true
       line.querySelector('time').before(meetings.card(row.meeting,thread.id))
     }
     if(initial||older){
       thread.first=rows[0]?.id
       $('#older').hidden=rows.length<50
     }
     if(!older&&rows.length)thread.last=rows.at(-1).id
     thread.ready=true
     thread.updateSend()
     $('#readStatus').textContent=thread.last?'':'Start the conversation with a text message.'
     if(older)history.scrollTop+=history.scrollHeight-height
     else if(stick||thread.sent)history.scrollTop=history.scrollHeight
     thread.sent=false
   }catch{
     if(session===current&&current.thread===thread)$('#readStatus').textContent='Could not load messages. Please retry.'
   }finally{thread.loading=false}
 }
 function composer(current,thread){
   const form=$('#composer')
   const input=form.querySelector('textarea')
   const send=form.querySelector('button')
   const draft=current.drafts.get(thread.id)||{text:''}
   current.drafts.set(thread.id,draft)
   thread.updateSend=()=>{
     send.disabled=!thread.ready||draft.busy||!draft.text.trim()
   }
   function update(){
     input.value=draft.text
     input.readOnly=!!draft.busy
     thread.updateSend()
     $('#sendStatus').textContent=draft.error||''
   }
   draft.update=update
   update()
   input.oninput=()=>{
     draft.text=input.value
     draft.nonce=null
     draft.error=''
     thread.updateSend()
     $('#sendStatus').textContent=''
   }
   input.onkeydown=e=>{
     if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
       e.preventDefault()
       if(!send.disabled)form.requestSubmit()
     }
   }
   form.onsubmit=async e=>{
     e.preventDefault()
     if(send.disabled)return
     draft.busy=true
     draft.error=''
     update()
     try{
       draft.nonce??=crypto.randomUUID()
       await messageRequest('send',thread.id,{body:draft.text.trim(),request_id:draft.nonce})
       draft.text=''
       draft.nonce=null
       thread.sent=true
       poll(current)
     }catch{
       draft.error='Send unconfirmed. Press Send again to retry.'
     }finally{
       draft.busy=false
       if(session===current&&current.thread?.id===thread.id){
         draft.update()
         input.focus()
       }
     }
   }
 }
 return {open,close,refresh:()=>{if(session)poll(session)}}
})()
