import Dockerode from 'dockerode';
import { logger } from '@/lib/utils/logger';
import type { ContainerCommandResult } from '@/types/cloud';

const docker =
  process.platform === 'win32'
    ? new Dockerode({ socketPath: '//./pipe/dockerDesktopLinuxEngine' })
    : new Dockerode();

function collectExecStream(stream: NodeJS.ReadableStream): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';

    stream.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
    });

    stream.on('error', reject);
    stream.on('end', () => resolve({ stdout, stderr }));
    stream.on('close', () => resolve({ stdout, stderr }));
  });
}

export async function execInWorkspaceContainer(
  containerId: string,
  command: string[],
  options: { env?: string[]; cwd?: string; timeoutMs?: number; projectId?: string } = {}
): Promise<ContainerCommandResult> {
  const container = docker.getContainer(containerId);
  const exec = await container.exec({
    Cmd: command,
    WorkingDir: options.cwd ?? '/workspace',
    Env: options.env,
    AttachStdout: true,
    AttachStderr: true,
  });

  logger.info('container.exec.started', {
    service: 'cloud-workspace',
    projectId: options.projectId,
    containerId,
    command: command.join(' '),
  });

  const stream = (await exec.start({ hijack: false, stdin: false })) as unknown as NodeJS.ReadableStream;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`Container command timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  const output = await Promise.race([collectExecStream(stream), timeout]);
  const inspect = await exec.inspect();
  const exitCode = inspect.ExitCode ?? 1;

  logger.info('container.exec.finished', {
    service: 'cloud-workspace',
    projectId: options.projectId,
    containerId,
    exitCode,
  });

  return {
    exitCode,
    stdout: output.stdout,
    stderr: output.stderr,
  };
}

export async function runClaudeCodeInContainer(
  containerId: string,
  prompt: string,
  options: { projectId?: string; timeoutMs?: number } = {}
): Promise<ContainerCommandResult> {
  // TODO: Inject ANTHROPIC_API_KEY or a Claude-compatible gateway secret through the orchestrator.
  return execInWorkspaceContainer(
    containerId,
    ['bash', '-lc', `claude --print ${JSON.stringify(prompt)}`],
    {
      projectId: options.projectId,
      timeoutMs: options.timeoutMs ?? 300_000,
    }
  );
}
