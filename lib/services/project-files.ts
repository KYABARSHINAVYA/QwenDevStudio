import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { getProjectById } from '@/lib/services/project';
import { getSupabaseServiceClient, isSupabaseConfigured } from '@/lib/supabase/server';
import type { ProjectFileMetadata } from '@/types/cloud';

const STORAGE_BUCKET = process.env.SUPABASE_PROJECT_FILES_BUCKET || 'project-files';

function checksum(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function resolveProjectFile(projectId: string, relativePath: string) {
  const project = await getProjectById(projectId);
  if (!project?.repoPath) throw new Error('Project not found');

  const repoPath = path.resolve(project.repoPath);
  const absolutePath = path.resolve(repoPath, relativePath);
  const relative = path.relative(repoPath, absolutePath);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('File path is outside the project workspace');
  }

  return { project, repoPath, absolutePath, relativePath: relative.replace(/\\/g, '/') };
}

export async function indexProjectFile(projectId: string, relativePath: string): Promise<ProjectFileMetadata> {
  const resolved = await resolveProjectFile(projectId, relativePath);
  const buffer = await fs.readFile(resolved.absolutePath);
  const stat = await fs.stat(resolved.absolutePath);
  const metadata: ProjectFileMetadata = {
    projectId,
    path: resolved.relativePath,
    sizeBytes: stat.size,
    checksum: checksum(buffer),
    updatedAt: stat.mtime.toISOString(),
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServiceClient();
    // TODO: Enable RLS policies from supabase/schema.sql before exposing user-scoped metadata.
    await supabase.from('project_files').upsert({
      project_id: projectId,
      path: metadata.path,
      size_bytes: metadata.sizeBytes,
      checksum: metadata.checksum,
      updated_at: metadata.updatedAt,
    });
  }

  return metadata;
}

export async function uploadProjectFileToStorage(projectId: string, relativePath: string): Promise<ProjectFileMetadata> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase service credentials are not configured.');
  }

  const resolved = await resolveProjectFile(projectId, relativePath);
  const buffer = await fs.readFile(resolved.absolutePath);
  const storagePath = `${projectId}/${resolved.relativePath}`;
  const supabase = getSupabaseServiceClient();

  const upload = await supabase.storage.from(STORAGE_BUCKET).upload(storagePath, buffer, {
    upsert: true,
    contentType: 'application/octet-stream',
  });

  if (upload.error) {
    throw upload.error;
  }

  const metadata = await indexProjectFile(projectId, relativePath);
  metadata.storageBucket = STORAGE_BUCKET;
  metadata.storagePath = storagePath;

  await supabase.from('project_files').upsert({
    project_id: projectId,
    path: metadata.path,
    size_bytes: metadata.sizeBytes,
    checksum: metadata.checksum,
    storage_bucket: STORAGE_BUCKET,
    storage_path: storagePath,
    updated_at: metadata.updatedAt,
  });

  return metadata;
}
