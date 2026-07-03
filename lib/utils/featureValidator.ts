import type { WrittenGeneratedFile } from '@/lib/utils/generationPipeline';

export interface FeatureValidationResult {
  valid: boolean;
  errors: string[];
}

function hasPattern(content: string, pattern: RegExp): boolean {
  pattern.lastIndex = 0;
  return pattern.test(content);
}

function validateLoginPage(file: WrittenGeneratedFile): string[] {
  const errors: string[] = [];
  const content = file.content;

  if (!hasPattern(content, /<form\b/i)) {
    errors.push(`${file.relativePath}: Login page must include a form element.`);
  }

  if (!hasPattern(content, /type\s*=\s*["']email["']/i)) {
    errors.push(`${file.relativePath}: Login page must include an email input.`);
  }

  if (!hasPattern(content, /type\s*=\s*["']password["']/i)) {
    errors.push(`${file.relativePath}: Login page must include a password input.`);
  }

  if (!hasPattern(content, /type\s*=\s*["']submit["']/i)) {
    errors.push(`${file.relativePath}: Login page must include a submit button.`);
  }

  if (
    hasPattern(content, /onSubmit\s*=\s*{\s*[\w.]+\s*}/i) &&
    !hasPattern(content, /\b(?:React\.)?FormEvent\s*<\s*HTMLFormElement\s*>/)
  ) {
    errors.push(`${file.relativePath}: Login form submit handler must type the event as FormEvent<HTMLFormElement>.`);
  }

  return errors;
}

export function validateFeatureCompleteness(files: WrittenGeneratedFile[]): FeatureValidationResult {
  const errors: string[] = [];

  for (const file of files) {
    if (file.relativePath === 'app/login/page.tsx') {
      errors.push(...validateLoginPage(file));
    }
  }

  return { valid: errors.length === 0, errors };
}
