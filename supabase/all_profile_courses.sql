-- One-time course assignment. Private backup also prevents reruns replacing edits.
begin;
create table if not exists biglittle.semester_seed_backup (
  member integer primary key references public.people(id) on delete cascade,
  previous jsonb, assigned text not null
);
revoke all on biglittle.semester_seed_backup from public,anon,authenticated;
do $seed$
declare
  person record;
  pool text[];
  core text[] := array[
    'ENGL 1101|English Composition I','ENGL 1102|English Composition II',
    'HIST 2112|United States since 1877','POL 1101|American Government',
    'APPH 1040|The Scientific Foundations of Health','ECON 2106|Principles of Microeconomics'];
  total int;
  schedule text;
begin
  for person in select id, lower(trim(profile->>'major')) as major, profile->'current' as previous
    from public.people p where not exists
      (select 1 from biglittle.semester_seed_backup b where b.member=p.id)
    order by id for update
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
      else array['MATH 1551|Differential Calculus','CS 1301|Introduction to Computing',
        'PSYC 1101|General Psychology','BIOL 1107|Principles of Biology',
        'MATH 1553|Linear Algebra','PHYS 2211|Physics I'] end;
    total := 4 + floor(random()*3)::int;
    select string_agg(replace(c,'|',' · ') || ' · Section ' || chr(65+floor(random()*8)::int),'; ' order by priority)
      into schedule from (
        (select c,1 priority from unnest(pool) c order by random() limit least(total-1,4))
        union all
        (select c,2 from unnest(core) c order by random() limit greatest(total-4,1))
      ) courses;
    insert into biglittle.semester_seed_backup values(person.id,person.previous,schedule);
    update public.people set profile=jsonb_set(coalesce(profile,'{}'::jsonb),'{current}',to_jsonb(schedule))
      where id=person.id;
  end loop;
  if exists(select 1 from public.people p left join biglittle.semester_seed_backup b on b.member=p.id
    where b.member is null or cardinality(string_to_array(b.assigned,'; ')) not between 4 and 6)
    then raise exception 'Course generation failed'; end if;
end
$seed$;
commit;
select cardinality(string_to_array(profile->>'current','; ')) as courses,count(*) as profiles
from public.people group by 1 order by 1;
