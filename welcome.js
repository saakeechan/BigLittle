const entry=$('#entry')
const knownEmail='saaketh@gatech.edu'
const logins=state.logins??={[knownEmail]:8}
const goals=[
 {name:'Be a mentor',role:'Offering mentorship',hint:'Guide someone through a course or a technical challenge.'},
 {name:'Find a mentor',role:'Seeking mentorship',hint:'Get advice on your next step or a design review.'},
 {name:'Collaborate on research',role:'Collaborate',hint:'Join a research team or contribute to a thesis.'},
 {name:'Join or start a project',role:'Collaborate',hint:'Find a team or recruit people for your own build.'}
]
const steps=[
 ['What brings you here?',['goal']],
 ['Introduce yourself',['name','stage','bio','roles']],
 ['Your engineering background',['skills','interests','completed','current','team']],
 ['How would you like to connect?',['offer','need','availability']],
 ['Beyond the classroom',['hobbies','goals']],
 ['Share your links',Object.keys(profileLinks)]
]
const sessionKey='biglittle.session'
let signupEmail=''
let draft

function startSession(id){
 viewer=id
 try{sessionStorage.setItem(sessionKey,String(id))}catch{}
 document.body.classList.remove('welcome','setup')
 entry.replaceChildren()
 signupEmail=''
 draft=null
}
function signOut(){
 dialog.close()
 try{sessionStorage.removeItem(sessionKey)}catch{}
 viewer=null
 draft=null
 $('#results').replaceChildren()
 login()
}
$('.logo').onclick=()=>document.body.classList.contains('welcome')?login():go('Home')

function login(register=false,email=''){
 document.body.className='welcome'
 entry.innerHTML=`<form class="access">
 <div class="eyebrow">BigLittle · Local demo</div>
 <h2>${register?'Create your account':'Log in to BigLittle'}</h2>
 <p>${register?'New here? Confirm your email to start your profile.':'Use your university email to continue. New members can sign up here too.'}</p>
 <label>University email<input name="email" type="email" autocomplete="email" placeholder="you@gatech.edu" required value="${escape(email)}"></label>
 <button class="primary">${register?'Create profile':'Continue'} ${icon('arrow')}</button>
 <small>Let’s pretend your email is verified. Campus SSO is running late to class. No password needed.</small>
 <button type="button" class="alternate" id="alternate">${register?'Back to login':'Create a new account'}</button>
 ${register?'':'<button type="button" class="outline" id="demo">Try '+knownEmail+'</button>'}
 <small>Profiles and activity are saved in this browser. Anyone using this demo can switch profiles.</small></form>`
 const form=entry.querySelector('form')
 $('#alternate').onclick=()=>login(!register,form.elements.email.value)
 if(!register)$('#demo').onclick=()=>{
   form.elements.email.value=knownEmail
   form.requestSubmit()
 }
 form.onsubmit=event=>{
   event.preventDefault()
   const address=form.elements.email.value.trim().toLowerCase()
   if(Object.hasOwn(logins,address)){
     startSession(logins[address])
     go('Home')
   }else if(register){
     signupEmail=address
     draft=Object.fromEntries(Object.keys(fields).map(key=>[key,'']))
     draft.roles=[]
     draft.goal=''
     setupStep(0)
   }else login(true,address)
 }
}

function goalControl(value){
 return '<label>Primary goal<select name="goal">'+options(goals.map(g=>g.name),'Undecided',value)+'</select></label>'
}
function setupStep(index){
 document.body.classList.add('setup')
 const [heading,keys]=steps[index]
 const choices=goals.map(goal=>`<label><input type="radio" name="goal" value="${goal.name}" ${draft.goal===goal.name?'checked':''}>
 <span>${goal.name}<small>${goal.hint}</small></span></label>`).join('')
 const controls=index===0?`<fieldset class="goal-list" aria-label="Primary goal">${choices}</fieldset>`:
   keys.map(key=>profileControl(key,draft)).join('')
 const last=index===steps.length-1
 entry.innerHTML=`<div class="progress">Step ${index+1} of ${steps.length}
 <button id="finish">Skip to feed ${icon('arrow')}</button></div>
 <div class="steps">${steps.map((_,i)=>`<span class="${i<=index?'done':''}"></span>`).join('')}</div>
 <form><h2>${heading}</h2><p>${index===0?'Choose one primary goal. You can add other interests next.':'Everything here is optional. You can update it later in Edit profile.'}</p>
 ${controls}<div class="actions">
 <button type="button" id="back">Back</button>
 ${last?'':'<button type="button" id="skip">Skip for now</button>'}
 <button class="primary">${last?'Go to feed':'Continue'} ${icon('arrow')}</button></div></form>`
 const form=entry.querySelector('form')
 function saveStep(){
   if(index===0){
     const goal=goals.find(g=>g.name===new FormData(form).get('goal'))
     if(goal&&goal.name!==draft.goal){
       draft.goal=goal.name
       if(!draft.roles.includes(goal.role))draft.roles.push(goal.role)
     }
     return true
   }
   const values=readProfile(form,keys)
   if(!values)return false
   Object.assign(draft,values)
   return true
 }
 $('#back').onclick=()=>{
   if(index===0)return login(true,signupEmail)
   if(saveStep())setupStep(index-1)
 }
 if(!last)$('#skip').onclick=()=>setupStep(index+1)
 $('#finish').onclick=()=>{
   if(saveStep())finishSignup()
 }
 form.onsubmit=event=>{
   event.preventDefault()
   if(!saveStep())return
   if(last)finishSignup()
   else setupStep(index+1)
 }
 window.scrollTo(0,0)
}
function finishSignup(){
 const id=people.length
 logins[signupEmail]=id
 profiles[id]=draft
 people.push(draft)
 persist()
 startSession(id)
 go('Home')
 window.scrollTo(0,0)
}

function feed(){
 const goal=people[viewer].goal
 const mentor=goal==='Be a mentor'
 const research=goal==='Collaborate on research'
 const activity=mentor?'Seeking mentorship':'Offering mentorship'
 const members=people.map((p,id)=>({p,id})).filter(({p,id})=>id!==viewer&&p.roles.includes(activity))
 const pitches=Object.values(state.projects).reverse().filter(p=>p.owner!==viewer&&
   p.openings.some(o=>filledCount(o)<o.capacity))
 if(research)pitches.sort((a,b)=>Number(b.tags.includes('Research'))-Number(a.tags.includes('Research')))
 function section(title,target,cards){
   if(!cards.length)return ''
   return `<div class="feed-heading"><h2>${title}</h2><button onclick="go('${target}')">All ${target.toLowerCase()} ${icon('arrow')}</button></div>
   <div class="grid">${cards.join('')}</div>`
 }
 const peopleSection=section(mentor?'People looking for guidance':'Meet a mentor','People',
   members.slice(0,4).map(({id})=>card(id,false)))
 const projectsSection=section('Projects with open roles','Projects',pitches.slice(0,4).map(p=>card(p.id,true)))
 $('#results').innerHTML=research||goal==='Join or start a project'?projectsSection+peopleSection:peopleSection+projectsSection
}
let activeId
try{activeId=sessionStorage.getItem(sessionKey)}catch{}
if(activeId&&people[activeId]){
 startSession(Number(activeId))
 go('Home')
}else login()
