create or replace function biglittle.embedding_text(profile jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'focus',trim(concat_ws(' ',left(profile->>'interests',300),left(profile->>'skills',250),left(profile->>'bio',700))),
    'need',trim(left(profile->>'need',700)),
    'offer',trim(left(profile->>'skills',250))
  )
$$;

-- Refresh only embeddings previously built using the retired profile field.
select biglittle.enqueue_embedding(id)
from public.people where trim(profile->>'offer')<>'';
