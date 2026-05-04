import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";
import { resolveRestaurantSettingsAccess } from "@/lib/server/restaurant-settings-access";

const galleryImageIdSchema = z.string().uuid();

const sortOrderSchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim() !== "") {
      return Number(value);
    }
    return value;
  },
  z.number().int().min(0).max(10_000),
);

const galleryUpdateSchema = z
  .object({
    caption: z.string().trim().max(500).nullable().optional(),
    alt_text: z.string().trim().min(1).max(250).optional(),
    sort_order: sortOrderSchema.optional(),
    display_order: sortOrderSchema.optional(),
    is_hero: z.boolean().optional(),
  })
  .strip();

type GalleryImageBranchRow = {
  id: string;
  restaurant_id: string;
};

async function loadGalleryImageBranch(imageId: string): Promise<{
  image: GalleryImageBranchRow | null;
  response: NextResponse | null;
}> {
  const { data, error } = await supabaseAdmin
    .from("restaurant_gallery_images")
    .select("id, restaurant_id")
    .eq("id", imageId)
    .maybeSingle();

  if (error) {
    console.error("Error fetching gallery image:", error);
    return {
      image: null,
      response: NextResponse.json({ error: error.message }, { status: 500 }),
    };
  }

  if (!data) {
    return {
      image: null,
      response: NextResponse.json({ error: "image_not_found" }, { status: 404 }),
    };
  }

  return {
    image: data as GalleryImageBranchRow,
    response: null,
  };
}

// PUT - Update a gallery image
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const protectionError = await protectEndpoint(
      req,
      RATE_LIMIT_CONFIGS.MUTATION,
      "restaurant-gallery-image",
    );
    if (protectionError) {
      return protectionError;
    }

    const user = await getUserFromRequest();
    if (!user || !user.restaurantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const idValidation = galleryImageIdSchema.safeParse(id);

    if (!idValidation.success) {
      return NextResponse.json({ error: "invalid_image_id" }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const validation = galleryUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "invalid_gallery_image", details: validation.error.flatten() },
        { status: 400 },
      );
    }

    const { image, response } = await loadGalleryImageBranch(idValidation.data);
    if (response) {
      return response;
    }

    const restaurantId = image!.restaurant_id;
    const canAccessSettings = await resolveRestaurantSettingsAccess(
      user,
      restaurantId,
    );
    if (!canAccessSettings) {
      return NextResponse.json(
        { error: "Forbidden: Insufficient permissions" },
        { status: 403 },
      );
    }

    const updateData: Record<string, unknown> = {};
    const { caption, alt_text, sort_order, display_order, is_hero } =
      validation.data;
    if (caption !== undefined) updateData.caption = caption;
    if (alt_text !== undefined) updateData.alt_text = alt_text;
    if (sort_order !== undefined) updateData.sort_order = sort_order;
    if (sort_order === undefined && display_order !== undefined) {
      updateData.sort_order = display_order;
    }
    if (is_hero !== undefined) updateData.is_hero = is_hero;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "no_fields_to_update" },
        { status: 400 }
      );
    }

    updateData.updated_at = new Date().toISOString();

    const { data: updatedImage, error } = await supabaseAdmin
      .from("restaurant_gallery_images")
      .update(updateData)
      .eq("id", idValidation.data)
      .eq("restaurant_id", restaurantId)
      .select()
      .single();

    if (error) {
      console.error("Error updating gallery image:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!updatedImage) {
      return NextResponse.json({ error: "image_not_found" }, { status: 404 });
    }

    await invalidateCustomerPublicCache(restaurantId);

    return NextResponse.json({ image: updatedImage });
  } catch (error) {
    console.error("Error in gallery PUT:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

// DELETE - Remove a gallery image
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const protectionError = await protectEndpoint(
      req,
      RATE_LIMIT_CONFIGS.MUTATION,
      "restaurant-gallery-image",
    );
    if (protectionError) {
      return protectionError;
    }

    const user = await getUserFromRequest();
    if (!user || !user.restaurantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const idValidation = galleryImageIdSchema.safeParse(id);

    if (!idValidation.success) {
      return NextResponse.json({ error: "invalid_image_id" }, { status: 400 });
    }

    const { image, response } = await loadGalleryImageBranch(idValidation.data);
    if (response) {
      return response;
    }

    const restaurantId = image!.restaurant_id;
    const canAccessSettings = await resolveRestaurantSettingsAccess(
      user,
      restaurantId,
    );
    if (!canAccessSettings) {
      return NextResponse.json(
        { error: "Forbidden: Insufficient permissions" },
        { status: 403 },
      );
    }

    const { error } = await supabaseAdmin
      .from("restaurant_gallery_images")
      .delete()
      .eq("id", idValidation.data)
      .eq("restaurant_id", restaurantId);

    if (error) {
      console.error("Error deleting gallery image:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await invalidateCustomerPublicCache(restaurantId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error in gallery DELETE:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
