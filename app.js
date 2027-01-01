const $=selector=>document.querySelector(selector)
const icons={
 Connections:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M7 9h10 M7 13h6',
 pin:'M8 3h8l-1 8 4 4H5l4-4z M12 15v7',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
 People:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 14q5 1 4 7',
 Projects:'M3 6q0-2 2-2h5l3 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z M3 10h19',
 Saved:'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
 mail:'M2 5h20v14H2z M2 6l10 7L22 6',down:'M6 9l6 6 6-6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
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
 const person=people[i]
 if(person.photo)return '<img alt="" src="data:image/jpeg;base64,'+person.photo.replace(/\s/g,'')+'">'
 const letters=person.initials||person.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('')
 return '<span class="initials" aria-hidden="true">'+escape(letters.toUpperCase()||'•')+'</span>'
}
const dialog=$('dialog')
const query=$('#query')
const pickers=[$('#major'),$('#stage'),$('#role')]
$('#department').innerHTML=icon('gear')+'Campus community'
$('#inbox').innerHTML=icon('mail')
$('.search').insertAdjacentHTML('afterbegin',icon('search'))
const options=(list,all,value)=>'<option value="">'+all+'</option>'+list.map(x=>'<option '+(value===x?'selected':'')+'>'+x+'</option>').join('')
let page,selectedTags=[],recommendedOnly=false
function picker(panel,label,choices){
 const options=choices.map(value=>`<label><input type="checkbox" value="${escape(value)}">${escape(value)}</label>`).join('')
 panel.innerHTML=`<summary class="outline">${label}</summary><fieldset aria-label="${label}">${options}<button type="button">Clear selections</button></fieldset>`
 panel.open=false
 panel.classList.remove('active')
 panel.onchange=()=>{
   const count=panel.querySelectorAll('input:checked').length
   panel.querySelector('summary').textContent=count?label+' ('+count+')':label
   panel.classList.toggle('active',count>0)
   render()
 }
 panel.querySelector('button').onclick=()=>{
   for(const box of panel.querySelectorAll('input'))box.checked=false
   panel.onchange()
 }
 panel.onkeydown=event=>{
   if(event.key==='Escape'){
     panel.open=false
     panel.querySelector('summary').focus()
   }
 }
}
document.addEventListener('click',event=>{
 for(const panel of pickers)if(!panel.contains(event.target))panel.open=false
})
function selectedValues(panel){
 return Array.from(panel.querySelectorAll('input:checked'),box=>box.value)
}
function go(next,peer=null){
 chat.close()
 directory=null
 window.scrollTo(0,0)
 document.body.classList.toggle('connections',next==='Connections')
 $('#me').innerHTML=avatar(viewer)+icon('down')
 page=next
 selectedTags=[]
 recommendedOnly=false
 query.value=''
 query.placeholder=page==='Projects'?'Search projects, roles, or skills':'Search names, interests, skills, or courses'
 const choices=new Map(majors.map(name=>[matchmaking.major(name),name]))
 for(const p of state.people){
   if(p.major?.trim()&&!choices.has(matchmaking.major(p.major)))choices.set(matchmaking.major(p.major),p.major.trim())
 }
 picker(pickers[0],'Major',[...choices.values()].sort())
 picker(pickers[1],'Academic level',stages)
 picker(pickers[2],'Community activity',roles)
 setupCourseFilters()
 $('nav').innerHTML=['People','Projects','Connections','Saved'].map(x=>`<button class="${page===x?'active':''}" onclick="go('${x}')">${icon(x)}${x}</button>`).join('')
 if(page==='Connections')chat.open(peer)
 else render()
}
function rankedPeople(){
 return state.people.filter(p=>p.id!==viewer).sort((a,b)=>
   (state.matches.get(b.id)?.score??-1)-(state.matches.get(a.id)?.score??-1)||a.id-b.id)
}
function matchPrompt(){
 if(state.matches.size)return ''
 return '<div class="match-prompt">Add your major and interests to see compatibility scores. <button onclick="edit()">Edit profile</button></div>'
}
function identity(i,button='',showMatch=false){
 const p=people[i]
 const match=showMatch&&state.matches.get(i)
 const score=match?`<span class="compatibility">${match.score}% match</span>`:''
 return `<div class="identity">${avatar(i)}<div><h3>${escape(p.name)||'Member'}${i===viewer?' · You':''}${score}</h3><small>${escape([p.stage,p.major].filter(Boolean).join(' · '))}</small></div>${button}</div>`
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
 const saved=state.saved.includes(key)
 const button=`<button class="mark ${saved?'on':''}" aria-label="${saved?'Unsave':'Save'} ${escape(project?pitch.title:p.name)}" aria-pressed="${saved}" onclick="event.stopPropagation();save('${key}')">${icon('Saved')}</button>`

 return `<article onclick="${project?'viewProject':'openItem'}(${id})">
 ${identity(i,button,!project)}${project?projectBadge(pitch):badge(p)}
 ${project?'<h3 class="project">'+escape(pitch.title)+'</h3><div class="owner-role">'+escape(ownerRole(pitch))+' &middot; Owner</div>'+projectFit(pitch):''}
 <p>${escape(project?pitch.description:p.bio)}</p>
 ${project?pitch.openings.map(openingSummary).join(''):personSummary(p)}
 <button class="view">View ${project?'project':'profile'} ${icon('arrow')}</button></article>`
}
function save(key){
 persist('save',{key,saved:!state.saved.includes(key)},render)
}
function searchWords(text){
 return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').match(/[\p{L}\d]+(?:\+\+|#)?/gu)||[]
}

function searchScore(words,person,pitches,project){
 if(!words.length)return 0
 const fields=[
   [5,person.name],
   [4,person.skills,person.interests,person.major,matchmaking.major(person.major)],
   [3,person.bio,person.need,person.team,person.current,semesterCourses(person.current).map(c=>c.code.replace(' ',''))],
   [2,person.stage,person.roles,person.goal,person.hobbies,person.goals]
 ]
 for(const pitch of pitches){
   fields.push([project?5:3,pitch.title,ownerRole(pitch),pitch.tags,pitch.openings.map(o=>o.title)],
     [2,pitch.description,pitch.openings.map(o=>o.experience)])
 }
 const index=fields.map(([weight,...values])=>[weight,searchWords(values.join(' '))])
 let score=0
 for(const word of words){
   let best=0
   for(const [weight,tokens] of index){
     if(tokens.includes(word))best=Math.max(best,weight*2)
     else if(tokens.some(token=>token.startsWith(word)))best=Math.max(best,weight)
   }
   if(!best)return -1
   score+=best
 }
 return score
}

const batchSize=9
let directory

function appendCards(){
 if(!directory||viewer==null)return
 const {grid,results,project,more}=directory
 if(!grid.isConnected||!more.isConnected)return
 const batch=results.slice(directory.limit,directory.limit+batchSize)
 grid.insertAdjacentHTML('beforeend',batch.map(({id})=>card(id,project)).join(''))
 directory.limit+=batchSize
 if(directory.limit>=results.length)more.remove()
}

window.addEventListener('scroll',()=>{
 if(!directory?.more.isConnected||dialog.open)return
 if(directory.grid.getBoundingClientRect().bottom<=window.innerHeight+240)appendCards()
},{passive:true})

function render(){
 if(page==='Connections')return
 const [major,levels,activities]=pickers.map(selectedValues)
 const selectedMajors=major.map(matchmaking.major)
 const words=searchWords(query.value)
 const filters=JSON.stringify([page,major,levels,activities,words,selectedCourse,sectionFilter.value,selectedTags,recommendedOnly])
 // Keep the visible batch after a bookmark or a background ranking refresh.
 const limit=directory?.filters===filters?directory.limit:batchSize
 directory=null
 const groups=page==='Saved'?[false,true]:[page==='Projects']
 let html=page==='Projects'?projectToolbar()+projectTagFilters():matchPrompt()
 let total=0
 for(const project of groups){
   const results=[]
   const entries=project?rankedProjects():rankedPeople()
   for(const item of entries){
     const p=project?people[item.owner]:item
     if(page==='Saved'&&!state.saved.includes((project?'p':'m')+item.id))continue
     if(selectedMajors.length&&!selectedMajors.includes(matchmaking.major(p.major)))continue
     if(levels.length&&!levels.includes(p.stage))continue
     if(activities.length&&!activities.some(activity=>p.roles.includes(activity)))continue
     if(page!=='Projects'&&selectedCourse&&!semesterCourses(p.current).some(c=>
       c.code===selectedCourse&&(!sectionFilter.value||c.section===sectionFilter.value)))continue
     if(project&&recommendedOnly&&!state.projectMatches.get(item.id)?.recommended)continue
     if(project&&selectedTags.length&&!selectedTags.some(tag=>item.tags.includes(tag)))continue
     const score=words.length?searchScore(words,p,project?[item]:profileProjects(p.id).map(entry=>entry.pitch),project):0
     if(score>=0)results.push({id:item.id,score})
   }
   results.sort((a,b)=>b.score-a.score)
   const visible=page==='Saved'?results:results.slice(0,limit)
   total+=results.length
   if(results.length)html+=`<h2>${page==='Saved'?'Saved ':''}${project?'Projects':'People'} <span class="count">${results.length}</span></h2><div class="grid ${project?'':'people-grid'}">${visible.map(({id})=>card(id,project)).join('')}</div>`
   if(page!=='Saved'&&results.length>batchSize){
     directory={filters,results,project,limit}
     html+='<button class="outline more-results" onclick="appendCards()">Load more '+(project?'projects':'people')+'</button>'
   }
 }
 if(!total&&recommendedOnly)html+='<h2>No recommendations found</h2><p><button onclick="go(page)">Show all projects</button></p>'
 else if(!total)html+=page==='Saved'&&!state.saved.length?'<h2>No bookmarks yet</h2><p>Use the bookmark on a person or project to save it here.</p>':'<h2>No matches</h2><p><button onclick="go(page)">Clear search and selections</button></p>'
 $('#results').innerHTML=html
 if(directory){
   directory.grid=$('#results .grid')
   directory.more=$('.more-results')
   if(limit>=directory.results.length)directory.more.remove()
 }
}
query.oninput=render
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
function profileUrl(value){
 const address=value.trim()
 if(!address)return ''
 try{
   const url=new URL(/^[a-z][a-z\d+.-]*:/i.test(address)?address:'https://'+address)
   if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href
 }catch{}
 return ''
}
function profileHeader(i){
 const match=state.matches.get(i)
 const explanation=match?.reasons.length?`<div class="match-info"><strong>Why you match</strong>${match.reasons.map(escape).join(' · ')}</div>`:''
 return identity(i,'',true)+badge(people[i])+explanation
}
function openItem(i,review=null){
 const p=people[i]
 const links=Object.entries(profileLinks).map(([key,label])=>{
   const url=profileUrl(p[key]||'')
   return url?`<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`:''
 }).join('')
 const keys=['need','interests','skills','team','hobbies','goals']
 const details=keys.filter(k=>p[k]).map(k=>{
   const value=['skills','interests'].includes(k)?'<div class="tags">'+profileTags(p[k]).map(tag=>'<span>'+escape(tag)+'</span>').join('')+'</div>':escape(p[k])
   return '<div class="detail"><b>'+fields[k]+'</b>'+value+'</div>'
 }).join('')
 const connection=state.messages[i]||state.incoming[i]
 const connected=connection?.status==='Accepted'
 const action=i===viewer?'edit()':connected?"dialog.close();go('Connections',"+Number(i)+")":connection?'syncDirectory()':'compose('+i+')'
 const text=i===viewer?'Edit profile':connected?'Chat':connection?'View request':'Connect'
 const projects=projectLinks(i)
 const controls=review?reviewControls(...review):`<div class="actions"><button class="primary" onclick="${action}">${text}</button>
 ${i===viewer?'<button class="outline" onclick="applications()">Applications</button><button onclick="signOut()">Log out</button>':''}</div>`
 show(`<div data-match-profile="${i}">${profileHeader(i)}</div><p>${escape(p.bio)}</p>${links?'<div class="links">'+links+'</div>':''}
 ${controls}${courseDetails(p)}${projects?'<div class="detail"><b>Projects</b>'+projects+'</div>':''}${details}`)
}
function linkedInStatus(button,connected,message=''){
 button.disabled=connected
 button.lastElementChild.textContent=connected?'LinkedIn connected':'Connect LinkedIn'
 button.parentElement.querySelector('[role=status]').textContent=message
}
function linkedInProfileUrl(identity){
 const data=identity.identity_data||{}
 // Only use a public profile URL or vanity name supplied by LinkedIn.
 for(const link of [data.profile,data.publicProfileUrl,data.public_profile_url]){
   if(typeof link!=='string')continue
   const match=link.trim().match(/^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([\p{L}\p{N}_-]+)\/?(?:[?#].*)?$/iu)
   if(match)return 'https://www.linkedin.com/in/'+match[1]+'/'
 }
 const handle=data.vanityName||data.vanity_name
 if(typeof handle==='string'&&/^[\p{L}\p{N}_-]+$/u.test(handle)){
   return 'https://www.linkedin.com/in/'+handle+'/'
 }
 return ''
}
function showLinkedInIdentity(button,identity,newConnection=false){
 if(!identity)return linkedInStatus(button,false)
 const field=button.parentElement.querySelector('input[name="linkedin"]')
 const url=linkedInProfileUrl(identity)
 if(url&&(newConnection||!field.value.trim())){
   field.value=url
   field.setCustomValidity('')
   field.dispatchEvent(new Event('input',{bubbles:true}))
 }
 linkedInStatus(button,true,field.value.trim()?'':'LinkedIn didn’t share your public URL. Paste it below to share your profile.')
 button.parentElement.querySelector('.find-linkedin').hidden=Boolean(url)
}
async function checkLinkedIn(container){
 const button=container.querySelector('.linkedin-control button')
 button.disabled=true
 try{
   showLinkedInIdentity(button,await supabase.linkedInIdentity())
 }catch{
   linkedInStatus(button,false,'Couldn’t check your connection. Try again.')
 }
}
function waitForLinkedIn(popup){
 return new Promise(resolve=>{
   function finish(result){
     clearInterval(timer)
     window.removeEventListener('message',receive)
     resolve(result)
   }
   function receive(event){
     if(event.origin===location.origin&&event.source===popup&&event.data?.type==='linkedin-return'){
       finish(event.data.failed?'failed':'returned')
     }
   }
   window.addEventListener('message',receive)
   const timer=setInterval(()=>{if(popup.closed)finish('closed')},500)
 })
}
async function connectLinkedIn(button){
 if(!['https:','http:'].includes(location.protocol)){
   return linkedInStatus(button,false,'Open BigLittle through its web address to connect LinkedIn.')
 }
 const popup=window.open('about:blank','_blank','popup,width=520,height=720')
 if(!popup)return linkedInStatus(button,false,'Allow popups for BigLittle and try again.')
 button.disabled=true
 button.parentElement.querySelector('[role=status]').textContent='Complete authorization in the LinkedIn window.'
 try{
   const redirect=new URL(location.pathname,location.origin)
   redirect.searchParams.set('linkedin','return')
   const address=await supabase.linkedInAuthorization(redirect.href)
   if(popup.closed)return linkedInStatus(button,false,'Connection canceled.')
   popup.location.replace(address)
   const result=await waitForLinkedIn(popup)
   const identity=await supabase.linkedInIdentity()
   if(identity)showLinkedInIdentity(button,identity,true)
   else linkedInStatus(button,false,result==='closed'?'Connection canceled.':'LinkedIn was not connected. Try again.')
 }catch(error){
   const message=/provider|manual linking|identity linking/i.test(error.message)
     ?'LinkedIn connection is unavailable. Enable LinkedIn (OIDC) and manual linking in Supabase.'
     :error.message
   linkedInStatus(button,false,message)
 }finally{
   popup.close()
 }
}
function profileTags(value){
 return (value||'').split(',').map(tag=>tag.trim().replace(/\s+/g,' ')).filter(Boolean)
}
function setupProfileTags(root){
 const catalog=new Map()
 for(const person of state.people||[]){
   for(const tag of [...profileTags(person.skills),...profileTags(person.interests)]){
     const key=tag.toLowerCase()
     if(!catalog.has(key))catalog.set(key,tag)
   }
 }
 for(const box of root.querySelectorAll('[data-profile-tags]')){
   const input=box.querySelector('input')
   const selected=new Map()
   const list=box.querySelector('.tags')
   const suggestions=box.querySelector('.suggestions')
   function draw(){
     list.replaceChildren()
     for(const [key,tag] of selected){
       const remove=document.createElement('button')
       remove.type='button'
       remove.textContent=tag+' ×'
       remove.setAttribute('aria-label','Remove '+tag)
       remove.onclick=()=>{selected.delete(key);draw();input.focus()}
       list.append(remove)
     }
     suggest()
   }
   function add(value){
     for(const tag of profileTags(value)){
       const key=tag.toLowerCase()
       selected.set(key,catalog.get(key)||tag)
     }
     input.value=''
     draw()
   }
   function suggest(){
     suggestions.replaceChildren()
     input.setCustomValidity('')
     const term=profileTags(input.value).join(', ')
     if(!term)return
     const query=term.toLowerCase()
     const matches=[...catalog.keys()].filter(k=>!selected.has(k)&&k.includes(query))
       .sort((a,b)=>a.length-b.length).slice(0,5)
     function choice(label,value){
       const button=document.createElement('button')
       button.type='button'
       button.textContent=label
       button.onclick=()=>{add(value);input.focus()}
       suggestions.append(button)
     }
     for(const key of matches)choice(catalog.get(key),catalog.get(key))
     if(!catalog.has(query)&&!selected.has(query))choice('Create “'+term+'”',term)
   }
   input.addEventListener('input',suggest)
   input.onkeydown=event=>{
     if(!event.isComposing&&['Enter',','].includes(event.key)){
       event.preventDefault()
       add(input.value)
     }
   }
   input.readTags=()=>{
     add(input.value)
     return [...selected.values()].join(', ')
   }
   add(input.value)
 }
}
const bioWordLimit=100
function updateBioCount(input){
 const words=input.value.match(/\S+/g)?.length||0
 const over=words-bioWordLimit
 const error=over>0?`Remove ${over} word${over===1?'':'s'} to fit the limit.`:''
 input.nextElementSibling.textContent=`${words} / ${bioWordLimit} words`+(error?' · '+error:'')
 input.setCustomValidity(error)
 return !error
}
function setupBio(form){
 const input=form.elements.bio
 if(!input)return
 input.oninput=()=>updateBioCount(input)
 updateBioCount(input)
}
function profileControl(key,profile){
   const label=fields[key]
   const value=profile[key]
   if(key==='current')return '<section class="coursework"></section>'
   if(key==='goal')return goalControl(profile)
   if(key==='linkedin')return `<div class="linkedin-control">
     <button type="button" class="outline" onclick="connectLinkedIn(this)"><span class="linkedin-mark" aria-hidden="true">in</span><span>Connect LinkedIn</span></button>
     <small role="status"></small>
     <label>LinkedIn profile URL (optional)<input name="linkedin" inputmode="url" placeholder="https://www.linkedin.com/in/…" value="${escape(value)}"></label>
     <a class="find-linkedin" href="https://www.linkedin.com/public-profile/settings/" target="_blank" rel="noopener noreferrer" hidden>Find my public profile URL ↗</a>
   </div>`
   let control='<input name="'+key+'" value="'+escape(value)+'">'
   if(key==='major')control=`<input name="major" list="major-options" placeholder="Select or enter your major" value="${escape(value)}"><datalist id="major-options">${majors.map(name=>'<option value="'+escape(name)+'"></option>').join('')}</datalist>`
   if(key==='interests'||key==='skills')return `<div data-profile-tags>
     <label for="tags-${key}">${label}${key==='skills'?' (up to five)':''}</label>
     <div class="tags"></div><input id="tags-${key}" name="${key}" value="${escape(value)}" placeholder="Type a tag and press Enter">
     <div class="suggestions"></div></div>`
   if(key in profileLinks)control=`<input name="${key}" inputmode="url" placeholder="https://" value="${escape(value)}">`
   if(key==='stage')control='<select name="stage">'+options(stages,'Unspecified',value)+'</select>'
   else if(key==='bio')control=`<textarea name="bio" aria-describedby="bio-count">${escape(value)}</textarea><small id="bio-count" aria-live="polite"></small>`
   else if(['goals','need'].includes(key))control='<textarea name="'+key+'">'+escape(value)+'</textarea>'
   return '<label>'+label+control+'</label>'
}
function readProfile(form,keys){
 if(keys.includes('bio')&&!updateBioCount(form.elements.bio)){
   form.elements.bio.reportValidity()
   return
 }
 const values=new FormData(form)
 const data={}
 for(const key of keys){
   if(key==='goal'){
     const selected=values.getAll('goal')
     data.goal=selected.join('|')
     data.roles=[...new Set(goals.filter(g=>selected.includes(g.name)).map(g=>g.role))]
     continue
   }
   if(key==='current'){
     data.current=form.querySelector('.coursework').readCourses()
     if(data.current==null)return
     continue
   }
   data[key]=form.elements[key]?.readTags?.()??values.get(key).trim()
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
 const keys=Object.keys(fields)
 const controls=keys.map(key=>profileControl(key,people[viewer]))
 show('<h2>Edit profile</h2><p>All fields are optional.</p><form>'+controls.join('')+'<div class="actions"><button class="primary">Save changes</button><button type="button" onclick="openItem(viewer)">Cancel</button></div></form>',()=>{
   const data=readProfile(dialog.querySelector('form'),keys)
   if(!data)return
   // Preserve hidden history when replacing the profile.
   if(people[viewer].completed)data.completed=people[viewer].completed
   persist('profile',data,()=>{
     $('#me').innerHTML=avatar(viewer)+icon('down')
     render()
     openItem(viewer)
   })
 })
 const form=dialog.querySelector('form')
 setupBio(form)
 setupProfileTags(dialog)
 setupCoursework(form,people[viewer])
 checkLinkedIn(dialog)
}
function compose(i){
 const topic='Mentorship or collaboration'
 show(identity(i)+'<h3 class="project">'+escape(topic)+'</h3><p>You can review requests in the envelope menu.</p><form><label>Your message<textarea required name="message" placeholder="Introduce yourself and describe what you’d like to work on."></textarea></label><button class="primary">Send request</button></form>',data=>{
   if(!data.message.trim())return
   persist('send',{member:i,message:data.message.trim()},requests)
 })
}
function withdraw(i){
 persist('withdraw',{member:i},requests)
}
function requests(){
 function list(messages,outgoing){
   return Object.entries(messages).map(([i,m])=>`<div class="detail">${identity(i)}
   <p><b>${escape(m.topic)}</b>${escape(m.message)}</p>
   ${m.status?'<strong>'+escape(m.status)+'</strong>':outgoing?'<button onclick="withdraw('+i+')">Withdraw request</button>':`<button class="primary" onclick="respondConnection(${i},'Accepted')">Accept</button> <button onclick="respondConnection(${i},'Declined')">Decline</button>`}</div>`).join('')||'<p>No requests</p>'
 }
 show(`<h2>Inbox</h2><button onclick="applications()">Project applications and interviews (${applicationAlerts()})</button><h3>Received connections</h3>${list(state.incoming,false)}
 <h3>Sent</h3>${list(state.messages,true)}`)
}
function respondConnection(member,status){
 persist('connection',{member,status},()=>{
   if(status==='Accepted'){
     dialog.close()
     go('Connections',Number(member))
   }else requests()
 })
}

function personSummary(person){
 const interests=profileTags(person.interests)
 const courses=semesterCourses(person.current).map(c=>c.code).filter(Boolean)
 function group(label,content){
   return content?'<div class="summary-group"><b>'+label+'</b>'+content+'</div>':''
 }
 function tags(values){
   return values.length?'<div class="tags">'+values.map(value=>'<span>'+escape(value)+'</span>').join('')+'</div>':''
 }
 return group('I’m looking for',person.need?'<p>'+escape(person.need)+'</p>':'')+
   group('Fields of interest',tags(interests))+
   group('Courses for Spring 2027',tags([...new Set(courses)].slice(0,5))||'<small>No courses listed</small>')+
   group('Projects',projectLinks(person.id))
}
