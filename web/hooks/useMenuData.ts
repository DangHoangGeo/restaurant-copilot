'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Category } from '@/shared/types/menu';

interface MenuDataParams {
  restaurantId?: string;
  locale: string;
  sessionId?: string;
  tableId?: string;
}

interface MenuDataResponse {
  categories: Category[];
  popularItems: string[];
  recommendations: string[];
  lastUpdated: string;
}

// Process menu data while preserving customization metadata for menu cards.
const trimMenuItems = (categories: Category[]): Category[] => {
  return categories.map(category => ({
    ...category,
    menu_items: category.menu_items.map(item => ({
      ...item,
    }))
  }));
};

// The menu API is cacheable for a few minutes. When checkout has just
// refused dishes, the next reads must skip the browser's copy or the guest
// keeps seeing what the server already refused.
const FRESH_MENU_WINDOW_MS = 15_000;
let freshMenuUntil = 0;

export function requestFreshMenuData(now: number = Date.now()): void {
  freshMenuUntil = now + FRESH_MENU_WINDOW_MS;
}

export function menuFetchCacheMode(now: number = Date.now()): RequestCache {
  return now < freshMenuUntil ? 'reload' : 'default';
}

// Fetch menu data using existing API endpoints
const fetchMenuData = async (params: MenuDataParams): Promise<MenuDataResponse> => {
  const { restaurantId } = params;
  
  try {
    // Construct query parameters for the menu API
    const searchParams = new URLSearchParams();
    
    if (restaurantId) {
      // If we have restaurantId, use it directly as subdomain for now
      // In real scenarios, you'd need to map restaurantId to subdomain
      searchParams.set('restaurantId', restaurantId);
    }
    
    // Use the full customer menu payload so cards can preview sizes/toppings.
    const menuResponse = await fetch(`/api/v1/customer/menu?${searchParams.toString()}`, {
      method: 'GET',
      cache: menuFetchCacheMode(),
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!menuResponse.ok) {
      throw new Error(`Failed to fetch menu: ${menuResponse.status} ${menuResponse.statusText}`);
    }

    const menuData = await menuResponse.json();
    
    // Transform the API response to match our expected format
    const categories: Category[] = menuData.categories || [];
    
    // Extract all available menu items for recommendations
    const allMenuItems = categories.flatMap(cat => 
      cat.menu_items?.filter(item => item.available) || []
    );

    // Get popular items (items with higher ratings/reviews)
    const popularItems = allMenuItems
      .filter(item => (item.averageRating || 0) > 4.0)
      .sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0))
      .slice(0, 8)
      .map(item => item.id);

    // Get recommendations (for now, use items with recent activity or fallback to popular)
    const recommendations = popularItems.slice(0, 6); // Subset of popular items

    return {
      categories,
      popularItems,
      recommendations,
      lastUpdated: new Date().toISOString()
    };
  } catch (error) {
    console.error('Failed to fetch menu data:', error);
    throw error;
  }
};

export function useMenuData(params: MenuDataParams) {
  const queryClient = useQueryClient();

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching
  } = useQuery({
    queryKey: ['menu', params.restaurantId, params.locale, params.sessionId],
    queryFn: () => fetchMenuData(params),
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes (formerly cacheTime)
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });

  // Prefetch menu item details
  const prefetchItemDetails = async (itemId: string) => {
    return queryClient.prefetchQuery({
      queryKey: ['menu-item', params.restaurantId, itemId],
      queryFn: () => fetchItemDetails(itemId, params.restaurantId),
      staleTime: 5 * 60 * 1000,
    });
  };

  const getItemDetails = async (itemId: string) => {
    return queryClient.fetchQuery({
      queryKey: ['menu-item', params.restaurantId, itemId],
      queryFn: () => fetchItemDetails(itemId, params.restaurantId),
      staleTime: 5 * 60 * 1000,
    });
  };

  // Optimized categories with trimmed data
  const optimizedCategories = useMemo(() => {
    if (!data?.categories) return [];
    return trimMenuItems(data.categories);
  }, [data?.categories]);

  return {
    categories: optimizedCategories,
    popularItems: data?.popularItems || [],
    recommendations: data?.recommendations || [],
    lastUpdated: data?.lastUpdated,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
    prefetchItemDetails,
    getItemDetails
  };
}

// Separate hook for item details (loaded on demand)
const fetchItemDetails = async (itemId: string, restaurantId?: string) => {
  const searchParams = new URLSearchParams();
  if (restaurantId) {
    searchParams.set('restaurantId', restaurantId);
  }

  const response = await fetch(`/api/v1/customer/menu/items/${itemId}?${searchParams.toString()}`, {
    method: 'GET',
    cache: menuFetchCacheMode(),
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to load item details: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return {
    ...data,
    menu_item_sizes: data.menu_item_sizes || [],
    toppings: data.toppings || [],
    fullDescription: data.description_en || data.description_ja || data.description_vi || '',
    nutritionInfo: {},
    allergens: data.tags?.filter((tag: string) => tag.startsWith('allergen:')) || []
  };
};

export function useMenuItemDetails(itemId: string | null) {
  return useQuery({
    queryKey: ['menu-item', itemId],
    queryFn: () => fetchItemDetails(itemId!),
    enabled: !!itemId,
    staleTime: 10 * 60 * 1000, // 10 minutes
  });
}
