-- Keep the existing role signals and add the strongest interest-tag similarity
-- across the description, title and responsibilities of each individual role.
create or replace function public.biglittle_project_signals()
returns jsonb language sql stable security definer set search_path='' as $$
 with me as (
   select p.id,p.profile->>'interests' as interests,e.focus,e.skills,e.job
   from public.people p left join biglittle.embeddings e on e.member=p.id
   where p.user_id=auth.uid()
 ), interests as (
   select v.embedding
   from me cross join lateral biglittle.tags(me.interests) t
   left join biglittle.tag_vectors v on v.tag=t
 ), parts as (
   select p.id,p.version,r.role_index,r.title,r.duties,r.description
   from biglittle.projects p cross join lateral biglittle.project_parts(p.pitch) r
   where coalesce((p.pitch->>'expiresOn')::date,'infinity'::date)>=(now() at time zone 'UTC')::date
 ), scores as (
   select parts.id,parts.version,role_index,field,
     greatest(1-(me.focus operator(extensions.<=>) v.embedding),
              1-(me.skills operator(extensions.<=>) v.embedding)) score,
     (select max(1-(i.embedding operator(extensions.<=>) v.embedding))
        from interests i) interest,
     v.embedding is null and value<>'' as pending
   from parts cross join me
   cross join lateral (values ('title',title),('duties',duties),('description',description)) f(field,value)
   left join biglittle.tag_vectors v on v.tag=f.value
 ), roles as (
   select id,version,role_index,
     jsonb_object_agg(field,score) || jsonb_build_object('interest',max(interest)) signals,
     bool_or(pending) pending
   from scores group by id,version,role_index
 )
 select jsonb_build_object(
   'viewer',(select id from me),
   'pending',coalesce(bool_or(pending),false) or exists(select from me where job is not null)
     or exists(select from interests where embedding is null),
   'roles',coalesce(jsonb_object_agg(id||':'||version||':'||role_index,signals),'{}'::jsonb))
 from roles
$$;
revoke all on function public.biglittle_project_signals() from public,anon;
grant execute on function public.biglittle_project_signals() to authenticated;
