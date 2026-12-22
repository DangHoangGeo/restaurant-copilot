import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolvePublicRestaurantContext } from "@/lib/server/customer-entry";

/**
 * Customer API: Get tables data by subdomain
 * Returns available tables for booking
 */
export async function GET(req: NextRequest) {
  try {
    const restaurantIdParam = req.nextUrl.searchParams.get("restaurantId");
    let restaurantId = restaurantIdParam;

    if (!restaurantId) {
      const restaurantContext = await resolvePublicRestaurantContext({
        host: req.headers.get("host"),
        orgIdentifier: req.nextUrl.searchParams.get("org"),
        branchCode: req.nextUrl.searchParams.get("branch"),
        subdomain: req.nextUrl.searchParams.get("subdomain"),
      });

      if (!restaurantContext) {
        return NextResponse.json(
          {
            error: "Restaurant not found",
          },
          { status: 404 },
        );
      }

      restaurantId = restaurantContext.restaurant.id;
    }

    if (!restaurantId) {
      return NextResponse.json(
        {
          error: "No restaurant provided",
        },
        { status: 400 },
      );
    }

    // Never return qr_code: whoever holds it can open a seating at that table.
    const { data: tables, error: tablesError } = await supabaseAdmin
      .from("tables")
      .select(
        `
        id,
        name,
        capacity,
        status,
        is_outdoor,
        is_accessible,
        notes
      `,
      )
      .eq("restaurant_id", restaurantId)
      .eq("status", "available") // Only return available tables for customers
      .order("name", { ascending: true });

    if (tablesError) {
      console.error("Error fetching tables:", tablesError);
      return NextResponse.json(
        {
          error: "Failed to load tables",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      tables: tables || [],
    });
  } catch (error) {
    console.error("Unexpected error in customer tables API:", error);
    return NextResponse.json(
      {
        error: "Failed to load tables data",
      },
      { status: 500 },
    );
  }
}
