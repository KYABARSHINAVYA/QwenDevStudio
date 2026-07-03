import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const PACKAGE_HASH_FILE = path.join('.claudable', 'package.hash');

export interface BuildVerificationResult {
  success: boolean;
  logs: string[];
  stdout: string;
  stderr: string;
}

interface BuildVerifierOptions {
  packageJsonChanged?: boolean;
  logger?: (line: string) => void;
  env?: NodeJS.ProcessEnv;
}

function emit(logs: string[], logger: ((line: string) => void) | undefined, line: string) {
  logs.push(line);
  logger?.(line);
  console.log(line);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function hashFile(filePath: string): Promise<string | null> {
  try {
    const contents = await fs.readFile(filePath);
    return crypto.createHash('sha256').update(contents).digest('hex');
  } catch {
    return null;
  }
}

async function readStoredPackageHash(projectPath: string): Promise<string | null> {
  try {
    return (await fs.readFile(path.join(projectPath, PACKAGE_HASH_FILE), 'utf8')).trim() || null;
  } catch {
    return null;
  }
}

async function writeStoredPackageHash(projectPath: string, hash: string | null): Promise<void> {
  if (!hash) {
    return;
  }
  const target = path.join(projectPath, PACKAGE_HASH_FILE);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, `${hash}\n`, 'utf8');
}

async function runCommand(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  logs: string[],
  logger?: (line: string) => void
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    const collect = (chunk: Buffer | string, stream: 'stdout' | 'stderr') => {
      const text = chunk.toString();
      if (stream === 'stdout') {
        stdout += text;
      } else {
        stderr += text;
      }

      text
        .toString()
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)
        .forEach((line) => {
          logs.push(line);
          logger?.(line);
        });
    };

    child.stdout?.on('data', (chunk) => collect(chunk, 'stdout'));
    child.stderr?.on('data', (chunk) => collect(chunk, 'stderr'));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

export async function verifyBuild(
  projectPath: string,
  options: BuildVerifierOptions = {}
): Promise<BuildVerificationResult> {
  const logs: string[] = [];
  let stdout = '';
  let stderr = '';
  const env: NodeJS.ProcessEnv = { ...process.env, ...options.env, CI: '1' };
  const packageJsonPath = path.join(projectPath, 'package.json');

  const currentPackageHash = await hashFile(packageJsonPath);
  const previousPackageHash = await readStoredPackageHash(projectPath);
  const packageJsonChanged =
    options.packageJsonChanged === true ||
    (currentPackageHash !== null && currentPackageHash !== previousPackageHash);
  const nodeModulesMissing = !(await directoryExists(path.join(projectPath, 'node_modules')));

  if (!(await fileExists(packageJsonPath))) {
    emit(logs, options.logger, '[BUILD] package.json missing; cannot build project.');
    return { success: false, logs, stdout, stderr: 'package.json missing; cannot build project.' };
  }

  if (packageJsonChanged || nodeModulesMissing) {
    emit(
      logs,
      options.logger,
      `[INSTALL] Running npm install (${packageJsonChanged ? 'package.json changed' : 'node_modules missing'}).`
    );
    const installResult = await runCommand(npmCommand, ['install'], projectPath, env, logs, options.logger).catch((error) => {
      emit(logs, options.logger, `[INSTALL] Failed to start npm install: ${error instanceof Error ? error.message : String(error)}`);
      return { code: 1, stdout: '', stderr: error instanceof Error ? error.message : String(error) };
    });
    stdout += installResult.stdout;
    stderr += installResult.stderr;
    if (installResult.code !== 0) {
      emit(logs, options.logger, `[INSTALL] npm install failed with code ${installResult.code}.`);
      return { success: false, logs, stdout, stderr };
    }
    await writeStoredPackageHash(projectPath, currentPackageHash);
  } else {
    emit(logs, options.logger, '[INSTALL] Dependencies unchanged; skipping npm install.');
  }

  emit(logs, options.logger, '[BUILD] Running npm run build.');
  const buildResult = await runCommand(npmCommand, ['run', 'build'], projectPath, env, logs, options.logger).catch((error) => {
    emit(logs, options.logger, `[BUILD] Failed to start build: ${error instanceof Error ? error.message : String(error)}`);
    return { code: 1, stdout: '', stderr: error instanceof Error ? error.message : String(error) };
  });
  stdout += buildResult.stdout;
  stderr += buildResult.stderr;

  if (buildResult.code !== 0) {
    emit(logs, options.logger, `[BUILD] npm run build failed with code ${buildResult.code}.`);
    return { success: false, logs, stdout, stderr };
  }

  emit(logs, options.logger, '[BUILD] Build succeeded.');
  return { success: true, logs, stdout, stderr };
}
