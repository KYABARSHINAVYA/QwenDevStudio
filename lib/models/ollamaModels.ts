import type { ModelDefinition } from '@/lib/constants/cliModels';

export const OLLAMA_DEFAULT_MODEL = 'llama3.2:latest';

export const OLLAMA_MODEL_DEFINITIONS: ModelDefinition[] = [
  { id: "qwen2.5-coder:14b", name: "Qwen 2.5 Coder", supportsImages: false },
  { id: "llama3:latest", name: "Llama 3", supportsImages: false },
  { id: "llama3.2:latest", name: "Llama 3.2", supportsImages: false },
  { id: "phi3:latest", name: "Phi 3", supportsImages: false },
  { id: "granite3.3:2b", name: "Granite 3.3 2B", supportsImages: false },
];