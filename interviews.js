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

const meetingZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone
function meetingTime(slot){
 return new Date(slot).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
}
function interviewSummary(app,pitch,role){
 const meet=app.interview
 if(!meet)return ''
 const add=meet.chosen&&pitch&&Date.parse(meet.chosen)+meet.duration*60000>Date.now()?
   calendarMenu({uid:'interview-'+pitch.id+'-'+pitch.openings.indexOf(role)+'-'+app.member,
     title:'Interview · '+pitch.title,description:role.title+' · '+meet.mode+' interview through BigLittle',
     location:meet.location,start:meet.chosen,minutes:meet.duration}):''
 return '<section class="opening-detail"><b>'+ (meet.chosen?'Interview scheduled':'Interview invitation')+'</b>'+
   (meet.chosen?'<p>'+escape(meetingTime(meet.chosen))+'</p>':'')+
   '<p>'+meet.duration+' minutes · '+escape(meet.mode)+' · '+escape(meet.location)+'</p>'+add+'</section>'
}
function localDay(date){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
function calendarDays(start){
 const date=new Date(start+'T12:00:00')
 return Array.from({length:7},()=>{
   const day=localDay(date)
   date.setDate(date.getDate()+1)
   return day
 })
}
function dateHeading(day){
 const date=new Date(day+'T12:00:00')
 return '<small>'+date.toLocaleDateString('en-US',{month:'short',day:'numeric'})+'</small>'+weekdays[(date.getDay()+6)%7]
}

// Week keys are half-hour offsets from Monday midnight in the host's zone.
// Walk actual instants so DST gaps, repeated hours and midnight crossings work.
function offeredDays(meet,now=new Date()){
 const days=new Map()
 function offer(time){
   const day=localDay(new Date(time))
   if(!days.has(day))days.set(day,[])
   days.get(day).push(time)
 }
 if(!meet.weekly){
   meet.slots.filter(s=>Date.parse(s)>now.getTime()).sort((a,b)=>Date.parse(a)-Date.parse(b)).forEach(offer)
   return days
 }
 for(const day of calendarDays(localDay(now)))days.set(day,[])
 const end=new Date(now)
 end.setDate(end.getDate()+7)
 end.setHours(0,0,0,0)
 const clock=new Intl.DateTimeFormat('en-US',{timeZone:meet.zone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const weekly=new Set(meet.weekly)
 const step=15*60000
 for(let t=(Math.floor(now.getTime()/step)+1)*step;t<end.getTime();t+=step){
   const parts=Object.fromEntries(clock.formatToParts(t).map(p=>[p.type,p.value]))
   const key=weekdays.indexOf(parts.weekday)*48+Number(parts.hour)*2+Number(parts.minute)/30
   if(weekly.has(key))offer(new Date(t).toISOString())
 }
 return days
}
function chooseInterview(id,index){
 const pitch=state.projects[id]
 const app=pitch.openings[index].applications.find(candidate=>candidate.member===viewer)
 chooseOfferedTime(app.interview,{
   title:'Choose an interview time',summary:`<p>${escape(pitch.title)}</p>${interviewSummary(app)}`,
   confirmLabel:'Confirm interview',back:'<button onclick="applications()">Back to applications</button>',
   submit:slot=>persist('book',{id,index,version:pitch.version,member:viewer,slot,viewerZone:meetingZone()},()=>applications())
 })
}
function chooseOfferedTime(meet,options){
 const days=offeredDays(meet)
 const available=[...days.values()].some(slots=>slots.length)
 const columns=Array.from(days,([day,slots])=>{
   const times=slots.map(slot=>{
     const label=new Date(slot).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',timeZoneName:'short'})
     return `<label><input type="radio" name="slot" required value="${escape(slot)}"><span>${escape(label)}</span></label>`
   }).join('')
   return '<section><strong>'+dateHeading(day)+'</strong>'+(times||'<small>No times</small>')+'</section>'
 }).join('')
 show(`<h2 class="interview-choice">${escape(options.title)}</h2>${options.summary}
   <p>Times in ${escape(meetingZone())}</p><form>
   <div class="offered-days">${columns}</div>
   ${available?'<p><output>Select an available start time.</output></p><button class="primary">'+escape(options.confirmLabel)+'</button>':
     '<p>'+(meet.weekly?'No times available in the next seven days.':'All offered times have passed.')+'</p>'}
   </form>${options.back}`,data=>{
     if(!data.slot)return
     if(Date.parse(data.slot)<=Date.now())return chooseOfferedTime(meet,options)
     options.submit(data.slot)
   })
 dialog.querySelector('form').onchange=e=>dialog.querySelector('output').textContent=meetingTime(e.target.value)
}

function enablePainting(grid,selected,update){
 let drag
 function paint(cell){
   if(cell===drag.last)return
   drag.last=cell
   const left=Math.min(drag.start.x,cell.x),right=Math.max(drag.start.x,cell.x)
   const top=Math.min(drag.start.y,cell.y),bottom=Math.max(drag.start.y,cell.y)
   // Recompute from the pointer-down snapshot so reversing a drag restores cells.
   for(const button of grid.querySelectorAll('button:enabled')){
     const {x,y,slotKey:slot}=button
     const inside=x>=left&&x<=right&&y>=top&&y<=bottom
     const on=inside?drag.add:drag.before.has(slot)
     if(on===selected.has(slot))continue
     if(on)selected.add(slot)
     else selected.delete(slot)
     button.setAttribute('aria-pressed',on)
   }
   update(true)
 }
 grid.onpointerdown=e=>{
   const cell=e.target
   if(e.button!==0||!e.isPrimary||!cell.matches('button:enabled'))return
   e.preventDefault()
   grid.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,start:cell,before:new Set(selected),add:!selected.has(cell.slotKey)}
   paint(cell)
 }
 grid.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return
   const cell=document.elementFromPoint(e.clientX,e.clientY)
   if(grid.contains(cell)&&cell.matches('button'))paint(cell)
 }
 grid.onlostpointercapture=e=>{
   if(e.target!==grid||drag?.id!==e.pointerId)return
   drag=null
   update(false)
 }
 grid.onclick=e=>{
   if(e.detail!==0||!e.target.matches('button:enabled'))return
   const slot=e.target.slotKey
   if(selected.has(slot))selected.delete(slot)
   else selected.add(slot)
   e.target.setAttribute('aria-pressed',selected.has(slot))
   update()
 }
}

function hourLabel(row){
 if(row===48)return 'Midnight'
 return (Math.floor(row/2)%12||12)+(row%2?':30':':00')+(row<24?' AM':' PM')
}

function setupDatePicker(form,dates,today,refresh){
 const calendar=form.querySelector('.date-cells')
 const month=new Date((Array.from(dates).sort()[0]||today)+'T12:00:00')
 month.setDate(1)
 function drawMonth(){
   form.querySelector('.month-title').textContent=month.toLocaleDateString(undefined,{month:'long',year:'numeric'})
   form.elements.back.disabled=localDay(month)<=today
   calendar.replaceChildren()
   const cursor=new Date(month)
   while(cursor.getMonth()===month.getMonth()){
     const day=localDay(cursor)
     const button=document.createElement('button')
     button.type='button'
     button.textContent=cursor.getDate()
     button.disabled=day<today
     button.setAttribute('aria-label',cursor.toLocaleDateString(undefined,{dateStyle:'full'}))
     button.setAttribute('aria-pressed',dates.has(day))
     if(day===today)button.setAttribute('aria-current','date')
     if(cursor.getDate()===1)button.style.gridColumnStart=(cursor.getDay()+6)%7+1
     // A calendar drag is chronological, including across a row break.
     button.x=cursor.getDate()
     button.y=0
     button.slotKey=day
     calendar.append(button)
     cursor.setDate(cursor.getDate()+1)
   }
 }
 // Keep the calendar still while dragging, even if the dialog changes height.
 enablePainting(calendar,dates,dragging=>{
   if(!dragging)refresh()
 })
 form.elements.back.onclick=()=>{month.setMonth(month.getMonth()-1);drawMonth()}
 form.elements.forward.onclick=()=>{month.setMonth(month.getMonth()+1);drawMonth()}
 form.elements.clearDates.onclick=()=>{dates.clear();drawMonth();refresh()}
 drawMonth()
}

function editWeeklyAvailability(link){
 const selected=new Set(supabase.weeklyAvailability)
 const editor=document.createElement('dialog')
 editor.innerHTML=`<form class="interview-schedule weekly-editor">
   <h2>Weekly availability</h2>
   <p>Drag or tap half-hour blocks in your local time (${escape(meetingZone())}). Only the times you choose to send are shared.</p>
   <div class="time-grid"></div>
   <div class="row"><output></output><button type="button" name="clear">Clear all</button>
     <button type="button" name="cancel">Cancel</button><button class="primary">Save availability</button></div>
   <small role="alert"></small></form>`
 dialog.append(editor)
 const form=editor.querySelector('form')
 const grid=form.querySelector('.time-grid')
 function count(){
   form.querySelector('output').textContent=selected.size/2+' hours per week'
 }
 function draw(){
   grid.replaceChildren()
   drawTimeGrid(grid,weekdays,selected,0,48,true)
   count()
 }
 draw()
 enablePainting(grid,selected,count)
 form.elements.clear.onclick=()=>{selected.clear();draw()}
 form.elements.cancel.onclick=()=>editor.close()
 editor.onclose=()=>editor.remove()
 editor.oncancel=e=>{if(form.inert)e.preventDefault()}
 form.onsubmit=async e=>{
   e.preventDefault()
   form.inert=true
   try{
     await supabase.saveAvailability(selected)
     link.querySelector('span').textContent=selected.size?'Edit weekly availability':'Set up weekly availability'
     editor.close()
   }catch(error){
     form.querySelector('[role=alert]').textContent=error.message
   }finally{form.inert=false}
 }
 editor.showModal()
}

// Send bounded weeks through the existing dated-slot API, using local calendar days across DST.
function datedAvailability(weekly,start,end){
 const slots=[]
 const cursor=new Date(start+'T12:00:00')
 const last=new Date(end+'T12:00:00')
 while(cursor<=last&&slots.length<=500){
   const weekday=(cursor.getDay()+6)%7
   for(const slot of weekly){
     if(Math.floor(slot/48)!==weekday)continue
     const time=new Date(cursor)
     const row=slot%48
     time.setHours(Math.floor(row/2),row%2*30,0,0)
     if(time.getHours()*2+time.getMinutes()/30===row&&time.getTime()>Date.now())slots.push(time.toISOString())
   }
   cursor.setDate(cursor.getDate()+1)
 }
 return slots
}

function scheduleInterview(id,index,member){
 const pitch=state.projects[id]
 const previous=pitch.openings[index].applications.find(candidate=>candidate.member===member).interview
 offerAvailability({
   heading:'Invite '+people[member].name+' to interview',description:pitch.title,previous,
   submit:offer=>persist('invite',{id,index,member,version:pitch.version,...offer},()=>applications(id))
 })
}
function offerAvailability({heading,description,previous,meeting=false,submit}){
 const manual=new Set(previous?.weekly||[])
 const profile=new Set(supabase.weeklyAvailability)
 let weekly=manual
 const dated=new Set((previous?.slots||[]).filter(slot=>Date.parse(slot)>Date.now()).sort())
 const today=localDay(new Date())
 let zone=previous?.zone||meetingZone()
 const dates=new Set([...dated].map(slot=>localDay(new Date(slot))))
 function rowOf(slot){
   if(typeof slot==='number')return slot%48
   const date=new Date(slot)
   return date.getHours()*2+date.getMinutes()/30
 }
 const rows=[...weekly,...dated].map(rowOf)
 const first=Math.floor(Math.min(18,...rows))
 const last=Math.floor(Math.max(33,...rows))+1
 function hours(start,value){
   return Array.from({length:48},(_,i)=>`<option value="${i+start}" ${i+start===value?'selected':''}>${hourLabel(i+start)}</option>`).join('')
 }
 show(`<h2>${escape(heading)}</h2><p>${escape(description)}</p>
   <form class="interview-schedule">
     <div class="meeting-details">
       <label>Length (minutes)<input name="duration" type="number" min="5" max="240" required value="${previous?.duration||30}"></label>
       <label>Meeting type<select name="mode"><option>Online</option><option>In person</option></select></label>
       <label>Meeting link or location<input name="location" required maxlength="500" value="${escape(previous?.location)}"></label>
     </div>
     <fieldset><legend>Offer ${meeting?'meeting':'interview'} start times</legend>
       <div class="calendar-controls">
         <label>Calendar view<select name="format"><option>Week</option><option>Specific dates</option></select></label>
         <label>Start time<select name="startHour">${hours(0,first)}</select></label>
         <label>End time<select name="endHour">${hours(1,last)}</select></label>
       </div>
       <div class="calendar-controls weekly-options">
         <label>Weekly availability<select name="source">
           <option value="manual">${previous?.weekly?'Edit current times':'Enter manually'}</option>
           <option value="profile" ${profile.size?'':'disabled'}>Use profile availability</option>
         </select></label>
         <label>Start date (optional)<input type="date" name="fromDate" min="${today}"></label>
         <label>End date (optional)<input type="date" name="toDate" min="${today}"></label>
         ${profile.size?'':'<small>Save weekly availability in Edit profile to reuse it here.</small>'}
       </div>
       <div class="availability">
         <p>Drag to mark or clear start times · <span id="hostZone"></span></p>
         <div class="availability-key"><i></i> Unavailable <i></i> Available</div>
       </div>
       <div class="schedule-layout">
         <section class="date-picker" hidden>
           <div class="date-navigation">
             <button type="button" name="back" aria-label="Previous month">‹</button>
             <strong class="month-title" aria-live="polite"></strong>
             <button type="button" name="forward" aria-label="Next month">›</button>
           </div>
           <div class="date-headings">${weekdays.map(d=>'<span>'+d[0]+'</span>').join('')}</div>
           <div class="date-cells"></div>
           <div class="date-footer"><span id="dateCount"></span><button type="button" name="clearDates">Clear dates</button></div>
           <small>Drag across dates to select a range. Click individual days to add or remove them.</small>
         </section>
         <div id="timeGrid" class="time-grid"></div>
       </div>
       <small id="dateHint"></small>
     </fieldset>
     <div class="row"><output id="slotCount"></output><button class="primary">Send availability</button></div>
   </form>`,data=>{
     const repeat=data.format==='Week'
     const offered=activeSlots()
     const bounded=repeat&&data.toDate
     const slots=bounded?datedAvailability(offered,data.fromDate||today,data.toDate):repeat?[]:offered.sort()
     if(bounded&&(!slots.length||slots.length>500))return alert('Choose a date range with 1 to 500 future start times.')
     if(!offered.length||slots.length>500){
       alert(repeat?'Choose at least one weekly start time.':'Choose between 1 and 500 future start times.')
       return
     }
     const pattern=repeat&&!bounded?{weekly:offered.sort((a,b)=>a-b),zone}:{}
     if(!data.location.trim())return alert('Enter a meeting link or location.')
     submit({duration:Number(data.duration),mode:data.mode,location:data.location.trim(),slots,...pattern})
   })
 const form=dialog.querySelector('form')
 form.elements.mode.value=previous?.mode||'Online'
 const grid=form.querySelector('#timeGrid')
 const {startHour,endHour,format,source,fromDate,toDate}=form.elements
 const weeklyOptions=form.querySelector('.weekly-options')
 const ranges={manual:[first,last],profile:[0,48],dated:[first,last]}
 let current=previous&&!previous.weekly?'dated':'manual'
 function switchView(){
   ranges[current]=[startHour.value,endHour.value]
   current=format.value==='Week'?source.value:'dated'
   weekly=source.value==='profile'?profile:manual
   zone=weekly===profile?meetingZone():previous?.zone||meetingZone()
   startHour.value=ranges[current][0]
   endHour.value=ranges[current][1]
   draw()
 }
 fromDate.onchange=()=>{
   toDate.min=fromDate.value||today
   toDate.required=!!fromDate.value
   draw()
 }
 toDate.onchange=draw
 source.onchange=switchView
 if(previous&&!previous.weekly)format.value='Specific dates'
 function activeSlots(){
   const repeat=format.value==='Week'
   return [...(repeat?weekly:dated)].filter(slot=>{
     const row=rowOf(slot)
     return row>=Number(startHour.value)&&row<Number(endHour.value)&&
       (repeat||Date.parse(slot)>Date.now()&&dates.has(localDay(new Date(slot))))
   })
 }
 function draw(){
   const repeat=format.value==='Week'
   const selected=repeat?weekly:dated
   weeklyOptions.hidden=!repeat
   for(const input of [source,fromDate,toDate])input.disabled=!repeat
   form.querySelector('.date-picker').hidden=repeat
   $('#dateCount').textContent=dates.size+' date'+(dates.size===1?'':'s')
   $('#hostZone').textContent=repeat?zone:meetingZone()
   $('#dateHint').textContent=repeat?'Repeats weekly. Recipients see today and the next six days in their local time.':'Only marked times on selected dates will be sent.'
   if(repeat&&(fromDate.value||toDate.value))$('#dateHint').textContent='Only future times through the end date are shared. Dates use your local time.'
   function count(){
     const n=activeSlots().length
     $('#slotCount').textContent=n+' start time'+(n===1?'':'s')+' selected'+(n<selected.size?' · '+(selected.size-n)+' hidden and excluded':'')
   }
   count()
   grid.replaceChildren()
   const days=repeat?weekdays:[...dates].sort()
   if(!days.length){
     grid.innerHTML='<p>Select dates on the calendar to mark your availability.</p>'
     return
   }
   const from=Number(startHour.value),to=Number(endHour.value)
   drawTimeGrid(grid,days,selected,from,to,repeat)
   enablePainting(grid,selected,count)
   grid.scrollLeft=0
   grid.scrollTop=0
 }
 setupDatePicker(form,dates,today,draw)
 startHour.onchange=()=>{
   if(+endHour.value<=+startHour.value)endHour.value=+startHour.value+1
   draw()
 }
 endHour.onchange=()=>{
   if(+startHour.value>=+endHour.value)startHour.value=+endHour.value-1
   draw()
 }
 format.onchange=switchView
 draw()
}

function drawTimeGrid(grid,days,selected,from,to,repeat){
 const axis=document.createElement('section')
 axis.className='time-axis'
 axis.append(document.createElement('strong'))

 for(let y=from;y<to;y++){
   const tick=document.createElement('span')
   tick.textContent=hourLabel(y)
   axis.append(tick)
 }
 grid.append(axis)
 days.forEach((key,x)=>{
   const column=document.createElement('section')
   const heading=document.createElement('strong')
   heading.innerHTML=repeat?key:dateHeading(key)
   column.append(heading)
   for(let y=from;y<to;y++){
     const button=document.createElement('button')
     button.type='button'
     button.x=x
     button.y=y
     let slot=x*48+y
     if(!repeat){
       const date=new Date(key+'T12:00:00')
       date.setHours(Math.floor(y/2),y%2*30,0,0)
       button.disabled=date<=new Date()||date.getHours()!==Math.floor(y/2)||localDay(date)!==key
       slot=date.toISOString()
     }
     button.slotKey=slot
     button.title=key+' '+hourLabel(y)
     button.setAttribute('aria-label',button.title)
     button.setAttribute('aria-pressed',selected.has(slot))
     column.append(button)
   }
   grid.append(column)
 })
}
