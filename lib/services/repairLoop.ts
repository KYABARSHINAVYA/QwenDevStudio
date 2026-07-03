import { streamManager } from '@/lib/services/stream';
import { previewManager } from '@/lib/services/preview';
import { verifyBuild, type BuildVerificationResult } from '@/lib/utils/buildVerifier';
import { normalizeNextAppRouterFiles } from '@/lib/utils/nextAppRouter';

export type ProjectExecutor = (
  projectId: string,
  projectPath: string,
  instruction: string,
  model: string,
  sessionIdOrRequestId?: string,
  requestId?: string
) => Promise<void>;

export interface RepairProjectOptions {
  projectId: string;
  projectPath: string;
  repoPath: string;
  instruction: string;
  model: string;
  requestId?: string;
  executor: ProjectExecutor;
  sessionId?: string;
  isInitialPrompt: boolean;
  maxRetries?: number;
}

type PipelineEvent =
  | 'build_started'
  | 'build_success'
  | 'build_failed'
  | 'repair_started'
  | 'repair_finished'
  | 'preview_started';

function publishPipelineEvent(projectId: string, type: PipelineEvent, data: Record<string, unknown>) {
  streamManager.publish(projectId, { type, data } as any);
}

function extractBuildErrors(build: BuildVerificationResult): string {
  return build.stderr || build.logs.slice(-120).join('\n');
}

async function invokeExecutor(
  options: RepairProjectOptions,
  instruction: string
) {
  if (options.isInitialPrompt) {
    await options.executor(
      options.projectId,
      options.projectPath,
      instruction,
      options.model,
      options.requestId
    );
    return;
  }

  await options.executor(
    options.projectId,
    options.projectPath,
    instruction,
    options.model,
    options.sessionId,
    options.requestId
  );
}

export async function retryBuild(options: RepairProjectOptions, attempt: number, maxAttempts: number) {
  const log = (line: string) => {
    console.log(line);
    streamManager.publish(options.projectId, {
      type: 'status',
      data: {
        status: 'build',
        message: line,
        requestId: options.requestId,
      },
    });
  };

  await normalizeNextAppRouterFiles(options.repoPath, (message) => log(`[PATH_VALIDATION] ${message}`));
  publishPipelineEvent(options.projectId, 'build_started', {
    requestId: options.requestId,
    attempt,
    maxAttempts,
  });

  return verifyBuild(options.repoPath, { logger: log });
}

export async function repairFailedFiles(
  options: RepairProjectOptions,
  buildErrors: string,
  attempt: number
) {
  publishPipelineEvent(options.projectId, 'repair_started', {
    requestId: options.requestId,
    attempt,
    errors: buildErrors,
  });

  const repairPrompt = `
Build failed:

${buildErrors}

Fix only failing files.
Do not regenerate entire project.
Return JSON only.

Expected shape:
{
  "files": []
}
`.trim();

  await invokeExecutor(options, repairPrompt);
  publishPipelineEvent(options.projectId, 'repair_finished', {
    requestId: options.requestId,
    attempt,
  });
}

export async function repairProject(options: RepairProjectOptions) {
  const maxRetries = options.maxRetries ?? 3;
  const maxAttempts = maxRetries + 1;

  await invokeExecutor(options, options.instruction);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const build = await retryBuild(options, attempt, maxAttempts);

    if (build.success) {
      publishPipelineEvent(options.projectId, 'build_success', {
        requestId: options.requestId,
        logs: build.logs.slice(-80),
      });
      publishPipelineEvent(options.projectId, 'preview_started', {
        requestId: options.requestId,
        message: 'Starting preview server.',
      });

      const preview = await previewManager.start(options.projectId);
      streamManager.publish(options.projectId, { type: 'preview', data: { url: preview.url ?? undefined } });
      streamManager.publish(options.projectId, { type: 'preview_success', data: { message: 'Preview is ready' } });
      return { success: true, build };
    }

    const errors = extractBuildErrors(build);
    publishPipelineEvent(options.projectId, 'build_failed', {
      requestId: options.requestId,
      errors,
      logs: build.logs.slice(-120),
    });

    if (attempt > maxRetries) {
      streamManager.publish(options.projectId, {
        type: 'preview_error',
        data: {
          severity: 'error',
          message: errors || 'Build failed after repair attempts.',
        },
      });
      return { success: false, build };
    }

    await repairFailedFiles(options, errors, attempt);
  }

  return {
    success: false,
    build: { success: false, logs: [], stdout: '', stderr: 'Build failed after repair attempts.' },
  };
}
