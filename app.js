const $=selector=>document.querySelector(selector)
const icons={
 People:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 14q5 1 4 7',
 Projects:'M3 6q0-2 2-2h5l3 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z M3 10h19',
 Saved:'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
 mail:'M2 5h20v14H2z M2 6l10 7L22 6',down:'M6 9l6 6 6-6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 filter:'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 arrow:'M4 12h16m-6-6 6 6-6 6',close:'M6 6l12 12M6 18L18 6',
 mentor:'M2 9l10-5 10 5-10 5zM6 11v6q6 4 12 0v-6M22 9v7',
 learn:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
 gear:'M10 2h4l.6 3 2 .9 2.6-1.4 2.2 3.4-2.1 2 .2 2.8 2.5 1.6-1.8 3.7-3-.7-2.1 1.5-.3 3.2H10l-.7-3-2.1-1.3-2.8.8-2.1-3.6 2.3-2-.1-2.5-2.3-2L4.4 5l2.8 1 2.2-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0'
}
function icon(key){
 return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>'
}
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const avatar=i=>'<img alt="" src="member'+i+'.jpg">'
const dialog=$('dialog')
const query=$('#query'),stage=$('#stage'),role=$('#role')
let state={saved:[],messages:{},me:people[8]}
try{state=JSON.parse(localStorage.getItem('biglittle.v1'))||state}catch{}
people[8]=state.me
function persist(){
 try{localStorage.setItem('biglittle.v1',JSON.stringify(state))}catch{
   $('#inbox').title='Browser storage unavailable. Changes last this session.'
 }
}
$('#department').innerHTML=icon('gear')+'Mechanical Engineering'
$('#me').innerHTML=avatar(8)+icon('down')
$('#inbox').innerHTML=icon('mail')
$('.search').insertAdjacentHTML('afterbegin',icon('search'))
const options=(list,all,value)=>'<option value="">'+all+'</option>'+list.map(x=>'<option '+(value===x?'selected':'')+'>'+x+'</option>').join('')
let page,extra={}
function go(next){
 page=next
 extra={}
 query.value=''
 query.placeholder=page==='Projects'?'Search projects, skills, or topics':'Search by name, skill, or course'
 stage.innerHTML=options(stages,'Academic stage')
 role.innerHTML=options(page==='Projects'?types:roles,page==='Projects'?'Project type':'Looking for')
 $('nav').innerHTML=['People','Projects','Saved'].map(x=>`<button class="${page===x?'active':''}" onclick="go('${x}')">${icon(x)}${x}</button>`).join('')
 render()
}
function identity(i,button=''){
 const p=people[i]
 return `<div class="identity">${avatar(i)}<div><h3>${escape(p.name)||'Member'}${i===8?' · You':''}</h3><small>${escape(p.stage)}</small></div>${button}</div>`
}
function badge(p,project){
 const index=roles.indexOf(p.role)
 if(project)return p.type?'<div class="badge b2">'+icon('Projects')+escape(p.type)+'</div>':''
 return index<0?'':`<div class="badge b${index}">${icon(['mentor','learn','People'][index])}${escape(p.role)}</div>`
}
function card(i,project){
 const p=people[i],key=(project?'p':'m')+i
 const saved=state.saved.includes(key)
 const button=`<button class="mark ${saved?'on':''}" aria-label="${saved?'Unsave':'Save'} ${escape(project?p.project:p.name)}" aria-pressed="${saved}" onclick="event.stopPropagation();save('${key}')">${icon('Saved')}</button>`
 const skills=p.skills.split(',').filter(Boolean).slice(0,3)
 return `<article onclick="openItem(${i},${project})">
 ${identity(i,button)}${badge(p,project)}
 ${project?'<h3 class="project">'+escape(p.project)+'</h3>':''}
 <p>${escape(project?p.work:p.bio)}</p><div class="tags">${skills.map(x=>'<span>'+escape(x.trim())+'</span>').join('')}</div>
 <button class="view">View ${project?'project':'profile'} ${icon('arrow')}</button></article>`
}
function save(key){
 if(state.saved.includes(key))state.saved=state.saved.filter(k=>k!==key)
 else state.saved.push(key)
 persist()
 render()
}
function render(){
 const count=Object.values(extra).filter(Boolean).length
 $('#more').innerHTML=icon('filter')+'Filters'+(count?' ('+count+')':'')
 const groups=page==='Saved'?[false,true]:[page==='Projects']
 let html=''
 for(const project of groups){
   const cards=[]
   people.forEach((p,i)=>{
     if(i===8&&!project)return
     if(project&&!p.project)return
     if(page==='Saved'&&!state.saved.includes((project?'p':'m')+i))return
     if(stage.value&&stage.value!==p.stage)return
     if(role.value&&role.value!==(page==='Projects'?p.type:p.role))return
     if(extra.type&&extra.type!==p.type)return
     if(extra.skill&&!p.skills.toLowerCase().includes(extra.skill.toLowerCase()))return
     if(extra.day&&!p.availability.toLowerCase().includes(extra.day.toLowerCase()))return
     if(!Object.values(p).join(' ').toLowerCase().includes(query.value.trim().toLowerCase()))return
     cards.push(card(i,project))
   })
   if(cards.length)html+=`<h2>${page==='Saved'?'Saved ':''}${project?'Projects':'People'} <span class="count">${cards.length}</span></h2>${project?'<p>VIP stands for Vertically Integrated Projects. These teams bring students at different stages together on long-term builds.</p>':''}<div class="grid">${cards.join('')}</div>`
 }
 $('#results').innerHTML=html||(page==='Saved'&&!state.saved.length?'<h2>No bookmarks yet</h2><p>Use the bookmark on a person or project to save it here.</p>':'<h2>No matches</h2><p><button onclick="go(page)">Clear search and filters</button></p>')
}
query.oninput=stage.onchange=role.onchange=render
function show(content,submit){
 dialog.innerHTML='<button class="close" aria-label="Close" onclick="dialog.close()">'+icon('close')+'</button>'+content
 if(submit)dialog.querySelector('form').onsubmit=e=>{
   e.preventDefault()
   submit(Object.fromEntries(new FormData(e.target)))
 }
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
dialog.onclick=e=>{
 if(e.target===dialog&&!dialog.matches(':hover'))dialog.close()
}
function filters(){
 show(`<h2>Filters</h2><form>
 <label>Skill<input name="skill" placeholder="e.g. SolidWorks" value="${escape(extra.skill)}"></label>
 <label>Availability<input name="day" placeholder="e.g. Friday" value="${escape(extra.day)}"></label>
 ${page==='Projects'?'':'<label>Project type<select name="type">'+options(types,'Any project',extra.type)+'</select></label>'}
 <div class="actions"><button class="primary">Apply filters</button><button type="button" onclick="dialog.close();go(page)">Reset all</button></div></form>`,data=>{
   extra=data
   dialog.close()
   render()
 })
}
function openItem(i,project=false){
 const p=people[i]
 const keys=project?['task','availability','skills','team']:['offer','need','availability','interests','skills','completed','current','team','hobbies','goals','website','linkedin']
 const details=keys.filter(k=>p[k]).map(k=>{
   let value=escape(p[k])
   if(['website','linkedin'].includes(k)&&/^https?:\/\//i.test(p[k]))value='<a target="_blank" rel="noopener" href="'+value+'">'+value+'</a>'
   return '<div class="detail"><b>'+fields[k]+'</b>'+value+'</div>'
 }).join('')
 const action=i===8?'edit()':state.messages[i]?'requests()':'compose('+i+','+project+')'
 const text=i===8?'Edit profile':state.messages[i]?'View request':project?'Ask to join':'Connect'
 show(`${identity(i)}${badge(p,project)}${project?'<h2 class="project">'+escape(p.project)+'</h2>':''}
 <p>${escape(project?p.work:p.bio)}</p><div class="actions"><button class="primary" onclick="${action}">${text}</button>
 ${p.project?'<button class="outline" onclick="openItem('+i+','+!project+')">'+(project?'View profile':'View project')+'</button>':''}</div>
 ${!project&&p.project?'<div class="detail"><b>'+escape(p.type)+'</b>'+escape(p.project)+'</div>':''}${details}`)
}
function edit(){
 const lists={role:roles,stage:stages,type:types}
 const controls=Object.entries(fields).map(([key,label])=>{
   const value=state.me[key]
   let control='<input name="'+key+'" value="'+escape(value)+'">'
   if(lists[key])control='<select name="'+key+'">'+options(lists[key],'Unspecified',value)+'</select>'
   else if(['bio','goals','offer','need','work','task'].includes(key))control='<textarea name="'+key+'">'+escape(value)+'</textarea>'
   return '<label>'+label+control+'</label>'
 })
 show('<h2>Edit profile</h2><p>All fields are optional. Separate skills with commas. Changes are stored in this browser.</p><form>'+controls.join('')+'<div class="actions"><button class="primary">Save changes</button><button type="button" onclick="openItem(8)">Cancel</button></div></form>',data=>{
   for(const key in data)data[key]=data[key].trim()
   state.me=people[8]=data
   persist()
   render()
   openItem(8)
 })
}
function compose(i,project){
 const p=people[i]
 const topic=project?'Joining '+p.project:'Mentorship or collaboration'
 show(identity(i)+'<h3 class="project">'+escape(topic)+'</h3><p>Demo requests stay in this browser. You can review them in the envelope menu.</p><form><label>Your message<textarea required name="message" placeholder="Introduce yourself and describe what you’d like to work on."></textarea></label><button class="primary">Send demo request</button></form>',data=>{
   if(!data.message.trim())return
   state.messages[i]={topic,message:data.message.trim()}
   persist()
   requests()
 })
}
function withdraw(i){
 delete state.messages[i]
 persist()
 requests()
}
function requests(){
 const entries=Object.entries(state.messages)
 show('<h2>Connection requests</h2><p>Local demo · '+entries.length+' outgoing</p>'+entries.map(([i,m])=>`<div class="detail">${identity(i)}<p><b>${escape(m.topic)}</b>${escape(m.message)}</p><button onclick="withdraw(${i})">Withdraw request</button></div>`).join(''))
}
go('People')
