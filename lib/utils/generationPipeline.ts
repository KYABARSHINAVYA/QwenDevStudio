import path from 'path';
import { streamManager } from '@/lib/services/stream';
import { normalizeNextAppFileContent } from '@/lib/utils/nextAppRouter';
import { isAllowedPath, normalizeGeneratedPath, removeDuplicateFiles } from '@/lib/utils/pathValidator';
import { verifyBuild, type BuildVerificationResult } from '@/lib/utils/buildVerifier';
import { validateImports } from '@/lib/utils/importValidator';
import { writeFile } from '@/lib/utils/scaffold';
import { sanitizeCssContent, hasTailwindClassNames } from '@/lib/utils/cssValidator';
import { validateTypeScriptSyntax } from '@/lib/utils/syntaxValidator';
import { validateFeatureCompleteness } from '@/lib/utils/featureValidator';

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface WrittenGeneratedFile {
  absolutePath: string;
  relativePath: string;
  content: string;
}

interface RunGeneratedFilePipelineOptions {
  projectId: string;
  projectPath: string;
  provider: string;
  files: GeneratedFile[];
  requestId?: string;
  maxRetries?: number;
  allowedPathPrefixes?: string[];
  repair?: (input: {
    buildErrors: string;
    affectedFiles: WrittenGeneratedFile[];
    attempt: number;
  }) => Promise<GeneratedFile[]>;
  onFileWritten?: (file: WrittenGeneratedFile) => Promise<void>;
  logger?: (line: string) => void;
}

export interface GeneratedFilePipelineResult {
  success: boolean;
  files: WrittenGeneratedFile[];
  build: BuildVerificationResult;
}

function publish(projectId: string, type: 'build_started' | 'build_success' | 'build_failed' | 'repair_started' | 'repair_finished', data: Record<string, unknown>) {
  streamManager.publish(projectId, { type, data } as any);
}

function logStage(logger: ((line: string) => void) | undefined, stage: string, message: string) {
  const line = `${stage} ${message}`;
  logger?.(line);
  console.log(line);
}

function removeUnneededCssModules(files: GeneratedFile[]): GeneratedFile[] {
  const hasTailwind = files.some((file) => /\.(tsx|jsx)$/.test(file.path) && hasTailwindClassNames(file.content));
  const importsCssModule = files.some(
    (file) => /\.(tsx|ts|jsx|js)$/.test(file.path) && /from\s+['"][^'"]+\.module\.css['"]/.test(file.content)
  );

  if (!hasTailwind || importsCssModule) {
    return files;
  }

  return files.filter((file) => !file.path.endsWith('.module.css'));
}

function normalizeFiles(
  provider: string,
  projectPath: string,
  files: GeneratedFile[],
  allowedPathPrefixes?: string[]
): WrittenGeneratedFile[] {
  return removeDuplicateFiles(removeUnneededCssModules(files)).map((file) => {
    const relativePath = normalizeGeneratedPath(file.path);
    if (!isAllowedPath(relativePath)) {
      throw new Error(`${provider} produced disallowed path after normalization: ${file.path} -> ${relativePath}`);
    }
    if (
      allowedPathPrefixes?.length &&
      !allowedPathPrefixes.some((prefix) => relativePath === prefix.replace(/\/$/, '') || relativePath.startsWith(prefix))
    ) {
      throw new Error(`${provider} produced out-of-scope file: ${relativePath}`);
    }

    const absolutePath = path.resolve(projectPath, relativePath);
    const relativeToProject = path.relative(projectPath, absolutePath);
    if (relativeToProject.startsWith('..') || path.isAbsolute(relativeToProject)) {
      throw new Error(`${provider} tried to write outside the project: ${file.path}`);
    }

    const content = relativePath.endsWith('.css')
      ? sanitizeCssContent(file.content).content
      : normalizeNextAppFileContent(relativePath, file.content);

    return {
      absolutePath,
      relativePath,
      content,
    };
  });
}

function validateSyntax(files: WrittenGeneratedFile[]) {
  const errors: string[] = [];

  for (const file of files) {
    const result = validateTypeScriptSyntax(file.relativePath, file.content);
    if (!result.valid) {
      errors.push(...result.errors);
    }
  }

  return errors;
}

function validateGeneratedFiles(files: WrittenGeneratedFile[]) {
  const errors = validateSyntax(files);
  const featureResult = validateFeatureCompleteness(files);
  if (!featureResult.valid) {
    errors.push(...featureResult.errors);
  }
  return errors;
}

async function writeFiles(
  projectId: string,
  provider: string,
  files: WrittenGeneratedFile[],
  onFileWritten?: (file: WrittenGeneratedFile) => Promise<void>,
  logger?: (line: string) => void
) {
  for (const file of files) {
    logStage(logger, '[PATH_VALIDATION]', `${provider}: writing ${file.relativePath}`);
    await writeFile(file.absolutePath, file.content);
    await onFileWritten?.(file);
  }
}

async function validateWrittenImports(projectPath: string, files: WrittenGeneratedFile[]) {
  const errors: string[] = [];

  for (const file of files) {
    if (!/\.(tsx|ts|jsx|js)$/.test(file.relativePath)) {
      continue;
    }

    const result = await validateImports(file.content, projectPath, file.relativePath);
    if (!result.valid) {
      errors.push(...(result.errors ?? []).map((error) => `${file.relativePath}: ${error}`));
    }
  }

  return errors;
}

function extractBuildErrors(build: BuildVerificationResult): string {
  return build.logs.slice(-120).join('\n');
}

export async function runGeneratedFilePipeline(
  options: RunGeneratedFilePipelineOptions
): Promise<GeneratedFilePipelineResult> {
  const maxRetries = options.maxRetries ?? 3;
  let normalizedFiles = normalizeFiles(
    options.provider,
    options.projectPath,
    options.files,
    options.allowedPathPrefixes
  );
  let allWritten = new Map<string, WrittenGeneratedFile>();

  const initialValidationErrors = validateGeneratedFiles(normalizedFiles);
  if (initialValidationErrors.length > 0) {
    if (!options.repair) {
      return {
        success: false,
        files: [],
        build: {
          success: false,
          logs: initialValidationErrors,
          stdout: '',
          stderr: initialValidationErrors.join('\n'),
        },
      };
    }

    const repairedFiles = await options.repair({
      buildErrors: initialValidationErrors.join('\n'),
      affectedFiles: normalizedFiles,
      attempt: 0,
    });
    normalizedFiles = normalizeFiles(
      options.provider,
      options.projectPath,
      repairedFiles,
      options.allowedPathPrefixes
    );
    const repairedValidationErrors = validateGeneratedFiles(normalizedFiles);
    if (repairedValidationErrors.length > 0) {
      return {
        success: false,
        files: [],
        build: {
          success: false,
          logs: repairedValidationErrors,
          stdout: '',
          stderr: repairedValidationErrors.join('\n'),
        },
      };
    }
  }

  await writeFiles(options.projectId, options.provider, normalizedFiles, options.onFileWritten, options.logger);
  normalizedFiles.forEach((file) => allWritten.set(file.relativePath, file));

  let build: BuildVerificationResult = { success: false, logs: [], stdout: '', stderr: '' };
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    publish(options.projectId, 'build_started', {
      requestId: options.requestId,
      attempt: attempt + 1,
      maxAttempts: maxRetries + 1,
    });
    logStage(options.logger, '[BUILD]', `Starting build verification attempt ${attempt + 1}/${maxRetries + 1}.`);

    const importErrors = await validateWrittenImports(options.projectPath, Array.from(allWritten.values()));
    if (importErrors.length > 0) {
      build = {
        success: false,
        logs: importErrors,
        stdout: '',
        stderr: importErrors.join('\n'),
      };
    } else {
      build = await verifyBuild(options.projectPath, {
      packageJsonChanged: normalizedFiles.some((file) => file.relativePath === 'package.json'),
      logger: options.logger,
      });
    }

    if (build.success) {
      publish(options.projectId, 'build_success', {
        requestId: options.requestId,
        logs: build.logs.slice(-80),
      });
      return {
        success: true,
        files: Array.from(allWritten.values()),
        build,
      };
    }

    const buildErrors = extractBuildErrors(build);
    publish(options.projectId, 'build_failed', {
      requestId: options.requestId,
      errors: buildErrors,
      logs: build.logs.slice(-120),
    });

    if (!options.repair || attempt >= maxRetries) {
      return {
        success: false,
        files: Array.from(allWritten.values()),
        build,
      };
    }

    logStage(options.logger, '[REPAIR]', `Requesting repair attempt ${attempt + 1}/${maxRetries}.`);
    publish(options.projectId, 'repair_started', {
      requestId: options.requestId,
      attempt: attempt + 1,
      errors: buildErrors,
      affectedFiles: normalizedFiles.map((file) => file.relativePath),
    });

    const repairedFiles = await options.repair({
      buildErrors,
      affectedFiles: normalizedFiles,
      attempt: attempt + 1,
    });

    normalizedFiles = normalizeFiles(
      options.provider,
      options.projectPath,
      repairedFiles,
      options.allowedPathPrefixes
    );
    const validationErrors = validateGeneratedFiles(normalizedFiles);
    if (validationErrors.length > 0) {
      const validationBuild = {
        success: false,
        logs: validationErrors,
        stdout: '',
        stderr: validationErrors.join('\n'),
      };
      return {
        success: false,
        files: Array.from(allWritten.values()),
        build: validationBuild,
      };
    }
    await writeFiles(options.projectId, options.provider, normalizedFiles, options.onFileWritten, options.logger);
    normalizedFiles.forEach((file) => allWritten.set(file.relativePath, file));

    publish(options.projectId, 'repair_finished', {
      requestId: options.requestId,
      attempt: attempt + 1,
      files: normalizedFiles.map((file) => file.relativePath),
    });
  }

  return {
    success: false,
    files: Array.from(allWritten.values()),
    build,
  };
}
