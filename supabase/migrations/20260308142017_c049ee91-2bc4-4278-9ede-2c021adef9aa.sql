INSERT INTO public.super_admins (id, email)
VALUES ('abb5f089-3548-46d0-a28f-3175193fe7b4', 'zerosires@gmail.com')
ON CONFLICT (id) DO NOTHING;