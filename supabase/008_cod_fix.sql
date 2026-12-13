-- 008: codul corului rămâne fix (EMSMAD). Nimeni nu-l mai poate schimba din aplicație.
-- Se rulează o dată în Supabase › SQL Editor (opțional: aplicația oricum nu mai are butoane).
revoke execute on function public.new_choir_code(uuid) from authenticated;
do $$ begin
  revoke execute on function public.set_choir_code(uuid, text) from authenticated;
exception when undefined_function then null; end $$;
