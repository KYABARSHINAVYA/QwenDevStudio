import { NextRequest } from 'next/server';
import { cloudOrchestrator } from '@/lib/cloud/orchestrator';
import { execInWorkspaceContainer, runClaudeCodeInContainer } from '@/lib/cloud/claudeContainer';
import { createErrorResponse, createSuccessResponse, handleApiError } from '@/lib/utils/api-response';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json();

    const workspace =
      (await cloudOrchestrator.getWorkspace(project_id)) ??
      (process.env.CLOUD_WORKSPACES_ENABLED === 'true'
        ? await cloudOrchestrator.startWorkspace(project_id)
        : null);

    if (!workspace) {
      return createErrorResponse('Workspace is not running', undefined, 409);
    }

    if (typeof body.prompt === 'string' && body.prompt.trim()) {
      const result = await runClaudeCodeInContainer(workspace.containerId, body.prompt, {
        projectId: project_id,
        timeoutMs: body.timeoutMs,
      });
      return createSuccessResponse({ result });
    }

    if (!Array.isArray(body.command) || body.command.some((part: unknown) => typeof part !== 'string')) {
      return createErrorResponse('command must be a string array or prompt must be provided', undefined, 400);
    }

    const result = await execInWorkspaceContainer(workspace.containerId, body.command, {
      projectId: project_id,
      timeoutMs: body.timeoutMs,
    });

    return createSuccessResponse({ result });
  } catch (error) {
    return handleApiError(error, 'WorkspaceExecAPI', 'Failed to execute workspace command');
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
