-- NFSNL 工具箱 · 跨设备同步（Supabase 版）
-- 在 Supabase 后台「SQL Editor」里整段粘贴、点 Run，执行一次即可（重复执行也没关系）。
--
-- 一个「同步码」对应一份进度，按条存：一条 = 一个本地存储键（或其中一辆车），值是 JSON。
-- 每条记服务器收到它的时间 t（毫秒），两台设备改同一条时后到的为准。
-- 表本身对外不可读写（打开了行级安全、没有任何策略）；网页只能调用下面两个函数，
-- 而且必须给出同步码，只能读写那一份。

create table if not exists public.sync_items (
  code text   not null,
  id   text   not null,
  t    bigint not null,
  v    jsonb,
  primary key (code, id)
);
alter table public.sync_items enable row level security;
revoke all on table public.sync_items from anon, authenticated;

-- 读：t > since 的条目 → { now, items: { id: { t, v } } }（v 为 null 表示已删除）
create or replace function public.sync_get(p_code text, p_since bigint default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_code is null or p_code !~ '^[2-9A-HJ-NP-Z]{16}$' then
    raise exception 'bad code';
  end if;
  return jsonb_build_object(
    'now', (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'items', coalesce((
      select jsonb_object_agg(s.id, jsonb_build_object('t', s.t, 'v', s.v))
      from public.sync_items s
      where s.code = p_code and s.t > coalesce(p_since, 0)
    ), '{}'::jsonb)
  );
end;
$$;

-- 写：{ id: 值 或 null } → 写入（t = 服务器时间），返回 { now, t, items: 写入后的全部条目 }
create or replace function public.sync_put(p_code text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  now_t bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  rec record;
  n int;
begin
  if p_code is null or p_code !~ '^[2-9A-HJ-NP-Z]{16}$' then
    raise exception 'bad code';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'object' then
    raise exception 'items missing';
  end if;
  if octet_length(p_items::text) > 65536 then
    raise exception 'too large';
  end if;
  if (select count(*) from jsonb_object_keys(p_items)) > 600 then
    raise exception 'too many items';
  end if;

  for rec in select key, value from jsonb_each(p_items) loop
    if rec.key !~ '^[A-Za-z0-9_]{1,40}(/[A-Za-z0-9_.:-]{1,60})?$' then
      raise exception 'bad item id';
    end if;
    if octet_length(rec.value::text) > 16384 then
      raise exception 'item too large';
    end if;
    insert into public.sync_items (code, id, t, v)
    values (p_code, rec.key, now_t, case when jsonb_typeof(rec.value) = 'null' then null else rec.value end)
    on conflict (code, id) do update set t = excluded.t, v = excluded.v;
  end loop;

  select count(*) into n from public.sync_items where code = p_code;
  if n > 1200 then
    raise exception 'too many items';
  end if;

  return jsonb_build_object('now', now_t, 't', now_t, 'items', public.sync_get(p_code, 0) -> 'items');
end;
$$;

revoke all on function public.sync_get(text, bigint) from public;
revoke all on function public.sync_put(text, jsonb) from public;
grant execute on function public.sync_get(text, bigint) to anon, authenticated;
grant execute on function public.sync_put(text, jsonb) to anon, authenticated;
