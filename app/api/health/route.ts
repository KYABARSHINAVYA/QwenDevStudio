import { createSuccessResponse } from '@/lib/utils/api-response';
import { isSupabaseConfigured } from '@/lib/supabase/server';

export async function GET() {
  return createSuccessResponse({
    ok: true,
    service: 'claudable',
    timestamp: new Date().toISOString(),
    cloudWorkspacesEnabled: process.env.CLOUD_WORKSPACES_ENABLED === 'true',
    supabaseConfigured: isSupabaseConfigured(),
  });
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
