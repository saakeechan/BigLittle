-- Run after project_expiry.sql. Only unlinked demo profiles and their projects.
-- One-time randomized schedules are preserved on subsequent runs.
begin;
do $demo$
declare
  person record;
  pool text[];
  core text[] := array[
    'ENGL 1101|English Composition I','ENGL 1102|English Composition II',
    'HIST 2112|United States since 1877','POL 1101|American Government',
    'APPH 1040|The Scientific Foundations of Health','ECON 2106|Principles of Microeconomics'];
  total int;
  schedule text;
  project record;
  teammate int;
  slot int;
  accepted jsonb;
begin
  for person in select id, lower(trim(profile->>'major')) as major from public.people
    where user_id is null and coalesce(profile->>'stage','') <> 'Professor'
      and coalesce(profile->>'current','') not like '%Section %' for update
  loop
    pool := case
      when person.major in ('mechanical engineering','me','mechanical','meche','mech e') then array[
        'ME 1670|Engineering Graphics and Design','ME 2016|Computing Techniques',
        'ME 2110|Creative Decisions and Design','ME 2202|Dynamics of Rigid Bodies',
        'COE 2001|Statics','ME 3322|Thermodynamics',
        'ME 3340|Fluid Dynamics','MATH 3670|Probability and Statistics']
      when person.major in ('electrical engineering','ee','electrical','ece','computer engineering') then array[
        'ECE 2020|Digital System Design','ECE 2026|Introduction to Signal Processing',
        'ECE 2040|Circuit Analysis','ECE 2031|Digital Design Laboratory',
        'ECE 3040|Microelectronic Circuits','ECE 3025|Electromagnetics']
      when person.major in ('aerospace engineering','ae','aerospace') then array[
        'AE 1601|Introduction to Aerospace Engineering','AE 2010|Thermodynamics and Fluids',
        'AE 2020|Low Speed Aerodynamics','AE 2220|Aerospace Fundamentals',
        'AE 3030|Aerodynamics','COE 2001|Statics']
      when person.major in ('business','business administration','management') then array[
        'MGT 2106|Legal Aspects of Business','MGT 2200|Information Technology Management',
        'MGT 3000|Financial Accounting','MGT 3101|Organizational Behavior',
        'MGT 3300|Marketing Management','MGT 3062|Financial Management']
      when person.major in ('film','film studies','cinema') then array[
        'FILM 1100|Introduction to Film','FILM 2010|Screenwriting',
        'FILM 2200|Cinematography','FILM 2400|Sound Design',
        'FILM 3010|Documentary Production','FILM 3200|Film Editing']
      when person.major in ('computer science','cs','computing') then array[
        'CS 1331|Introduction to Object-Oriented Programming','CS 1332|Data Structures and Algorithms',
        'CS 2050|Introduction to Discrete Mathematics','CS 2110|Computer Organization',
        'CS 2340|Objects and Design','CS 3600|Introduction to Artificial Intelligence']
      else null end;
    if pool is null then continue; end if;
    total := 4 + floor(random()*3)::int;
    select string_agg(replace(c,'|',' · ') || ' · Section ' || chr(65+floor(random()*8)::int),'; ' order by priority)
      into schedule from (
        (select c,1 priority from unnest(pool) c order by random() limit least(total-1,4))
        union all
        (select c,2 from unnest(core) c order by random() limit greatest(total-4,1))
      ) courses;
    update public.people set profile=jsonb_set(profile,'{current}',to_jsonb(schedule)) where id=person.id;
  end loop;

  -- Fill one available opening per demo pitch. Keep existing applications intact.
  for project in select p.* from biglittle.projects p join public.people host on host.id=p.owner
    where host.user_id is null and not exists (
      select 1 from jsonb_array_elements(p.pitch->'openings') r,
        jsonb_array_elements(r->'applications') a where a->>'demo'='true')
    order by p.id for update of p
  loop
    select ordinality-1 into slot from jsonb_array_elements(project.pitch->'openings') with ordinality r
      where coalesce((r.value->>'filled')::int,0) + (select count(*) from jsonb_array_elements(r.value->'applications') a
        where a->>'status'='Accepted') < (r.value->>'capacity')::int
      order by ordinality limit 1;
    if slot is null then continue; end if;
    select m.id into teammate from public.people m
      where m.user_id is null and m.id<>project.owner and coalesce(m.profile->>'stage','')<>'Professor'
        and not exists (select 1 from jsonb_array_elements(project.pitch->'openings') r,
          jsonb_array_elements(r->'applications') a where (a->>'member')::int=m.id)
      order by exists(select 1 from biglittle.projects owned where owned.owner=m.id) desc,
        -- Give a few members two collaborations before starting another pair.
        (select case count(*) when 1 then 0 when 0 then 1 else count(*) end
           from biglittle.projects other, jsonb_array_elements(other.pitch->'openings') r,
           jsonb_array_elements(r->'applications') a where a->>'demo'='true' and (a->>'member')::int=m.id),
        random() limit 1;
    if teammate is null then continue; end if;
    accepted := jsonb_build_object('member',teammate,'status','Accepted','demo',true,'message','Demo team member');
    update biglittle.projects set version=version+1,
      pitch=jsonb_set(pitch,array['openings',slot::text,'applications'],
        coalesce(pitch->'openings'->slot->'applications','[]'::jsonb) || accepted)
      where id=project.id;
  end loop;
end
$demo$;
commit;
