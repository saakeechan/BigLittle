const entry=$('#entry')
const purposeHints={
 'Offering mentorship':'Guide someone through a course or a technical challenge.',
 'Seeking mentorship':'Get advice on your next step or a design review.',
 Collaborate:'Find teammates to build or work on a project together.',
 Network:'Meet people who share your interests and expand your circle.'
}
const steps=[
 ['What brings you here?',['goal']],
 ['Introduce yourself',['name','major','stage','bio']],
 ['Your fields and skills',['interests','skills','current','team']],
 ['Beyond the classroom',['hobbies','goals']],
 ['Links and profile visibility',[...Object.keys(profileLinks),'visibility']]
]
let draft

function startSession(){
 document.body.classList.remove('welcome','setup')
 entry.replaceChildren()
 draft=null
 go('People')
}
function signOut(){
 chat.close()
 study.close()
 directory=null
 document.body.classList.remove('connections')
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
$('.logo').onclick=()=>document.body.classList.contains('welcome')?signOut():go('People')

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
     if(!register&&error.code==='invalid_credentials'){
       form.querySelector('[role=status]').textContent='Email not found? Create a new account below, or check your email and password and try again.'
       $('#alternate').textContent='Create a new account'
     }
     document.body.inert=false
     form.elements.password.focus()
   }finally{
     document.body.inert=false
   }
 }
}

function goalControl(profile){
 const selected=orderedPurposes(profile)
 const choices=roles.map(role=>`<div class="purpose">
 <label><input type="checkbox" name="goal" value="${role}" ${selected.includes(role)?'checked':''}>
 <span>${role}<small>${purposeHints[role]}</small></span></label>
 <select aria-label="Priority for ${role}" hidden></select></div>`).join('')
 return `<fieldset class="goal-list"><legend>${fields.goal}</legend>
 <small>Choose in priority order, starting with your top choice. Use the numbers to change the order.</small>${choices}</fieldset>`
}
function setupPurposes(form,profile){
 const list=form.querySelector('.goal-list')
 if(!list)return
 const selected=orderedPurposes(profile)
 const inputs=list.querySelectorAll('input')
 function update(){
   inputs.forEach(input=>{
     const rank=input.closest('.purpose').querySelector('select')
     rank.hidden=!input.checked
     if(rank.hidden)return
     rank.innerHTML=selected.map((role,i)=>`<option value="${i}" ${role===input.value?'selected':''}>${i+1}</option>`).join('')
   })
 }
 list.onchange=event=>{
   const row=event.target.closest('.purpose')
   const input=row.querySelector('input')
   const previous=selected.indexOf(input.value)
   if(previous!==-1)selected.splice(previous,1)
   if(input.checked){
     const next=event.target===input?selected.length:Number(event.target.value)
     selected.splice(next,0,input.value)
   }
   update()
 }
 list.readPurposes=()=>selected.slice()
 update()
}
function setupStep(index){
 document.body.classList.add('setup')
 const [heading,keys]=steps[index]
 const controls=keys.map(key=>profileControl(key,draft)).join('')
 const last=index===steps.length-1
 entry.innerHTML=`<div class="progress">Step ${index+1} of ${steps.length}
 <button id="finish">Skip to People ${icon('arrow')}</button></div>
 <div class="steps">${steps.map((_,i)=>`<span class="${i<=index?'done':''}"></span>`).join('')}</div>
 <form><h2>${heading}</h2><p>${index===0?'Your priorities help us suggest people to connect with.':index<=2?'Your major, interests, skills and introduction help us find your best matches.':'Everything here is optional. You can update it later in Edit profile.'}</p>
 ${controls}<div class="actions">
 <button type="button" id="back">Back</button>
 ${last?'':'<button type="button" id="skip">Skip for now</button>'}
 <button class="primary">${last?'Go to People':'Continue'} ${icon('arrow')}</button></div></form>`
 const form=entry.querySelector('form')
 function saveStep(){
   const values=readProfile(form,keys)
   if(!values)return false
   Object.assign(draft,values)
   return true
 }
 setupPurposes(form,draft)
 setupBio(form)
 setupProfileTags(form)
 setupCoursework(form,draft)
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

if(new URLSearchParams(location.search).get('linkedin')==='return'){
 // Only the opener's authenticated user lookup can confirm the connection.
 const error=new URLSearchParams(location.hash.slice(1)).get('error')||new URLSearchParams(location.search).get('error')
 history.replaceState(null,'',location.pathname)
 window.opener?.postMessage({type:'linkedin-return',failed:Boolean(error)},location.origin)
 window.close()
 entry.textContent='Return to BigLittle to check your LinkedIn connection.'
}else login()
