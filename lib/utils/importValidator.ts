import fs from 'fs/promises';
import path from 'path';

const IGNORED_MODULES = new Set([
  'react',
  'next/navigation',
  'next/link',
  'next/image',
]);

const FORBIDDEN_MODULES = new Map([
  ['next/head', 'Use App Router metadata instead of next/head.'],
  ['next/router', 'Use next/navigation instead of next/router.'],
]);

const RESOLVE_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.json'];
const INDEX_EXTENSIONS = ['index.ts', 'index.tsx', 'index.js', 'index.jsx'];

export interface ImportValidationResult {
  valid: boolean;
  errors?: string[];
}

export function extractImports(content: string): string[] {
  const imports = new Set<string>();
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bexport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      if (match[1]) {
        imports.add(match[1]);
      }
    }
  }

  return Array.from(imports);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function resolveImportPath(projectRoot: string, sourceFilePath: string, specifier: string): Promise<boolean> {
  const sourceDir = path.dirname(path.resolve(projectRoot, sourceFilePath));
  const basePath = specifier.startsWith('.')
    ? path.resolve(sourceDir, specifier)
    : path.resolve(projectRoot, specifier.replace(/^@\//, '').replace(/^\/+/, ''));

  for (const extension of RESOLVE_EXTENSIONS) {
    if (await fileExists(`${basePath}${extension}`)) {
      return true;
    }
  }

  for (const indexFile of INDEX_EXTENSIONS) {
    if (await fileExists(path.join(basePath, indexFile))) {
      return true;
    }
  }

  return false;
}

export async function validateImports(
  content: string,
  projectRoot: string,
  sourceFilePath = 'app/page.tsx'
): Promise<ImportValidationResult> {
  const errors: string[] = [];

  for (const specifier of extractImports(content)) {
    const forbiddenReason = FORBIDDEN_MODULES.get(specifier);
    if (forbiddenReason) {
      errors.push(`Forbidden import "${specifier}": ${forbiddenReason}`);
      continue;
    }

    if (IGNORED_MODULES.has(specifier)) {
      continue;
    }

    const isRelative = specifier.startsWith('.');
    const isAlias =
      specifier.startsWith('@/') ||
      specifier.startsWith('/') ||
      specifier.startsWith('app/') ||
      specifier.startsWith('components/') ||
      specifier.startsWith('lib/');
    const isModule = !isRelative && !isAlias;

    if (isModule) {
      continue;
    }

    const exists = await resolveImportPath(projectRoot, sourceFilePath, specifier);
    if (!exists) {
      errors.push(`Module not found:\n${specifier}`);
    }
  }

  return errors.length > 0 ? { valid: false, errors } : { valid: true };
}
