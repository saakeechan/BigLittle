const {supabase,viewResume}=(()=>{
 const url='https://hkulrhdssjagadrvsxxk.supabase.co'
 const key='sb_publishable_GKVsvHnV6FilQCnCcN7Iyw_3hDvxDjQ'
 let token,expires,weeklyMask

 async function request(path,body,signal,method=body===undefined?'GET':'POST'){
   if(token&&Date.now()>=expires){
     token=null
     signOut()
     throw new Error('Session expired. Sign in again.')
   }
   const headers={apikey:key,'Content-Type':'application/json'}
   if(token)headers.Authorization='Bearer '+token
   const response=await fetch(url+path,{
     method,headers,body:JSON.stringify(body),cache:'no-store',signal
   })
   if(response.status===204)return
   const result=await response.json()
   if(!response.ok){
     if(response.status===401&&token&&headers.Authorization==='Bearer '+token){
       signOut()
       throw new Error('Session expired. Sign in again.')
     }
     if(result.error_code==='invalid_credentials'||result.code==='invalid_credentials'){
       throw Object.assign(new Error('Incorrect email or password. Try again.'),{code:'invalid_credentials'})
     }
     if(result.error_code==='user_not_found'||result.code==='user_not_found'){
       throw new Error('Email not found. Create a new account to get started.')
     }
     throw new Error(result.msg||result.message||'Supabase request failed.')
   }
   return result
 }

 async function viewResume(file,id,index,member){
   show(`<h2>Résumé</h2><p role="status">Loading PDF…</p>
     <div class="actions"><button id="returnProfile">Back to applicant</button></div>`)
   const status=dialog.querySelector('[role=status]')
   const back=dialog.querySelector('#returnProfile')
   back.onclick=()=>openItem(member,[id,index,member])
   try{
     const encoded=await request('/rest/v1/rpc/biglittle_resume',{file_id:file})
     if(!dialog.open||!back.isConnected)return
     if(!encoded)throw Error('The résumé is unavailable.')
     const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))
     const pdfUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
     const frame=document.createElement('iframe')
     frame.title='Applicant résumé'
     frame.style.cssText='width:100%;height:62vh;border:0'
     frame.src=pdfUrl
     status.replaceWith(frame)
     const link=document.createElement('a')
     link.href=pdfUrl
     link.target='_blank'
     link.rel='noopener'
     link.textContent='Open PDF in new tab'
     back.after(link)
     function cleanup(){
       dialog.removeEventListener('close',cleanup)
       URL.revokeObjectURL(pdfUrl)
     }
     dialog.addEventListener('close',cleanup)
     back.onclick=()=>{cleanup();openItem(member,[id,index,member])}
   }catch(error){
     if(status.isConnected)status.textContent=error.message
   }
 }

 const provider='linkedin_oidc'
 const supabase={
   get weeklyAvailability(){
     if(!/^[01]{336}$/.test(weeklyMask))return []
     return Array.from(weeklyMask,(_,slot)=>slot).filter(slot=>weeklyMask[slot]==='1')
   },
   async saveAvailability(selected){
     const account=token
     const mask=Array.from({length:336},(_,slot)=>selected.has(slot)?'1':'0').join('')
     const user=await request('/auth/v1/user',{data:{weeklyAvailability:mask}},AbortSignal.timeout(15000),'PUT')
     if(account!==token||user.user_metadata?.weeklyAvailability!==mask)throw Error('Could not verify availability. Please try again.')
     weeklyMask=mask
   },
   async linkedInIdentity(){
     const user=await request('/auth/v1/user')
     return user.identities?.find(identity=>identity.provider===provider)
   },
   async linkedInAuthorization(redirectTo){
     if(!token)throw new Error('Sign in to connect LinkedIn.')
     const params=new URLSearchParams({provider,redirect_to:redirectTo,skip_http_redirect:'true'})
     const result=await request('/auth/v1/user/identities/authorize?'+params)
     const target=new URL(result.url)
     const linkedInOrigins=['https://api.linkedin.com','https://www.linkedin.com']
     if(!linkedInOrigins.includes(target.origin)||target.pathname!=='/oauth/v2/authorization'){
       throw new Error('Unexpected authorization address.')
     }
     return target.href
   },
   async login(register,credentials){
     const path=register?'signup':'token?grant_type=password'
     const result=await request('/auth/v1/'+path,credentials)
     token=result.access_token
     weeklyMask=result.user?.user_metadata?.weeklyAvailability
     if(!register&&!token)throw new Error('Sign-in failed. Try again.')
     expires=Date.now()+result.expires_in*1000
     return Boolean(token)
   },
   async logout(){
     const pending=token&&Date.now()<expires&&request('/auth/v1/logout?scope=local',{})
     token=null
     weeklyMask=null
     await pending
   },
   load:()=>request('/rest/v1/rpc/biglittle_load',{}),
   meeting:(op,data)=>request('/rest/v1/rpc/biglittle_meeting',{op,data},AbortSignal.timeout(15000)),
   study:(op,data={})=>request('/rest/v1/rpc/biglittle_study',{op,data},AbortSignal.timeout(15000)),
   room:(op,room_id,params={})=>request('/rest/v1/rpc/biglittle_room',{op,room_id,...params},AbortSignal.timeout(15000)),
   chat:(op,peer_id,params={})=>request('/rest/v1/rpc/biglittle_chat',{op,peer_id,...params},AbortSignal.timeout(15000)),
   inboxCount:()=>request('/rest/v1/rpc/biglittle_inbox_count',{}),
   signals:()=>request('/rest/v1/rpc/biglittle_match_signals',{},AbortSignal.timeout(4000)),
   projectSignals:()=>request('/rest/v1/rpc/biglittle_project_signals',{},AbortSignal.timeout(5000)),
   write:(action,data)=>request('/rest/v1/rpc/biglittle_write',{action,data})
 }
 return {supabase,viewResume}
})()

let state,viewer
const people=[]
let busy=false
let matchTimer
let projectTimer

async function updateProjectMatches(snapshot){
 if(state!==snapshot||viewer==null)return
 const signals=await supabase.projectSignals().catch(()=>null)
 if(state!==snapshot||viewer==null)return
 if(signals?.viewer===viewer&&signals.roles){
   snapshot.projectScores=signals.roles
   snapshot.projectMatches=matchmaking.rankProjects(people[viewer],Object.values(snapshot.projects),signals.roles)
   if(['Projects','Saved'].includes(page))render()
 }
 if(!signals||signals.pending)projectTimer=setTimeout(()=>updateProjectMatches(snapshot),60000)
}

async function updateMatches(snapshot,attempt=0){
 let signals
 try{
   signals=await supabase.signals()
 }catch{
   // Keep keyword ranking usable while the semantic service is unavailable.
 }
 if(state!==snapshot||snapshot.viewer==null)return
 if(signals?.viewer===viewer&&signals.scores){
   snapshot.signals=signals
   snapshot.matches=matchmaking.rank(people[viewer],snapshot.people,signals.scores)
   if(page&&page!=='Projects')render()
   const detail=dialog.querySelector('[data-match-profile]')
   if(dialog.open&&detail)detail.innerHTML=profileHeader(Number(detail.dataset.matchProfile))
 }
 const delays=[1500,3500,8000,15000]
 if((!signals||signals.pending)&&attempt<delays.length){
   matchTimer=setTimeout(()=>updateMatches(snapshot,attempt+1),delays[attempt])
 }
}

async function refresh(){
 const snapshot=await supabase.load()
 if(snapshot.viewer!=null&&snapshot.people.some(p=>p.showStudyGroups==='true')){
   snapshot.studyGroups=await supabase.study('list').catch(()=>state?.viewer===snapshot.viewer?state.studyGroups:[])
 }
 clearTimeout(matchTimer)
 clearTimeout(projectTimer)
 snapshot.projects??={}
 for(const profile of snapshot.people){
   if(/^master['’]s\s*·\s*thesis$/i.test(profile.stage))profile.stage='Master’s'
 }
 populateDemoCourses(snapshot)
 // Bookmarks and messages refresh the directory too. Keep its existing order
 // when the profile data and completed embeddings are still current.
 const previous=state?.signals
 if(previous&&!previous.pending&&previous.viewer===snapshot.viewer&&
    JSON.stringify(state.people)===JSON.stringify(snapshot.people)){
   snapshot.signals=previous
 }
 if(previous?.viewer===snapshot.viewer&&snapshot.signals)snapshot.projectScores=state.projectScores
 state=snapshot
 viewer=state.viewer
 for(const pitch of Object.values(state.projects||{}))pitch.tags=projectCategories(pitch.tags)
 people.length=0
 for(const profile of state.people)people[profile.id]=profile
 state.matches=viewer==null?new Map():matchmaking.rank(people[viewer],state.people,snapshot.signals?.scores)
 state.projectMatches=viewer==null?new Map():matchmaking.rankProjects(people[viewer],Object.values(state.projects),snapshot.projectScores)
 if(viewer!=null)updateProjectMatches(snapshot)
 if(viewer!=null&&!snapshot.signals)updateMatches(snapshot)
 const count=Object.values(state.incoming).filter(request=>!request.status).length+applicationAlerts()
 updateInboxCount(count)
}

function updateInboxCount(count){
 $('#inbox').innerHTML=icon('mail')+(count?'<strong>'+count+'</strong>':'')
 $('#inbox').setAttribute('aria-label','Inbox, '+count+' pending')
}

let checkingInbox=false
async function checkInbox(){
 if(document.hidden||viewer==null||checkingInbox||busy)return
 const snapshot=state
 checkingInbox=true
 try{
   const count=await supabase.inboxCount()
   if(state===snapshot&&viewer!=null)updateInboxCount(count)
 }catch{
   // Opening the inbox retries the full refresh and reports connection errors.
 }finally{checkingInbox=false}
}
setInterval(checkInbox,30000)
document.addEventListener('visibilitychange',checkInbox)

async function syncDirectory(){
 if(busy)return
 busy=true
 document.body.inert=true
 try{
   await refresh()
   render()
   requests()
 }catch(error){
   alert(error.message)
 }finally{
   document.body.inert=false
   busy=false
 }
}

async function persist(action,data,done){
 if(busy)return
 busy=true
 document.body.inert=true
 let saved=false
 try{
   const result=await supabase.write(action,data)
   saved=true
   await refresh()
   done(result)
 }catch(error){
   alert(saved?'Saved in Supabase. Sign in again to load the latest data.':error.message)
   if(saved)signOut()
   else if(viewer!=null){
     try{
       await refresh()
       dialog.close()
       render()
     }catch{
       signOut()
     }
   }
 }finally{
   busy=false
   document.body.inert=false
 }
}
