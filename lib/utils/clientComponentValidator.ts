const CLIENT_HOOK_PATTERN =
  /\b(useState|useEffect|useRouter|useRef|useContext|useMemo|useCallback)\s*\(/;

function hasClientDirective(content: string): boolean {
  const trimmed = content.trimStart();
  return (
    trimmed.startsWith('"use client";') ||
    trimmed.startsWith("'use client';") ||
    trimmed.startsWith('"use client"') ||
    trimmed.startsWith("'use client'")
  );
}

export function fixUseClientSyntax(content: string): string {
  return content.replace(/(^|\r?\n)\s*use\s+client\s*;(?=\r?\n|$)/, '$1"use client";');
}

export function ensureClientDirective(content: string): string {
  const fixedContent = fixUseClientSyntax(content);

  if (!CLIENT_HOOK_PATTERN.test(fixedContent) || hasClientDirective(fixedContent)) {
    return fixedContent;
  }

  return `"use client";\n\n${fixedContent}`;
}
