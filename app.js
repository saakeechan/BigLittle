const $=selector=>document.querySelector(selector)
const icons={
 Home:'M3 10l9-8 9 8v11h-7v-7h-4v7H3z',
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
function avatar(i){
 if(i>=11){
   const letters=people[i].name.split(/\s+/).slice(0,2).map(part=>part[0]).join('')
   return '<span class="initials" aria-hidden="true">'+escape(letters.toUpperCase()||'•')+'</span>'
 }
 const initials={9:'ZY',10:'LG'}
 return initials[i]?'<span class="initials" aria-hidden="true">'+initials[i]+'</span>':'<img alt="" src="member'+i+'.jpg">'
}
const dialog=$('dialog')
const query=$('#query'),stage=$('#stage'),role=$('#role')
let state={saved:[],messages:{},me:people[8]}
let lastSaved
try{
 lastSaved=localStorage.getItem('biglittle.v1')
 state=JSON.parse(lastSaved)||state
}catch{}
const legacyActivities=['Looking for teammates','Seeking underclassmen for projects']
function migrateActivities(member){
 if(member.stage==='Postdoc')member.stage='PhD Student'
 const activities=member.roles||[member.role]
 member.roles=roles.filter(activity=>activities.includes(activity)||
   (activity==='Collaborate'&&activities.some(value=>legacyActivities.includes(value))))
 delete member.role
}
for(const index of [0,2,7])people[index].roles.push('Collaborate')
people[7].roles.push(roles[0])
people[8]=state.me
for(const member of people)migrateActivities(member)
const profiles=state.profiles??={}
for(const [id,profile] of Object.entries(profiles)){
 migrateActivities(profile)
 people[id]=profile
}
let viewer
prepareProjects()
const demoAccounts=state.demoAccounts??={}
function account(){
 return viewer===8?state:demoAccounts[viewer]??={saved:[],messages:{}}
}
window.addEventListener('storage',event=>{
 if(event.key==='biglittle.v1'&&event.newValue!==lastSaved)location.reload()
})
function switchMember(id){
 startSession(Number(id))
 dialog.close()
 go('Projects')
}
function memberPicker(){
 return `<label>Switch demo member<select onchange="switchMember(this.value)">
 ${people.map((p,i)=>`<option value="${i}" ${viewer===i?'selected':''}>${escape(p.name)||'Member'} · ${escape(p.stage)}</option>`).join('')}
 </select></label>`
}
function persist(){
 try{
   lastSaved=JSON.stringify(state)
   localStorage.setItem('biglittle.v1',lastSaved)
 }catch{
   $('#inbox').title='Browser storage unavailable. Changes last this session.'
 }
}
$('#department').innerHTML=icon('gear')+'Mechanical Engineering'
$('#inbox').innerHTML=icon('mail')
$('.search').insertAdjacentHTML('afterbegin',icon('search'))
const options=(list,all,value)=>'<option value="">'+all+'</option>'+list.map(x=>'<option '+(value===x?'selected':'')+'>'+x+'</option>').join('')
let page,extra={},selectedTags=[]
function go(next){
 $('#me').innerHTML=avatar(viewer)+icon('down')
 page=next
 extra={}
 selectedTags=[]
 query.value=''
 query.placeholder=page==='Projects'?'Search projects, roles, or skills':'Search by name, skill, or course'
 stage.innerHTML=options(stages,'Academic stage')
 role.hidden=page==='Projects'
 role.innerHTML=options(roles,'Community activity')
 $('.tools').hidden=page==='Home'
 $('nav').innerHTML=['Home','People','Projects','Saved'].map(x=>`<button class="${page===x?'active':''}" onclick="go('${x}')">${icon(x)}${x}</button>`).join('')
 render()
}
function identity(i,button=''){
 const p=people[i]
 return `<div class="identity">${avatar(i)}<div><h3>${escape(p.name)||'Member'}${i===viewer?' · You':''}</h3><small>${escape(p.stage)}</small></div>${button}</div>`
}
function badge(p){
 const badges=[]
 roles.forEach((activity,index)=>{
   if(!p.roles.includes(activity))return
   badges.push(`<span class="badge b${index}">${icon(['mentor','learn','People'][index])}${activity}</span>`)
 })
 return badges.length?'<div class="badges">'+badges.join('')+'</div>':''
}
function card(id,project){
 const pitch=project?state.projects[id]:null
 const i=project?pitch.owner:id
 const p=people[i],key=(project?'p':'m')+id
 const saved=account().saved.includes(key)
 const button=`<button class="mark ${saved?'on':''}" aria-label="${saved?'Unsave':'Save'} ${escape(project?pitch.title:p.name)}" aria-pressed="${saved}" onclick="event.stopPropagation();save('${key}')">${icon('Saved')}</button>`
 const skills=(p.skills||'').split(',').filter(Boolean).slice(0,3)
 return `<article onclick="${project?'viewProject':'openItem'}(${id})">
 ${identity(i,button)}${project?projectBadge(pitch):badge(p)}
 ${project?'<h3 class="project">'+escape(pitch.title)+'</h3>':''}
 <p>${escape(project?pitch.description:p.bio)}</p>
 ${project?pitch.openings.map(openingSummary).join(''):'<div class="tags">'+skills.map(x=>'<span>'+escape(x.trim())+'</span>').join('')+'</div>'}
 <button class="view">View ${project?'project':'profile'} ${icon('arrow')}</button></article>`
}
function save(key){
 const user=account()
 if(user.saved.includes(key))user.saved=user.saved.filter(k=>k!==key)
 else user.saved.push(key)
 persist()
 render()
}
function render(){
 if(page==='Home')return feed()
 const count=Object.values(extra).filter(Boolean).length
 $('#more').innerHTML=icon('filter')+'Filters'+(count?' ('+count+')':'')
 const groups=page==='Saved'?[false,true]:[page==='Projects']
 let html=page==='Projects'?projectToolbar()+projectTagFilters():''
 let total=0
 for(const project of groups){
   const cards=[]
   const entries=Object.entries(project?state.projects:people)
   if(project)entries.reverse()
   entries.forEach(([id,item])=>{
     const i=project?item.owner:Number(id)
     const p=people[i]
     if(i===viewer&&!project)return
     if(page==='Saved'&&!account().saved.includes((project?'p':'m')+id))return
     if(stage.value&&stage.value!==p.stage)return
     if(role.value&&!p.roles.includes(role.value))return
     if(project&&selectedTags.length&&!selectedTags.some(tag=>item.tags.includes(tag)))return
     if(extra.tag&&!(project?[item]:projectsBy(i)).some(pitch=>pitch.tags.includes(extra.tag)))return
     const skills=project?p.skills+' '+item.openings.map(o=>o.title+' '+o.experience).join(' '):p.skills
     if(extra.skill&&!skills.toLowerCase().includes(extra.skill.toLowerCase()))return
     if(extra.day&&!(p.availability||'').toLowerCase().includes(extra.day.toLowerCase()))return
     const terms=project?[p.name,p.team,skills,item.title,...item.tags,item.description]:[...Object.values(p),...projectsBy(i).map(pitch=>pitch.title)]
     if(!terms.join(' ').toLowerCase().includes(query.value.trim().toLowerCase()))return
     cards.push(card(Number(id),project))
   })
   total+=cards.length
   if(cards.length)html+=`<h2>${page==='Saved'?'Saved ':''}${project?'Projects':'People'} <span class="count">${cards.length}</span></h2>${project?'<p>VIP stands for Vertically Integrated Projects. These teams bring students at different stages together on long-term builds.</p>':''}<div class="grid">${cards.join('')}</div>`
 }
 if(!total)html+=page==='Saved'&&!account().saved.length?'<h2>No bookmarks yet</h2><p>Use the bookmark on a person or project to save it here.</p>':'<h2>No matches</h2><p><button onclick="go(page)">Clear search and filters</button></p>'
 $('#results').innerHTML=html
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
 ${page==='Projects'?'':'<label>Project tag<select name="tag">'+options(projectTags,'Any project',extra.tag)+'</select></label>'}
 <div class="actions"><button class="primary">Apply filters</button><button type="button" onclick="dialog.close();go(page)">Reset all</button></div></form>`,data=>{
   extra=data
   dialog.close()
   render()
 })
}
function profileUrl(value){
 const address=value.trim()
 if(!address)return ''
 try{
   const url=new URL(/^[a-z][a-z\d+.-]*:/i.test(address)?address:'https://'+address)
   if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href
 }catch{}
 return ''
}
function openItem(i,review=null){
 const p=people[i]
 const links=Object.entries(profileLinks).map(([key,label])=>{
   const url=profileUrl(p[key]||'')
   return url?`<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`:''
 }).join('')
 const keys=['offer','need','availability','interests','skills','completed','current','team','hobbies','goals']
 const details=keys.filter(k=>p[k]).map(k=>{
   const value=escape(p[k])
   return '<div class="detail"><b>'+fields[k]+'</b>'+value+'</div>'
 }).join('')
 const action=i===viewer?'edit()':account().messages[i]?'requests()':'compose('+i+')'
 const text=i===viewer?'Edit profile':account().messages[i]?'View request':'Connect'
 const projects=projectsBy(i).map(pitch=>`<div class="detail"><b>${escape(pitch.tags.join(' · '))}</b><button onclick="viewProject(${pitch.id})">${escape(pitch.title)} ${icon('arrow')}</button></div>`).join('')
 const controls=review?reviewControls(...review):`<div class="actions"><button class="primary" onclick="${action}">${text}</button>
 ${i===viewer?'<button class="outline" onclick="applications()">Applications</button><button onclick="signOut()">Log out</button>':''}</div>`
 show(`${identity(i)}${badge(p)}<p>${escape(p.bio)}</p>${links?'<div class="links">'+links+'</div>':''}
 ${controls}${i===viewer?memberPicker():''}${projects}${details}`)
}
function profileControl(key,profile){
   const label=fields[key]
   const value=profile[key]
   if(key==='goal')return goalControl(value)
   if(key==='roles'){
     const choices=roles.map(activity=>`<label><input type="checkbox" name="roles" value="${activity}" ${value.includes(activity)?'checked':''}>${activity}</label>`)
     return '<fieldset><legend>Community activity</legend><small>Choose any that apply. You can volunteer as a mentor without a project.</small>'+choices.join('')+'</fieldset>'
   }
   let control='<input name="'+key+'" value="'+escape(value)+'">'
   if(key in profileLinks)control=`<input name="${key}" inputmode="url" placeholder="https://" value="${escape(value)}">`
   if(key==='skills')control=`<input name="skills" placeholder="CAD, MATLAB, FEA" value="${escape(value)}"><small>Up to five skills, separated by commas</small>`
   if(key==='stage')control='<select name="stage">'+options(stages,'Unspecified',value)+'</select>'
   else if(['bio','goals','offer','need'].includes(key))control='<textarea name="'+key+'">'+escape(value)+'</textarea>'
   return '<label>'+label+control+'</label>'
}
function readProfile(form,keys){
 const values=new FormData(form)
 const data={}
 for(const key of keys){
   data[key]=key==='roles'?values.getAll(key):values.get(key).trim()
   let error=''
   if(key in profileLinks&&data[key]&&!profileUrl(data[key]))error='Enter a valid website address.'
   if(key==='skills'&&data.skills.split(',').filter(s=>s.trim()).length>5)error='Choose up to five skills.'
   if(error){
     const input=form.elements[key]
     input.setCustomValidity(error)
     input.oninput=()=>input.setCustomValidity('')
     input.reportValidity()
     return
   }
 }
 return data
}
function edit(){
 const keys=['goal',...Object.keys(fields)]
 const controls=keys.map(key=>profileControl(key,people[viewer]))
 show('<h2>Edit profile</h2><p>All fields are optional. Changes are stored in this browser.</p><form>'+controls.join('')+'<div class="actions"><button class="primary">Save changes</button><button type="button" onclick="openItem(viewer)">Cancel</button></div></form>',()=>{
   const data=readProfile(dialog.querySelector('form'),keys)
   if(!data)return
   people[viewer]=data
   if(viewer===8)state.me=data
   else profiles[viewer]=data
   persist()
   $('#me').innerHTML=avatar(viewer)+icon('down')
   render()
   openItem(viewer)
 })
}
function compose(i){
 const topic='Mentorship or collaboration'
 show(identity(i)+'<h3 class="project">'+escape(topic)+'</h3><p>Demo requests stay in this browser. You can review them in the envelope menu.</p><form><label>Your message<textarea required name="message" placeholder="Introduce yourself and describe what you’d like to work on."></textarea></label><button class="primary">Send demo request</button></form>',data=>{
   if(!data.message.trim())return
   account().messages[i]={topic,message:data.message.trim()}
   persist()
   requests()
 })
}
function withdraw(i){
 delete account().messages[i]
 persist()
 requests()
}
function requests(){
 const entries=Object.entries(account().messages)
 show('<h2>Connection requests</h2><p>Local demo · '+entries.length+' outgoing</p>'+entries.map(([i,m])=>`<div class="detail">${identity(i)}<p><b>${escape(m.topic)}</b>${escape(m.message)}</p><button onclick="withdraw(${i})">Withdraw request</button></div>`).join(''))
}
