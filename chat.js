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
 function close(){
   if(!session)return
   clearTimeout(session.timer)
   session=null
 }
 function open(peer){
   const contacts=state.people.filter(p=>
     state.messages[p.id]?.status==='Accepted'||state.incoming[p.id]?.status==='Accepted'
   ).map(p=>({id:p.id,pinned:false}))
   const current={contacts,thread:null,drafts:new Map()}
   session=current
   $('#results').innerHTML=`
     <div class="chat-layout">
       <section class="chat-sidebar">
         <h2>Connections <span id="chatCount" class="count"></span></h2>
         <div class="search">${icon('search')}<input type="search" id="chatSearch" aria-label="Search connections" placeholder="Search connections"></div>
         <small id="chatNotice" role="status"></small>
         <div id="contacts"></div>
       </section>
       <section id="conversation" aria-label="Conversation"></section>
     </div>`
   $('#chatSearch').oninput=()=>drawContacts(current)
   select(current,peer)
   poll(current)
 }
 function drawContacts(current){
   const term=$('#chatSearch').value.trim().toLowerCase()
   const filtered=current.contacts.filter(c=>people[c.id]?.name.toLowerCase().includes(term))
   $('#chatCount').textContent=current.contacts.length
   const groups=[true,false].map(pinned=>{
     const rows=filtered.filter(c=>c.pinned===pinned).map(c=>{
       const name=escape(people[c.id].name)
       const subtitle=c.last?(c.mine?'You sent a message':'Received a message'):'Start a conversation'
       return `<div class="contact ${current.thread?.id===c.id?'chosen':''}">
         <button data-contact="${c.id}">${avatar(c.id)}
           <span><strong>${name}</strong><small>${subtitle}</small></span>
           <small>${c.sent?timestamp(c.sent):''}</small>
         </button>
         <button data-pin="${c.id}" ${current.ready?'':'disabled'} aria-pressed="${pinned}" aria-label="${pinned?'Unpin':'Pin'} ${name}" title="${pinned?'Unpin':'Pin'}">${icon('pin')}</button>
       </div>`
     }).join('')
     return rows?`<h3>${pinned?'Pinned':'Recent'}</h3>${rows}`:''
   }).join('')
   const list=$('#contacts')
   list.innerHTML=groups||(term?'<p>No connections found.</p>':
     '<p>Accepted connections appear here.</p><button class="outline" onclick="go(\'People\')">Find people</button>')
   for(const button of list.querySelectorAll('[data-contact]')){
     button.onclick=()=>select(current,Number(button.dataset.contact))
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
     const contacts=await supabase.chat('list')
     if(session!==current)return
     if(contacts.some(c=>!people[c.id])){
       // A new account can connect while this directory is open.
       const snapshot=await supabase.load()
       if(session!==current||snapshot.viewer!==viewer)return
       for(const p of snapshot.people)if(!people[p.id])people[p.id]=p
     }
     $('#chatNotice').textContent=''
     if(!current.ready||JSON.stringify(contacts)!==JSON.stringify(current.contacts)){
       current.ready=true
       current.contacts=contacts
       drawContacts(current)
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
       const notice=pending?'Chat setup is pending.':'Could not refresh connections. Retrying…'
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
     panel.innerHTML=`<div class="chat-empty">${icon('Connections')}<h3>Select a connection</h3><p>Choose someone to start a private conversation.</p></div>`
   }else{
     const thread={id,last:0}
     current.thread=thread
     const name=escape(people[id].name)
     panel.innerHTML=`<div class="chat-heading">
         <button id="chatBack" aria-label="Back to connections">${icon('arrow')}</button>
         <button id="chatProfile">${avatar(id)}<span>${name}</span></button>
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
     $('#chatProfile').onclick=()=>openItem(id)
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
     const rows=await supabase.chat(initial||older?'history':'since',thread.id,{cursor_id})
     if(session!==current||current.thread!==thread)return
     const stick=initial||history.scrollHeight-history.scrollTop-history.clientHeight<70
     const height=history.scrollHeight
     const html=rows.map(m=>`<div class="chat-line ${m.mine?'outbound':''}">
       <div>${escape(m.text)}</div>
       <time datetime="${escape(m.sent)}">${escape(timestamp(m.sent,true))}</time>
     </div>`).join('')
     list.insertAdjacentHTML(older?'afterbegin':'beforeend',html)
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
       await supabase.chat('send',thread.id,{body:draft.text.trim(),request_id:draft.nonce})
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
 return {open,close}
})()
