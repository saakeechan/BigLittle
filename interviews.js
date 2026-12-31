function applicationAlerts(){
 let count=0
 for(const pitch of Object.values(state.projects||{})){
   for(const role of pitch.openings){
     count+=role.applications.filter(app=>app.status==='Pending'&&
       (pitch.owner===viewer||app.member===viewer&&app.interview&&!app.interview.chosen)).length
   }
 }
 return count
}

async function viewResume(file,id,index,member){
 show('<h2>Résumé</h2><p role="status">Loading PDF…</p><button id="returnProfile">Back to applicant</button>')
 const back=dialog.querySelector('#returnProfile')
 back.onclick=()=>openItem(member,[id,index,member])
 try{
   const encoded=await supabase.resume(file)
   if(!encoded)throw Error('The résumé is unavailable.')
   if(!dialog.open||!back.isConnected)return
   const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))
   const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
   dialog.querySelector('[role=status]').outerHTML='<object title="Applicant résumé" type="application/pdf" data="'+url+'" style="width:100%;height:60vh"><a href="'+url+'" target="_blank" rel="noopener">Open PDF</a></object>'
   const cleanup=()=>URL.revokeObjectURL(url)
   dialog.addEventListener('close',cleanup,{once:true})
   back.onclick=()=>{cleanup();openItem(member,[id,index,member])}
 }catch(error){if(back.isConnected)dialog.querySelector('[role=status]').textContent=error.message}
}

const meetingZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone
function meetingTime(slot){
 return new Date(slot).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
}
function interviewSummary(app){
 const meet=app.interview
 if(!meet)return ''
 return '<section class="opening-detail"><b>'+ (meet.chosen?'Interview scheduled':'Interview invitation')+'</b>'+
   (meet.chosen?'<p>'+escape(meetingTime(meet.chosen))+'</p>':'')+
   '<p>'+meet.duration+' minutes · '+escape(meet.mode)+' · '+escape(meet.location)+'</p></section>'
}
function chooseInterview(id,index){
 const pitch=state.projects[id]
 const app=pitch.openings[index].applications.find(candidate=>candidate.member===viewer)
 const slots=app.interview.slots.filter(time=>Date.parse(time)>Date.now()).sort()
 show('<h2>Choose an interview time</h2><p>'+escape(pitch.title)+'</p>'+interviewSummary(app)+
   (slots.length?'<form><label>Available starts ('+escape(meetingZone())+')<select name="slot">'+slots.map(slot=>'<option value="'+escape(slot)+'">'+escape(meetingTime(slot))+'</option>').join('')+'</select></label><button class="primary">Confirm interview</button></form>':'<p>All offered times have passed.</p>')+
   '<button onclick="applications()">Back to applications</button>',slots.length?data=>{
   persist('book',{id,index,version:pitch.version,member:viewer,slot:data.slot},()=>applications())
 }:undefined)
}
function localDay(date){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
function scheduleInterview(id,index,member){
 const pitch=state.projects[id]
 const app=pitch.openings[index].applications.find(candidate=>candidate.member===member)
 const previous=app.interview
 const selected=new Set((previous?.slots||[]).filter(slot=>Date.parse(slot)>Date.now()))
 const today=localDay(new Date())
 show('<h2>Invite '+escape(people[member].name)+' to interview</h2><p>'+escape(pitch.title)+'</p>'+
   '<form><label>Interview length (minutes)<input name="duration" type="number" min="5" max="240" required value="'+(previous?.duration||30)+'"></label>'+
   '<label>Meeting type<select name="mode"><option>Online</option><option>In person</option></select></label>'+
   '<label>Meeting link or location<input name="location" required maxlength="500" value="'+escape(previous?.location)+'"></label>'+
   '<fieldset><legend>Offer interview start times</legend><label>Calendar view<select name="format"><option>Week</option><option>Specific dates</option></select></label>'+
   '<label>Date<input type="date" name="day" value="'+today+'"></label><p>Choose start times in '+escape(meetingZone())+'. Selections stay saved as you move between dates.</p>'+
   '<div id="timeGrid" class="time-grid"></div><output id="slotCount"></output></fieldset><button class="primary">Send availability</button></form>',data=>{
     const slots=[...selected].filter(slot=>Date.parse(slot)>Date.now()).sort()
     if(!slots.length||slots.length>500){alert('Choose between 1 and 500 future start times.');return}
     persist('invite',{id,index,member,version:pitch.version,duration:Number(data.duration),mode:data.mode,location:data.location.trim(),slots},()=>applications(id))
   })
 const form=dialog.querySelector('form')
 form.elements.mode.value=previous?.mode||'Online'
 const grid=form.querySelector('#timeGrid')
 const count=()=>form.querySelector('#slotCount').textContent=selected.size+' start times selected'
 function draw(){
   grid.replaceChildren()
   if(!form.elements.day.value)return
   const date=new Date(form.elements.day.value+'T12:00:00')
   const weekly=form.elements.format.value==='Week'
   if(weekly)date.setDate(date.getDate()-(date.getDay()+6)%7)
   for(let day=0;day<(weekly?7:1);day++,date.setDate(date.getDate()+1)){
     const column=document.createElement('section')
     const heading=document.createElement('strong')
     heading.textContent=date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})
     column.append(heading)
     for(let minute=0;minute<1440;minute+=30){
       const time=new Date(date)
       time.setHours(Math.floor(minute/60),minute%60,0,0)
       if(time.getHours()!==Math.floor(minute/60)||time<=new Date())continue
       const slot=time.toISOString()
       const button=document.createElement('button')
       button.type='button'
       button.textContent=time.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})
       button.setAttribute('aria-label',meetingTime(slot))
       button.setAttribute('aria-pressed',selected.has(slot))
       button.onclick=()=>{
         if(selected.has(slot))selected.delete(slot)
         else selected.add(slot)
         button.setAttribute('aria-pressed',selected.has(slot))
         count()
       }
       column.append(button)
     }
     grid.append(column)
   }
   count()
 }
 form.elements.format.onchange=form.elements.day.onchange=draw
 draw()
}
