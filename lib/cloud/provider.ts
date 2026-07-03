import { loadGlobalSettings } from "@/lib/services/settings";

export interface CloudProviderConfig {
  provider: string;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  env: Record<string, string | undefined>;
}

function pickString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

export async function loadClaudeCompatibleProviderConfig(
  model?: string
): Promise<CloudProviderConfig> {
  let settings: Record<string, unknown> = {};

  try {
    const globalSettings = await loadGlobalSettings();
    const claudeSettings = globalSettings.cli_settings?.claude;
    if (claudeSettings && typeof claudeSettings === "object") {
      settings = claudeSettings;
    }
  } catch (error) {
    console.warn("[CloudProvider] Failed to load global Claude provider settings:", error);
  }

  // Default provider should be Ollama (local) unless explicitly configured.
  const provider = pickString(
    process.env.GEMINI_AGENT_PROVIDER,
    process.env.GEMINI_PROVIDER,
    process.env.CLAUDE_CODE_PROVIDER,
    settings.provider,
    process.env.ANTHROPIC_PROVIDER,
    "ollama"
  )!;

  const baseUrl = pickString(
    process.env.GEMINI_AGENT_BASE_URL,
    process.env.GEMINI_CLAUDE_BASE_URL,
    process.env.CLAUDE_CODE_BASE_URL,
    process.env.ANTHROPIC_BASE_URL,
    settings.baseUrl,
    settings.base_url
  );

  const apiKey = pickString(
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GEMINI_AGENT_API_KEY,
    process.env.CLAUDE_CODE_API_KEY,
    process.env.ANTHROPIC_AUTH_TOKEN,
    process.env.ANTHROPIC_API_KEY,
    settings.apiKey,
    settings.api_key
  );

  const configuredModel = pickString(model, settings.model) ?? 'qwen2.5-coder:14b';

  const env: Record<string, string | undefined> = { ...process.env };

  // If an API key was provided, map it to common variables for Gemini/Google
  if (apiKey) {
    env.GEMINI_API_KEY = apiKey;
    env.GOOGLE_API_KEY = apiKey;
  }

  // Only populate Anthropic-specific env vars when the configured provider is Anthropic
  const providerLower = provider.trim().toLowerCase();
  if (providerLower.includes('anthropic') || providerLower.includes('claude') || providerLower.includes('claude_code') ) {
    if (baseUrl) env.ANTHROPIC_BASE_URL = baseUrl;
    if (apiKey) {
      env.ANTHROPIC_AUTH_TOKEN = apiKey;
      env.ANTHROPIC_API_KEY = apiKey;
    }
  }

  // Preserve existing CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC if present
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = process.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC ?? '1';

  return {
    provider,
    baseUrl,
    apiKey,
    model: configuredModel,
    env,
  };
}

export function describeProvider(config: CloudProviderConfig): string {
  const base = config.baseUrl ? ` via ${config.baseUrl}` : "";
  return `${config.provider}${base}`;
}
