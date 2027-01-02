-- Faculty directory entry. Do not replace an existing profile or link an account.
begin;
lock table public.people in share row exclusive mode;

with added as (
  insert into public.people (user_id, name, initials, profile)
  select null, 'Lu Gan', 'LG', jsonb_build_object(
    'name', 'Lu Gan',
    'stage', 'Professor',
    'major', 'Aerospace Engineering',
    'bio', 'Lu Gan is an assistant professor of aerospace engineering at Georgia Tech and leads the Lunar Lab. Her team studies how robots can recognize obstacles, estimate their position, and navigate unfamiliar terrain on the ground, in the air, and in space. Her recent work includes predicting whether a two-legged robot can safely cross rough terrain. She teaches flight mechanics and control, with an emphasis on designing and testing control systems. She earned her PhD in robotics at the University of Michigan and completed postdoctoral research at Caltech.',
    'interests', 'Robot Perception, Robot Learning, Autonomous Navigation, Mobile Robotics, Learning-Based Control',
    'skills', 'Computer Vision, Machine Learning, State Estimation, Probabilistic Inference, Control System Design',
    'team', 'Lu’s Navigation and Autonomous Robotics (Lunar) Lab and the Institute for Robotics and Intelligent Machines (IRIM)',
    'website', 'https://ae.gatech.edu/directory/person/lu-gan',
    'roles', '[]'::jsonb,
    'goal', '',
    'current', ''
  )
  where not exists (
    select 1 from public.people
    where lower(trim(name)) = 'lu gan'
       or profile->>'website' = 'https://ae.gatech.edu/directory/person/lu-gan'
  )
  returning id
)
insert into biglittle.activity (member)
select id from added
returning member as added_profile_id;

commit;
