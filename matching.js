// Score only signals the viewer provided. Missing candidate evidence earns no points.
const matchmaking=(()=>{
 const weights={major:25,fields:23,description:20,help:15,intent:12,goals:2,hobbies:1}
 const stop=new Set(`a about after all also am an and any are around as at be been build but by can could
   did do enjoy every find first for from get had has have he help here how if in
   instead interested into is it its just keep know learn like ll look looking love make
   me mentor mentorship more most my need new no now of off on one or other our out over
   person project re really run see so someone start student students take team teammate
   that the their then they this time to trying two up us using ve want was we were what
   when while who with work working would you
   your`.split(/\s+/))
 const majors=new Map([
   ['me','mechanical engineering'],['mech e','mechanical engineering'],['meche','mechanical engineering'],
   ['mechanical','mechanical engineering'],['electrical','electrical engineering'],['aerospace','aerospace engineering'],
   ['ee','electrical engineering'],['ae','aerospace engineering'],
   ['cs','computer science'],['business administration','business'],['film studies','film']
 ])
 function major(value){
   const name=(value||'').trim().toLowerCase().replace(/\s+/g,' ')
   return majors.get(name)||name
 }
 function stem(word){
   return word.length>5?word.replace(/(ing|ed|s)$/,''):word
 }
 function terms(...fields){
   const words=fields.join(' ').toLowerCase().match(/[\p{L}\d]+(?:\+\+|#)?/gu)||[]
   return new Set(words.filter(w=>w.length>1&&!stop.has(w)).map(stem))
 }
 function features(p){
   const fields=terms(p.interests,p.skills)
   const description=terms(p.bio)
   const focus=new Set([...fields,...description])
   return {
     major:major(p.major),fields,description,focus,roles:p.roles||[],
     need:terms(p.need),skills:terms(p.skills),
     goals:terms(p.goals),hobbies:terms(p.hobbies)
   }
 }
 function desiredRoles(p){
   const byGoal={'Find a mentor':'Offering mentorship','Be a mentor':'Seeking mentorship',
     'Join or start a project':'Collaborate','Collaborate on research':'Collaborate'}
   const opposite={'Offering mentorship':'Seeking mentorship','Seeking mentorship':'Offering mentorship','Collaborate':'Collaborate'}
   const desired=(p.goal||'').split('|').map(goal=>byGoal[goal]).filter(Boolean)
   return desired.length?[...new Set(desired)]:(p.roles||[]).map(role=>opposite[role]).filter(Boolean)
 }

 // GTE-small gives even unrelated English text a substantial cosine similarity.
 // Anchor to the directory median and keep an absolute floor for weak evidence.
 function calibrate(scores,key){
   const values=Object.values(scores).map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b)
   const baseline=values.length>=8?Math.min(.84,Math.max(.76,values[Math.floor(values.length/2)])):.8
   return value=>Number.isFinite(value)?Math.min(1,Math.max(0,(value-baseline+.02)/.095)):null
 }

 function rank(viewer,directory,scores={}){
   const target=features(viewer)
   const desired=desiredRoles(viewer)
   const candidates=directory.filter(p=>p.id!==viewer.id).map(p=>({id:p.id,...features(p)}))
   const matches=new Map()
   if(!target.major&&!target.focus.size&&!target.need.size&&!target.skills.size)return matches

   // Specific terms count more than words that appear across the directory.
   const labels=new Map()
   for(const word of [viewer.skills,viewer.interests,viewer.bio].join(' ').match(/[\p{L}\d]+(?:\+\+|#)?/gu)||[]){
     labels.set(stem(word.toLowerCase()),word)
   }
   const frequency=new Map()
   for(const peer of candidates){
     for(const word of new Set([...peer.focus,...peer.need,...peer.skills])){
       frequency.set(word,(frequency.get(word)||0)+1)
     }
   }
   function overlap(query,document){
     if(!query.size)return null
     let found=0,total=0
     for(const word of query){
       const weight=1+Math.log((1+candidates.length)/(1+(frequency.get(word)||0)))
       total+=weight
       if(document.has(word))found+=weight
     }
     return Math.sqrt(found/total)
   }
   function blend(lexical,semantic){
     if(lexical===null||semantic===null)return lexical
     return .5*lexical+.5*semantic
   }
   const focusScore=calibrate(scores,'focus')
   const giveScore=calibrate(scores,'give')
   const receiveScore=calibrate(scores,'receive')
   const tagGive=calibrate(scores,'tagGive')
   const tagReceive=calibrate(scores,'tagReceive')
   for(const peer of candidates){
     if(!peer.major&&!peer.focus.size&&!peer.need.size&&!peer.skills.size)continue
     const semantic=scores[peer.id]||{}
     const focus=focusScore(semantic.focus)
     const sameMajor=target.major&&target.major===peer.major
     const compatible=desired.filter(role=>peer.roles.includes(role))
     const relevant=compatible.length>0
     const give=blend(overlap(target.skills,peer.need),giveScore(semantic.give))
     const receive=blend(overlap(target.need,peer.skills),receiveScore(semantic.receive))
     let help
     const intent=relevant?compatible:desired
     if(intent.length===1&&intent[0]==='Seeking mentorship')help=give
     else if(intent.length===1&&intent[0]==='Offering mentorship')help=receive
     else help=give===null||receive===null?give??receive:(give+receive)/2

     const tagScores=[]
     if(compatible.includes('Seeking mentorship'))tagScores.push(tagGive(semantic.tagGive))
     if(compatible.includes('Offering mentorship'))tagScores.push(tagReceive(semantic.tagReceive))
     const tagFit=tagScores.some(Number.isFinite)?Math.max(...tagScores):null
     if(tagFit!==null)help=help===null?tagFit:.6*help+.4*tagFit
     const signals={
       major:target.major?Number(sameMajor):null,
       fields:blend(overlap(target.fields,peer.focus),focus),
       description:blend(overlap(target.description,peer.focus),focus),
       help,intent:desired.length?Number(relevant):null,
       goals:overlap(target.goals,peer.goals),
       hobbies:overlap(target.hobbies,peer.hobbies)
     }
     let available=0,points=0
     for(const [name,value] of Object.entries(signals)){
       if(value===null)continue
       available+=weights[name]
       points+=value*weights[name]
     }
     if(!available)continue
     // Sparse profiles get a more conservative percentage until more is known.
     const roleFit=desired.length&&!relevant ? .68 : 1
     const score=Math.round(100*roleFit*points/Math.max(available,50))
     const reasons=[]
     if(sameMajor)reasons.push('Same major')
     const common=[...target.focus].filter(t=>peer.focus.has(t)).sort((a,b)=>frequency.get(a)-frequency.get(b))
     if(common.length)reasons.push('Shared topics include '+common.slice(0,3).map(word=>labels.get(word)).join(', '))
     else if(focus>=.55)reasons.push('Related fields and introductions')
     if(tagFit>=.55)reasons.push('Mentor skills align with mentee interests')
     else if(help>=.45)reasons.push('Relevant skills for the help requested')
     if(relevant)reasons.push(peer.roles.find(role=>desired.includes(role)))
     matches.set(peer.id,{score,reasons})
   }
   return matches
 }
 // Keep complete tags together, including punctuation in skills like C++ and C#.
 function tagWords(text){
   return (text||'').normalize('NFKC').toLowerCase().match(/[\p{L}\d]+(?:\+\+|#)?/gu)||[]
 }
 function tagPhrases(text){
   return (text||'').split(',').map(tag=>tagWords(tag).join(' ')).filter(Boolean)
 }
 function rankProjects(viewer,projects,scores={}){
   const matches=new Map()
   const topics=terms(viewer.interests,viewer.skills,viewer.current,viewer.bio)
   const interests=tagPhrases(viewer.interests)
   const skills=tagPhrases(viewer.skills)
   const evidence={}
   for(const field of ['description','title','duties'])evidence[field]=calibrate(scores,field)
   function similarity(text,semantic){
     const words=terms(text)
     let common=0
     for(const word of words)if(topics.has(word))common++
     // A short role title can be fully covered by just a few specific terms.
     const lexical=common?Math.sqrt(common/Math.min(words.size,topics.size,6)):0
     const exact=Math.min(1,lexical)
     return semantic===null?exact:Math.max(.8*exact,.4*exact+.6*semantic)
   }
   for(const pitch of projects){
     if(projectExpired(pitch)||pitch.owner===viewer.id)continue
     pitch.openings.forEach((role,index)=>{
       if(filledCount(role)>=role.capacity)return
       const signals=scores[[pitch.id,pitch.version,index].join(':')]||{}
       const description=similarity(pitch.description,evidence.description(signals.description))
       const title=similarity(role.title,evidence.title(signals.title))
       const duties=similarity(role.experience,evidence.duties(signals.duties))
       // Give the opening 55% of the score. A title carries the full role
       // weight when the poster hasn't provided responsibilities.
       const roleFit=role.experience?.trim()?0.25*title+0.30*duties:0.55*title
       const projectFit=roleFit+0.10*description
       const fields=[pitch.description,role.title,role.experience].map(text=>' '+tagWords(text).join(' ')+' ')
       const directlyMatches=tag=>fields.some(text=>text.includes(' '+tag+' '))
       const exactInterest=interests.some(directlyMatches)
       const raw=signals.interest
       // Calibrate against a fixed range so unrelated projects cannot change interest fit.
       let score=projectFit/0.65
       if(interests.length&&(exactInterest||Number.isFinite(raw))){
         const interestFit=exactInterest?1:Math.max(0,Math.min(1,(raw-0.82)/0.1))
         score=projectFit+0.35*interestFit
       }
       const recommended=exactInterest||(interests.length>0&&raw>=0.85)||skills.some(directlyMatches)
       if(!matches.has(pitch.id)||score>matches.get(pitch.id).score){
         matches.set(pitch.id,{score,index,recommended})
       }
     })
   }
   return matches
 }
 return {rank,major,rankProjects}
})()
