-- ONE-TIME FIRST-ADMIN SETUP
-- First create the trusted administrator's Auth user in Supabase Dashboard:
-- Authentication > Users > Add user > Create new user.
-- Then replace the three values below and run this script in SQL Editor.
-- Do not use this script to promote an ordinary employee.

DO $$
DECLARE
  v_admin_email text := lower('REPLACE_WITH_ADMIN_EMAIL');
  v_first_name text := 'REPLACE_WITH_FIRST_NAME';
  v_last_name text := 'REPLACE_WITH_LAST_NAME';
  v_auth_user_id uuid;
BEGIN
  IF v_admin_email LIKE 'replace_with_%' OR v_first_name LIKE 'REPLACE_%' OR v_last_name LIKE 'REPLACE_%' THEN
    RAISE EXCEPTION 'Edit the administrator email and name placeholders before running this script.';
  END IF;

  SELECT id INTO v_auth_user_id
  FROM auth.users
  WHERE lower(email) = v_admin_email
  LIMIT 1;

  IF v_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'No Supabase Auth user exists for %. Create the Auth user first.', v_admin_email;
  END IF;

  INSERT INTO public.profiles (
    id, first_name, last_name, email, role,
    employee_number, annual_salary, fte, active
  ) VALUES (
    v_auth_user_id, v_first_name, v_last_name, v_admin_email, 'admin',
    NULL, 0, 1.000, true
  )
  ON CONFLICT (id) DO UPDATE SET
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    email = EXCLUDED.email,
    role = 'admin',
    active = true,
    updated_at = now();
END $$;

-- Verify the administrator profile:
SELECT id, first_name, last_name, email, role, active
FROM public.profiles
WHERE lower(email) = lower('REPLACE_WITH_ADMIN_EMAIL');
