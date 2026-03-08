-- Fix old UUID-style slugs to human-readable ones
DO $$
DECLARE
  rec RECORD;
  base_slug TEXT;
  new_slug TEXT;
  slug_counter INTEGER;
  slug_exists BOOLEAN;
BEGIN
  FOR rec IN 
    SELECT id, name, slug FROM public.organizations 
    WHERE slug ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  LOOP
    -- Generate slug from name (same logic as register_hospital)
    base_slug := lower(rec.name);
    base_slug := regexp_replace(base_slug, '[^a-z0-9\s]', '', 'g');
    base_slug := regexp_replace(trim(base_slug), '\s+', '-', 'g');
    
    IF base_slug = '' THEN
      base_slug := 'hospital';
    END IF;

    new_slug := base_slug;
    slug_counter := 1;

    LOOP
      SELECT EXISTS (
        SELECT 1 FROM public.organizations WHERE slug = new_slug AND id != rec.id
      ) INTO slug_exists;
      EXIT WHEN NOT slug_exists;
      slug_counter := slug_counter + 1;
      new_slug := base_slug || '-' || slug_counter::text;
    END LOOP;

    UPDATE public.organizations SET slug = new_slug WHERE id = rec.id;
    RAISE NOTICE 'Updated % slug to %', rec.name, new_slug;
  END LOOP;
END $$;