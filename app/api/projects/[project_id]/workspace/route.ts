import { NextRequest } from 'next/server';
import { cloudOrchestrator } from '@/lib/cloud/orchestrator';
import { createErrorResponse, createSuccessResponse, handleApiError } from '@/lib/utils/api-response';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const workspace = await cloudOrchestrator.getWorkspace(project_id);
    return createSuccessResponse({ workspace });
  } catch (error) {
    return handleApiError(error, 'WorkspaceAPI', 'Failed to fetch workspace');
  }
}

export async function POST(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;

    if (process.env.CLOUD_WORKSPACES_ENABLED !== 'true') {
      return createErrorResponse('Cloud workspaces are disabled', undefined, 409);
    }

    const workspace = await cloudOrchestrator.startWorkspace(project_id);
    return createSuccessResponse({ workspace }, 201);
  } catch (error) {
    return handleApiError(error, 'WorkspaceAPI', 'Failed to start workspace');
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    await cloudOrchestrator.stopWorkspace(project_id);
    return createSuccessResponse({ stopped: true });
  } catch (error) {
    return handleApiError(error, 'WorkspaceAPI', 'Failed to stop workspace');
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
