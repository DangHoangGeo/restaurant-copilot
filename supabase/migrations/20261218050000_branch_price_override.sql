-- Branches own their prices (01_organization_branch_menu_foundation.md).
--
-- A shared-menu sync used to overwrite every inherited dish with the shared
-- price, silently undoing a branch's own price. price_overridden marks an
-- inherited dish whose base, size or topping prices the branch set; the sync
-- keeps those prices and still refreshes names, descriptions, photos and
-- options. The web branch editor maintains the mark by comparing with the
-- shared dish after each save.
--
-- Additive, default false: older web servers ignore the column and behave as
-- before. Existing branch prices that already differ from the shared price
-- are marked below so the next sync keeps them.

ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS price_overridden boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN public.menu_items.price_overridden IS 'An inherited dish whose base, size or topping prices were set by the branch. Shared-menu syncs keep these prices.';

UPDATE public.menu_items AS mi
SET price_overridden = true
FROM public.organization_menu_items AS omi
WHERE mi.organization_menu_item_id = omi.id
  AND mi.price_overridden = false
  AND mi.price::numeric(12,2) <> omi.price;
