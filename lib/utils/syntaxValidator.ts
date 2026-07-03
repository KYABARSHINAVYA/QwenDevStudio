import ts from 'typescript';

export interface SyntaxValidationResult {
  valid: boolean;
  errors: string[];
}

function scriptKindForPath(filePath: string): ts.ScriptKind {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (filePath.endsWith('.ts')) return ts.ScriptKind.TS;
  if (filePath.endsWith('.js')) return ts.ScriptKind.JS;
  return ts.ScriptKind.Unknown;
}

function formatDiagnostic(filePath: string, diagnostic: ts.Diagnostic): string {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  if (diagnostic.file && typeof diagnostic.start === 'number') {
    const position = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
    return `${filePath}:${position.line + 1}:${position.character + 1} ${message}`;
  }
  return `${filePath}: ${message}`;
}

export function validateTypeScriptSyntax(filePath: string, content: string): SyntaxValidationResult {
  if (!/\.(tsx|ts|jsx|js)$/.test(filePath)) {
    return { valid: true, errors: [] };
  }

  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKindForPath(filePath)
  );

  const parseDiagnostics =
    (sourceFile as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] })
      .parseDiagnostics ?? [];

  const parseErrors = parseDiagnostics.map((diagnostic) =>
    formatDiagnostic(filePath, diagnostic)
  );

  const transpile = ts.transpileModule(content, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.Preserve,
      isolatedModules: true,
      esModuleInterop: true,
    },
  });

  const transpileErrors = (transpile.diagnostics ?? [])
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => formatDiagnostic(filePath, diagnostic));

  const errors = Array.from(new Set([...parseErrors, ...transpileErrors]));
  return { valid: errors.length === 0, errors };
}
