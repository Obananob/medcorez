-- Remove super admin from the organization profile so they have a clean super-admin-only account
DELETE FROM public.user_roles WHERE user_id = 'abb5f089-3548-46d0-a28f-3175193fe7b4';
DELETE FROM public.staff WHERE user_id = 'abb5f089-3548-46d0-a28f-3175193fe7b4';
DELETE FROM public.profiles WHERE id = 'abb5f089-3548-46d0-a28f-3175193fe7b4';