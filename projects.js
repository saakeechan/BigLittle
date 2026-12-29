function opening(title,experience,capacity=1,filled=0){
 return {title,experience,capacity,filled,applications:[]}
}

function initialProjects(){
 const titles=['Test engineer','Mechanism designer','Thermal analyst','Design reviewer',
   'Drivetrain builder','Fatigue analyst','Gearbox designer','Fixture designer','Mechanical engineer']
 const projects={}
 people.forEach((p,id)=>{
   if(!p.project)return
   projects[id]={id,owner:id,title:p.project,description:p.work,tags:p.tags||[],type:p.type,
     openings:[opening(titles[id],p.task,2)]}
 })
 const bike=projects[8]
 if(bike&&bike.title==='Bike suspension linkage'){
   bike.openings=[
     opening('Mechanical engineer','FEA experience with pivot loads and stress concentrations.',2),
     opening('Makerspace helper','Print linkage prototypes and assemble the test fixture.',4,2),
     opening('Electrical engineer','Embedded systems experience to log wheel travel with a position sensor.',1)
   ]
   bike.openings[1].applications.push({member:4,status:'Pending',
     message:'I can laser-cut the fixture plates and check the mounting holes against your CAD model.'})
 }
 return projects
}

function prepareProjects(){
 state.projects??=initialProjects()
 for(const pitch of Object.values(state.projects)){
   if(!pitch.tags){
     const tag=pitch.type==='VIP project'?'VIP':pitch.type
     pitch.tags=projectTags.includes(tag)?[tag]:[]
   }
   delete pitch.type
 }
 if(state.humanoidPitchId===undefined)addHumanoidPitch()
 if(state.drivingPitchId===undefined){
   const id=nextProjectId()
   state.drivingPitchId=id
   state.projects[id]={
     id,owner:10,title:'Diffusion models for autonomous driving',tags:['Research'],
     description:'Can a diffusion model predict several plausible paths for a car approaching an intersection? We’ll compare its predictions with recorded trajectories and a baseline model in simulation.',
     openings:[opening('Student researcher','Experience training diffusion models in Python or PyTorch. You’ll generate candidate paths and evaluate how well they capture turns and lane changes.')]
   }
 }
}
function addHumanoidPitch(){
 const id=nextProjectId()
 state.humanoidPitchId=id
 state.projects[id]={
   id,owner:9,title:'Humanoid robot hardware testing',tags:['VIP','Research'],
   description:'Help us test knee and ankle actuators on a bench rig. We’ll compare commanded and measured joint angles under different loads to find where the robot loses accuracy.',
   openings:[
     opening('Hardware test assistant','Run repeatable joint cycles with a mentor and record temperature and position. Beginners welcome.',4,2),
     opening('Mechanical engineer','Check fixture stiffness and inspect mounting points for play between runs.',2),
     opening('Embedded systems engineer','Synchronize encoder readings with motor current logs. Experience with microcontrollers preferred.',1)
   ]
 }
}
function nextProjectId(){
 return Math.max(8,...Object.keys(state.projects).map(Number))+1
}

function projectsBy(owner){
 return Object.values(state.projects).filter(pitch=>pitch.owner===owner)
}
function filledCount(role){
 return role.filled+role.applications.filter(a=>a.status==='Accepted').length
}
function openingSummary(role){
 return `<div class="opening"><strong>${escape(role.title)}</strong>
 <span>${filledCount(role)}/${role.capacity} filled</span></div>`
}
function projectBadge(pitch){
 return '<div class="badges">'+pitch.tags.map(tag=>'<span class="badge b2">'+escape(tag)+'</span>').join('')+'</div>'
}
function tagChoices(selected){
 return projectTags.map(tag=>`<label><input type="checkbox" name="tags" value="${tag}" ${selected.includes(tag)?'checked':''}>${tag}</label>`).join('')
}
function projectTagFilters(){
 return `<div class="tag-choices" role="group" aria-label="Project tags">
 <button aria-pressed="${!selectedTags.length}" onclick="filterTag()">All projects</button>
 ${projectTags.map(tag=>`<button aria-pressed="${selectedTags.includes(tag)}" onclick="filterTag('${tag}')">${tag}</button>`).join('')}
 </div>`
}
function filterTag(tag){
 if(!tag)selectedTags=[]
 else if(selectedTags.includes(tag))selectedTags=selectedTags.filter(value=>value!==tag)
 else selectedTags.push(tag)
 render()
}
function projectToolbar(){
 const pending=projectsBy(viewer).flatMap(p=>p.openings)
   .flatMap(o=>o.applications).filter(a=>a.status==='Pending').length
 return `<div class="project-tools">
 <button class="primary" onclick="pitchProject()">+ Pitch project</button>
 <button class="outline" onclick="applications()">Applications${pending?' ('+pending+')':''}</button>
 <button onclick="openItem(viewer)">${avatar(viewer)}${escape(people[viewer].name)||'My profile'} ${icon('down')}</button>
 </div>`
}
function viewProject(id){
 const pitch=state.projects[id]
 const owner=people[pitch.owner]
 const mine=viewer===pitch.owner
 const openings=pitch.openings.map((role,index)=>{
   const application=role.applications.find(a=>a.member===viewer)
   const full=filledCount(role)>=role.capacity
   const pending=role.applications.filter(a=>a.status==='Pending').length
   let action='<strong>Full</strong>'
   if(mine)action=`<button class="outline" onclick="applications(${id})">Review applications (${pending} pending)</button>`
   else if(application)action=`<button class="outline" onclick="applications()">Application · ${application.status}</button>`
   else if(!full)action=`<button class="primary" onclick="applyFor(${id},${index})">Apply for this role</button>`
   return `<section class="opening-detail">${openingSummary(role)}<p>${escape(role.experience)}</p>${action}</section>`
 }).join('')
 show(`${identity(pitch.owner)}${projectBadge(pitch)}
 <h2 class="project">${escape(pitch.title)}</h2><p>${escape(pitch.description)}</p>
 <small>${escape([owner.team,owner.availability].filter(Boolean).join(' · '))}</small>
 <div class="actions"><button class="outline" onclick="openItem(${pitch.owner})">View proposer</button>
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
 show(`<h2>${existing?'Edit pitch':'Pitch a project'}</h2>
 <form><label>Project title<input name="projectTitle" required pattern=".*\\S.*" value="${escape(pitch.title)}"></label>
 <fieldset><legend>Project tags</legend><small>Select all that apply.</small><div class="tag-choices">${tagChoices(pitch.tags)}</div></fieldset>
 <label>Brief description<textarea name="description" required maxlength="600" placeholder="What are you building and why?">${escape(pitch.description)}</textarea></label>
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
     ...group.original,
     title:group.querySelector('[name=title]').value.trim(),
     experience:group.querySelector('[name=experience]').value.trim(),
     capacity:Number(group.querySelector('[name=capacity]').value)
   }))
   const key=id??nextProjectId()
   const tags=new FormData(dialog.querySelector('form')).getAll('tags')
   state.projects[key]={id:key,owner:viewer,title:data.projectTitle.trim(),description,tags,openings}
   if(!people[viewer].roles.includes('Collaborate'))people[viewer].roles.push('Collaborate')
   if(viewer!==8)profiles[viewer]=people[viewer]
   persist()
   go('Projects')
   viewProject(key)
 })
 pitch.openings.forEach(addOpening)
}

function applyFor(id,index){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 if(viewer===pitch.owner||filledCount(role)>=role.capacity||role.applications.some(a=>a.member===viewer))return
 show(`<h2>Apply for ${escape(role.title)}</h2><p>${escape(pitch.title)} · ${escape(role.experience)}</p>
 ${identity(viewer)}<p>The proposer can review your profile and your message.</p>
 <form><label>What would you contribute?<textarea name="message" required></textarea></label>
 <div class="actions"><button class="primary">Submit application</button>
 <button type="button" onclick="viewProject(${id})">Back</button></div></form>`,data=>{
   if(!data.message.trim()){
     const input=dialog.querySelector('[name=message]')
     input.setCustomValidity('Tell the proposer what you can contribute.')
     input.oninput=()=>input.setCustomValidity('')
     input.reportValidity()
     return
   }
   role.applications.push({member:viewer,status:'Pending',message:data.message.trim()})
   persist()
   render()
   applications()
 })
}
function applications(projectId){
 const incoming=[],outgoing=[]
 for(const pitch of Object.values(state.projects)){
   if(projectId!==undefined&&projectId!==pitch.id)continue
   pitch.openings.forEach((role,index)=>{
     for(const app of role.applications){
       const mine=pitch.owner===viewer
       if(!mine&&app.member!==viewer)continue
       const person=mine?app.member:pitch.owner
       const action=mine?`<button class="outline" onclick="openItem(${person},[${pitch.id},${index},${person}])">Review profile</button>`:
         `<button onclick="viewProject(${pitch.id})">View project</button>`
       const item=`<div class="detail">${identity(person)}
       <p><b>${escape(pitch.title)} · ${escape(role.title)}</b>${escape(app.message)}</p>
       <div class="actions">${action}<strong>${app.status}</strong></div></div>`
       if(mine)incoming.push(item)
       else outgoing.push(item)
     }
   })
 }
 show(`<h2>Applications</h2>${memberPicker()}
 <h3>Received</h3>${incoming.join('')||'<p>No applications received yet.</p>'}
 ${projectId===undefined?'<h3>Submitted</h3>'+ (outgoing.join('')||'<p>No applications submitted yet.</p>'):'<button onclick="viewProject('+projectId+')">Back to project</button>'}`)
}
function reviewControls(id,index,member){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 const app=role.applications.find(a=>a.member===member)
 const action=`decide(${id},${index},${member},`
 const accept=filledCount(role)<role.capacity?`<button class="primary" onclick="${action}'Accepted')">Accept</button>`:'<strong>Role full</strong>'
 const controls=app.status==='Pending'?accept+`<button class="outline" onclick="${action}'Declined')">Decline</button>`:'<strong>'+app.status+'</strong>'
 return `<section class="opening-detail"><h3>${escape(pitch.title)}</h3>${openingSummary(role)}
 <p>${escape(app.message)}</p><div class="actions">${controls}
 <button onclick="applications(${id})">Back to applications</button></div></section>`
}
function decide(id,index,member,status){
 const pitch=state.projects[id]
 const role=pitch.openings[index]
 const app=role.applications.find(a=>a.member===member)
 if(pitch.owner!==viewer||app?.status!=='Pending')return
 if(status==='Accepted'&&filledCount(role)>=role.capacity)return
 app.status=status
 persist()
 render()
 applications(id)
}
