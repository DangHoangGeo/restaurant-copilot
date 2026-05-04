import { NextRequest, NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/server/getUserFromRequest';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { protectEndpoint, RATE_LIMIT_CONFIGS } from '@/lib/server/rateLimit';
import { resolveRestaurantSettingsAccess } from '@/lib/server/restaurant-settings-access';
import {
  detectImageMimeType,
  getSafeLogoExtension,
  isAllowedLogoMimeType,
} from '@/lib/utils/branding-assets';

/**
 * API endpoint for uploading media files during onboarding
 * POST /api/v1/upload/media
 */
export async function POST(request: NextRequest) {
  const protectionError = await protectEndpoint(
    request,
    RATE_LIMIT_CONFIGS.UPLOAD,
    'upload-media',
  );
  if (protectionError) {
    return protectionError;
  }

  const user = await getUserFromRequest();

  if (!user || !user.restaurantId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const canAccessSettings = await resolveRestaurantSettingsAccess(user);
  if (!canAccessSettings) {
    return NextResponse.json(
      { error: 'Forbidden: Insufficient permissions' },
      { status: 403 },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const type = formData.get('type') as string;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (!['logo', 'owner-photo', 'gallery'].includes(type)) {
      return NextResponse.json({ error: 'Invalid file type' }, { status: 400 });
    }

    // Validate file size (5MB limit)
    if (file.size <= 0) {
      return NextResponse.json({ error: 'Invalid file' }, { status: 400 });
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large' }, { status: 400 });
    }

    // Convert File to ArrayBuffer and detect the real MIME type from bytes.
    const arrayBuffer = await file.arrayBuffer();
    const buffer = new Uint8Array(arrayBuffer);
    const detectedMimeType = detectImageMimeType(buffer);

    if (!detectedMimeType || !isAllowedLogoMimeType(detectedMimeType)) {
      return NextResponse.json({ error: 'Invalid file format' }, { status: 400 });
    }

    // Generate file path based on type
    const fileExtension = getSafeLogoExtension(file.name, detectedMimeType);
    const timestamp = Date.now();
    let filePath: string;

    switch (type) {
      case 'logo':
        filePath = `restaurants/${user.restaurantId}/onboarding/logo_${timestamp}.${fileExtension}`;
        break;
      case 'owner-photo':
        filePath = `restaurants/${user.restaurantId}/onboarding/owner_${timestamp}.${fileExtension}`;
        break;
      case 'gallery':
        filePath = `restaurants/${user.restaurantId}/onboarding/gallery_${timestamp}.${fileExtension}`;
        break;
      default:
        throw new Error('Invalid file type');
    }

    // Upload to Supabase Storage
    const { data, error } = await supabaseAdmin.storage
      .from('restaurant-uploads')
      .upload(filePath, buffer, {
        contentType: detectedMimeType,
        upsert: true,
      });

    if (error) {
      console.error('Supabase upload error:', error);
      throw error;
    }

    // Get public URL
    const { data: urlData } = supabaseAdmin.storage
      .from('restaurant-uploads')
      .getPublicUrl(data.path);

    return NextResponse.json({ 
      url: urlData.publicUrl,
      path: data.path 
    });

  } catch (error) {
    console.error('Media upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload file' },
      { status: 500 }
    );
  }
}
