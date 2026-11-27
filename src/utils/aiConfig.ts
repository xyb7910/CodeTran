import { AIKeyProfile, AIProviderType, UserAIConfigStore } from '../types/aiConfig';

const SESSION_STORAGE_KEY = 'codetransit_user_ai_config_v2';

export interface AIProviderCatalogItem {
  id: AIProviderType;
  nameZh: string;
  nameEn: string;
  defaultModel: string;
  presetModels: string[];
  defaultBaseUrl: string;
  requiresCustomBaseUrl?: boolean;
  keyPlaceholder: string;
}

export const AI_PROVIDER_CATALOG: AIProviderCatalogItem[] = [
  {
    id: 'gemini',
    nameZh: 'Google Gemini',
    nameEn: 'Google Gemini',
    defaultModel: 'gemini-4-hydrogen',
    presetModels: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
    defaultBaseUrl: '',
    keyPlaceholder: 'AIza...',
  },
  {
    id: 'openai',
    nameZh: 'OpenAI (GPT / o 系列)',
    nameEn: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    presetModels: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'anthropic',
    nameZh: 'Anthropic Claude',
    nameEn: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    presetModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyPlaceholder: 'sk-ant-...',
  },
  {
    id: 'deepseek',
    nameZh: 'DeepSeek (深度求索)',
    nameEn: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    presetModels: ['deepseek-chat', 'deepseek-reasoner'],
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'qwen',
    nameZh: '通义千问 (DashScope)',
    nameEn: 'Alibaba Qwen',
    defaultModel: 'qwen-plus',
    presetModels: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'zhipu',
    nameZh: '智谱 GLM',
    nameEn: 'Zhipu GLM',
    defaultModel: 'glm-4-plus',
    presetModels: ['glm-4-plus', 'glm-4-flash'],
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    keyPlaceholder: '...',
  },
  {
    id: 'moonshot',
    nameZh: 'Moonshot Kimi',
    nameEn: 'Moonshot Kimi',
    defaultModel: 'moonshot-v1-32k',
    presetModels: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'siliconflow',
    nameZh: 'SiliconFlow (硅基流动)',
    nameEn: 'SiliconFlow',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    presetModels: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'],
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'openai-compatible',
    nameZh: '自定义 OpenAI 兼容接口',
    nameEn: 'Custom OpenAI-Compatible',
    defaultModel: 'gpt-4o-mini',
    presetModels: ['gpt-4o-mini'],
    defaultBaseUrl: '',
    requiresCustomBaseUrl: true,
    keyPlaceholder: 'sk-...',
  },
];

export function getProviderMeta(provider: AIProviderType): AIProviderCatalogItem {
  return (
    AI_PROVIDER_CATALOG.find((p) => p.id === provider) ||
    AI_PROVIDER_CATALOG[0]
  );
}

export const DEFAULT_AI_CONFIG_STORE: UserAIConfigStore = {
  profiles: [],
  activeProfileId: null,
  rememberInSession: false,
};

export function getActiveAiProfile(
  store: UserAIConfigStore | null | undefined
): AIKeyProfile | null {
  if (!store || !Array.isArray(store.profiles) || store.profiles.length === 0) {
    return null;
  }
  const validProfiles = store.profiles.filter(
    (p) => p && typeof p.apiKey === 'string' && p.apiKey.trim().length > 0
  );
  if (validProfiles.length === 0) return null;
  if (store.activeProfileId) {
    const matched = validProfiles.find((p) => p.id === store.activeProfileId);
    if (matched) return matched;
  }
  return validProfiles[0];
}

export function hasConfiguredAiKey(store: UserAIConfigStore | null | undefined): boolean {
  return Boolean(getActiveAiProfile(store));
}

export function loadSessionAiConfig(): UserAIConfigStore {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return { ...DEFAULT_AI_CONFIG_STORE };
    }
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_CONFIG_STORE };
    const parsed = JSON.parse(raw) as Partial<UserAIConfigStore>;
    if (!parsed || !Array.isArray(parsed.profiles)) {
      return { ...DEFAULT_AI_CONFIG_STORE };
    }
    const validIds = new Set<AIProviderType>(AI_PROVIDER_CATALOG.map((p) => p.id));
    const profiles: AIKeyProfile[] = parsed.profiles
      .filter((p): p is AIKeyProfile => Boolean(p && typeof p.apiKey === 'string' && p.apiKey.trim()))
      .map((p, idx) => {
        const provider: AIProviderType = validIds.has(p.provider) ? p.provider : 'gemini';
        const meta = getProviderMeta(provider);
        return {
          id: typeof p.id === 'string' && p.id ? p.id : `key-${Date.now()}-${idx}`,
          label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : meta.nameEn,
          provider,
          apiKey: p.apiKey.trim(),
          model: typeof p.model === 'string' && p.model.trim() ? p.model.trim() : meta.defaultModel,
          baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl.trim() : meta.defaultBaseUrl,
          verifiedAt: typeof p.verifiedAt === 'number' ? p.verifiedAt : undefined,
        };
      });
    if (profiles.length === 0) return { ...DEFAULT_AI_CONFIG_STORE };
    return {
      profiles,
      activeProfileId:
        typeof parsed.activeProfileId === 'string' &&
        profiles.some((p) => p.id === parsed.activeProfileId)
          ? parsed.activeProfileId
          : profiles[0].id,
      rememberInSession: true,
    };
  } catch {
    return { ...DEFAULT_AI_CONFIG_STORE };
  }
}

export function saveSessionAiConfig(store: UserAIConfigStore): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const validProfiles = store.profiles.filter((p) => p.apiKey.trim().length > 0);
    if (!store.rememberInSession || validProfiles.length === 0) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        profiles: validProfiles,
        activeProfileId: store.activeProfileId || validProfiles[0].id,
        rememberInSession: true,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSessionAiConfig(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function buildAiRequestHeaders(profile: AIKeyProfile): Record<string, string> {
  const meta = getProviderMeta(profile.provider);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-ai-api-key': profile.apiKey.trim(),
    'x-ai-provider': profile.provider,
    'x-ai-model': profile.model.trim() || meta.defaultModel,
  };
  const resolvedBaseUrl = (profile.baseUrl || meta.defaultBaseUrl || '').trim();
  if (profile.provider !== 'gemini' && resolvedBaseUrl) {
    headers['x-ai-base-url'] = resolvedBaseUrl;
  }
  return headers;
}
