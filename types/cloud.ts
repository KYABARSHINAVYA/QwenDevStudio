export type WorkspaceStatus = 'starting' | 'running' | 'stopped' | 'error';

export interface CloudWorkspace {
  projectId: string;
  containerId: string;
  containerName: string;
  workspacePath: string;
  status: WorkspaceStatus;
  image: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContainerCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface ProjectFileMetadata {
  id?: string;
  projectId: string;
  path: string;
  sizeBytes: number;
  checksum?: string | null;
  mimeType?: string | null;
  storageBucket?: string | null;
  storagePath?: string | null;
  updatedAt?: string;
}
