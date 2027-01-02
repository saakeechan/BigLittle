function opening(title,experience,capacity=1,filled=0){
 return {title,experience,capacity,filled,waitlist:0,applications:[]}
}

function projectsBy(owner){
 return Object.values(state.projects).filter(pitch=>pitch.owner===owner)
}
function ownerRole(pitch){
 return pitch.ownerRole?.trim()||'Project lead'
}
function profileProjects(member){
 if(people[member]?.showProjects==='false')return []
 const result=[]
 for(const pitch of Object.values(state.projects)){
   const owner=pitch.owner===member
   const titles=owner?[ownerRole(pitch)]:pitch.openings
     .filter(role=>role.applications.some(a=>a.member===member&&a.status==='Accepted'))
     .map(role=>role.title)
   if(titles.length)result.push({pitch,owner,role:[...new Set(titles)].join(', ')})
 }
 return result.sort((a,b)=>Number(b.owner)-Number(a.owner)||b.pitch.id-a.pitch.id)
}
function projectLinks(member){
 return profileProjects(member).map(({pitch,owner,role})=>
   `<button class="posted" onclick="event.stopPropagation();viewProject(${pitch.id})"><span>${escape(pitch.title)}</span><span class="project-role">${escape(role)}${owner?' &middot; Owner':''}</span>${icon('arrow')}</button>`
 ).join('')
}
function myProject(pitch){
 return pitch.owner===viewer||pitch.openings.some(role=>
   role.applications.some(a=>a.member===viewer&&a.status==='Accepted'))
}
function rankedProjects(includeMine=false){
 return Object.values(state.projects||{}).filter(p=>!projectExpired(p)||(includeMine&&myProject(p)))
   .sort((a,b)=>{
     const first=state.projectMatches.get(a.id)
     const second=state.projectMatches.get(b.id)
     return Number(!!second?.recommended)-Number(!!first?.recommended)
       ||(second?.score??-1)-(first?.score??-1)||b.id-a.id
   })
}
function projectFit(pitch){
 const match=state.projectMatches.get(pitch.id)
 if(!match?.recommended)return ''
 return `<div class="project-fit"><span class="compatibility">Recommended · ${Math.round(match.score*100)}% match</span> ${escape(pitch.openings[match.index].title)}</div>`
}
function filledCount(role){
 return role.filled+role.applications.filter(a=>a.status==='Accepted').length
}
function queueFor(role){
 return role.applications.filter(a=>a.status==='Waitlisted').sort((a,b)=>a.waitOrder-b.waitOrder)
}
function admissionFor(role){
 if(filledCount(role)<role.capacity)return 'Accepted'
 if(queueFor(role).length<(role.waitlist||0))return 'Waitlisted'
 return null
}
function applicationStatus(role,app){
 if(app.status==='Waitlisted')return 'Waitlist #'+(queueFor(role).indexOf(app)+1)
 if(app.status==='Pending'&&app.waitlistRequest)return 'Waitlist application pending'
 return app.status
}
function openingSummary(role){
 const queued=queueFor(role).length
 return `<div class="opening"><strong>${escape(role.title)}</strong>
 <div><span>${filledCount(role)+queued}/${role.capacity} filled</span>
 ${role.waitlist?`<small>Waitlist ${queued}/${role.waitlist}</small>`:''}</div></div>`
}
function projectDay(days=0,from=new Date()){
 const date=new Date(from)
 date.setUTCDate(date.getUTCDate()+days)
 return date.toISOString().slice(0,10)
}
function projectExpired(pitch){
 return Boolean(pitch.expiresOn&&pitch.expiresOn<projectDay())
}
function projectBadge(pitch){
 const expiry=pitch.expiresOn?'<small>'+(projectExpired(pitch)?'Expired on ':'Expires on ')+
   escape(new Date(pitch.expiresOn).toLocaleDateString(undefined,{dateStyle:'medium',timeZone:'UTC'}))+' (UTC)</small>':''
 return '<div class="badges">'+pitch.tags.map(tag=>'<span class="badge b2">'+escape(tag)+'</span>').join('')+'</div>'+expiry
}
function tagChoices(selected){
 const choice=tag=>`<label><input type="checkbox" name="tags" value="${tag}" ${selected.includes(tag)?'checked':''}>${tag}</label>`
 return `<div class="tag-choices">${projectTags.map(choice).join('')}</div>
 <small>Research types</small><div class="tag-choices">${researchTypes.map(choice).join('')}</div>`
}
function projectTagFilters(){
 return `<div class="tag-choices" role="group" aria-label="Project tags">
 <button aria-pressed="${!selectedTags.length&&!recommendedOnly}" onclick="filterTag()">All projects</button>
 <button aria-pressed="${recommendedOnly}" onclick="toggleRecommended()">Recommended</button>
 ${projectTags.map(tag=>`<button aria-pressed="${selectedTags.includes(tag)}" onclick="filterTag('${tag}')">${tag}</button>`).join('')}
 </div>`
}
function filterTag(tag){
 if(!tag){
   selectedTags=[]
   recommendedOnly=false
 }
 else if(selectedTags.includes(tag))selectedTags=selectedTags.filter(value=>value!==tag)
 else selectedTags.push(tag)
 render()
}
function toggleRecommended(){
 recommendedOnly=!recommendedOnly
 render()
}
function projectToolbar(){
 const pending=projectsBy(viewer).flatMap(p=>p.openings)
   .flatMap(o=>o.applications).filter(a=>a.status==='Pending').length
 return `<div class="project-tools">
 <button class="primary" onclick="pitchProject()">+ Pitch project</button>
 <button class="outline" onclick="applications()">Applications${pending?' ('+pending+')':''}</button>
 </div>`
}
function viewProject(id){
 const pitch=state.projects[id]
 const owner=people[pitch.owner]
 const mine=viewer===pitch.owner
 const openings=pitch.openings.map((role,index)=>{
   const application=role.applications.find(a=>a.member===viewer)
   const admission=admissionFor(role)
   const pending=role.applications.filter(a=>a.status==='Pending').length
   let action='<strong>Full</strong>'
   if(mine)action=`<button class="outline" onclick="applications(${id},${index})">Manage team (${pending} pending)</button>`
   else if(application?.status==='Accepted')action='<strong>Accepted</strong>'+membershipButton(pitch,index,application)
   else if(application)action=`<button class="outline" onclick="applications()">${applicationStatus(role,application)}</button>`+membershipButton(pitch,index,application)
   else if(projectExpired(pitch))action='<strong>Applications closed</strong>'
   else if(admission)action=`<button class="primary" onclick="applyFor(${id},${index})">${admission==='Waitlisted'?'Apply for waitlist':'Apply for this role'}</button>`
   const team=role.applications.filter(app=>app.status==='Accepted').map(app=>
     `<button onclick="openItem(${app.member})">${escape(people[app.member].name)}</button>`).join('')
   return `<section class="opening-detail">${openingSummary(role)}<p>${escape(role.experience)}</p>${team?'<div class="actions"><strong>Team</strong>'+team+'</div>':''}<div class="actions">${action}</div></section>`
 }).join('')
 show(`${identity(pitch.owner)}<div class="owner-role">${escape(ownerRole(pitch))} &middot; Owner</div>${projectBadge(pitch)}
 <h2 class="project">${escape(pitch.title)}</h2>${projectFit(pitch)}<p>${escape(pitch.description)}</p>
 ${owner.team?'<small>'+escape(owner.team)+'</small>':''}
 <div class="actions"><button class="outline" onclick="openItem(${pitch.owner})">View proposer</button>
 ${myProject(pitch)?`<button class="primary" onclick="dialog.close();go('Messages','p${id}')">Project chat</button>`:''}
 ${mine?'<button onclick="pitchProject('+id+')">Edit pitch</button>':''}</div>
 <h3 class="project">Project roles</h3>${openings}`)
}

function addOpening(role=opening('','')){
 const container=dialog.querySelector('#openings')
 const locked=role.applications.length>0||role.filled>0
 const minimum=Math.max(1,filledCount(role))
 container.insertAdjacentHTML('beforeend',`<fieldset>
 <label>Role title<input name="title" required pattern=".*\\S.*" placeholder="Mechanical engineer" value="${escape(role.title)}"></label>
 <label>Experience or responsibilities<textarea name="experience" placeholder="FEA experience with suspension parts">${escape(role.experience)}</textarea></label>
 <label>Number of spots<input name="capacity" type="number" min="${minimum}" max="999" required value="${role.capacity}"></label>
 <label>Waitlist spots<input name="waitlist" type="number" min="0" max="999" required value="${role.waitlist||0}"></label>
 <small>Set to 0 to disable. When a spot opens, the first person admitted to the waitlist joins automatically.</small>
 ${locked?'<small>Keep this role for existing applications or team members.</small>':'<button type="button" onclick="removeOpening(this)">Remove role</button>'}
 </fieldset>`)
 container.lastElementChild.original=role
 updateRemoveButtons()
}
function updateRemoveButtons(){
 const container=dialog.querySelector('#openings')
 for(const button of container.querySelectorAll('button')){
   button.hidden=container.children.length===1
 }
}
function removeOpening(button){
 const fieldset=button.closest('fieldset')
 if(fieldset.parentElement.children.length===1)return
 fieldset.remove()
 updateRemoveButtons()
}
function pitchProject(id){
 const existing=state.projects[id]
 if(existing&&existing.owner!==viewer)return
 const pitch=existing||{tags:[],openings:[opening('','')]}
 const today=projectDay()
 const latest=projectDay(90,pitch.postedOn||today)
 const expiry=projectExpired(pitch)||latest<today
   ?'<small>Expiry date can no longer be changed.</small>'
   :`<label>Expiry date (optional)<input type="date" name="expiresOn" min="${today}" max="${latest}" value="${escape(pitch.expiresOn)}"></label>
     <small>Applications close at the end of this day (UTC), up to 90 days after posting.</small>`
 show(`<h2>${existing?'Edit pitch':'Pitch a project'}</h2>
 <form><label>Project title<input name="projectTitle" required pattern=".*\\S.*" value="${escape(pitch.title)}"></label>
 <label>Your role on this project<input name="ownerRole" required maxlength="80" pattern=".*\\S.*" placeholder="e.g. Lead designer" value="${escape(existing?ownerRole(pitch):'')}"></label>
 <fieldset><legend>Applications</legend>
 <label><input type="checkbox" name="allowResume" ${pitch.allowResume?'checked':''}> Let applicants attach a résumé or CV (PDF)</label>
 </fieldset>
 <fieldset><legend>Project categories</legend>${tagChoices(pitch.tags)}</fieldset>
 <label>Brief description<textarea name="description" required maxlength="600" placeholder="What are you building and why?">${escape(pitch.description)}</textarea></label>
 ${expiry}
 <h3>Roles you need</h3><div id="openings"></div>
 <button type="button" onclick="addOpening()">+ Add another role</button>
 <div class="actions"><button class="primary">${existing?'Save pitch':'Post project'}</button></div></form>`,data=>{
   const description=data.description.trim()
   if(!description){
     const input=dialog.querySelector('[name=description]')
     input.setCustomValidity('Describe your project briefly.')
     input.oninput=()=>input.setCustomValidity('')
     input.reportValidity()
     return
   }
   const openings=Array.from(dialog.querySelectorAll('#openings fieldset'),group=>({
     original:existing?.openings.includes(group.original)?existing.openings.indexOf(group.original):null,
     title:group.querySelector('[name=title]').value.trim(),
     experience:group.querySelector('[name=experience]').value.trim(),
     capacity:Number(group.querySelector('[name=capacity]').value),
     waitlist:Number(group.querySelector('[name=waitlist]').value)
   }))
   const tags=projectCategories(new FormData(dialog.querySelector('form')).getAll('tags'))
   persist('pitch',{id,version:existing?.version,title:data.projectTitle.trim(),ownerRole:data.ownerRole.trim(),description,tags,openings,allowResume:!!data.allowResume,expiresOn:data.expiresOn??pitch.expiresOn},key=>{
     go('Projects')
     viewProject(key)
   })
 })
 const form=dialog.querySelector('form')
 const research=form.querySelector('[value="Research"]')
 const types=researchTypes.map(type=>form.querySelector('[value="'+type+'"]'))
 for(const type of types)type.onchange=()=>{if(type.checked)research.checked=true}
 research.onchange=()=>{if(!research.checked)for(const type of types)type.checked=false}
 pitch.openings.forEach(addOpening)
}

function applyFor(id,index){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 if(projectExpired(pitch))return viewProject(id)
 const admission=admissionFor(role)
 if(viewer===pitch.owner||!admission||role.applications.some(a=>a.member===viewer))return
 const waitlist=admission==='Waitlisted'
 show(`<h2>Apply for ${escape(role.title)}${waitlist?' waitlist':''}</h2><p>${escape(pitch.title)} · ${escape(role.experience)}</p>
 ${role.waitlist?'<p>If the team is full, the proposer can admit you to the waitlist. You join automatically when your turn comes.</p>':''}
 ${identity(viewer)}<p>The proposer can review your profile and your message.</p>
 <form><label>Why do you want to work on this project?<textarea name="message" required aria-describedby="wordCount"></textarea></label>
 <small id="wordCount">0 / 200 words</small>
 ${pitch.allowResume?'<label>Résumé or CV (optional PDF, up to 5 MB)<input type="file" name="resume" accept="application/pdf,.pdf"></label>':''}
 <div class="actions"><button class="primary">Submit application</button>
 <button type="button" onclick="viewProject(${id})">Back</button></div></form>`,async data=>{
   if(!countWords())return input.reportValidity()
   let resume
   const file=dialog.querySelector('[name=resume]')?.files[0]
   if(file){
     try{
       if(file.size>5242880||await file.slice(0,5).text()!=='%PDF-')throw Error('Choose a PDF up to 5 MB.')
       resume=await new Promise((resolve,reject)=>{
         const reader=new FileReader()
         reader.onload=()=>resolve(reader.result.split(',')[1])
         reader.onerror=()=>reject(Error('Could not read the PDF.'))
         reader.readAsDataURL(file)
       })
     }catch(error){alert(error.message);return}
   }
   persist('apply',{id,index,version:pitch.version,message:data.message.trim(),resume,waitlist},()=>{
     render()
     applications()
   })
 })
 const input=dialog.querySelector('[name=message]')
 function countWords(){
   const count=input.value.trim().split(/\s+/).filter(Boolean).length
   dialog.querySelector('#wordCount').textContent=count+' / 200 words'
   input.setCustomValidity(count>0&&count<=200?'':'Write between 1 and 200 words.')
   return input.validity.valid
 }
 input.oninput=countWords
}
function membershipButton(pitch,index,app){
 if(!['Accepted','Waitlisted'].includes(app.status))return ''
 const mine=pitch.owner===viewer
 const otherRole=pitch.openings.some((role,i)=>i!==index&&role.applications.some(a=>a.member===app.member&&a.status==='Accepted'))
 let label=mine?'Remove from team':otherRole?'Leave role':'Leave project'
 if(app.status==='Waitlisted')label=mine?'Remove from waitlist':'Leave waitlist'
 return `<button class="membership-exit" onclick="endMembership(${pitch.id},${index},${app.member})">${label}</button>`
}
function endMembership(id,index,member){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 const app=role.applications.find(a=>a.member===member)
 const mine=pitch.owner===viewer
 const question=mine?'Remove '+people[member].name+' from '+role.title+'?':'Leave '+role.title+' on '+pitch.title+'?'
 const promotion=app.status==='Accepted'&&queueFor(role).length?' The next waitlisted applicant will join automatically.':''
 if(!confirm(question+promotion))return
 persist(mine?'removeMember':'leaveRole',{id,index,member,version:pitch.version},()=>{
   render()
   if(mine)applications(id,index)
   else viewProject(id)
 })
}
function admitButton(pitch,index,member){
 const admission=admissionFor(pitch.openings[index])
 if(!admission)return '<strong>Role full</strong>'
 const label=admission==='Accepted'?'Admit to team':'Admit to waitlist'
 return `<button class="primary" onclick="decide(${pitch.id},${index},${member},'${admission}')">${label}</button>`
}
function applications(projectId,roleIndex){
 const incoming=[],outgoing=[]
 for(const pitch of Object.values(state.projects)){
   if(projectId!==undefined&&projectId!==pitch.id)continue
   pitch.openings.forEach((role,index)=>{
     if(roleIndex!==undefined&&roleIndex!==index)return
     const roster=roleIndex===undefined?role.applications:[
       ...role.applications.filter(a=>a.status==='Accepted'),...queueFor(role),
       ...role.applications.filter(a=>!['Accepted','Waitlisted'].includes(a.status))
     ]
     for(const app of roster){
       if(roleIndex===undefined&&app.status==='Accepted')continue
       const mine=pitch.owner===viewer
       if(!mine&&app.member!==viewer)continue
       const person=mine?app.member:pitch.owner
       const action=mine?`<button class="outline" onclick="openItem(${person},[${pitch.id},${index},${person}])">Review profile</button>`:
         `<button onclick="viewProject(${pitch.id})">View project</button>`
       const item=`<div class="detail">${identity(person)}
       <p><b>${escape(pitch.title)} · ${escape(role.title)}</b>${escape(app.message)}</p>
       ${interviewSummary(app,pitch,role)}
       ${mine&&roleIndex!==undefined&&app.status==='Pending'?admitButton(pitch,index,app.member):membershipButton(pitch,index,app)}
       <div class="actions">${action}${!mine&&app.interview&&!app.interview.chosen&&app.status==='Pending'?`<button class="primary" onclick="chooseInterview(${pitch.id},${index})">Choose interview time</button>`:''}<strong>${applicationStatus(role,app)}</strong></div></div>`
       if(mine)incoming.push(item)
       else outgoing.push(item)
     }
   })
 }
 const managed=state.projects[projectId]?.openings[roleIndex]
 show(`<h2>${managed?'Manage team':'Applications'}</h2>
 ${managed?openingSummary(managed):'<h3>Received</h3>'}${incoming.join('')||'<p>No applications to display.</p>'}
 ${projectId===undefined?'<h3>Submitted</h3>'+ (outgoing.join('')||'<p>No applications to display.</p>'):'<button onclick="viewProject('+projectId+')">Back to project</button>'}`)
}
function reviewControls(id,index,member){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 const app=role.applications.find(a=>a.member===member)
 const action=`decide(${id},${index},${member},`
 const controls=app.status==='Pending'?admitButton(pitch,index,member)+`<button class="outline" onclick="${action}'Declined')">Decline</button>`:'<strong>'+applicationStatus(role,app)+'</strong>'+membershipButton(pitch,index,app)
 return `<section class="opening-detail"><h3>${escape(pitch.title)}</h3>${openingSummary(role)}
 <p>${escape(app.message)}</p>${interviewSummary(app,pitch,role)}<div class="actions">${controls}
 ${app.resume?`<button onclick="viewResume('${app.resume}',${id},${index},${member})">View résumé</button>`:''}
 ${app.status==='Pending'&&!app.interview?.chosen?`<button onclick="scheduleInterview(${id},${index},${member})">${app.interview?'Update availability':'Invite to interview'}</button>`:''}
 <button onclick="applications(${id})">Back to applications</button></div></section>`
}
function decide(id,index,member,status){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 const app=role.applications.find(a=>a.member===member)
 if(pitch.owner!==viewer||app?.status!=='Pending')return
 if(status!=='Declined'&&status!==admissionFor(role))return
 persist('decide',{id,index,member,status,version:pitch.version},()=>{
   render()
   applications(id,index)
 })
}
