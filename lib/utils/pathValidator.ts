import path from 'path';

const FORBIDDEN_BASENAMES = new Set([
  '_app.tsx',
  '_document.tsx',
  'next.config.ts',
]);

const ROUTE_EXTENSIONS = new Set(['.tsx', '.ts', '.jsx', '.js']);

export interface GeneratedFileLike {
  path: string;
  content: string;
}

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').trim();
}

function stripLeadingRelative(filePath: string): string {
  return filePath.replace(/^\.\//, '').replace(/^\/+/, '');
}

function stripUnsafeLeadingSegments(filePath: string): string {
  return filePath
    .replace(/^\/+/, '')
    .replace(/^([A-Za-z]:)?\/+/, '')
    .split('/')
    .filter((segment) => segment !== '..' && segment !== '.')
    .join('/');
}

function routeCssModulePath(routePath: string): string {
  const segments = routePath.split('/').filter(Boolean);
  const routeName = segments.at(-1) ?? 'page';
  return `app/${segments.join('/')}/${routeName}.module.css`;
}

function isDangerousPath(filePath: string): boolean {
  const normalized = toPosixPath(filePath);
  const segments = normalized.split('/').filter(Boolean);
  return (
    !normalized ||
    path.isAbsolute(normalized) ||
    /^[A-Za-z]:\//.test(normalized)
  );
}

function normalizePagesPath(cleaned: string): string {
  const withoutPages = cleaned.replace(/^pages\//, '');
  const parsed = path.posix.parse(withoutPages);

  if (ROUTE_EXTENSIONS.has(parsed.ext)) {
    if (parsed.name === 'index') {
      return parsed.dir ? `app/${parsed.dir}/page.tsx` : 'app/page.tsx';
    }
    return parsed.dir
      ? `app/${parsed.dir}/${parsed.name}/page.tsx`
      : `app/${parsed.name}/page.tsx`;
  }

  if (parsed.ext === '.css') {
    const routePath = parsed.name === 'index' ? parsed.dir : path.posix.join(parsed.dir, parsed.name);
    return routePath ? routeCssModulePath(routePath) : 'app/globals.css';
  }

  return cleaned;
}

function normalizeRootFile(cleaned: string): string {
  const parsed = path.posix.parse(cleaned);

  if (parsed.ext === '.css' && parsed.base !== 'globals.css') {
    return `${parsed.name}.module.css`;
  }

  if (ROUTE_EXTENSIONS.has(parsed.ext) && parsed.name !== 'page' && parsed.name !== 'layout') {
    return `app/${parsed.name}/page.tsx`;
  }

  return cleaned;
}

export function normalizeGeneratedPath(filePath: string): string {
  const rawPath = toPosixPath(filePath);
  if (isDangerousPath(rawPath)) {
    return '';
  }

  const cleaned = stripUnsafeLeadingSegments(stripLeadingRelative(rawPath));
  if (!cleaned) {
    return cleaned;
  }

  if (cleaned.startsWith('pages/')) {
    return normalizePagesPath(cleaned);
  }

  if (cleaned === 'app/layout/page.tsx') {
    return 'app/layout.tsx';
  }

  if (cleaned === 'app/page/page.tsx') {
    return 'app/page.tsx';
  }

  if (cleaned.startsWith('app/page/') && ROUTE_EXTENSIONS.has(path.posix.extname(cleaned))) {
    const route = cleaned.replace(/^app\/page\//, '').replace(/\.[^.]+$/, '');
    return `app/${route}/page.tsx`;
  }

  if (cleaned === 'app/page.tsx' || cleaned === 'app/layout.tsx' || cleaned === 'app/globals.css') {
    return cleaned;
  }

  const appRouteFileMatch = cleaned.match(/^app\/(.+)\/([^/]+)\.(tsx|ts|jsx|js)$/);
  if (appRouteFileMatch) {
    const routePath = appRouteFileMatch[1];
    const fileName = appRouteFileMatch[2];
    if (fileName !== 'page' && fileName !== 'layout') {
      return `app/${routePath}/page.tsx`;
    }
  }

  const topLevelAppRouteMatch = cleaned.match(/^app\/([^/]+)\.(tsx|ts|jsx|js)$/);
  if (topLevelAppRouteMatch) {
    return `app/${topLevelAppRouteMatch[1]}/page.tsx`;
  }

  const topLevelAppCssMatch = cleaned.match(/^app\/([^/]+)\.css$/);
  if (topLevelAppCssMatch) {
    return `app/${topLevelAppCssMatch[1]}/${topLevelAppCssMatch[1]}.module.css`;
  }

  const appPageCssMatch = cleaned.match(/^app\/(.+)\/page\.css$/);
  if (appPageCssMatch) {
    return routeCssModulePath(appPageCssMatch[1]);
  }

  if (!cleaned.includes('/')) {
    return normalizeRootFile(cleaned);
  }

  return cleaned;
}

export function isAllowedPath(filePath: string): boolean {
  const normalized = toPosixPath(filePath);
  if (!normalized || path.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized)) {
    return false;
  }

  const segments = stripUnsafeLeadingSegments(normalized).split('/').filter(Boolean);
  if (segments.includes('..')) {
    return false;
  }

  const basename = segments.at(-1);
  if (basename && FORBIDDEN_BASENAMES.has(basename)) {
    return false;
  }

  if (normalized.startsWith('pages/')) {
    return false;
  }

  if (normalized === 'app/layout/page.tsx' || normalized.startsWith('app/page/')) {
    return false;
  }

  if (/^app\/[^/]+\.tsx$/.test(normalized) || /^app\/[^/]+\.css$/.test(normalized)) {
    return false;
  }

  if (/^app\/(.+)\/([^/]+)\.(tsx|ts|jsx|js)$/.test(normalized) && !normalized.endsWith('/page.tsx')) {
    return false;
  }

  if (normalized.endsWith('.css') && normalized !== 'app/globals.css' && !normalized.endsWith('.module.css')) {
    return false;
  }

  if (normalized.endsWith('.scss') || normalized.endsWith('.sass')) {
    return false;
  }

  return true;
}

export function removeDuplicateFiles<T extends GeneratedFileLike>(files: T[]): T[] {
  const byPath = new Map<string, T>();

  for (const file of files) {
    const originalPath = stripLeadingRelative(toPosixPath(file.path));
    if (isDangerousPath(originalPath)) {
      continue;
    }

    const normalizedPath = normalizeGeneratedPath(file.path);
    if (!normalizedPath || !isAllowedPath(normalizedPath)) {
      continue;
    }

    const existing = byPath.get(normalizedPath);
    if (existing && originalPath !== normalizedPath) {
      continue;
    }

    byPath.set(normalizedPath, {
      ...file,
      path: normalizedPath,
    });
  }

  return Array.from(byPath.values());
}
