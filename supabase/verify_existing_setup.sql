-- READ-ONLY diagnostic. This script does not create, alter, or delete anything.

-- 1) Actual columns and types for the four existing application tables.
select
  table_name,
  ordinal_position,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('profiles', 'pay_periods', 'time_punches', 'time_adjustments')
order by table_name, ordinal_position;

-- 2) Row-Level Security enabled status.
select
  schemaname,
  tablename,
  rowsecurity as rls_enabled
from pg_tables
where schemaname = 'public'
  and tablename in ('profiles', 'pay_periods', 'time_punches', 'time_adjustments')
order by tablename;

-- 3) Existing policies. Review these; do not replace them without understanding
-- the current policy set and testing with employee and administrator accounts.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'pay_periods', 'time_punches', 'time_adjustments')
order by tablename, policyname;
