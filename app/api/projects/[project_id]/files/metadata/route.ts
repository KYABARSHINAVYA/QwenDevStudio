import { NextRequest } from 'next/server';
import { indexProjectFile, uploadProjectFileToStorage } from '@/lib/services/project-files';
import { createErrorResponse, createSuccessResponse, handleApiError } from '@/lib/utils/api-response';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json();
    const filePath = typeof body.path === 'string' ? body.path : '';

    if (!filePath) {
      return createErrorResponse('path is required', undefined, 400);
    }

    const metadata = body.upload === true
      ? await uploadProjectFileToStorage(project_id, filePath)
      : await indexProjectFile(project_id, filePath);

    return createSuccessResponse({ metadata });
  } catch (error) {
    return handleApiError(error, 'ProjectFileMetadataAPI', 'Failed to persist file metadata');
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
