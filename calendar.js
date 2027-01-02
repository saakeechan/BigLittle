// Calendar exports are snapshots. Only send event details when a provider is selected.
const calendarMenu=(()=>{
 const compact=s=>s.replace(/[-:]/g,'').replace(/\.000Z$/,'Z')
 const eastern=date=>{
   const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date)
   const p=Object.fromEntries(parts.map(x=>[x.type,x.value]))
   return p.year+p.month+p.day+'T'+p.hour+p.minute+p.second
 }
 const zone=['BEGIN:VTIMEZONE','TZID:America/New_York',
   'BEGIN:DAYLIGHT','DTSTART:20070311T020000','TZOFFSETFROM:-0500','TZOFFSETTO:-0400','RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU','END:DAYLIGHT',
   'BEGIN:STANDARD','DTSTART:20071104T020000','TZOFFSETFROM:-0400','TZOFFSETTO:-0500','RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU','END:STANDARD','END:VTIMEZONE']
 const clean=s=>String(s??'').replace(/[\r\n]+/g,' ').trim()
 const ical=s=>clean(s).replace(/[\\,;]/g,'\\$&')
 const encoder=new TextEncoder()
 function fold(line){
   let size=0,result=''
   for(const char of line){
     const bytes=encoder.encode(char).length
     if(size+bytes>75){result+='\r\n ';size=1}
     size+=bytes
     result+=char
   }
   return result
 }
 function file(e,series){
   const {uid,title,description,location,start,end}=e
   const format=date=>series?eastern(date):compact(date.toISOString())
   const type=series?';TZID=America/New_York':''
   const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BigLittle//Calendar//EN',
     ...(series?zone:[]),'BEGIN:VEVENT','UID:'+ical(uid)+(series?'-weekly':'-'+format(start))+'@biglittle',
     'DTSTAMP:'+compact(new Date().toISOString().replace(/\.\d+Z$/,'Z')),
     'DTSTART'+type+':'+format(start),'DTEND'+type+':'+format(end),
     ...(series?['RRULE:FREQ=WEEKLY']:[]),'SUMMARY:'+ical(title),'DESCRIPTION:'+ical(description),
     'LOCATION:'+ical(location),'END:VEVENT','END:VCALENDAR','']
   const url=URL.createObjectURL(new Blob([lines.map(fold).join('\r\n')],{type:'text/calendar;charset=utf-8'}))
   const a=document.createElement('a')
   a.href=url
   a.download=series?'BigLittle-weekly.ics':'BigLittle-event.ics'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(url),60000)
 }
 function openEvent(button,provider,series){
   const e=JSON.parse(button.closest('details').dataset.event)
   const start=e.start=new Date(e.start)
   const end=e.end=new Date(+start+e.minutes*60000)
   if(provider==='file')return file(e,series)
   const {title,description,location}=e
   const iso=d=>d.toISOString().replace(/\.\d+Z$/,'Z')
   const stamp=d=>series?eastern(d):compact(iso(d))
   const google=provider==='google'
   const url=google?'https://calendar.google.com/calendar/render':'https://outlook.office.com/calendar/0/deeplink/compose'
   const params=google?{action:'TEMPLATE',text:title,details:description,location,dates:stamp(start)+'/'+stamp(end),
     ...(series?{ctz:'America/New_York',recur:'RRULE:FREQ=WEEKLY'}:{})}:
     {path:'/calendar/action/compose',rru:'addevent',subject:title,body:description,location,
       startdt:iso(start),enddt:iso(end)}
   window.open(url+'?'+new URLSearchParams(params).toString().replaceAll('+','%20'),'_blank','noopener,noreferrer')
 }
 function menu({uid,title,description,location,start,minutes,weekly=false}){
   if(!Number.isFinite(Date.parse(start))||!(minutes>0))return ''
   const event={uid,title:clean(title),description:clean(description),location:clean(location),start,minutes}
   const choices=series=>`<div class="calendar-options">
     <button type="button" onclick="calendarMenu.open(this,'google',${series})">Google Calendar</button>
     <button type="button" onclick="calendarMenu.open(this,'${series?'file':'outlook'}',${series})">Microsoft Outlook${series?' (.ics)':''}</button>
     <button type="button" onclick="calendarMenu.open(this,'file',${series})">Apple Calendar (.ics)</button></div>`
   return `<details class="calendar-menu" data-event="${escape(JSON.stringify(event))}">
     <summary>Add to calendar</summary>
     ${weekly?'<strong>Next session only</strong>':''}${choices(false)}
     ${weekly?'<strong>Every week</strong>'+choices(true):''}
     <small>Save or import the event in your calendar. Later changes won’t sync.</small></details>`
 }
 menu.open=openEvent
 return menu
})()
