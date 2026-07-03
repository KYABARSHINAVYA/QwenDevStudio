import {
  CLAUDE_DEFAULT_MODEL,
  CLAUDE_MODEL_DEFINITIONS,
  getClaudeModelDisplayName,
  normalizeModelId as normalizeClaudeModelId,
} from './claudeModels';
import { CODEX_DEFAULT_MODEL, CODEX_MODEL_DEFINITIONS, getCodexModelDisplayName, normalizeCodexModelId } from './codexModels';
import { CURSOR_DEFAULT_MODEL, CURSOR_MODEL_DEFINITIONS, getCursorModelDisplayName, normalizeCursorModelId } from './cursorModels';
import { QWEN_DEFAULT_MODEL, QWEN_MODEL_DEFINITIONS, getQwenModelDisplayName, normalizeQwenModelId } from './qwenModels';
import { GLM_DEFAULT_MODEL, GLM_MODEL_DEFINITIONS, getGLMModelDisplayName, normalizeGLMModelId } from './glmModels';
import type { CLAUDE_MODEL_DEFINITIONS as _Guard } from './claudeModels'; // Ensure module side effects preserved
type CLIKey = 'claude' | 'gemini' | 'codex' | 'cursor' | 'ollama' | 'mistral' | 'qwen' | 'glm';

export type ModelDefinition = {
  id: string;
  name: string;
  description?: string;
  supportsImages?: boolean;
};

export const OLLAMA_DEFAULT_MODEL = 'llama3.2:latest';

export const OLLAMA_MODEL_DEFINITIONS: ModelDefinition[] = [
  {
    id: 'qwen2.5-coder:14b',
    name: 'Qwen 2.5 Coder',
    supportsImages: false,
  },
];

const OLLAMA_MODEL_ALIASES: Record<string, string> = {
  ollama: OLLAMA_DEFAULT_MODEL,
  mistral: 'qwen2.5-coder:14b',
  'mistral:latest': 'qwen2.5-coder:14b',
  'llama3:latest': 'llama3:latest',
  'llama3.2:latest': 'llama3.2:latest',
};

function normalizeOllamaModelId(model?: string | null): string {
  if (!model) {
    return OLLAMA_DEFAULT_MODEL;
  }

  const normalized = model.trim().toLowerCase();

  return OLLAMA_MODEL_ALIASES[normalized] ?? OLLAMA_DEFAULT_MODEL;
}

function getOllamaModelDisplayName(modelId?: string | null): string {
  const normalized = normalizeOllamaModelId(modelId);

  return OLLAMA_MODEL_DEFINITIONS.find(
    model => model.id === normalized
  )?.name ?? normalized;
}

const DEFAULT_MODELS: Record<CLIKey, string> = {
  claude: CLAUDE_DEFAULT_MODEL,
  gemini: OLLAMA_DEFAULT_MODEL,
  codex: CODEX_DEFAULT_MODEL,
  cursor: CURSOR_DEFAULT_MODEL,
  ollama: OLLAMA_DEFAULT_MODEL,
  mistral: OLLAMA_DEFAULT_MODEL,
  qwen: QWEN_DEFAULT_MODEL,
  glm: GLM_DEFAULT_MODEL,
};

const MODEL_DEFINITIONS: Record<CLIKey, ModelDefinition[]> = {
  claude: CLAUDE_MODEL_DEFINITIONS,
  gemini: OLLAMA_MODEL_DEFINITIONS,
  codex: CODEX_MODEL_DEFINITIONS,
  cursor: CURSOR_MODEL_DEFINITIONS,
  ollama: OLLAMA_MODEL_DEFINITIONS,
  mistral: OLLAMA_MODEL_DEFINITIONS,
  qwen: QWEN_MODEL_DEFINITIONS,
  glm: GLM_MODEL_DEFINITIONS,
};

export function getDefaultModelForCli(
  cli: string | null | undefined
): string {
  // Default fallback model
  const FALLBACK_MODEL = OLLAMA_DEFAULT_MODEL;

  if (!cli) {
    return FALLBACK_MODEL;
  }

  const normalized = cli.toLowerCase() as CLIKey;

  return DEFAULT_MODELS[normalized] ?? FALLBACK_MODEL;
}

export function normalizeModelId(cli: string | null | undefined, model?: string | null): string {
  switch (cli?.toLowerCase()) {
    case 'ollama':
    case 'gemini':
    case 'mistral':
    case 'mistral:latest':
      return normalizeOllamaModelId(model);
    case 'codex':
      return normalizeCodexModelId(model);
    case 'cursor':
      return normalizeCursorModelId(model);
    case 'qwen':
      return normalizeQwenModelId(model);
    case 'glm':
      return normalizeGLMModelId(model);
    case 'claude':
      return normalizeClaudeModelId(model);
    default:
      return normalizeOllamaModelId(model);
  }
}

export function getModelDisplayName(cli: string | null | undefined, modelId?: string | null): string {
  switch (cli?.toLowerCase()) {
    case 'ollama':
    case 'gemini':
    case 'mistral':
    case 'mistral:latest':
      return getOllamaModelDisplayName(modelId);
    case 'codex':
      return getCodexModelDisplayName(modelId);
    case 'cursor':
      return getCursorModelDisplayName(modelId);
    case 'qwen':
      return getQwenModelDisplayName(modelId);
    case 'glm':
      return getGLMModelDisplayName(modelId);
    case 'claude':
      return getClaudeModelDisplayName(normalizeClaudeModelId(modelId));
    default:
      return getOllamaModelDisplayName(modelId);
  }
}

export function getModelDefinitionsForCli(cli: string | null | undefined): ModelDefinition[] {
  if (!cli) {
    return MODEL_DEFINITIONS.ollama;
  }
  const normalized = cli.toLowerCase() as CLIKey;
  return MODEL_DEFINITIONS[normalized] ?? MODEL_DEFINITIONS.ollama;
}
