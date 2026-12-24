-- D-085: the product is a scheduler now, so coaching is off for the businesses that existed before the pivot
-- too (0033 left it on for them). Only the switch changes: their clients, packages and sessions are kept.
UPDATE public.businesses SET coaching_enabled = false WHERE coaching_enabled;
