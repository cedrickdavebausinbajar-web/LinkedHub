-- Consolidate auth.users profile creation on the LinkedHub-specific trigger.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE OR REPLACE FUNCTION public.handle_new_linkedhub_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  base_candidate text;
  candidate text;
  full_name_value text;
BEGIN
  base_candidate := lower(regexp_replace(
    split_part(coalesce(new.email, ''), '@', 1),
    '[^a-zA-Z0-9_]', '', 'g'
  ));
  IF char_length(base_candidate) < 3 THEN
    base_candidate := 'user';
  END IF;

  candidate := substr(base_candidate, 1, 24);
  full_name_value := coalesce(
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'LinkedHub user'
  );

  BEGIN
    INSERT INTO public.profiles (id, username, full_name, avatar_url, updated_at)
    VALUES (
      new.id, candidate, full_name_value,
      nullif(new.raw_user_meta_data ->> 'avatar_url', ''), now()
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN unique_violation THEN
    candidate := substr(base_candidate, 1, 7) || '_' ||
      substr(replace(new.id::text, '-', ''), 1, 16);
    INSERT INTO public.profiles (id, username, full_name, avatar_url, updated_at)
    VALUES (
      new.id, candidate, full_name_value,
      nullif(new.raw_user_meta_data ->> 'avatar_url', ''), now()
    )
    ON CONFLICT (id) DO NOTHING;
  END;

  RETURN new;
END;
$function$;

DO $block$
DECLARE
  item record;
  base_candidate text;
  candidate text;
BEGIN
  FOR item IN
    SELECT p.id, u.email
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.username IS NULL
  LOOP
    base_candidate := lower(regexp_replace(
      split_part(coalesce(item.email, ''), '@', 1),
      '[^a-zA-Z0-9_]', '', 'g'
    ));
    IF char_length(base_candidate) < 3 THEN
      base_candidate := 'user';
    END IF;
    candidate := substr(base_candidate, 1, 24);

    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.username = candidate AND p.id <> item.id
    ) THEN
      candidate := substr(base_candidate, 1, 7) || '_' ||
        substr(replace(item.id::text, '-', ''), 1, 16);
    END IF;

    UPDATE public.profiles
    SET username = candidate, updated_at = now()
    WHERE id = item.id AND username IS NULL;
  END LOOP;
END;
$block$;
