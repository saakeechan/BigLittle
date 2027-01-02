const stages=['Freshman','Sophomore','Junior','Senior','Master’s','PhD Student','Professor']
const majors=['Mechanical Engineering','Electrical Engineering','Aerospace Engineering','Business','Film']
const roles=['Offering mentorship','Seeking mentorship','Collaborate','Network']
const legacyGoals={
 'Be a mentor':'Offering mentorship','Find a mentor':'Seeking mentorship',
 'Collaborate on research':'Collaborate','Join or start a project':'Collaborate'
}
function orderedPurposes(profile){
 // Projects can add Collaborate to roles after the profile was saved.
 const choices=(profile.goal||'').split('|').map(goal=>legacyGoals[goal]||goal)
 return [...new Set([...choices,...(profile.roles||[])].filter(role=>roles.includes(role)))]
}
const profileLinks={website:'Personal website',linkedin:'LinkedIn',scholar:'Google Scholar'}
const projectTags=['Research','Personal project']
const researchTypes=['VIP','Thesis']
function projectCategories(tags){
 const categories=new Set(tags)
 if(researchTypes.some(type=>categories.has(type)))categories.add('Research')
 return [...projectTags,...researchTypes].filter(tag=>categories.has(tag))
}
const fields={
 name:'Name', major:'Major', stage:'Academic stage', goal:'Purpose', ...profileLinks, bio:'Introduction', skills:'Skills', interests:'Fields of interest', /* completed:'Courses taken', */ current:'Courses for Spring 2027', hobbies:'Hobbies', goals:'Future goals', team:'Clubs and teams'
}
