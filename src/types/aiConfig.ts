export type AIProviderType =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'siliconflow'
  | 'openai-compatible';

export interface AIKeyProfile {
  id: string;
  label: string;
  provider: AIProviderType;
  apiKey: string;
  model: string;
  baseUrl?: string;
  verifiedAt?: number;
}

export interface UserAIConfigStore {
  profiles: AIKeyProfile[];
  activeProfileId: string | null;
  rememberInSession: boolean;
}
