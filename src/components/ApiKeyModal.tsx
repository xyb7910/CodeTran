import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { AIKeyProfile, AIProviderType, UserAIConfigStore } from '../types/aiConfig';
import { Locale } from '../types/workspace';
import {
  AI_PROVIDER_CATALOG,
  buildAiRequestHeaders,
  getProviderMeta,
} from '../utils/aiConfig';

interface ApiKeyModalProps {
  locale: Locale;
  store: UserAIConfigStore;
  onUpdateStore: (next: UserAIConfigStore) => void;
  onClearAll: () => void;
  onClose: () => void;
}

function createEmptyDraft(provider: AIProviderType = 'gemini'): AIKeyProfile {
  const meta = getProviderMeta(provider);
  return {
    id: `key-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: meta.nameEn,
    provider,
    apiKey: '',
    model: meta.defaultModel,
    baseUrl: meta.defaultBaseUrl,
  };
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  locale,
  store,
  onUpdateStore,
  onClearAll,
  onClose,
}) => {
  const zh = locale === 'zh-CN';
  const initialSelected = useMemo(() => {
    if (store.activeProfileId) {
      const found = store.profiles.find((p) => p.id === store.activeProfileId);
      if (found) return found;
    }
    return store.profiles[0] || createEmptyDraft('gemini');
  }, [store.activeProfileId, store.profiles]);

  const [editingId, setEditingId] = useState<string>(initialSelected.id);
  const [draft, setDraft] = useState<AIKeyProfile>(initialSelected);
  const [rememberInSession, setRememberInSession] = useState<boolean>(store.rememberInSession);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const currentMeta = getProviderMeta(draft.provider);
  const isExistingProfile = store.profiles.some((p) => p.id === draft.id);
  const trimmedKey = draft.apiKey.trim();

  const handleSelectProfile = (profile: AIKeyProfile) => {
    setEditingId(profile.id);
    setDraft({ ...profile });
    setStatusMsg(null);
    setShowKey(false);
  };

  const handleAddNew = () => {
    const next = createEmptyDraft('gemini');
    setEditingId(next.id);
    setDraft(next);
    setStatusMsg(null);
    setShowKey(true);
  };

  const handleProviderChange = (nextProvider: AIProviderType) => {
    const prevMeta = getProviderMeta(draft.provider);
    const nextMeta = getProviderMeta(nextProvider);
    const shouldResetLabel = !draft.label.trim() || draft.label === prevMeta.nameEn || draft.label === prevMeta.nameZh;
    const shouldResetModel =
      !draft.model.trim() || prevMeta.presetModels.includes(draft.model.trim());
    setDraft((prev) => ({
      ...prev,
      provider: nextProvider,
      label: shouldResetLabel ? (zh ? nextMeta.nameZh : nextMeta.nameEn) : prev.label,
      model: shouldResetModel ? nextMeta.defaultModel : prev.model,
      baseUrl: nextMeta.defaultBaseUrl,
      verifiedAt: undefined,
    }));
    setStatusMsg(null);
  };

  const handleVerify = async () => {
    if (!trimmedKey) {
      setStatusMsg({
        ok: false,
        text: zh ? '请先输入 API Key。' : 'Please enter an API Key first.',
      });
      return;
    }
    setTesting(true);
    setStatusMsg(null);
    try {
      const normalized: AIKeyProfile = {
        ...draft,
        apiKey: trimmedKey,
        model: draft.model.trim() || currentMeta.defaultModel,
        baseUrl: draft.baseUrl?.trim() || currentMeta.defaultBaseUrl,
      };
      const res = await fetch('/api/ai/verify', {
        method: 'POST',
        headers: buildAiRequestHeaders(normalized),
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || (zh ? '密钥验证失败' : 'Verification failed'));
      }
      const verifiedProfile: AIKeyProfile = { ...normalized, verifiedAt: Date.now() };
      setDraft(verifiedProfile);
      setStatusMsg({
        ok: true,
        text: zh
          ? `连通性验证通过 (${data.provider} / ${data.model})。`
          : `Verified (${data.provider} / ${data.model}).`,
      });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedKey) {
      setStatusMsg({
        ok: false,
        text: zh ? 'API Key 不能为空，未提供有效密钥时将不会显示任何 AI 功能。' : 'API Key is required.',
      });
      return;
    }
    if (currentMeta.requiresCustomBaseUrl && !draft.baseUrl?.trim()) {
      setStatusMsg({
        ok: false,
        text: zh ? '自定义接口必须填写 HTTPS Base URL。' : 'HTTPS Base URL is required.',
      });
      return;
    }

    const savedProfile: AIKeyProfile = {
      ...draft,
      label: draft.label.trim() || (zh ? currentMeta.nameZh : currentMeta.nameEn),
      apiKey: trimmedKey,
      model: draft.model.trim() || currentMeta.defaultModel,
      baseUrl: draft.baseUrl?.trim() || currentMeta.defaultBaseUrl,
    };

    const exists = store.profiles.some((p) => p.id === savedProfile.id);
    const nextProfiles = exists
      ? store.profiles.map((p) => (p.id === savedProfile.id ? savedProfile : p))
      : [...store.profiles, savedProfile];

    onUpdateStore({
      profiles: nextProfiles,
      activeProfileId: savedProfile.id,
      rememberInSession,
    });
    setDraft(savedProfile);
    setStatusMsg({
      ok: true,
      text: zh ? `已保存并设为当前启用模型：${savedProfile.label}` : `Saved and activated: ${savedProfile.label}`,
    });
  };

  const handleActivateProfile = (id: string) => {
    onUpdateStore({
      ...store,
      activeProfileId: id,
      rememberInSession,
    });
  };

  const handleDeleteProfile = (id: string) => {
    const remaining = store.profiles.filter((p) => p.id !== id);
    const nextActive =
      store.activeProfileId === id ? remaining[0]?.id || null : store.activeProfileId;
    onUpdateStore({
      profiles: remaining,
      activeProfileId: nextActive,
      rememberInSession,
    });
    if (editingId === id) {
      const fallback = remaining[0] || createEmptyDraft('gemini');
      setEditingId(fallback.id);
      setDraft(fallback);
    }
    setStatusMsg(null);
  };

  const handleToggleRemember = (checked: boolean) => {
    setRememberInSession(checked);
    onUpdateStore({
      ...store,
      rememberInSession: checked,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#121722] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-blue-500" />
            <div>
              <h2 className="text-sm font-bold">
                {zh ? '多模型 API Key 管理中心' : 'Multi-Model API Key Manager'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {zh
                  ? '支持同时配置多个模型厂商密钥并随时切换；未配置有效密钥时，界面不显示任何 AI 相关功能。'
                  : 'Configure multiple provider keys and switch active models anytime.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left: Saved Key Profiles */}
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 p-4 flex flex-col gap-3 overflow-y-auto bg-slate-50/70 dark:bg-black/20">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {zh ? `已保存密钥 (${store.profiles.length})` : `Saved Keys (${store.profiles.length})`}
              </span>
              <button
                type="button"
                onClick={handleAddNew}
                className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{zh ? '新增密钥' : 'New Key'}</span>
              </button>
            </div>

            {store.profiles.length === 0 ? (
              <div className="py-8 px-3 text-center text-slate-500 dark:text-slate-400 space-y-1.5 border border-dashed border-slate-300 dark:border-white/15 rounded-lg">
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  {zh ? '暂未配置模型密钥' : 'No API Keys Added'}
                </p>
                <p className="text-[11px] leading-relaxed">
                  {zh
                    ? '在右侧选择厂商并填入 API Key 保存，即可启用对应模型功能。'
                    : 'Add any provider key on the right to enable AI tools.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg bg-white dark:bg-[#0F141E] overflow-hidden">
                {store.profiles.map((p) => {
                  const isActive = store.activeProfileId === p.id;
                  const isEditing = editingId === p.id;
                  const meta = getProviderMeta(p.provider);
                  const masked =
                    p.apiKey.length > 8
                      ? `${p.apiKey.slice(0, 4)}••••${p.apiKey.slice(-4)}`
                      : '••••••••';
                  return (
                    <div
                      key={p.id}
                      onClick={() => handleSelectProfile(p)}
                      className={`p-3 cursor-pointer transition-colors ${
                        isEditing
                          ? 'bg-blue-50/80 dark:bg-blue-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {p.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {zh ? meta.nameZh : meta.nameEn} · <span className="font-mono">{p.model}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
                            {masked}
                            {p.verifiedAt ? (zh ? ' · 已验证' : ' · Verified') : ''}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleActivateProfile(p.id)}
                            className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                            }`}
                          >
                            {isActive ? (zh ? '当前使用' : 'Active') : zh ? '切换' : 'Use'}
                          </button>
                          <button
                            type="button"
                            title={zh ? '删除密钥' : 'Delete'}
                            onClick={() => handleDeleteProfile(p.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Key Configuration Form */}
          <form onSubmit={handleSaveProfile} className="md:col-span-8 p-5 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
              <span className="font-bold text-sm">
                {isExistingProfile
                  ? zh ? '编辑密钥配置' : 'Edit Key Profile'
                  : zh ? '添加新模型密钥' : 'Add New Model Key'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {zh ? currentMeta.nameZh : currentMeta.nameEn}
              </span>
            </div>

            {/* Provider Grid */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                {zh ? '选择模型厂商 / 接口协议' : 'Model Provider'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {AI_PROVIDER_CATALOG.map((item) => {
                  const selected = draft.provider === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleProviderChange(item.id)}
                      className={`px-2.5 py-2 rounded-lg border text-left text-[11px] font-medium truncate cursor-pointer transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-300'
                          : 'border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {zh ? item.nameZh : item.nameEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Profile Label */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {zh ? '配置名称（便于区分多个 Key）' : 'Profile Name'}
                </label>
                <input
                  type="text"
                  value={draft.label}
                  onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}
                  placeholder={zh ? currentMeta.nameZh : currentMeta.nameEn}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B0E14] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Model */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {zh ? '默认模型 ID' : 'Model ID'}
                </label>
                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft((p) => ({ ...p, model: e.target.value }))}
                  placeholder={currentMeta.defaultModel}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B0E14] px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Quick Model Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                {zh ? '常用模型:' : 'Presets:'}
              </span>
              {currentMeta.presetModels.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, model: preset }))}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${
                    draft.model === preset
                      ? 'border-blue-500 bg-blue-500/15 text-blue-500 dark:text-blue-300'
                      : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* API Key Input */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={draft.apiKey}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, apiKey: e.target.value, verifiedAt: undefined }));
                    setStatusMsg(null);
                  }}
                  autoComplete="off"
                  placeholder={currentMeta.keyPlaceholder}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B0E14] pl-3 pr-9 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  title={showKey ? (zh ? '隐藏密钥' : 'Hide') : zh ? '显示密钥' : 'Show'}
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Base URL (for non-Gemini providers) */}
            {draft.provider !== 'gemini' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {zh ? '接口 Base URL（仅支持公开 HTTPS 地址）' : 'API Base URL (HTTPS only)'}
                </label>
                <input
                  type="url"
                  value={draft.baseUrl || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder={currentMeta.defaultBaseUrl || 'https://api.openai.com/v1'}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B0E14] px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {/* Status / Error Message */}
            {statusMsg && (
              <div
                className={`p-2.5 rounded-lg border flex items-start gap-2 text-[11px] ${
                  statusMsg.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {statusMsg.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{statusMsg.text}</span>
              </div>
            )}

            {/* Form Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={testing || !trimmedKey}
                onClick={() => void handleVerify()}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-45 font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{zh ? '测试连通性' : 'Test Connection'}</span>
              </button>

              <button
                type="submit"
                disabled={!trimmedKey}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{zh ? '保存并启用此密钥' : 'Save & Activate'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberInSession}
              onChange={(e) => handleToggleRemember(e.target.checked)}
              className="accent-blue-600"
            />
            <span>
              {zh
                ? '在当前标签页会话中暂存密钥（sessionStorage，关闭标签页自动清除；不勾选仅驻留内存）'
                : 'Keep keys in current browser tab sessionStorage'}
            </span>
          </label>

          <div className="flex items-center gap-2">
            {store.profiles.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 font-medium whitespace-nowrap cursor-pointer"
              >
                {zh ? '清空全部并隐藏 AI' : 'Clear All Keys'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 font-semibold whitespace-nowrap cursor-pointer"
            >
              {zh ? '关闭' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
