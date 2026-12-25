-- Counts requests so that one visitor can't flood the site (src/lib/services/RateLimiter.ts). All server instances
-- share these counts. `bucket` is a keyed hash, never an address or email. RLS on with no policies, and the function
-- is for the server's secret key only.
create table if not exists public.rate_limits (
    bucket text primary key,
    hits integer not null,
    expires_at timestamptz not null
);
create index if not exists rate_limits_expires on public.rate_limits (expires_at);
alter table public.rate_limits enable row level security;

-- Adds p_amount to a bucket (starting again once its window has passed) and returns the new count.
create or replace function public.hit_rate_limit(p_bucket text, p_window_seconds integer, p_amount integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
    total integer;
begin
    insert into public.rate_limits as r (bucket, hits, expires_at)
    values (p_bucket, greatest(p_amount, 0), now() + make_interval(secs => p_window_seconds))
    on conflict (bucket) do update set
        hits = case when r.expires_at <= now() then greatest(p_amount, 0) else greatest(r.hits + p_amount, 0) end,
        expires_at = case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
    returning r.hits into total;

    if random() < 0.02 then   -- now and then, clear out old counts
        delete from public.rate_limits where bucket in (
            select o.bucket from public.rate_limits o where o.expires_at < now() - interval '1 hour'
            limit 500 for update skip locked);
    end if;
    return total;
end;
$$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;
