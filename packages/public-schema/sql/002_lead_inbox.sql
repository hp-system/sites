-- 002 lead inbox — forms from a site into its own public database, pulled by the CRM (D-20261216-SS-1,
-- D-20261020-GT-2, plan-s1-target-architecture-security F4). Applied by `postgres` on each site's database (`pubdb` for
-- HP, `pubdb_<key>` for the others), idempotent; `bin/lead-inbox.sh` puts this site's role names in place of HP's.
--
-- The channel:
--   · the site's leads role (`site_hp_leads`) may only INSERT a row: it cannot read, change or delete one, not even
--     its own, so a broken site can drop in a lead but never read anyone's;
--   · the CRM pulls over WireGuard as `lead_reader`: it reads the rows not taken yet, runs each through the same
--     checks as its API (form gate, consents, contact match, owner), and marks it taken with the result;
--   · 30 days after a row is taken the CRM empties its body (`redacted_at`): the lead lives in the CRM, the copy here
--     is not kept. The row itself stays (R-001), with no personal data.
-- What a row holds: `kind` names the CRM endpoint the body is for, and `body` is exactly what that endpoint takes
-- today (`POST /api/site/inquiry`, `/appointment`, `/property-submission`), so the CRM replays it through the same
-- code. The site is the database itself: each site has its own, so a row cannot claim another site.
-- Never here: member tickets or tokens, passwords, files (owners' files keep the member channel, Q-20261123-SS-1).
-- Rejected: one inbox for all sites in a shared database (a site's role could then write rows for another site, and
-- the site would have to be trusted to say which one it is).
begin;
set local client_min_messages = warning;

create extension if not exists pgcrypto;  -- gen_random_uuid() on postgres < 13; built in on 13+, harmless
create schema if not exists inbox authorization postgres;
revoke all on schema inbox from public;

create table if not exists inbox.lead (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('inquiry', 'appointment', 'property_submission')),
  body         jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 32768),
  client_ip    inet,                                    -- for the CRM's form gate, as the x-forwarded-for of today
  origin       text check (origin is null or (length(origin) <= 200 and origin ~ '^https?://')),
  created_at   timestamptz not null default now(),
  taken_at     timestamptz,                             -- set by the CRM when it has handled the row
  result       text check (result is null or length(result) <= 200),  -- 'ok' or the CRM's refusal reason
  crm_ref      text check (crm_ref is null or length(crm_ref) <= 100), -- the CRM request or property it made
  redacted_at  timestamptz                              -- body emptied by the CRM, 30 days after taken_at
);
create index if not exists lead_open on inbox.lead (created_at) where taken_at is null;

-- The site may not choose these: a new row is always open, unredacted, and stamped now.
create or replace function inbox.lead_guard() returns trigger
language plpgsql security definer set search_path = pg_catalog, inbox as $$
begin
  if new.taken_at is not null or new.result is not null or new.crm_ref is not null or new.redacted_at is not null then
    raise exception 'inbox: a new lead is always open';
  end if;
  new.created_at := now();
  -- a flooding site fills its own inbox, never the disk: past 5000 open rows new ones are refused
  if (select count(*) from inbox.lead where taken_at is null) >= 5000 then
    raise exception 'inbox: too many open leads';
  end if;
  return new;
end $$;
revoke all on function inbox.lead_guard() from public;
drop trigger if exists lead_guard on inbox.lead;
create trigger lead_guard before insert on inbox.lead for each row execute function inbox.lead_guard();

-- The CRM may mark and empty a row, never rewrite what the visitor sent.
create or replace function inbox.lead_keep() returns trigger
language plpgsql security definer set search_path = pg_catalog, inbox as $$
begin
  if new.id <> old.id or new.kind <> old.kind or new.client_ip is distinct from old.client_ip
     or new.origin is distinct from old.origin or new.created_at <> old.created_at then
    raise exception 'inbox: only taken_at, result, crm_ref and redaction change';
  end if;
  if new.body <> old.body and not (new.body = '{}'::jsonb and new.redacted_at is not null) then
    raise exception 'inbox: the body only empties, with redacted_at';
  end if;
  if new.redacted_at is not null then new.client_ip := null; end if;
  return new;
end $$;
revoke all on function inbox.lead_keep() from public;
drop trigger if exists lead_keep on inbox.lead;
create trigger lead_keep before update on inbox.lead for each row execute function inbox.lead_keep();

-- Grants. `site_hp_leads` and `lead_reader` are created by bin/lead-inbox.sh (passwords only in env files, R-015).
grant usage on schema inbox to site_hp_leads, lead_reader;
grant insert (kind, body, client_ip, origin) on inbox.lead to site_hp_leads;
grant select on inbox.lead to lead_reader;
grant update (taken_at, result, crm_ref, body, client_ip, redacted_at) on inbox.lead to lead_reader;

commit;
