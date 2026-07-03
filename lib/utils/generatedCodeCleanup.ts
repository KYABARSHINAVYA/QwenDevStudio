function countIdentifier(content: string, identifier: string): number {
  const matches = content.match(new RegExp(`\\b${identifier}\\b`, 'g'));
  return matches?.length ?? 0;
}

function normalizeReactTypeImports(content: string): string {
  return content
    .replace(
      /^\s*import\s+\{\s*FormEvent\s*\}\s+from\s+['"]react['"];\s*$/gm,
      "import type { FormEvent } from 'react';"
    )
    .replace(
      /^\s*import\s+\{\s*FormEvent\s*,\s*([^}]+)\}\s+from\s+['"]react['"];\s*$/gm,
      "import { $1 } from 'react';\nimport type { FormEvent } from 'react';"
    )
    .replace(
      /^\s*import\s+\{\s*([^}]+)\s*,\s*FormEvent\s*\}\s+from\s+['"]react['"];\s*$/gm,
      "import { $1 } from 'react';\nimport type { FormEvent } from 'react';"
    );
}

function removeUnusedNextNavigationImports(content: string): string {
  return content.replace(
    /^\s*import\s+\{\s*([^}]+)\s*\}\s+from\s+['"]next\/navigation['"];\s*\r?\n?/gm,
    (line, names: string) => {
      const kept = names
        .split(',')
        .map((name: string) => name.trim())
        .filter(Boolean)
        .filter((name: string) => {
          const identifier = name.split(/\s+as\s+/i).pop()?.trim() ?? name;
          return countIdentifier(content, identifier) > 1;
        });

      return kept.length > 0 ? `import { ${kept.join(', ')} } from 'next/navigation';\n` : '';
    }
  );
}

function removeUnusedReactImports(content: string): string {
  return content.replace(
    /^\s*import\s+\{\s*([^}]+)\s*\}\s+from\s+['"]react['"];\s*\r?\n?/gm,
    (line, names: string) => {
      const kept = names
        .split(',')
        .map((name: string) => name.trim())
        .filter(Boolean)
        .filter((name: string) => {
          const identifier = name.split(/\s+as\s+/i).pop()?.trim() ?? name;
          return countIdentifier(content, identifier) > 1;
        });

      return kept.length > 0 ? `import { ${kept.join(', ')} } from 'react';\n` : '';
    }
  );
}

export function cleanupGeneratedCode(content: string): string {
  return removeUnusedReactImports(
    removeUnusedNextNavigationImports(normalizeReactTypeImports(content))
  );
}
