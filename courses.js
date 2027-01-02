// Georgia Tech BSME 2026–27, page 1. Each term is one row of the plan.
// A slash means choose one alternative. Corequisites are separate.
const mePlan=(()=>{
 const courses=new Map()
 const chemistry='CHEM1310/CHEM1211K'
 const capstone='ME3210 ME3180/ME4315 ME3345 ME3017 COE3001 ECE3077/ISYE3770/MATH3670 ME2110'
 function course(term,id,title,required='',concurrent=''){
   const code=id.replace(/(\d)/,' $1')
   courses.set(id,{id,term,code,title,label:code+' · '+title,
     prerequisites:required.split(' ').filter(Boolean),
     corequisites:concurrent.split(' ').filter(Boolean)})
 }
 course(1,'CHEM1310','General Chemistry')
 course(1,'CHEM1211K','General Chemistry substitute')
 course(1,'MATH1551','Differential Calculus')
 course(1,'MATH1553','Linear Algebra')
 for(const id of ['HIST2111','HIST2112','POL1101','INTA1200','PUBP3000'])course(1,id,'Political Science / US History')
 course(1,'ENGL1101','English Composition 1')
 for(const id of ['APPH1040','APPH1050','APPH1060'])course(1,id,'Wellness')
 course(2,'PHYS2211','Physics 1','MATH1551','MATH1552')
 course(2,'MATH1552','Integral Calculus','MATH1551')
 course(2,'CS1371','Computing for Engineers')
 course(2,'ME1670','Engineering Graphics and Design')
 course(2,'ENGL1102','English Composition 2','ENGL1101')
 course(3,'PHYS2212','Physics 2','PHYS2211')
 course(3,'MATH2552','Differential Equations','MATH1552 MATH1553')
 course(3,'ME2016','Computing Techniques','MATH1552 MATH1553 CS1371','MATH2552')
 course(3,'MSE2001','Engineering Materials',chemistry)
 course(3,'COE2001','Statics','MATH1552 PHYS2211')
 course(4,'ECE3710','Circuits and Electronics','','PHYS2212')
 course(4,'MATH2551','Multivariable Calculus','MATH1552 MATH1553')
 course(4,'ME2110','Creative Decisions and Design','ME1670','COE2001')
 course(4,'ME2202','Dynamics of Rigid Bodies','COE2001','MATH1553')
 course(5,'ECE3741','Instrument and Electronics Lab','ECE3710')
 course(5,'COE3001','Mechanics of Deformable Bodies','COE2001','MATH2552')
 course(5,'ME3322','Thermodynamics','PHYS2211 MATH2552')
 course(5,'ME3340','Fluid Mechanics','COE2001 MATH2551 MATH2552')
 course(5,'ME3057','Experimental Methods Lab','MATH2551 ME2016 ME2110','COE3001')
 course(6,'ME3017','System Dynamics','ME2202 ME2016 MATH2552 ECE3710 PHYS2212')
 course(6,'ME3345','Heat Transfer','ME3322 ME3340 MATH2552')
 course(6,'ME3058','ME Systems Lab','ME3057 ME3322 ME3340 MATH2552')
 course(6,'ISYE3025','Engineering Economics')
 course(7,'ME3180','Machine Design','ME2110 COE3001')
 course(7,'ME4315','Energy Systems Design','ME2110 ME3345')
 course(7,'ME3210','Design, Materials and Manufacture','MSE2001 ME2110 COE3001')
 course(7,'ECE3077','Probability and Statistics','MATH2551 CS1371')
 course(7,'ISYE3770','Probability and Statistics','MATH2551 MATH1553')
 course(7,'MATH3670','Probability and Statistics','MATH2551')
 course(8,'ME4182','ME Design',capstone)
 course(8,'ME4723','Interdisciplinary Design',capstone)
 for(const id of ['ECON2100','ECON2101','ECON2105','ECON2106'])course(0,id,'Economics overlay')

 function requirements(id,known,choices){
   const required=new Set(),concurrent=new Set(),alternatives=new Set()
   const visited=new Set()
   function visit(key){
     if(visited.has(key))return
     visited.add(key)
     const item=courses.get(key)
     for(const group of item.prerequisites){
       const options=group.split('/')
       const selected=options.find(code=>known.has(code))
       const next=selected||(options.length===1?group:choices.get(group))
       if(!next){alternatives.add(group);continue}
       if(!selected)required.add(next)
       visit(next)
     }
     for(const code of item.corequisites)concurrent.add(code)
   }
   visit(id)
   for(const code of concurrent)if(required.has(code)||known.has(code))concurrent.delete(code)
   return {required,concurrent,alternatives}
 }
 return {courses,requirements}
})()

// Previous coursework and prerequisite review are disabled.
/*
function setupCoursework(form,profile){
 const {completed,current,major,stage}=form.elements
 if(!completed||!current)return
 const {courses,requirements}=mePlan
 const years=['Freshman','Sophomore','Junior','Senior']
 const panel=document.createElement('section')
 panel.className='coursework'
 completed.parentElement.before(panel)
 const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]/g,'')
 function identify(value){
   const code=normalize(value.split(' · ')[0]).toUpperCase()
   if(courses.has(code))return code
   const found=[...courses.values()].filter(c=>normalize(c.title)===normalize(value))
   return found.length===1?found[0].id:value.toLowerCase()
 }
 function refresh(){
   const active=matchmaking.major(major?.value??profile.major)==='mechanical engineering'
   panel.hidden=!active
   for(const field of [completed,current])field.parentElement.hidden=active
   if(!active)return
   const year=years.indexOf(stage?.value??profile.stage)
   const records=new Map()
   for(const field of [completed,current]){
     for(const text of field.value.split(/;\s*|,\s*(?=[A-Z]{2,5}\s*\d{4})/).map(s=>s.trim()).filter(Boolean)){
       const key=identify(text)
       records.set(records.has(key)?Symbol():key,{text,field})
     }
   }
   panel.innerHTML=`<h3>Coursework</h3><small>Georgia Tech · Mechanical Engineering · 2026–27</small>
     <div class="course-records"></div>
     <label>Add as<select><option>Completed</option><option>Taking now</option></select></label>
     <label>Find a course or add your own<input type="search" placeholder="ME 3017 or System Dynamics" autocomplete="off"></label>
     <small>Choose a course below or press Enter to add your own. Review any suggested prerequisites before saving.</small>
     <div class="course-review" hidden></div><div class="course-options"></div>`
   const search=panel.querySelector('input')
   const status=panel.querySelector('select')
   const list=panel.querySelector('.course-options')
   const review=panel.querySelector('.course-review')
   const saved=panel.querySelector('.course-records')
   function button(parent,text,action){
     const b=document.createElement('button')
     b.type='button'
     b.textContent=text
     b.onclick=action
     parent.append(b)
   }
   function closeReview(){
     review.hidden=true
     list.hidden=false
     search.disabled=false
     status.disabled=false
   }
   function sync(write=true){
     saved.replaceChildren()
     for(const field of [completed,current]){
       const entries=[...records].filter(([,row])=>row.field===field)
       if(write)field.value=entries.map(([,row])=>row.text).join('; ')
       if(!entries.length)continue
       saved.insertAdjacentHTML('beforeend','<b>'+(field===current?'Taking now':'Completed')+'</b>')
       for(const [key,row] of entries)button(saved,row.text+' ×',()=>{
         records.delete(key)
         sync()
       })
     }
     closeReview()
     search.value=''
     suggest()
   }
   function selectCourse(id,text){
     const field=status.selectedIndex?current:completed
     records.set(id,{text,field})
     sync()
     if(!courses.has(id))return
     const choices=new Map(),skipped=new Set(),core=new Map()
     function preview(){
       const {required,concurrent,alternatives}=requirements(id,records,choices)
       review.hidden=!(required.size||concurrent.size||alternatives.size)
       if(review.hidden)return
       list.hidden=true
       search.disabled=true
       status.disabled=true
       review.innerHTML='<strong>Review courses for '+courses.get(id).code+'</strong>'
       if(required.size)review.insertAdjacentHTML('beforeend','<small>Prerequisites to add as completed</small>')
       for(const key of required){
         const label=document.createElement('label')
         const check=document.createElement('input')
         check.type='checkbox'
         check.checked=!skipped.has(key)
         check.onchange=()=>check.checked?skipped.delete(key):skipped.add(key)
         label.append(check,courses.get(key).label)
         review.append(label)
       }
       for(const group of alternatives){
         const select=document.createElement('select')
         select.setAttribute('aria-label','Choose a prerequisite for '+group)
         select.add(new Option('Choose a prerequisite or skip',''))
         for(const key of group.split('/'))select.add(new Option(courses.get(key).label,key))
         select.onchange=()=>{choices.set(group,select.value);preview()}
         review.append(select)
       }
       for(const key of concurrent){
         const label=document.createElement('label')
         const select=document.createElement('select')
         for(const option of ['Skip','Completed','Taking now'])select.add(new Option(option))
         select.selectedIndex=core.get(key)||0
         select.onchange=()=>core.set(key,select.selectedIndex)
         label.append('Corequisite · '+courses.get(key).label,select)
         review.append(label)
       }
       button(review,'Add selected courses',()=>{
         for(const key of required)if(!skipped.has(key))records.set(key,{text:courses.get(key).label,field:completed})
         for(const key of concurrent)if(core.get(key))records.set(key,{text:courses.get(key).label,field:core.get(key)===1?completed:current})
         sync()
       })
       button(review,'Skip suggestions',closeReview)
       review.scrollIntoView({block:'nearest'})
     }
     preview()
   }
   function suggest(){
     list.replaceChildren()
     const text=search.value.trim()
     const term=normalize(text)
     const options=[...courses.values()].filter(c=>!records.has(c.id)&&normalize(c.label).includes(term))
     const first=year<0?1:year*2+1
     const order=[first,first+1,...[1,2,3,4,5,6,7,8,0].filter(n=>n!==first&&n!==first+1)]
     for(const n of order){
       const group=options.filter(c=>c.term===n)
       if(!group.length)continue
       const section=document.createElement('details')
       section.open=!!text||n===first||n===first+1
       const title=n?years[Math.floor((n-1)/2)]+' · '+(n%2?'Fall':'Spring'):'Other requirements'
       section.innerHTML='<summary>'+title+'</summary>'
       for(const c of group)button(section,c.label,()=>selectCourse(c.id,c.label))
       list.append(section)
     }
     if(text&&!records.has(identify(text))&&!courses.has(identify(text)))button(list,'Add “'+text+'”',()=>selectCourse(identify(text),text))
   }
   search.oninput=suggest
   search.onkeydown=event=>{
     if(event.key!=='Enter')return
     event.preventDefault()
     const text=search.value.trim()
     if(!text)return
     const id=identify(text)
     if(!records.has(id))selectCourse(id,courses.get(id)?.label||text)
   }
   sync(false)
 }
 major?.addEventListener('change',refresh)
 stage?.addEventListener('change',refresh)
 refresh()
}
*/

// Keep the existing text format so search and profile matching can read it.
function courseLabel({code,title,section}){
 return [code,title,section&&'Section '+section].filter(Boolean).join(' · ')
}
function semesterCourses(value=''){
 return (value||'').split(/;|,\s*(?=[a-z]{1,8}\s*\d{3,5})/i).map(s=>s.trim()).filter(Boolean).map(text=>{
   const match=text.match(/^([a-z]{1,8})[\s-]*(\d{3,5}[a-z]?)\b/i)
   if(!match)return {code:'',title:text,section:''}
   const code=(match[1]+' '+match[2]).toUpperCase()
   const tail=text.slice(match[0].length).trim()
   const compact=tail.match(/^([A-Z]\d{0,2}|\d{1,3})\s+(?:[-\u2013\u2014]\s*)?(.+)$/)
   if(compact)return {code,section:compact[1],title:compact[2]}
   const parts=tail.split(/\s*\u00b7\s*/)
   const section=parts.at(-1).match(/^Section (.+)$/i)
   if(section)parts.pop()
   const title=parts.join(' · ').replace(/^[\s\u00b7:-]+/,'')||mePlan.courses.get(code.replace(' ',''))?.title||''
   return {code,title,section:section?.[1].toUpperCase()||''}
 })
}
function setupCoursework(form,profile){
 const panel=form.querySelector('.coursework')
 if(!panel)return
 panel.innerHTML='<h3>Courses for Spring 2027</h3><small>List the courses you’re taking now. Adding your section is optional and helps classmates find you more easily.</small><datalist id="course-list"></datalist><div class="course-rows"></div><button type="button">+ Add course</button>'
 const list=panel.querySelector('datalist')
 for(const c of mePlan.courses.values())list.append(new Option(c.title,c.code))
 const rows=panel.querySelector('.course-rows')
 function add(course={}){
   const row=document.createElement('div')
   row.className='course-row'
   row.innerHTML='<label>Course number<input list="course-list" placeholder="MATH 1670"></label><label>Section (optional)<input placeholder="A1" maxlength="20"></label><label>Course name<input placeholder="Course name"></label><button type="button">Remove</button>'
   const [code,section,title]=row.querySelectorAll('input')
   code.value=course.code||''
   title.value=course.title||''
   section.value=course.section||''
   let suggested=mePlan.courses.get(code.value.replace(' ',''))?.title
   code.oninput=()=>{
     const next=mePlan.courses.get(code.value.toUpperCase().replace(/[\s-]/g,''))?.title
     if(!title.value||title.value===suggested)title.value=next||''
     suggested=next
   }
   row.addEventListener('input',()=>{for(const input of row.querySelectorAll('input'))input.setCustomValidity('')})
   row.querySelector('button').onclick=()=>row.remove()
   rows.append(row)
   return code
 }
 const existing=semesterCourses(profile.current)
 existing.forEach(add)
 if(!existing.length)add()
 panel.querySelector(':scope > button').onclick=()=>add().focus()
 panel.readCourses=()=>{
   const result=[]
   function invalid(input,message){
     input.setCustomValidity(message)
     input.reportValidity()
     return null
   }
   for(const row of rows.children){
     const [number,group,name]=row.querySelectorAll('input')
     const raw=number.value.trim(),title=name.value.trim(),section=group.value.trim().toUpperCase()
     if(!raw&&!title&&!section)continue
     const legacy=existing.find(c=>!c.code&&c.title===title)
     if(!raw&&!section&&legacy){result.push(title);continue}
     const match=raw.match(/^([a-z]{1,8})[\s-]*(\d{3,5}[a-z]?)$/i)
     if(!match)return invalid(number,'Enter a course number like MATH 1670.')
     const code=(match[1]+' '+match[2]).toUpperCase()
     if(!title&&!existing.some(c=>c.code===code&&!c.title))return invalid(name,'Enter the course name.')
     if(/[;\u00b7]/.test(title))return invalid(name,'Use a comma instead of a semicolon or middle dot.')
     if(section&&!/^[A-Z0-9-]+$/.test(section))return invalid(group,'Use letters, numbers or hyphens for your section.')
     result.push(courseLabel({code,title,section}))
   }
   return result.join('; ')
 }
}

const courseFilter=document.getElementById('courseFilter')
const sectionFilter=document.getElementById('sectionFilter')
let selectedCourse=''
function setupCourseFilters(){
 const list=document.getElementById('courseHits')
 const catalog=new Map()
 const normalize=text=>text.toLowerCase().replace(/[\s-]+/g,'')
 let active=-1
 function close(){
   list.hidden=true
   list.replaceChildren()
   courseFilter.setAttribute('aria-expanded','false')
   courseFilter.removeAttribute('aria-activedescendant')
   active=-1
 }
 close()
 courseFilter.value=selectedCourse=''
 courseFilter.classList.remove('active')
 courseFilter.parentElement.hidden=page==='Projects'||page==='Messages'||page==='Study Groups'
 sectionFilter.hidden=true
 sectionFilter.replaceChildren()
 if(courseFilter.parentElement.hidden)return
 for(const p of state.people){
   if(p.id===viewer)continue
   for(const {code,title,section} of semesterCourses(p.current)){
     if(!code)continue
     const key=normalize(code)
     if(!catalog.has(key))catalog.set(key,{code,key,title,count:0,sections:new Set()})
     const course=catalog.get(key)
     course.count++
     if(!course.title)course.title=title
     if(section)course.sections.add(section)
   }
 }
 function apply(course){
   const code=course?.code||''
   if(code===selectedCourse)return
   selectedCourse=code
   courseFilter.classList.toggle('active',!!code)
   sectionFilter.replaceChildren(new Option('All sections',''))
   const sections=Array.from(course?.sections||[]).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
   for(const section of sections)sectionFilter.append(new Option('Section '+section,section))
   sectionFilter.hidden=sectionFilter.options.length<2
   render()
 }
 function suggest(){
   close()
   const key=normalize(courseFilter.value)
   if(!key)return
   const matches=[]
   for(const course of catalog.values()){
     const rank=course.key===key?0:course.key.startsWith(key)?1:course.key.includes(key)?2:
       normalize(course.title).includes(key)?3:-1
     if(rank>=0)matches.push({course,rank})
   }
   matches.sort((a,b)=>a.rank-b.rank||b.course.count-a.course.count||a.course.code.localeCompare(b.course.code))
   for(const {course} of matches.slice(0,3)){
     const option=document.createElement('div')
     option.id='course-hit-'+list.children.length
     option.setAttribute('role','option')
     option.innerHTML='<strong>'+escape(course.code)+'</strong><small>'+escape(course.title)+'</small>'
     option.onmousedown=event=>event.preventDefault()
     option.onclick=()=>{
       courseFilter.value=course.code
       close()
       apply(course)
     }
     list.append(option)
   }
   if(!matches.length)list.innerHTML='<div role="option" aria-disabled="true">No matching courses</div>'
   list.hidden=false
   courseFilter.setAttribute('aria-expanded','true')
 }
 courseFilter.oninput=()=>{
   apply(catalog.get(normalize(courseFilter.value)))
   suggest()
 }
 courseFilter.onfocus=suggest
 courseFilter.onblur=()=>{
   if(selectedCourse)courseFilter.value=selectedCourse
   close()
 }
 courseFilter.onkeydown=event=>{
   if(event.key==='Escape'&&!list.hidden){
     event.preventDefault()
     close()
     return
   }
   const step=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0
   if(step&&list.hidden)suggest()
   const options=list.children
   if(!options.length||!options[0].onclick)return
   if(event.key==='Enter'){
     event.preventDefault()
     options[Math.max(active,0)].click()
   }else if(step){
     event.preventDefault()
     active=active<0?(step===1?0:options.length-1):(active+step+options.length)%options.length
     for(const option of options)option.setAttribute('aria-selected',String(option===options[active]))
     courseFilter.setAttribute('aria-activedescendant',options[active].id)
   }
 }
 sectionFilter.onchange=render
}

const semesterCatalog={
  "general": [
    "ENGL 1101|English Composition I",
    "ENGL 1102|English Composition II",
    "HIST 2112|United States since 1877",
    "POL 1101|American Government",
    "APPH 1040|The Scientific Foundations of Health",
    "ECON 2106|Principles of Microeconomics"
  ],
  "mechanical engineering": [
    "ME 1670|Engineering Graphics and Design",
    "ME 2016|Computing Techniques",
    "ME 2110|Creative Decisions and Design",
    "ME 2202|Dynamics of Rigid Bodies",
    "COE 2001|Statics",
    "ME 3322|Thermodynamics",
    "ME 3340|Fluid Dynamics",
    "MATH 3670|Probability and Statistics"
  ],
  "electrical engineering": [
    "ECE 2020|Digital System Design",
    "ECE 2026|Introduction to Signal Processing",
    "ECE 2040|Circuit Analysis",
    "ECE 2031|Digital Design Laboratory",
    "ECE 3040|Microelectronic Circuits",
    "ECE 3025|Electromagnetics"
  ],
  "aerospace engineering": [
    "AE 1601|Introduction to Aerospace Engineering",
    "AE 2010|Thermodynamics and Fluids",
    "AE 2020|Low Speed Aerodynamics",
    "AE 2220|Aerospace Fundamentals",
    "AE 3030|Aerodynamics",
    "COE 2001|Statics"
  ],
  "business": [
    "MGT 2106|Legal Aspects of Business",
    "MGT 2200|Information Technology Management",
    "MGT 3000|Financial Accounting",
    "MGT 3101|Organizational Behavior",
    "MGT 3300|Marketing Management",
    "MGT 3062|Financial Management"
  ],
  "film": [
    "FILM 1100|Introduction to Film",
    "FILM 2010|Screenwriting",
    "FILM 2200|Cinematography",
    "FILM 2400|Sound Design",
    "FILM 3010|Documentary Production",
    "FILM 3200|Film Editing"
  ],
  "computer science": [
    "CS 1331|Introduction to Object-Oriented Programming",
    "CS 1332|Data Structures and Algorithms",
    "CS 2050|Introduction to Discrete Mathematics",
    "CS 2110|Computer Organization",
    "CS 2340|Objects and Design",
    "CS 3600|Introduction to Artificial Intelligence"
  ]
}

const demoStudents=new Set(['Ethan Brooks','Maya Chen','Arjun Mehta','Olivia Reed','Noah Davis','Sofia Patel','Lucas Miller','Nina Ellis','Alex Morgan','Ziwon Yoon'])
function populateDemoCourses(snapshot){
 for(const p of snapshot.people||[]){
   if(p.id===snapshot.viewer||p.stage==='Professor'||!(p.demo===true||demoStudents.has(p.name)))continue
   const saved=semesterCourses(p.current)
   if(saved.length>=4&&saved.every(c=>c.code&&c.title&&c.section))continue
   const major=matchmaking.major(p.major)
   const pool=semesterCatalog[major==='ece'||major==='computer engineering'?'electrical engineering':major]||semesterCatalog['mechanical engineering']
   // Seed by member so the same schedule survives refreshes and filtering.
   let seed=Number(p.id)+1
   for(const ch of p.name)seed=Math.imul(seed^ch.charCodeAt(0),16777619)
   function pick(size){
     seed=(Math.imul(seed,1664525)+1013904223)>>>0
     return Math.floor(seed/4294967296*size)
   }
   function sample(values,count){
     const remaining=values.slice()
     return Array.from({length:count},()=>remaining.splice(pick(remaining.length),1)[0])
   }
   const mechanical=pool===semesterCatalog['mechanical engineering']
   const core=mechanical?pool.filter(value=>/^(ME 3340|MATH 3670)\|/.test(value)):[]
   const selected=[...core,...sample(pool.filter(value=>!core.includes(value)),3+pick(2)-core.length),...sample(semesterCatalog.general,1+pick(2))]
   p.current=selected.map(value=>{
     const [code,title]=value.split('|')
     return courseLabel({code,title,section:'ABCDEFGH'[pick(8)]})
   }).join('; ')
 }
}
function courseDetails(person){
 const rows=semesterCourses(person.current).filter(c=>c.code).map(c=>
   `<div class="course-detail"><strong>${escape([c.code,c.section].filter(Boolean).join(' '))}</strong>${c.title?' - '+escape(c.title):''}</div>`
 ).join('')
 const empty=person.id===viewer?'<button class="outline" onclick="edit();dialog.querySelector(\'.course-row input\').focus()">Add courses</button>':'<small>No courses listed</small>'
 return '<section class="detail"><b>Courses for Spring 2027</b>'+(rows||empty)+'</section>'
}
