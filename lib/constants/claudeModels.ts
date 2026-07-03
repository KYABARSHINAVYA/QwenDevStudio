export type ModelId =
  | 'qwen2.5-coder:14b';
export interface ModelDefinition {
  id: ModelId;
  /** Human friendly display name */
  name: string;
  /** Optional longer description */
  description?: string;
  /** Whether the model can accept images */
  supportsImages?: boolean;
  /** Acceptable alias strings that should resolve to this model id */
  aliases: string[];
}



export const CLAUDE_MODEL_DEFINITIONS: ModelDefinition[] = [
  {
    id: 'qwen2.5-coder:14b',
    name: 'Qwen 2.5 Coder',
    description: 'Local Ollama model',
    supportsImages: false,
    aliases: [
      'qwen2.5-coder',
      'qwen2.5-coder:14b',
      'mistral',
      'mistral:latest'
    ]
  }
];

export const CLAUDE_DEFAULT_MODEL: ModelId = 'qwen2.5-coder:14b';

const CLAUDE_MODEL_ALIAS_MAP: Record<string, ModelId> = CLAUDE_MODEL_DEFINITIONS.reduce(
  (map, definition) => {
    definition.aliases.forEach(alias => {
      const key = alias.trim().toLowerCase().replace(/[\s_]+/g, '-');
      map[key] = definition.id;
    });
    map[definition.id.toLowerCase()] = definition.id;
    return map;
  },
  {} as Record<string, ModelId>
);

export function normalizeModelId(model?: string | null): ModelId {
  if (!model) return CLAUDE_DEFAULT_MODEL;
  const normalized = model.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return CLAUDE_MODEL_ALIAS_MAP[normalized] ?? CLAUDE_DEFAULT_MODEL;
}

export function getModelDefinition(id: string): ModelDefinition | undefined {
  return (
    CLAUDE_MODEL_DEFINITIONS.find(def => def.id === id) ??
    CLAUDE_MODEL_DEFINITIONS.find(def =>
      def.aliases.some(alias => alias.toLowerCase() === id.toLowerCase())
    )
  );
}

export function getModelDisplayName(id: string): string {
  return getModelDefinition(id)?.name ?? id;
}

// Backwards-compatible aliases used throughout the codebase
export const normalizeClaudeModelId = normalizeModelId;
export const getClaudeModelDefinition = getModelDefinition;
export const getClaudeModelDisplayName = getModelDisplayName;
