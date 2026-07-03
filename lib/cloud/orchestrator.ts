import fs from 'fs/promises';
import path from 'path';
import { createWorkspace } from '@/lib/cloud/workspace';
import { getOrCreateContainer, stopContainer } from '@/lib/cloud/docker';
import { sessionManager } from '@/lib/cloud/sessionManager';
import { updateProjectStatus } from '@/lib/services/project';
import { logger } from '@/lib/utils/logger';
import type { CloudWorkspace } from '@/types/cloud';

const PROJECTS_DIR = process.env.PROJECTS_DIR || './data/projects';

function resolveWorkspacePath(projectId: string): string {
  return path.resolve(process.cwd(), PROJECTS_DIR, projectId);
}

async function ensureWorkspaceFiles(projectId: string, workspacePath: string) {
  await fs.mkdir(workspacePath, { recursive: true });
  const marker = path.join(workspacePath, '.claudable-workspace.json');
  await fs.writeFile(
    marker,
    `${JSON.stringify({ projectId, managedBy: 'claudable-cloud-orchestrator', updatedAt: new Date().toISOString() }, null, 2)}\n`,
    'utf8'
  );
}

export class CloudOrchestrator {
  async startWorkspace(projectId: string): Promise<CloudWorkspace> {
    const workspacePath = resolveWorkspacePath(projectId);
    await createWorkspace(projectId);
    await ensureWorkspaceFiles(projectId, workspacePath);

    const container = await getOrCreateContainer(projectId, workspacePath);
    sessionManager.createSession(projectId, container.id, workspacePath);
    await updateProjectStatus(projectId, 'running').catch((error) => {
      logger.warn('project.status.update_failed', { projectId, error: String(error) });
    });

    const now = new Date().toISOString();
    return {
      projectId,
      containerId: container.id,
      containerName: container.name,
      workspacePath,
      status: 'running',
      image: process.env.CLOUD_WORKSPACE_IMAGE || 'node:20-bookworm',
      createdAt: now,
      updatedAt: now,
    };
  }

  async getWorkspace(projectId: string): Promise<CloudWorkspace | null> {
    const session = sessionManager.getSession(projectId);
    if (!session) return null;

    return {
      projectId,
      containerId: session.containerId,
      containerName: `claudable-${projectId}`,
      workspacePath: session.workspacePath ?? resolveWorkspacePath(projectId),
      status: 'running',
      image: process.env.CLOUD_WORKSPACE_IMAGE || 'node:20-bookworm',
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.lastActiveAt.toISOString(),
    };
  }

  async stopWorkspace(projectId: string): Promise<void> {
    const session = sessionManager.getSession(projectId);
    if (session) {
      await stopContainer(session.containerId);
      sessionManager.removeSession(projectId);
    }

    await updateProjectStatus(projectId, 'stopped').catch((error) => {
      logger.warn('project.status.update_failed', { projectId, error: String(error) });
    });
  }
}

export const cloudOrchestrator = new CloudOrchestrator();
