-- Prevent stale clients from reintroducing the retired profile field.
create function biglittle.strip_legacy_profile_field()
returns trigger language plpgsql set search_path='' as $$
begin
 new.profile := new.profile - 'offer';
 return new;
end
$$;
create trigger strip_legacy_profile_field
before insert or update of profile on public.people
for each row when (new.profile ? 'offer')
execute function biglittle.strip_legacy_profile_field();

update public.people set profile=profile-'offer' where profile ? 'offer';
-- The BEFORE trigger strips legacy keys even when a browser has cached an older editor.
do $$
begin
 if exists(select 1 from public.people where profile ? 'offer') then
   raise exception 'Unexpected legacy key';
 end if;
end $$;
