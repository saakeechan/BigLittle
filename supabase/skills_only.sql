create or replace function biglittle.embedding_text(profile jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'focus',trim(concat_ws(' ',left(profile->>'interests',300),left(profile->>'skills',250),left(profile->>'bio',700))),
    'need',trim(left(profile->>'need',700)),
    'offer',trim(left(profile->>'skills',250))
  )
$$;

-- Let the existing match signal recovery process pick up stale jobs gradually.
update biglittle.embeddings e set job=gen_random_uuid(),queued_at=now()-interval '6 minutes',
  request_id=null,offer=null
from public.people p where p.id=e.member and trim(p.profile->>'offer')<>'';
