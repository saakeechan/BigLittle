-- Run after skill_vectors.sql. Purpose order is scored in matching.js.
-- Leave old profiles, stored vectors and queued jobs intact. Omitting need
-- also makes older versions of the Edge worker skip that embedding.
create or replace function biglittle.embedding_text(profile jsonb)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'focus',trim(concat_ws(' ',left(profile->>'interests',300),left(profile->>'skills',250),left(profile->>'bio',700))),
    'skills',trim(left(profile->>'skills',250))
  )
$$;

create or replace function public.biglittle_match_signals()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me int;
  person int;
begin
  select id into me from public.people where user_id=auth.uid();
  if me is null then return null; end if;

  -- Retry failed inference for the viewer first, then recover one stale job per visit.
  for person in select member from biglittle.embeddings e
    where job is not null and (
      queued_at<now()-interval '5 minutes'
      or (member=me and queued_at<now()-interval '6 seconds' and exists (
        select 1 from net._http_response r where r.id=e.request_id
          and (r.status_code>=500 or r.error_msg is not null)
      ))
    )
    order by (member=me) desc,queued_at limit 1 for update skip locked
  loop
    perform biglittle.enqueue_embedding(person);
  end loop;

  return (
    select jsonb_build_object(
      'viewer',me,
      'pending',bool_or(mine.job is not null or peer.job is not null),
      'scores',jsonb_object_agg(peer.member,jsonb_build_object(
        'tagGive',biglittle.tag_score(other_person.profile->>'interests',my_person.profile->>'skills'),
        'tagReceive',biglittle.tag_score(my_person.profile->>'interests',other_person.profile->>'skills'),
        'focus',1-(mine.focus operator(extensions.<=>) peer.focus)
      ))
    )
    from biglittle.embeddings mine join biglittle.embeddings peer on mine.member<>peer.member
    join public.people my_person on my_person.id=mine.member
    join public.people other_person on other_person.id=peer.member
    where mine.member=me
  );
end
$$;
revoke all on function public.biglittle_match_signals() from public,anon;
grant execute on function public.biglittle_match_signals() to authenticated;
