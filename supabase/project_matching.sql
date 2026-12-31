-- Cache only the public project text. Reuse the existing text embedding queue.
create function biglittle.project_text(value text) returns text
language sql immutable set search_path='' as $$
 select left(trim(lower(regexp_replace(value,'\s+',' ','g'))),480)
$$;

create function biglittle.project_parts(pitch jsonb)
returns table(role_index bigint, title text, duties text, description text)
language sql immutable set search_path='' as $$
 select o.ordinality-1,biglittle.project_text(o.value->>'title'),
   biglittle.project_text(o.value->>'experience'),biglittle.project_text(pitch->>'description')
 from jsonb_array_elements(pitch->'openings') with ordinality o
$$;

create function biglittle.cache_project_parts() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into biglittle.tag_vectors(tag)
 select distinct part from biglittle.project_parts(new.pitch) r
 cross join lateral unnest(array[r.title,r.duties,r.description]) part
 where part<>'' order by part on conflict do nothing;
 return new;
end $$;
revoke all on function biglittle.cache_project_parts() from public,anon,authenticated;
create trigger cache_project_parts after insert or update of pitch on biglittle.projects
for each row execute function biglittle.cache_project_parts();

insert into biglittle.tag_vectors(tag)
select distinct part from biglittle.projects p cross join lateral biglittle.project_parts(p.pitch) r
cross join lateral unnest(array[r.title,r.duties,r.description]) part
where part<>'' order by part on conflict do nothing;

create function public.biglittle_project_signals() returns jsonb
language sql stable security definer set search_path='' as $$
 with me as (
   select p.id,e.focus,e.offer from public.people p join biglittle.embeddings e on e.member=p.id
   where p.user_id=auth.uid()
 ), parts as (
   select p.id,p.version,r.role_index,r.title,r.duties,r.description
   from biglittle.projects p cross join lateral biglittle.project_parts(p.pitch) r
   where coalesce((p.pitch->>'expiresOn')::date,'infinity'::date)>=(now() at time zone 'UTC')::date
 ), scores as (
   select parts.id,parts.version,role_index,field,
     greatest(1-(me.focus operator(extensions.<=>) v.embedding),
              1-(me.offer operator(extensions.<=>) v.embedding)) score,
     v.embedding is null and value<>'' as pending
   from parts cross join me
   cross join lateral (values ('title',title),('duties',duties),('description',description)) f(field,value)
   left join biglittle.tag_vectors v on v.tag=f.value
 )
 select jsonb_build_object('viewer',(select id from me),'pending',bool_or(pending),
   'roles',jsonb_object_agg(id||':'||version||':'||role_index,signals))
 from (select id,version,role_index,jsonb_object_agg(field,score) signals,bool_or(pending) pending
       from scores group by id,version,role_index) grouped
$$;
revoke all on function public.biglittle_project_signals() from public,anon;
grant execute on function public.biglittle_project_signals() to authenticated;
