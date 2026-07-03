import fs from 'fs/promises';
import path from 'path';
import { ensureClientDirective } from '@/lib/utils/clientComponentValidator';
import { cleanupGeneratedCode } from '@/lib/utils/generatedCodeCleanup';
import { normalizeGeneratedPath } from '@/lib/utils/pathValidator';

const FORBIDDEN_BASENAMES = new Set(['_app.tsx', '_document.tsx', 'next.config.ts']);

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').trim();
}

function stripLeadingRelative(filePath: string): string {
  return filePath.replace(/^\.\//, '').replace(/^\/+/, '');
}

export function normalizeNextAppPath(filePath: string): string {
  return normalizeGeneratedPath(stripLeadingRelative(toPosixPath(filePath)));
}

export function normalizeNextAppFileContent(filePath: string, content: string): string {
  let nextContent = content
    .replace(/(['"])next\/router\1/g, '$1next/navigation$1')
    .replace(/^\s*import\s+Head\s+from\s+['"]next\/head['"];\s*\r?\n?/gm, '')
    .replace(/<Head\b[^>]*>[\s\S]*?<\/Head>/g, '');

  if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
    nextContent = ensureClientDirective(nextContent);
  }

  if (/\.(tsx|ts|jsx|js)$/.test(filePath)) {
    nextContent = cleanupGeneratedCode(nextContent);
  }

  return nextContent;
}

export function normalizeGeneratedNextAppFile(
  provider: string,
  projectPath: string,
  filePath: string,
  content: string
): { absolutePath: string; relativePath: string; content: string } {
  const rawPath = toPosixPath(filePath);
  if (!rawPath || path.isAbsolute(rawPath) || /^[A-Za-z]:\//.test(rawPath)) {
    throw new Error(`${provider} returned an absolute or empty file path: ${filePath}`);
  }

  const stripped = stripLeadingRelative(rawPath);
  const relativePath = normalizeNextAppPath(stripped);
  const pathSegments = relativePath.split('/').filter(Boolean);

  const basename = pathSegments.at(-1);
  if (basename && FORBIDDEN_BASENAMES.has(basename)) {
    throw new Error(`${provider} returned a forbidden Next.js file: ${filePath}`);
  }

  const absolutePath = path.resolve(projectPath, relativePath);
  const relativeToProject = path.relative(projectPath, absolutePath);
  if (relativeToProject.startsWith('..') || path.isAbsolute(relativeToProject)) {
    throw new Error(`${provider} tried to write outside the project: ${filePath}`);
  }

  return {
    absolutePath,
    relativePath,
    content: normalizeNextAppFileContent(relativePath, content),
  };
}

export async function normalizeNextAppRouterFiles(projectPath: string, logger?: (line: string) => void) {
  const log = (s: string) => logger?.(s) ?? undefined;

  for (const basename of FORBIDDEN_BASENAMES) {
    const target = path.join(projectPath, basename);
    const stat = await fs.stat(target).catch(() => null);
    if (stat?.isFile()) {
      await fs.unlink(target).catch(() => null);
      log(`Removed forbidden ${basename}`);
    }
  }

  const pagesDir = path.join(projectPath, 'pages');
  const pagesStat = await fs.stat(pagesDir).catch(() => null);
  if (pagesStat?.isDirectory()) {
    const pagesEntries: string[] = [];
    async function walkPages(dir: string) {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walkPages(abs);
          continue;
        }
        pagesEntries.push(abs);
      }
    }

    await walkPages(pagesDir);
    for (const abs of pagesEntries) {
      const rel = path.relative(projectPath, abs).replace(/\\/g, '/');
      const basename = path.posix.basename(rel);
      if (FORBIDDEN_BASENAMES.has(basename)) {
        await fs.unlink(abs).catch(() => null);
        log(`Removed forbidden ${rel}`);
        continue;
      }
      const targetRel = normalizeNextAppPath(rel);
      if (targetRel === rel) {
        continue;
      }
      const targetAbs = path.join(projectPath, targetRel);
      await fs.mkdir(path.dirname(targetAbs), { recursive: true });
      const contents = await fs.readFile(abs, 'utf8').catch(() => null);
      if (contents !== null) {
        await fs.writeFile(targetAbs, normalizeNextAppFileContent(targetRel, contents), 'utf8');
        log(`Converted ${rel} -> ${targetRel}`);
      }
    }
    await fs.rm(pagesDir, { recursive: true, force: true }).catch(() => null);
  }

  const appDir = path.join(projectPath, 'app');
  try {
    const stat = await fs.stat(appDir).catch(() => null);
    if (!stat || !stat.isDirectory()) return;
  } catch {
    return;
  }

  const entries: string[] = [];
  async function walkApp(dir: string) {
    const dirEntries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of dirEntries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walkApp(abs);
      } else {
        entries.push(abs);
      }
    }
  }

  await walkApp(appDir);

  for (const abs of entries) {
    try {
      const s = await fs.stat(abs);
      if (s.isFile()) {
        const actualRel = path.relative(projectPath, abs).replace(/\\/g, '/');
        const targetRel = normalizeNextAppPath(actualRel);
        const contents = await fs.readFile(abs, 'utf8').catch(() => null);
        if (contents !== null) {
          const nextContents = normalizeNextAppFileContent(targetRel, contents);
          if (nextContents !== contents && targetRel === actualRel) {
            await fs.writeFile(abs, nextContents, 'utf8');
            log(`Normalized content in ${actualRel}`);
          }
        }
        if (targetRel !== actualRel) {
          const targetAbs = path.join(projectPath, targetRel);
          const targetDir = path.dirname(targetAbs);
          await fs.mkdir(targetDir, { recursive: true }).catch(() => null);
          if (contents !== null) {
            await fs.writeFile(targetAbs, normalizeNextAppFileContent(targetRel, contents), 'utf8').catch(() => null);
            await fs.unlink(abs).catch(() => null);
          } else {
            await fs.rename(abs, targetAbs).catch(() => null);
          }
          log(`Normalized ${actualRel} -> ${targetRel}`);
        }
      }
    } catch (err) {
      // ignore individual errors
    }
  }
}
