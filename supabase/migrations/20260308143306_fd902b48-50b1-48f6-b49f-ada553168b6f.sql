
-- Reset password for zerosires@gmail.com to 'oyeweso91'
-- This uses Supabase's internal auth schema to update the password
UPDATE auth.users 
SET encrypted_password = crypt('oyeweso91', gen_salt('bf'))
WHERE email = 'zerosires@gmail.com';
