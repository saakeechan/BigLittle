const entry=$('#entry')
const goals=[
 {name:'Be a mentor',role:'Offering mentorship',hint:'Guide someone through a course or a technical challenge.'},
 {name:'Find a mentor',role:'Seeking mentorship',hint:'Get advice on your next step or a design review.'},
 {name:'Collaborate on research',role:'Collaborate',hint:'Join a research team or contribute to a thesis.'},
 {name:'Join or start a project',role:'Collaborate',hint:'Find a team or recruit people for your own build.'}
]
const steps=[
 ['What brings you here?',['goal']],
 ['Introduce yourself',['name','major','stage','bio']],
 ['Your fields and skills',['interests','skills','completed','current','team']],
 ['How would you like to connect?',['offer','need']],
 ['Beyond the classroom',['hobbies','goals']],
 ['Share your links',Object.keys(profileLinks)]
]
let draft

function startSession(){
 document.body.classList.remove('welcome','setup')
 entry.replaceChildren()
 draft=null
 go('Home')
}
function signOut(){
 clearTimeout(matchTimer)
 supabase.logout().catch(()=>{})
 dialog.close()
 state=viewer=draft=null
 people.length=0
 $('#results').replaceChildren()
 $('#me').replaceChildren()
 query.value=''
 login()
}
$('.logo').onclick=()=>document.body.classList.contains('welcome')?signOut():go('Home')

function login(register=false,email=''){
 document.body.className='welcome'
 entry.innerHTML=`<form class="access" autocomplete="off">
 <div class="eyebrow">BigLittle</div>
 <h2>${register?'Create your account':'Welcome back'}</h2>
 <label>University email<input name="email" type="email" placeholder="you@gatech.edu" required value="${escape(email)}"></label>
 <label>${register?'Choose a password':'Password'}
 <input name="password" type="password" required ${register?'minlength="6" placeholder="At least 6 characters"':''}></label>
 <button class="primary">${register?'Create account':'Log in'} ${icon('arrow')}</button>
 <small role="status"></small>
 <button type="button" class="alternate" id="alternate">${register?'Already have an account? Log in':'New to BigLittle? Create an account'}</button>
 </form>`
 const form=entry.querySelector('form')
 $('#alternate').onclick=()=>login(!register,form.elements.email.value)
 form.onsubmit=async event=>{
   event.preventDefault()
   const address=form.elements.email.value.trim().toLowerCase()
   document.body.inert=true
   try{
     const signedIn=await supabase.login(register,{email:address,password:form.elements.password.value})
     if(register&&!signedIn){
       login(false,address)
       entry.querySelector('[role=status]').textContent='Check your email to confirm your account, then log in.'
       return
     }
     await refresh()
     if(viewer!=null)return startSession()
     draft=Object.fromEntries(Object.keys(fields).map(key=>[key,'']))
     draft.roles=[]
     setupStep(0)
   }catch(error){
     supabase.logout().catch(()=>{})
     form.elements.password.value=''
     form.querySelector('[role=status]').textContent=error.message
     document.body.inert=false
     form.elements.password.focus()
   }finally{
     document.body.inert=false
   }
 }
}

function selectedGoals(profile){
 const selected=(profile.goal||'').split('|')
 // Older profiles have one goal and may have additional community activities.
 for(const role of profile.roles||[]){
   if(!goals.some(g=>g.role===role&&selected.includes(g.name))){
     const goal=goals.find(g=>g.role===role)
     if(goal)selected.push(goal.name)
   }
 }
 return selected
}
function goalControl(profile){
 const selected=selectedGoals(profile)
 const choices=goals.map(goal=>`<label><input type="checkbox" name="goal" value="${goal.name}" ${selected.includes(goal.name)?'checked':''}>
 <span>${goal.name}<small>${goal.hint}</small></span></label>`).join('')
 return `<fieldset class="goal-list"><legend>Community activity</legend>${choices}</fieldset>`
}
function setupStep(index){
 document.body.classList.add('setup')
 const [heading,keys]=steps[index]
 const controls=keys.map(key=>profileControl(key,draft)).join('')
 const last=index===steps.length-1
 entry.innerHTML=`<div class="progress">Step ${index+1} of ${steps.length}
 <button id="finish">Skip to feed ${icon('arrow')}</button></div>
 <div class="steps">${steps.map((_,i)=>`<span class="${i<=index?'done':''}"></span>`).join('')}</div>
 <form><h2>${heading}</h2><p>${index===0?'Select all the ways you’d like to connect.':index<=2?'Your major, interests, skills and introduction help us find your best matches.':'Everything here is optional. You can update it later in Edit profile.'}</p>
 ${controls}<div class="actions">
 <button type="button" id="back">Back</button>
 ${last?'':'<button type="button" id="skip">Skip for now</button>'}
 <button class="primary">${last?'Go to feed':'Continue'} ${icon('arrow')}</button></div></form>`
 const form=entry.querySelector('form')
 function saveStep(){
   const values=readProfile(form,keys)
   if(!values)return false
   Object.assign(draft,values)
   return true
 }
 setupProfileTags(form)
 if(keys.includes('linkedin'))checkLinkedIn(form)
 $('#back').onclick=()=>{
   if(index===0)return signOut()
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
 persist('profile',draft,()=>{
   startSession()
   window.scrollTo(0,0)
 })
}

function feed(){
 const research=selectedGoals(people[viewer]).includes('Collaborate on research')
 const members=rankedPeople()
 const pitches=Object.values(state.projects).reverse().filter(p=>p.owner!==viewer&&
   p.openings.some(o=>filledCount(o)<o.capacity))
 if(research)pitches.sort((a,b)=>Number(b.tags.includes('Research'))-Number(a.tags.includes('Research')))
 function section(title,target,cards){
   if(!cards.length)return ''
   return `<div class="feed-heading"><h2>${title}</h2><button onclick="go('${target}')">All ${target.toLowerCase()} ${icon('arrow')}</button></div>
   <div class="grid">${cards.join('')}</div>`
 }
 const peopleSection=section(state.matches.size?'Your top matches':'Meet people','People',
   members.slice(0,4).map(({id})=>card(id,false)))
 const projectsSection=section('Projects with open roles','Projects',pitches.slice(0,4).map(p=>card(p.id,true)))
 $('#results').innerHTML=matchPrompt()+peopleSection+projectsSection
}
if(new URLSearchParams(location.search).get('linkedin')==='return'){
 // Only the opener's authenticated user lookup can confirm the connection.
 const error=new URLSearchParams(location.hash.slice(1)).get('error')||new URLSearchParams(location.search).get('error')
 history.replaceState(null,'',location.pathname)
 window.opener?.postMessage({type:'linkedin-return',failed:Boolean(error)},location.origin)
 window.close()
 entry.textContent='Return to BigLittle to check your LinkedIn connection.'
}else login()
