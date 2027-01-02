const study=(()=>{
 let groups=[],loading=0,timer
 const groupById=id=>groups.find(g=>g.id===id)
 const name=id=>escape(people[id]?.name||'Member')
 const course=g=>escape(g.course)+(g.section?' · Section '+escape(g.section):'')
 const full=g=>g.capacity!=null&&g.members.length>=g.capacity
 const slotLabel=n=>weekdays[Math.floor(n/48)]+' '+hourLabel(n%48)+' ET'
 const firstRow=8*2
 const inStudyHours=slot=>slot%48>=firstRow
 const reportReasons=['Non-academic activities','Spam or advertising','Inappropriate content','Academic dishonesty']
 function score(g){
   const me=people[viewer]
   const courses=semesterCourses(me.current).filter(c=>c.code===g.course)
   const section=g.section&&courses.some(c=>c.section===g.section)
   const reasons=[]
   if(courses.length)reasons.push(section?'Same section':'Same course')
   let alignment=0
   const others=g.members.filter(id=>id!==viewer)
   for(const field of ['interests','skills','hobbies']){
     const tags=p=>{
       const value=p?.[field]||''
       const items=field==='hobbies'?value.split(/[,;\n]|\s+(?:and|&)\s+/i):profileTags(value)
       return new Set(items.map(t=>t.trim().toLowerCase()).filter(Boolean))
     }
     const mine=tags(me)
     if(!mine.size||!others.length)continue
     let overlap=0
     for(const id of others){
       const theirs=tags(people[id])
       overlap+=[...mine].filter(t=>theirs.has(t)).length/mine.size
     }
     if(overlap)reasons.push('Shared '+field)
     alignment+=overlap/others.length
   }
   return {rank:(section?8:courses.length?4:0)+alignment,reasons}
 }
 function range(slot,minutes){
   const end=(slot%48)*30+minutes
   const clock=(Math.floor(end/60)%12||12)+':'+String(end%60).padStart(2,'0')+(end>=720&&end<1440?' PM':' AM')
   return slotLabel(slot).replace(' ET','')+' – '+clock+' ET'
 }
 function meeting(g){
   if(!g.joined&&g.privateMeeting)return '<small>'+icon('lock')+' Time and location shared after acceptance</small>'
   const minutes=g.duration??30
   const when=g.next?'Next session · '+meetingTime(g.next)+' – '+new Date(Date.parse(g.next)+minutes*60000).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',timeZoneName:'short'}):g.slot!=null?'Proposed · '+range(g.slot,minutes):'Time to be decided'
   return '<div class="study-meeting"><b>'+escape(when)+'</b><small>'+escape(g.location)+'</small></div>'
 }
 function summary(g){
   return `<div class="row"><h3>${course(g)}</h3><span class="compatibility">${g.active?'Active':'Forming'}</span></div>
     <p>${escape(g.focus)}</p>${meeting(g)}
     <div class="study-meta">${name(g.owner)} · ${g.members.length}${g.capacity?'/'+g.capacity:''} member${g.members.length===1?'':'s'}${full(g)?' · Full':''}</div>`
 }
 function draw(){
   if(!$('#studyCards'))return
   const atLimit=groups.filter(g=>g.owner===viewer&&g.active).length>=3
   $('#studyLimit').hidden=!atLimit
   $('#studyCreate').disabled=atLimit
   const term=$('#studySearch').value.toLowerCase().replace(/\s/g,'')
   const filter=$('#studyFilter').value
   const mine=[]
   const matches=[]
   for(const g of groups){
     if(![g.course,g.section,g.focus,people[g.owner]?.name].join(' ').toLowerCase().replace(/\s/g,'').includes(term))continue
     const {rank,reasons}=score(g)
     const recommended=rank>0&&!full(g)&&!g.joined&&!g.pending
     if(!g.joined&&(filter==='recommended'&&!recommended||filter==='open'&&full(g)))continue
     const label=g.requests.length?g.requests.length+' pending':g.owner===viewer?'Organizer':g.joined?'Member':g.pending?'Requested':recommended?'Recommended':''
     const html=`<article onclick="study.details(${g.id})">
       ${summary(g)}
       ${recommended?'<small class="study-reasons">'+reasons.join(' · ')+'</small>':''}
       <div class="actions"><button>${g.owner===viewer?'Manage group':g.joined?'View schedule':'View group'} ${icon('arrow')}</button>
       ${label?'<span class="compatibility">'+label+'</span>':''}</div></article>`
     const section=g.joined?mine:matches
     section.push({html,priority:g.requests.length?30:recommended?10+rank:g.pending?5:full(g)?-1:0})
   }
   function section(title,items){
     if(!items.length)return '<h2>Find Study Groups</h2><p>No groups found. Try another course or create a group.</p>'
     const cards=items.sort((a,b)=>b.priority-a.priority).map(m=>m.html).join('')
     return `<h2>${title} <span class="count">${items.length}</span></h2><div class="grid">${cards}</div>`
   }
   $('#studyCards').innerHTML=(mine.length?section('My Study Groups',mine):'')+section('Find Study Groups',matches)
 }
 async function load(){
   const token=++loading,account=viewer
   const list=await supabase.study('list')
   if(token!==loading||viewer!==account)return false
   if(list.some(g=>[...g.members,...g.requests].some(id=>!people[id]))){
     const snapshot=await supabase.load()
     if(token!==loading||viewer!==account)return false
     for(const p of snapshot.people)people[p.id]=p
   }
   groups=list
   state.studyGroups=list
   draw()
   return true
 }
 function close(){
   clearInterval(timer)
   loading++
   groups=[]
 }
 function open(){
   $('#results').innerHTML=`<div class="study-toolbar">
     <div class="search">${icon('search')}<input type="search" id="studySearch" aria-label="Search groups" placeholder="Search course, section, or focus"></div>
     <select id="studyFilter" aria-label="Filter groups"><option value="">All groups</option><option value="recommended">Recommended</option><option value="open">Open groups</option></select>
     <button class="primary" id="studyCreate" onclick="study.form()">+ Create group</button></div>
     <p id="studyLimit" class="study-notice" hidden>You organize three active study groups. Close one under Manage group to create another.</p>
     <div id="studyCards">Loading groups…</div>`
   $('#studyFilter').onchange=draw
   $('#studySearch').oninput=draw
   const refreshList=()=>load().catch(error=>{
     if($('#studyCards'))$('#studyCards').textContent=error.message
   })
   refreshList()
   timer=setInterval(()=>{if(!document.hidden&&!dialog.open&&!busy)refreshList()},15000)
 }
 async function write(op,data){
   if(busy)return
   if(op==='leave'&&!confirm(groupById(data.id)?.joined?'Leave this group and its chat?':'Withdraw this join request?'))return
   if(op==='close'&&!confirm('Close this group for everyone? It will disappear from listings, profiles and Messages. Members will lose access to the group chat.'))return
   busy=true
   document.body.inert=true
   let saved=false
   try{
     const id=await supabase.study(op,data)
     saved=true
     if(!await load())return
     if(op==='leave'||op==='close'){
       dialog.close()
       if(page==='Messages')go('Messages')
     }else details(id,true)
   }catch(error){
     alert(saved?'Saved. Reopen Study Groups to refresh.':error.message)
   }finally{busy=false;document.body.inert=false}
 }
 function personRow(id){
   return `<button class="study-person" onclick="openItem(${id})">${people[id]?avatar(id):''}${name(id)}</button>`
 }
 async function details(id,cached=false){
   if(!cached){
     try{if(!await load())return}catch(error){alert(error.message);return}
   }
   const g=groupById(id)
   if(!g)return
   const requests=g.requests.map(member=>`<div class="actions">${personRow(member)}
     <button class="primary" ${full(g)?'disabled':''} onclick="study.write('accept',{id:${id},member:${member}})">Accept</button>
     <button onclick="study.write('decline',{id:${id},member:${member}})">Decline</button></div>`).join('')
   const actions=g.joined?`
     <button class="primary" onclick="dialog.close();go('Messages','s${id}')">Group chat</button>
     <button class="outline" onclick="study.schedule(${id})">Availability &amp; scheduling</button>
     <button onclick="study.form(${id})">Edit my availability</button>
     ${g.owner!==viewer?`<button onclick="study.write('leave',{id:${id}})">Leave group</button>`:''}`:
     g.pending?`<button onclick="study.write('leave',{id:${id}})">Withdraw request</button>`:
     full(g)?'Group full':`<button class="primary" onclick="study.form(${id})">Request to join</button>`
   const add=g.next&&(g.joined||!g.privateMeeting)?calendarMenu({
     uid:'study-'+id,title:g.course+(g.section?' · Section '+g.section:'')+' study session',
     description:g.focus,location:g.location,start:g.next,minutes:g.duration??30,weekly:true}):''
   show(`<section class="study-detail">${summary(g)}${add}<div class="actions">${actions}</div>
     ${requests?'<h3>Join requests</h3>'+requests:''}<h3>Members</h3>
     <div class="actions">${g.members.map(personRow).join('')}</div>
     <footer class="study-safety">${g.owner===viewer?
       `<button onclick="study.write('close',{id:${id}})">Close group</button>`:
       g.reported?'<span role="status">Report submitted. Thank you.</span>':
       `<button onclick="study.report(${id})">Report group</button>`}</footer></section>`)
 }
 function report(id){
   const g=groupById(id)
   if(!g||g.owner===viewer||g.reported)return
   show(`<form><h2>Report group</h2><h3>${course(g)}</h3><p>${escape(g.focus)}</p>
     <p>Only administrators can review your report. The organizer and members won’t see who submitted it.</p>
     <label>Reason<select required name="reason"><option value="">Choose a reason</option>
       ${reportReasons.map(reason=>`<option>${reason}</option>`).join('')}</select></label>
     <label>Details (optional)<textarea name="details" maxlength="500" placeholder="What happened? Please omit private information."></textarea></label>
     <div class="actions"><button class="primary">Submit report</button>
     <button type="button" onclick="study.details(${id},true)">Cancel</button></div></form>`,
     data=>write('report',{id,reason:data.reason,details:data.details.trim()}))
 }
 function form(id){
   const g=groupById(id)
   const op=!g?'create':g.joined?'availability':'join'
   const manual=new Set((g?.availability?.[viewer]||[]).filter(inStudyHours))
   const saved=supabase.weeklyAvailability
   let selected=manual
   const courses=new Map()
   for(const p of [people[viewer],...state.people]){
     for(const c of semesterCourses(p.current))if(c.code&&!courses.has(c.code))courses.set(c.code,c.title)
   }
   const inputs=`<p class="study-notice">Study groups are exclusively for academic collaboration. Misuse may result in removal or account restrictions.</p>
     <p>You can organize up to three active groups. A group becomes active when it has at least two members and a scheduled time.</p>
     <div class="study-fields">
     <label>Course code<input name="course" list="studyCourses" placeholder="CS 1331" required maxlength="18"></label>
     <datalist id="studyCourses">${[...courses].map(([code,title])=>`<option value="${escape(code)}">${escape(title)}</option>`).join('')}</datalist>
     <label>Section (optional)<input name="section" maxlength="20"></label>
     <label>Member cap, including you<input name="capacity" type="number" min="2" max="2147483647" placeholder="No limit"></label>
     </div>
     <label>Focus (under 50 words)<textarea name="focus" maxlength="1500" required></textarea><small id="focusCount"></small></label>
     <label>Meeting location or link<input name="location" maxlength="240" required></label>
     <label>Time and location<select name="privacy"><option value="private">Members only</option><option value="public">Public from the start</option></select></label>
     <details><summary>Propose a weekly session (optional)</summary>${sessionPicker()}<button type="button" id="clearSession">Clear session</button></details>`
   const session={slot:null,duration:30}
   show(`<form class="study-form"><h2>${g?course(g):'Create study group'}</h2>
     ${g?'':inputs}
     <h3>Your weekly availability</h3>
     ${saved.length?`<label>Availability source<select name="source">
       <option value="manual">${manual.size?'Edit current times':'Enter manually'}</option>
       <option value="profile">Use profile availability</option></select></label>
       <small id="studyImport"></small>`:''}
     <p>Drag or tap half-hour blocks from 8 AM to midnight Eastern. Group members can see your availability.</p>
     <div class="time-grid"></div><div class="actions"><output></output>
     <button class="primary">${g?g.joined?'Save availability':'Send request':'Create group'}</button></div></form>`,data=>{
       if(!selected.size)return alert('Mark at least one available time.')
       const weekly=[...selected]
       if(g)return write(op,{id,weekly})
       const code=data.course.trim().toUpperCase().match(/^([A-Z]{1,8})[ -]*(\d{3,5}[A-Z]?)$/)
       if(!code)return alert('Enter a course code such as CS 1331.')
       if(!data.location.trim())return alert('Enter a meeting location or link.')
       write(op,{weekly,duration:session.duration,course:code[1]+' '+code[2],section:data.section,focus:data.focus.trim(),capacity:data.capacity||null,
         location:data.location.trim(),privateMeeting:data.privacy==='private',slot:session.slot})
     })
   const focus=dialog.querySelector('[name=focus]')
   if(focus){
     bindSession(session)
     focus.oninput=()=>{
       const words=focus.value.match(/\S+/g)?.length||0
       $('#focusCount').textContent=words+' / 49 words'
       focus.setCustomValidity(words>0&&words<50?'':'Write between 1 and 49 words.')
     }
     focus.oninput()
   }
   const grid=dialog.querySelector('.time-grid:not(.study-times)')
   const count=()=>dialog.querySelector('output').textContent=selected.size+' selected'
   function drawAvailability(){
     grid.replaceChildren()
     drawTimeGrid(grid,weekdays,selected,firstRow,48,true)
     enablePainting(grid,selected,count)
     count()
   }
   const source=dialog.querySelector('[name=source]')
   let imported
   if(source)source.onchange=()=>{
     if(source.value==='profile'){
       imported??=studyHours(saved)
       selected=imported
       $('#studyImport').textContent='Converted from your local time for this week. Review the Eastern times before sharing.'
     }else{
       selected=manual
       $('#studyImport').textContent=''
     }
     drawAvailability()
   }
   drawAvailability()
 }
 function studyHours(saved){
   const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
   const now=new Date()
   const result=new Set()
   for(const slot of saved){
     const date=new Date(now)
     date.setDate(now.getDate()-(now.getDay()+6)%7+Math.floor(slot/48))
     date.setHours(Math.floor(slot%48/2),slot%2*30,0,0)
     const parts=Object.fromEntries(eastern.formatToParts(date).map(p=>[p.type,p.value]))
     const key=weekdays.indexOf(parts.weekday)*48+Number(parts.hour)*2+Number(parts.minute)/30
     if(Number.isInteger(key)&&inStudyHours(key))result.add(key)
   }
   return result
 }
 function sessionPicker(){
   return `<p>Drag up or down within one day to select a session. Tap for 30 minutes. Scroll using the time labels. All times Eastern.</p>
     <div class="time-grid study-times"></div><p id="slotInfo" aria-live="polite"></p>`
 }
 function bindSession(session,g){
   const grid=dialog.querySelector('.study-times')
   drawTimeGrid(grid,weekdays,new Set(),firstRow,48,true)
   const buttons=[...grid.querySelectorAll('button')]
   const filter=dialog.querySelector('#studyMember')
   const availability=new Map(g?.members.map(m=>[m,new Set(g.availability[m])]))
   function counts(){
     for(const button of buttons){
       const members=g.members.filter(m=>availability.get(m).has(button.slotKey))
       const free=filter.value?members.includes(+filter.value):members.length>0
       button.textContent=filter.value?'':members.length||''
       button.classList.toggle('shared',members.length===g.members.length)
       button.classList.toggle('available',free)
       const summary=filter.value?(free?'available':'unavailable'):members.length+' available'
       button.setAttribute('aria-label',slotLabel(button.slotKey)+', '+summary)
     }
   }
   function paint(){
     const {slot,duration}=session
     const selected=buttons.filter(b=>slot!=null&&b.slotKey>=slot&&b.slotKey<slot+duration/30)
     for(const b of buttons){
       const pressed=String(selected.includes(b))
       if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)
     }
     let info=slot==null?'No session selected':range(slot,duration)+' · '+duration+' min'
     if(g&&selected.length){
       const free=g.members.filter(m=>selected.every(b=>availability.get(m).has(b.slotKey)))
       info+=' · Available for the full session: '+(free.map(name).join(', ')||'No members')
     }
     $('#slotInfo').innerHTML=info
   }
   let drag
   function select(a,b){
     session.slot=Math.min(a,b)
     session.duration=(Math.abs(a-b)+1)*30
     paint()
   }
   grid.onpointerdown=e=>{
     const b=e.target.closest('button')
     if(!b||e.button!==0||!e.isPrimary||drag)return
     grid.setPointerCapture(e.pointerId)
     drag={id:e.pointerId,start:b,last:b.slotKey,before:{...session},y:e.clientY}
     select(b.slotKey,b.slotKey)
     function track(){
       if(!drag||drag.id!==e.pointerId)return
       const rect=grid.getBoundingClientRect()
       const delta=drag.y<rect.top+46?-9:drag.y>rect.bottom-12?9:0
       grid.scrollTop+=delta
       extend()
       drag.frame=requestAnimationFrame(track)
     }
     drag.frame=requestAnimationFrame(track)
   }
   function extend(){
     const {start,y}=drag
     const step=start.parentElement.children[2].offsetTop-start.parentElement.children[1].offsetTop
     const row=start.y+Math.round((y-start.getBoundingClientRect().top-start.offsetHeight/2)/step)
     const end=start.x*48+Math.max(firstRow,Math.min(47,row))
     if(end!==drag.last){
       drag.last=end
       select(start.slotKey,end)
     }
   }
   grid.onpointermove=e=>{
     if(drag?.id===e.pointerId){drag.y=e.clientY;extend()}
   }
   grid.onpointerup=grid.onlostpointercapture=e=>{
     if(drag?.id!==e.pointerId)return
     if(e.type==='pointerup'){drag.y=e.clientY;extend()}
     else {Object.assign(session,drag.before);paint()}
     cancelAnimationFrame(drag.frame)
     drag=null
   }
   grid.onclick=e=>{
     if(e.detail===0&&e.target.matches('button')){
       const n=e.target.slotKey
       select(e.shiftKey&&session.slot!=null&&Math.floor(session.slot/48)===Math.floor(n/48)?session.slot:n,n)
     }
   }
   if(filter){filter.onchange=counts;counts()}
   else $('#clearSession').onclick=()=>{session.slot=null;session.duration=30;paint()}
   paint()
 }
 function schedule(id){
   const g=groupById(id)
   const session={slot:inStudyHours(g.slot)?g.slot:null,duration:g.duration??30}
   show(`<form class="study-form"><h2>${course(g)}</h2>
     <p>Numbers show members free each half hour. Dark green means everyone is free.</p>
     <label>Show availability<select id="studyMember"><option value="">Everyone</option>${g.members.map(m=>`<option value="${m}">${name(m)}</option>`).join('')}</select></label>
     ${sessionPicker()}
     <div class="actions"><button class="primary">Set weekly time</button>
     <button type="button" onclick="study.details(${id})">Back</button></div></form>`,()=>{
       if(session.slot==null)return alert('Select a weekly time.')
       write('schedule',{id,...session,previous:g.slot,previousDuration:g.duration})
     })
   bindSession(session,g)
 }
 function profileLinks(person){
   if(person.showStudyGroups!=='true')return ''
   return (state.studyGroups||[]).filter(g=>g.members.includes(person.id)).map(g=>
     `<button type="button" class="posted" onclick="event.stopPropagation();study.details(${g.id})">
       <span>${course(g)} · ${escape(g.focus)}</span>
       <span class="project-role">${g.owner===person.id?'Organizer':'Member'}</span>${icon('arrow')}
     </button>`
   ).join('')
 }
 return {open,close,details,write,report,form,schedule,profileLinks}
})()
