const stages=['Freshman','Sophomore','Junior','Senior','Master’s · Thesis','PhD Student','Professor']
const majors=['Mechanical Engineering','Electrical Engineering','Aerospace Engineering','Business','Film']
const roles=['Offering mentorship','Seeking mentorship','Collaborate']
const profileLinks={website:'Personal website',linkedin:'LinkedIn',scholar:'Google Scholar'}
const projectTags=['Research','Personal project']
const researchTypes=['VIP','Thesis']
function projectCategories(tags){
 const categories=new Set(tags)
 if(researchTypes.some(type=>categories.has(type)))categories.add('Research')
 return [...projectTags,...researchTypes].filter(tag=>categories.has(tag))
}
const fields={
 name:'Name', major:'Major', stage:'Academic stage', goal:'Community activity', ...profileLinks, bio:'Introduction', skills:'Skills', interests:'Fields of interest', completed:'Courses taken', current:'Current courses or training', hobbies:'Hobbies', goals:'Future goals', offer:'I can help with', need:'I’m looking for', team:'Clubs and teams'
}
