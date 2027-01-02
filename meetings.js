const meetings=(()=>{
 function actions(id,pitch,save){
   const project=!!pitch
   if(project?page!=='Projects'||!myProject(pitch):page!=='People'||!connectionsOnly)return save
   const target=project?"'p"+id+"'":String(id)
   const label=escape(project?pitch.title:people[id].name)
   const schedule=!project||pitch.owner===viewer
   return `<span class="contact-actions">
     <button title="Message" aria-label="Message ${label}" onclick="event.stopPropagation();go('Messages',${target})">${icon('Messages')}</button>
     ${schedule?`<button title="Schedule meeting" aria-label="Schedule meeting with ${label}" onclick="event.stopPropagation();meetings.schedule(${target})">${icon('meeting')}</button>`:''}
     ${save}</span>`
 }
 function destination(id){
   return typeof id==='number'?{peer:id}:{project:Number(id.slice(1))}
 }
 function schedule(id){
   const team=typeof id==='string'
   const title=team?state.projects[Number(id.slice(1))].title:people[id].name
   const token=crypto.randomUUID()
   offerAvailability({
     heading:team?'Schedule a team meeting':'Schedule a meeting',
     description:team?title+' · The first teammate to confirm sets the time for everyone.':title,
     meeting:true,submit:offer=>send(id,'invite',{token,...offer})
   })
 }
 async function send(id,op,data){
   if(busy)return
   const account=viewer
   const form=dialog.querySelector('form')
   busy=true
   if(form)form.inert=true
   try{
     await supabase.meeting(op,{...destination(id),...data})
     if(viewer!==account)return
     if(form?.isConnected)dialog.close()
     if(op==='invite')go('Messages',id)
     else chat.refresh()
   }catch(error){
     if(viewer!==account)return
     alert(error.message.includes('biglittle_meeting')?'Meeting scheduling requires the Supabase meetings update.':error.message)
     if(op!=='invite')chat.refresh()
   }finally{
     busy=false
     if(form)form.inert=false
   }
 }
 async function history(op,id,cursor_id){
   try{
     return await supabase.meeting(op,{...destination(id),cursor_id})
   }catch(error){
     if(!error.message.includes('biglittle_meeting'))throw error
     return typeof id==='number'?supabase.chat(op,id,{cursor_id}):supabase.room(op,id,{cursor_id})
   }
 }
 function card(m,id){
   const team=typeof id==='string'
   const expired=m.chosen?Date.parse(m.chosen)+m.duration*60000<=Date.now():
     !m.weekly&&m.slots.every(s=>Date.parse(s)<=Date.now())
   const status=m.closed?'Meeting declined':m.chosen?'Meeting confirmed':expired?'Invitation expired':'Meeting invitation'
   const canReply=m.response==='pending'&&!m.closed&&!expired&&(!m.chosen||Date.parse(m.chosen)>Date.now())
   const label=m.chosen?'Join meeting':'Choose a time'
   const name=team?m.title:'Meeting with '+(people[id]?.name||'connection')
   const info=`<p>${escape(name)}</p>${m.chosen?'<p><b>'+escape(meetingTime(m.chosen))+'</b></p>':''}
     <p>${m.duration} minutes · ${escape(m.mode)}</p><p>${escape(m.location)}</p>`
   const calendar=m.chosen&&!expired&&['host','accepted'].includes(m.response)?
     calendarMenu({uid:'meeting-'+m.id,title:team?m.title+' · Team meeting':name,
       description:'BigLittle · '+m.mode+' meeting',location:m.location,start:m.chosen,minutes:m.duration}):''
   const el=document.createElement('section')
   el.className='meeting-card'
   el.innerHTML=`<h3>${icon('meeting')}${status}</h3>${info}
     ${team?'<p>'+escape(m.hostName)+' invited the team · '+m.accepted+' attending · '+m.declined+' declined</p>':''}
     ${m.response==='declined'?'<small>You declined.</small>':''}
     ${canReply?`<footer><button class="primary">${label}</button><button>Decline</button></footer>`:''}
     ${calendar}`
   if(canReply){
     const [accept,decline]=el.querySelectorAll('footer button')
     const confirmSlot=slot=>send(id,'confirm',{id:m.id,slot,viewerZone:meetingZone()})
     accept.onclick=()=>m.chosen?confirmSlot(m.chosen):chooseOfferedTime(m,{
       title:'Choose a meeting time',summary:info+(team?'<p>Your selection sets the meeting time for the team.</p>':''),
       confirmLabel:'Confirm meeting',back:'<button onclick="dialog.close()">Back to messages</button>',submit:confirmSlot
     })
     decline.onclick=()=>{
       if(confirm('Decline this meeting invitation?'))send(id,'decline',{id:m.id})
     }
   }
   return el
 }
 return {actions,schedule,history,card}
})()
