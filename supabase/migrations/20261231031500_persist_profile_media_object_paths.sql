alter table public.profiles
  add column if not exists avatar_path text,
  add column if not exists banner_path text;

update public.profiles
set
  avatar_path = case
    when avatar_path is null
      and avatar_url like '%/storage/v1/object/public/profile-media/%'
    then split_part(split_part(avatar_url, '/storage/v1/object/public/profile-media/', 2), '?', 1)
    else avatar_path
  end,
  banner_path = case
    when banner_path is null
      and banner_url like '%/storage/v1/object/public/profile-media/%'
    then split_part(split_part(banner_url, '/storage/v1/object/public/profile-media/', 2), '?', 1)
    else banner_path
  end
where avatar_path is null or banner_path is null;
