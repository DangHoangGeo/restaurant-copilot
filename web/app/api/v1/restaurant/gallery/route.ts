import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";
import { resolveRestaurantSettingsAccess } from "@/lib/server/restaurant-settings-access";

const sortOrderSchema = z.preprocess(
  (value) => {
    if (typeof value === "string" && value.trim() !== "") {
      return Number(value);
    }
    return value;
  },
  z.number().int().min(0).max(10_000),
);

const galleryCreateSchema = z
  .object({
    image_url: z.string().url(),
    caption: z.string().trim().max(500).nullable().optional(),
    alt_text: z.string().trim().min(1).max(250),
    sort_order: sortOrderSchema.optional(),
    is_hero: z.boolean().optional(),
  })
  .strip();

// GET - Fetch all gallery images for a restaurant
export async function GET() {
  const user = await getUserFromRequest();

  if (!user || !user.restaurantId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data: images, error } = await supabaseAdmin
      .from("restaurant_gallery_images")
      .select("*")
      .eq("restaurant_id", user.restaurantId)
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("Error fetching gallery images:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ images });
  } catch (error) {
    console.error("Error in gallery GET:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}

// POST - Create a new gallery image
export async function POST(req: NextRequest) {
  try {
    const protectionError = await protectEndpoint(
      req,
      RATE_LIMIT_CONFIGS.MUTATION,
      "restaurant-gallery",
    );
    if (protectionError) {
      return protectionError;
    }

    const user = await getUserFromRequest();

    if (!user || !user.restaurantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canAccessSettings = await resolveRestaurantSettingsAccess(user);
    if (!canAccessSettings) {
      return NextResponse.json(
        { error: "Forbidden: Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => null);
    const validation = galleryCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "invalid_gallery_image", details: validation.error.flatten() },
        { status: 400 },
      );
    }

    const { image_url, caption, alt_text, sort_order, is_hero } =
      validation.data;

    // If no sort_order provided, get the next available position
    let finalSortOrder = sort_order;
    if (finalSortOrder === undefined) {
      const { data: lastImage } = await supabaseAdmin
        .from("restaurant_gallery_images")
        .select("sort_order")
        .eq("restaurant_id", user.restaurantId)
        .order("sort_order", { ascending: false })
        .limit(1)
        .single();

      finalSortOrder = lastImage ? lastImage.sort_order + 1 : 0;
    }

    const { data: image, error } = await supabaseAdmin
      .from("restaurant_gallery_images")
      .insert({
        restaurant_id: user.restaurantId,
        image_url,
        caption: caption || null,
        alt_text,
        sort_order: finalSortOrder,
        is_hero: is_hero || false,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating gallery image:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await invalidateCustomerPublicCache(user.restaurantId);

    return NextResponse.json({ image }, { status: 201 });
  } catch (error) {
    console.error("Error in gallery POST:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
