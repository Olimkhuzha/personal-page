-- MercyMed admin panel — migration 3: tighten leftover default permissions
-- Found after applying migrations 1–2 (security advisor + default-privilege check).
--
-- What this does:
--   1. Supabase's own helper public.rls_auto_enable() (it switches RLS on for every new table,
--      added by the "enable RLS automatically" option when the project was created) could be
--      called through the API by anyone. Calling it already fails (it only works as a trigger),
--      but we remove the permission so nobody outside can reach it. The helper keeps working,
--      because the database runs it itself.
--   2. New tables give anonymous visitors and logged-in users four minor table rights by default
--      (TRUNCATE, REFERENCES, TRIGGER, MAINTAIN). The website API can't use them, but we remove
--      them anyway, on all our tables and for every table created later.
--      TRUNCATE in particular would empty a table without checking the security rules.

-- 1. Supabase's auto-RLS helper: only the database itself may run it
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 2. Leftover table rights on our tables
revoke truncate, references, trigger, maintain
  on public.staff, public.page_texts, public.prices, public.promotions, public.team_members,
     public.contact, public.opening_hours, public.section_photos
  from anon, authenticated;

-- ...and for tables created later by the postgres role (our migrations)
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;
