import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  DownloadCloud,
  HardDrive,
  Copy,
  Check,
  Lock,
  Flame,
  Trash2,
  Loader2,
  AlertCircle,
  Clock,
  RotateCcw,
  Link2,
  Activity,
  RefreshCw,
  Ban,
  Eye,
  Download,
  Upload,
  ShieldCheck,
  Save,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Locale, WorkspaceDocument } from '../types/workspace';
import { SceneSchema } from '../types/algorithmStudio';
import { getTranslations } from '../constants/i18n';
import {
  encodeDirectTransitToken,
  extractDirectTransitToken,
  decodeDirectTransitToken,
} from '../utils/directTransit';
import {
  deleteLocalWorkspace,
  exportLocalBackupBundle,
  getLocalStorageOverview,
  importLocalBackupBundle,
  loadLocalWorkspaces,
  requestPersistentLocalStorage,
  saveLocalWorkspace,
  type LocalSavedWorkspace,
  type LocalStorageOverview,
} from '../utils/storage';

type TransitIssueKind = 'not-configured' | 'missing-api' | 'unavailable' | 'connection' | 'request';

class TransitRequestError extends Error {
  readonly kind: TransitIssueKind;

  constructor(kind: TransitIssueKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

function issueMessage(kind: TransitIssueKind, zh: boolean): string {
  const messages: Record<TransitIssueKind, [string, string]> = {
    'not-configured': ['本地中转服务未开启，已使用免存储直传链接。', 'Local relay is disabled; using direct links.'],
    'missing-api': ['当前为纯本地运行环境，请使用直传链接或本地存档。', 'Running in local-only mode; use direct links or Local Vault.'],
    unavailable: ['本地中转接口暂不可用，请改用直传链接。', 'Local relay unavailable; use direct links.'],
    connection: ['无法连接本地中转接口，请检查网络或使用直传链接。', 'Could not reach local relay; use direct links.'],
    request: ['请求未完成，请检查输入后重试。', 'The request could not be completed. Check your input and try again.'],
  };
  return messages[kind][zh ? 0 : 1];
}

async function transitRequest<T>(
  path: string,
  zh: boolean,
  options?: RequestInit,
  timeout = 12_000
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new TransitRequestError('connection', zh ? '请求超时，请重试。' : 'Request timed out. Please retry.');
    }
    throw new TransitRequestError('connection', issueMessage('connection', zh));
  }

  const data = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (response.ok && data) return data as T;

  const kind: TransitIssueKind =
    data?.error === 'TRANSIT_NOT_CONFIGURED'
      ? 'not-configured'
      : data?.error === 'API_NOT_FOUND' ||
          (!data && (response.ok || response.status === 404 || response.status === 405))
        ? 'missing-api'
        : response.status >= 500
          ? 'unavailable'
          : 'request';

  throw new TransitRequestError(
    kind,
    kind === 'request' && zh && data?.message
      ? data.message
      : kind === 'request' && response.status === 404
        ? zh
          ? '提取码不存在或已过期。'
          : 'The pickup code was not found or expired.'
        : kind === 'request' && response.status === 429
          ? zh
            ? '请求过于频繁，请稍后重试。'
            : 'Too many requests. Try again later.'
          : kind === 'request' && response.status === 413
            ? zh
              ? '单次中转最多支持 2 MB。'
              : 'Each transfer can contain up to 2 MB.'
            : issueMessage(kind, zh)
  );
}

function requestMessage(error: unknown, zh: boolean): string {
  return error instanceof TransitRequestError ? error.message : issueMessage('request', zh);
}

interface TransitPayload {
  code?: string;
  payloadType: 'source' | 'workspace';
  payload: unknown;
  readOnly: boolean;
  requiresPassword?: boolean;
  burnedNow?: boolean;
  expiresAt?: number;
}

export interface RecentTransitItem {
  code: string;
  mode?: 'server' | 'direct';
  directToken?: string;
  payloadType: 'source' | 'workspace';
  title: string;
  viewedAt: number;
  expiresAt?: number;
  burned?: boolean;
  requiresPassword?: boolean;
}

const RECENT_TRANSITS_STORAGE_KEY = 'codetransit_recently_viewed_v1';
const OWNED_TRANSITS_STORAGE_KEY = 'codetransit_owned_transits_v1';
const MAX_RECENT_TRANSITS = 8;
const MAX_OWNED_TRANSITS = 50;
const MAX_STORED_DIRECT_TOKEN_CHARS = 8192;

export interface OwnedTransitItem {
  code: string;
  manageToken: string;
  title: string;
  payloadType: 'source' | 'workspace';
  readOnly: boolean;
  burnAfterRead: boolean;
  maxViews: number | null;
  viewsUsed: number;
  remainingViews: number | null;
  hasPassword: boolean;
  createdAt: number;
  expiresAt: number;
}

function loadOwnedTransits(): OwnedTransitItem[] {
  try {
    const raw = window.localStorage.getItem(OWNED_TRANSITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((item): item is OwnedTransitItem => {
        if (!item || typeof item !== 'object') return false;
        return (
          typeof item.code === 'string' &&
          /^\d{6}$/.test(item.code) &&
          typeof item.manageToken === 'string' &&
          item.manageToken.length >= 16 &&
          typeof item.title === 'string' &&
          (item.payloadType === 'source' || item.payloadType === 'workspace') &&
          typeof item.createdAt === 'number' &&
          typeof item.expiresAt === 'number' &&
          item.expiresAt > now
        );
      })
      .slice(0, MAX_OWNED_TRANSITS);
  } catch {
    return [];
  }
}

function saveOwnedTransits(items: OwnedTransitItem[]): void {
  try {
    const now = Date.now();
    const active = items.filter((item) => item.expiresAt > now).slice(0, MAX_OWNED_TRANSITS);
    if (active.length === 0) {
      window.localStorage.removeItem(OWNED_TRANSITS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(OWNED_TRANSITS_STORAGE_KEY, JSON.stringify(active));
    }
  } catch {
    // Ignore storage quota or restricted localStorage environments
  }
}

function formatRemainingDuration(expiresAt: number, zh: boolean): string {
  const diffMs = expiresAt - Date.now();
  if (diffMs <= 0) return zh ? '已过期' : 'Expired';
  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) return zh ? '不足 1 分钟' : '< 1m left';
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) {
    return zh ? `${days} 天 ${hours} 小时后过期` : `${days}d ${hours}h left`;
  }
  if (hours > 0) {
    return zh ? `${hours} 小时 ${mins} 分钟后过期` : `${hours}h ${mins}m left`;
  }
  return zh ? `${mins} 分钟后过期` : `${mins}m left`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function makeDirectRecentCode(token: string): string {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `L-${(hash >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(0, 5)}`;
}

function extractTransitTitle(payloadType: 'source' | 'workspace', payload: unknown, zh: boolean): string {
  if (payloadType === 'source') {
    const src = payload as { fileName?: unknown; language?: unknown } | null;
    const fileName = typeof src?.fileName === 'string' ? src.fileName.trim() : '';
    const lang = typeof src?.language === 'string' ? src.language.trim() : '';
    return fileName || (lang ? `${lang.toUpperCase()} ${zh ? '源码' : 'Source'}` : zh ? '源代码片段' : 'Source Snippet');
  }
  const obj = payload as {
    version?: unknown;
    artboards?: unknown;
    name?: unknown;
    titleData?: { problemTitle?: unknown };
  } | null;
  if (obj && obj.version === '1.0.0' && Array.isArray(obj.artboards)) {
    const sceneName = typeof obj.name === 'string' ? obj.name.trim() : '';
    return sceneName || (zh ? 'Algorithm Studio 场景' : 'Algorithm Scene');
  }
  const problemTitle = typeof obj?.titleData?.problemTitle === 'string' ? obj.titleData.problemTitle.trim() : '';
  const wsName = typeof obj?.name === 'string' ? obj.name.trim() : '';
  return problemTitle || wsName || (zh ? '完整工作区' : 'Full Workspace');
}

function parseRecentTransits(raw: string | null): RecentTransitItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentTransitItem => {
        if (!item || typeof item !== 'object') return false;
        const isDirect = item.mode === 'direct';
        const isServer = item.mode === 'server' || !item.mode;
        if (!isDirect && !isServer) return false;
        if (typeof item.code !== 'string') return false;
        if (isServer && !/^\d{6}$/.test(item.code)) return false;
        if (
          isDirect &&
          (!item.code ||
            typeof item.directToken !== 'string' ||
            !extractDirectTransitToken(item.directToken))
        ) {
          return false;
        }
        if (item.payloadType !== 'source' && item.payloadType !== 'workspace') return false;
        if (typeof item.title !== 'string' || typeof item.viewedAt !== 'number') return false;
        return true;
      })
      .slice(0, MAX_RECENT_TRANSITS);
  } catch {
    return [];
  }
}

function loadRecentTransits(): RecentTransitItem[] {
  try {
    const localRaw = window.localStorage.getItem(RECENT_TRANSITS_STORAGE_KEY);
    if (localRaw) {
      return parseRecentTransits(localRaw);
    }
    const legacySession = parseRecentTransits(window.sessionStorage.getItem(RECENT_TRANSITS_STORAGE_KEY));
    if (legacySession.length > 0) {
      saveRecentTransits(legacySession);
      window.sessionStorage.removeItem(RECENT_TRANSITS_STORAGE_KEY);
    }
    return legacySession;
  } catch {
    return [];
  }
}

function saveRecentTransits(items: RecentTransitItem[]): void {
  try {
    const trimmed = items.slice(0, MAX_RECENT_TRANSITS);
    if (trimmed.length === 0) {
      window.localStorage.removeItem(RECENT_TRANSITS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(RECENT_TRANSITS_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore storage quota or restricted localStorage environments
  }
}

interface TransitModalProps {
  workspace: WorkspaceDocument;
  algoScene?: SceneSchema | null;
  locale: Locale;
  initialPickupCode?: string;
  initialDirectToken?: string;
  onLocalBackupImported?: () => Promise<void> | void;
  onLoadCodeOnly: (codeText: string, language?: string) => void;
  onLoadWorkspace: (ws: WorkspaceDocument, readOnly: boolean) => void;
  onLoadAlgoScene?: (scene: SceneSchema) => void;
  onTransitGenerated?: (code: string) => void;
  onClose: () => void;
}

export const TransitModal: React.FC<TransitModalProps> = ({
  workspace,
  algoScene = null,
  locale,
  initialPickupCode = '',
  initialDirectToken = '',
  onLocalBackupImported,
  onLoadCodeOnly,
  onLoadWorkspace,
  onLoadAlgoScene,
  onTransitGenerated,
  onClose,
}) => {
  const t = getTranslations(locale);
  const zh = locale === 'zh-CN';
  const [relayAvailable, setRelayAvailable] = useState(false);
  const [tab, setTab] = useState<'send' | 'receive' | 'dashboard' | 'local'>(
    initialPickupCode || initialDirectToken ? 'receive' : 'send'
  );
  const [sendMode, setSendMode] = useState<'direct' | 'server'>('direct');

  // Send state
  const [payloadType, setPayloadType] = useState<'source' | 'workspace'>('workspace');
  const [ttlMinutes, setTtlMinutes] = useState<number>(1440);
  const [password, setPassword] = useState('');
  const [maxViews, setMaxViews] = useState('');
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [readOnly, setReadOnly] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    mode: 'server' | 'direct';
    code?: string;
    token?: string;
    expiresAt?: number;
    shareUrl: string;
    qrDataUrl: string | null;
    encrypted?: boolean;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Receive state
  const [pickupCode, setPickupCode] = useState(initialDirectToken || initialPickupCode);
  const [receiving, setReceiving] = useState(false);
  const [receiveError, setReceiveError] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [pendingDirectToken, setPendingDirectToken] = useState<string | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [burnedNotice, setBurnedNotice] = useState(false);
  const [recentTransits, setRecentTransits] = useState<RecentTransitItem[]>(() => loadRecentTransits());

  // Local relay dashboard state (only when local server relay is running)
  const [ownedTransits, setOwnedTransits] = useState<OwnedTransitItem[]>(() => loadOwnedTransits());
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [revokingCode, setRevokingCode] = useState<string | null>(null);
  const [confirmRevokeCode, setConfirmRevokeCode] = useState<string | null>(null);

  // Local Vault state (IndexedDB + localStorage)
  const [archiveTitle, setArchiveTitle] = useState(
    () =>
      workspace.titleData.problemTitle?.trim() ||
      workspace.codeData.fileName?.trim() ||
      workspace.name ||
      ''
  );
  const [localWorkspaces, setLocalWorkspaces] = useState<LocalSavedWorkspace[]>([]);
  const [localOverview, setLocalOverview] = useState<LocalStorageOverview | null>(null);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const [localNotice, setLocalNotice] = useState('');
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const reportError = (error: unknown, setError: (message: string) => void) => {
    setError(requestMessage(error, zh));
  };

  // Optional silent probe for local server relay (never raises cloud warnings)
  useEffect(() => {
    let current = true;
    void transitRequest<{ ok: boolean }>('/api/transit/status', zh, undefined, 3_500)
      .then((res) => {
        if (current && res.ok) {
          setRelayAvailable(true);
        }
      })
      .catch(() => {
        if (current) setRelayAvailable(false);
      });
    return () => {
      current = false;
    };
  }, [zh]);

  const refreshLocalVault = async () => {
    setLocalLoading(true);
    try {
      const [items, overview] = await Promise.all([
        loadLocalWorkspaces(),
        getLocalStorageOverview(),
      ]);
      setLocalWorkspaces(items);
      setLocalOverview(overview);
    } finally {
      setLocalLoading(false);
    }
  };

  useEffect(() => {
    void refreshLocalVault();
  }, []);

  useEffect(() => {
    if (initialDirectToken) {
      void handleFetchTransit(initialDirectToken);
    } else if (initialPickupCode && /^\d{6}$/.test(initialPickupCode)) {
      void handleFetchTransit(initialPickupCode);
    }
  }, [initialDirectToken, initialPickupCode]);

  const handleCopy = async (id: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleCreateTransit = async () => {
    setSending(true);
    setSendError('');
    try {
      const payload =
        payloadType === 'source'
          ? {
              code: algoScene ? algoScene.linkedCode : workspace.codeData.code,
              language: algoScene ? algoScene.language : workspace.codeData.language,
              fileName: workspace.codeData.fileName,
            }
          : algoScene || workspace;

      if (sendMode === 'direct') {
        const { token, encrypted } = await encodeDirectTransitToken({
          payloadType,
          payload,
          readOnly,
          password: password.trim() || undefined,
        });
        const shareUrl = `${window.location.origin}/?t=${encodeURIComponent(token)}`;
        let qrDataUrl: string | null = null;
        if (shareUrl.length <= 1800) {
          qrDataUrl = await QRCode.toDataURL(shareUrl, { width: 140, margin: 1 }).catch(() => null);
        }
        setCreatedResult({
          mode: 'direct',
          token,
          shareUrl,
          qrDataUrl,
          encrypted,
        });
        return;
      }

      const maxViewCount = maxViews.trim() ? Number(maxViews) : null;
      if (maxViewCount !== null && (!Number.isInteger(maxViewCount) || maxViewCount < 1 || maxViewCount > 1000)) {
        setSendError(zh ? '访问次数应为 1 到 1000 之间的整数。' : 'Enter a view limit from 1 to 1000.');
        return;
      }

      const json = await transitRequest<{
        code: string;
        manageToken?: string;
        createdAt?: number;
        expiresAt: number;
        maxViews?: number | null;
        burnAfterRead?: boolean;
        hasPassword?: boolean;
      }>('/api/transit', zh, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payloadType,
          payload,
          ttlMinutes,
          password: password.trim() || undefined,
          maxViews: maxViewCount,
          burnAfterRead,
          readOnly,
        }),
      });

      if (!/^\d{6}$/.test(json.code) || !Number.isFinite(json.expiresAt)) {
        throw new TransitRequestError('unavailable', issueMessage('unavailable', zh));
      }

      if (json.manageToken) {
        const createdItem: OwnedTransitItem = {
          code: json.code,
          manageToken: json.manageToken,
          title: extractTransitTitle(payloadType, payload, zh),
          payloadType,
          readOnly,
          burnAfterRead: Boolean(json.burnAfterRead ?? burnAfterRead),
          maxViews: maxViewCount,
          viewsUsed: 0,
          remainingViews:
            maxViewCount !== null
              ? maxViewCount
              : burnAfterRead
                ? 1
                : null,
          hasPassword: Boolean(json.hasPassword ?? password.trim()),
          createdAt: typeof json.createdAt === 'number' ? json.createdAt : Date.now(),
          expiresAt: json.expiresAt,
        };
        setOwnedTransits((prev) => {
          const next = [createdItem, ...prev.filter((item) => item.code !== json.code)].slice(0, MAX_OWNED_TRANSITS);
          saveOwnedTransits(next);
          return next;
        });
      }

      const shareUrl = `${window.location.origin}/?code=${json.code}`;
      const qrDataUrl = await QRCode.toDataURL(shareUrl, { width: 140, margin: 1 });
      setCreatedResult({
        mode: 'server',
        code: json.code,
        expiresAt: json.expiresAt,
        shareUrl,
        qrDataUrl,
      });
      onTransitGenerated?.(json.code);
    } catch (error) {
      if (sendMode === 'direct') {
        setSendError(zh ? '生成直传链接失败，请重试。' : 'Failed to create direct transit link.');
      } else {
        reportError(error, setSendError);
      }
    } finally {
      setSending(false);
    }
  };

  const refreshDashboard = async (itemsToCheck = ownedTransits) => {
    const now = Date.now();
    const candidates = itemsToCheck.filter((item) => item.expiresAt > now);
    if (candidates.length === 0) {
      if (itemsToCheck.length > 0) {
        setOwnedTransits([]);
        saveOwnedTransits([]);
      }
      return;
    }

    setDashboardLoading(true);
    setDashboardError('');
    try {
      const res = await transitRequest<{
        active: Array<{
          code: string;
          payloadType: 'source' | 'workspace';
          readOnly: boolean;
          burnAfterRead: boolean;
          maxViews: number | null;
          viewsUsed: number;
          remainingViews: number | null;
          hasPassword: boolean;
          createdAt: number;
          expiresAt: number;
        }>;
        inactiveCodes: string[];
      }>('/api/transit/dashboard', zh, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: candidates.map((item) => ({
            code: item.code,
            manageToken: item.manageToken,
          })),
        }),
      });

      const activeMap = new Map(res.active.map((entry) => [entry.code, entry]));
      const inactiveSet = new Set(res.inactiveCodes);
      setOwnedTransits((prev) => {
        const next: OwnedTransitItem[] = [];
        for (const item of prev) {
          if (inactiveSet.has(item.code) || item.expiresAt <= Date.now()) continue;
          const live = activeMap.get(item.code);
          if (live) {
            next.push({
              ...item,
              payloadType: live.payloadType,
              readOnly: live.readOnly,
              burnAfterRead: live.burnAfterRead,
              maxViews: live.maxViews,
              viewsUsed: live.viewsUsed,
              remainingViews: live.remainingViews,
              hasPassword: live.hasPassword,
              createdAt: live.createdAt,
              expiresAt: live.expiresAt,
            });
          } else {
            next.push(item);
          }
        }
        saveOwnedTransits(next);
        return next;
      });
    } catch (error) {
      reportError(error, setDashboardError);
    } finally {
      setDashboardLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'dashboard' && relayAvailable) {
      void refreshDashboard();
    }
  }, [tab, relayAvailable]);

  const handleRevokeTransit = async (item: OwnedTransitItem) => {
    if (revokingCode) return;
    setRevokingCode(item.code);
    setDashboardError('');
    try {
      await transitRequest<{ ok: boolean }>(`/api/transit/${item.code}`, zh, {
        method: 'DELETE',
        headers: { 'x-manage-token': item.manageToken },
      });
      setOwnedTransits((prev) => {
        const next = prev.filter((entry) => entry.code !== item.code);
        saveOwnedTransits(next);
        return next;
      });
      setConfirmRevokeCode((cur) => (cur === item.code ? null : cur));
      setCreatedResult((cur) => (cur?.mode === 'server' && cur.code === item.code ? null : cur));
    } catch (error) {
      if (error instanceof TransitRequestError && error.kind === 'request') {
        setOwnedTransits((prev) => {
          const next = prev.filter((entry) => entry.code !== item.code);
          saveOwnedTransits(next);
          return next;
        });
        setConfirmRevokeCode(null);
      } else {
        reportError(error, setDashboardError);
      }
    } finally {
      setRevokingCode(null);
    }
  };

  const recordRecentTransit = (item: RecentTransitItem) => {
    setRecentTransits((prev) => {
      const next = [item, ...prev.filter((entry) => entry.code !== item.code)].slice(0, MAX_RECENT_TRANSITS);
      saveRecentTransits(next);
      return next;
    });
  };

  const handleRemoveRecent = (code: string) => {
    setRecentTransits((prev) => {
      const next = prev.filter((entry) => entry.code !== code);
      saveRecentTransits(next);
      return next;
    });
  };

  const handleClearRecent = () => {
    setRecentTransits([]);
    saveRecentTransits([]);
  };

  const applyFetchedPayload = (
    json: TransitPayload,
    openedRef: string,
    wasPasswordProtected = false,
    directToken?: string
  ) => {
    if (directToken) {
      if (directToken.length <= MAX_STORED_DIRECT_TOKEN_CHARS) {
        recordRecentTransit({
          code: makeDirectRecentCode(directToken),
          mode: 'direct',
          directToken,
          payloadType: json.payloadType,
          title: extractTransitTitle(json.payloadType, json.payload, zh),
          viewedAt: Date.now(),
          requiresPassword: wasPasswordProtected,
        });
      }
    } else {
      const cleanCode = (json.code || openedRef).trim();
      if (/^\d{6}$/.test(cleanCode)) {
        recordRecentTransit({
          code: cleanCode,
          mode: 'server',
          payloadType: json.payloadType,
          title: extractTransitTitle(json.payloadType, json.payload, zh),
          viewedAt: Date.now(),
          expiresAt: typeof json.expiresAt === 'number' ? json.expiresAt : undefined,
          burned: Boolean(json.burnedNow),
          requiresPassword: wasPasswordProtected,
        });
      }
    }
    if (json.burnedNow) {
      setBurnedNotice(true);
    }
    if (json.payloadType === 'source') {
      const src = json.payload as { code?: string; language?: string };
      onLoadCodeOnly(String(src?.code || ''), src?.language);
    } else {
      const maybeScene = json.payload as Partial<SceneSchema>;
      if (maybeScene && maybeScene.version === '1.0.0' && Array.isArray(maybeScene.artboards)) {
        onLoadAlgoScene?.(maybeScene as SceneSchema);
      } else {
        onLoadWorkspace(json.payload as WorkspaceDocument, Boolean(json.readOnly));
      }
    }
    if (!json.burnedNow) {
      onClose();
    }
  };

  const handleFetchTransit = async (inputOverride?: string) => {
    const rawInput = (inputOverride ?? pickupCode).trim();
    const extracted = extractDirectTransitToken(rawInput);

    if (extracted) {
      setTab('receive');
      setPickupCode(rawInput);
      setReceiving(true);
      setReceiveError('');
      setNeedsPassword(false);
      setPendingDirectToken(null);
      setBurnedNotice(false);
      try {
        const decoded = await decodeDirectTransitToken(extracted.token);
        if (decoded.requiresPassword) {
          setPendingDirectToken(extracted.token);
          setNeedsPassword(true);
          setUnlockPassword('');
          return;
        }
        applyFetchedPayload(
          {
            payloadType: decoded.payloadType,
            payload: decoded.payload,
            readOnly: decoded.readOnly,
          },
          rawInput,
          false,
          extracted.token
        );
      } catch {
        setReceiveError(zh ? '直传链接或口令无效，请检查后重试。' : 'Invalid or corrupted direct transit link/token.');
      } finally {
        setReceiving(false);
      }
      return;
    }

    if (!/^\d{6}$/.test(rawInput)) {
      setReceiveError(
        zh ? '请粘贴直传链接 / 口令，或输入 6 位提取码' : 'Paste a direct link / token or enter a 6-digit code'
      );
      return;
    }

    if (!relayAvailable) {
      setReceiveError(
        zh
          ? '当前运行于纯本地离线模式，不支持 6 位服务中转码；请粘贴直传分享链接 / 口令，或在「本地存档」导入工作区。'
          : 'Running in local-only mode. Please paste a direct share link/token or load from Local Vault.'
      );
      return;
    }

    setTab('receive');
    setPickupCode(rawInput);
    setReceiving(true);
    setReceiveError('');
    setNeedsPassword(false);
    setPendingDirectToken(null);
    setBurnedNotice(false);
    try {
      const json = await transitRequest<TransitPayload>(`/api/transit/${rawInput}`, zh);
      if (json.requiresPassword) {
        setNeedsPassword(true);
        return;
      }
      applyFetchedPayload(json, rawInput, false);
    } catch (error) {
      reportError(error, setReceiveError);
    } finally {
      setReceiving(false);
    }
  };

  const handleVerifyPassword = async () => {
    if (receiving) return;
    setReceiving(true);
    setReceiveError('');
    try {
      if (pendingDirectToken) {
        const decoded = await decodeDirectTransitToken(pendingDirectToken, unlockPassword);
        const token = pendingDirectToken;
        setNeedsPassword(false);
        setPendingDirectToken(null);
        applyFetchedPayload(
          {
            payloadType: decoded.payloadType,
            payload: decoded.payload,
            readOnly: decoded.readOnly,
          },
          token,
          true,
          token
        );
        return;
      }
      const targetCode = pickupCode.trim();
      const json = await transitRequest<TransitPayload>(`/api/transit/${targetCode}/verify`, zh, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: unlockPassword }),
      });
      setNeedsPassword(false);
      applyFetchedPayload(json, targetCode, true);
    } catch (error) {
      if (pendingDirectToken) {
        const msg = error instanceof Error ? error.message : '';
        setReceiveError(
          msg === 'WRONG_PASSWORD'
            ? zh
              ? '访问密码错误，请重试。'
              : 'Incorrect password. Please try again.'
            : zh
              ? '直传链接或口令无效。'
              : 'Invalid or corrupted direct transit token.'
        );
      } else {
        reportError(error, setReceiveError);
      }
    } finally {
      setReceiving(false);
    }
  };

  const handleSaveToLocalVault = async () => {
    setLocalLoading(true);
    setLocalError('');
    setLocalNotice('');
    try {
      const fallbackTitle =
        workspace.titleData.problemTitle?.trim() ||
        workspace.codeData.fileName?.trim() ||
        workspace.name ||
        (zh ? '未命名工作区' : 'Untitled Workspace');
      const finalTitle = archiveTitle.trim() || fallbackTitle;
      const problemCode = workspace.titleData.problemCode?.trim();
      const targetId = archiveTitle.trim()
        ? problemCode
          ? `${problemCode}-${finalTitle}`
          : finalTitle
        : problemCode || `${finalTitle}-${Date.now()}`;
      const saved = await saveLocalWorkspace(targetId, finalTitle, workspace);
      setLocalNotice(
        zh ? `已保存「${saved.title}」到浏览器本地存档` : `Saved "${saved.title}" to Local Vault`
      );
      await refreshLocalVault();
    } catch {
      setLocalError(zh ? '保存到本地存储失败，请检查浏览器存储权限。' : 'Failed to save to local storage.');
    } finally {
      setLocalLoading(false);
    }
  };

  const handleDeleteLocalArchive = async (id: string) => {
    setLocalError('');
    setLocalNotice('');
    await deleteLocalWorkspace(id);
    await refreshLocalVault();
  };

  const handleExportSingleLocalArchive = (item: LocalSavedWorkspace) => {
    const blob = new Blob([JSON.stringify(item.workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.title.replace(/[^\w\u4e00-\u9fa5-]+/g, '_') || item.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportFullBackup = async () => {
    setLocalError('');
    setLocalNotice('');
    try {
      const bundle = await exportLocalBackupBundle();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `codetransit-local-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setLocalNotice(
        zh
          ? `已导出全量本地备份（${bundle.savedWorkspaces.length} 份存档 / ${bundle.snapshots.length} 个快照）`
          : `Exported backup (${bundle.savedWorkspaces.length} archives, ${bundle.snapshots.length} snapshots)`
      );
    } catch {
      setLocalError(zh ? '导出本地备份失败。' : 'Failed to export local backup.');
    }
  };

  const handleImportBackupFile = async (file: File) => {
    setLocalError('');
    setLocalNotice('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const stats = await importLocalBackupBundle(parsed);
      await refreshLocalVault();
      await onLocalBackupImported?.();
      setLocalNotice(
        zh
          ? `已恢复本地数据：${stats.workspacesImported} 份存档、${stats.snapshotsImported} 个快照、${stats.repoImported} 条题库模板`
          : `Restored ${stats.workspacesImported} archives, ${stats.snapshotsImported} snapshots, ${stats.repoImported} templates`
      );
    } catch {
      setLocalError(
        zh
          ? '备份文件格式无效，请选择 CodeTransit 导出的 JSON 备份或工作区文件。'
          : 'Invalid backup file. Please choose a valid CodeTransit JSON export.'
      );
    }
  };

  const handleRequestPersistence = async () => {
    const granted = await requestPersistentLocalStorage();
    await refreshLocalVault();
    if (granted) {
      setLocalNotice(zh ? '已开启浏览器持久化存储保护，数据不易被自动清理' : 'Persistent local storage enabled');
    } else {
      setLocalNotice(
        zh
          ? '已保存至 IndexedDB 与 localStorage（当前浏览器环境由系统自动管理持久化）'
          : 'Stored safely in IndexedDB & localStorage'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11151E] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <h2 className="text-base font-bold">{t.transitModal.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-4 text-xs font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('send')}
            className={`pb-2.5 border-b-2 flex items-center gap-1.5 cursor-pointer shrink-0 ${
              tab === 'send' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{t.transitModal.tabSend}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('receive')}
            className={`pb-2.5 border-b-2 flex items-center gap-1.5 cursor-pointer shrink-0 ${
              tab === 'receive' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'
            }`}
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>{t.transitModal.tabReceive}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('local')}
            className={`pb-2.5 border-b-2 flex items-center gap-1.5 cursor-pointer shrink-0 ${
              tab === 'local' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{t.transitModal.tabCloud}</span>
            {localWorkspaces.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                ({localWorkspaces.length})
              </span>
            )}
          </button>
          {(relayAvailable || ownedTransits.length > 0) && (
            <button
              type="button"
              onClick={() => setTab('dashboard')}
              className={`pb-2.5 border-b-2 flex items-center gap-1.5 cursor-pointer shrink-0 ${
                tab === 'dashboard' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>{t.transitModal.tabDashboard}</span>
              {ownedTransits.length > 0 && (
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  ({ownedTransits.length})
                </span>
              )}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs">
          {/* Local-First Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
            <div role="status" className="min-w-0 flex-1 flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <HardDrive aria-hidden="true" className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {zh
                  ? '纯本地存储已就绪（IndexedDB + 离线加密直传 · 无云端依赖）'
                  : 'Local Storage Ready (IndexedDB + Offline Encrypted Direct Links)'}
              </span>
            </div>
            {localOverview && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {zh
                  ? `${localOverview.workspaceCount} 存档 · ${formatBytes(localOverview.totalSavedBytes)}`
                  : `${localOverview.workspaceCount} saved · ${formatBytes(localOverview.totalSavedBytes)}`}
              </span>
            )}
          </div>

          {tab === 'send' && (
            <>
              {relayAvailable && (
                <div
                  role="tablist"
                  aria-label={zh ? '传输模式' : 'Transit Mode'}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sendMode === 'direct'}
                    onClick={() => {
                      setSendMode('direct');
                      setSendError('');
                      setCreatedResult(null);
                    }}
                    className={`px-3 py-2 rounded-md text-left transition-colors cursor-pointer ${
                      sendMode === 'direct'
                        ? 'bg-white dark:bg-[#181D29] text-slate-900 dark:text-white shadow-sm font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{zh ? '本地加密直传链接（推荐）' : 'Direct Encrypted Link'}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sendMode === 'server'}
                    onClick={() => {
                      setSendMode('server');
                      setSendError('');
                      setCreatedResult(null);
                    }}
                    className={`px-3 py-2 rounded-md text-left transition-colors cursor-pointer ${
                      sendMode === 'server'
                        ? 'bg-white dark:bg-[#181D29] text-slate-900 dark:text-white shadow-sm font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5 text-blue-500" />
                      <span>{zh ? '6 位提取码（本地服务中转）' : '6-Digit Code (Local Relay)'}</span>
                    </div>
                  </button>
                </div>
              )}

              <p className="text-slate-700 dark:text-slate-300">
                {sendMode === 'direct'
                  ? zh
                    ? '直接在浏览器本地压缩并编码为可分享链接与二维码，无需云端数据库即可跨设备打开；填写访问密码将使用 AES-256-GCM 端到端加密。'
                    : 'Compresses payload locally into a shareable URL and QR code with zero cloud storage. Optional password enables AES-256-GCM encryption.'
                  : zh
                    ? '生成 6 位数字提取码后，在同一局域网或当前服务下的接收设备输入即可提取。每次最多发送 2 MB。'
                    : 'Open this app on the receiving device and enter the six-digit pickup code (max 2 MB).'}
              </p>

              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={payloadType === 'source'}
                    onChange={() => setPayloadType('source')}
                    className="accent-blue-600"
                  />
                  <span>{t.transitModal.payloadSource}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={payloadType === 'workspace'}
                    onChange={() => setPayloadType('workspace')}
                    className="accent-blue-600"
                  />
                  <span>{t.transitModal.payloadWorkspace}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sendMode === 'server' && (
                  <>
                    <label className="space-y-1">
                      <span className="text-slate-500 block">{t.transitModal.ttl}</span>
                      <select
                        value={ttlMinutes}
                        onChange={(e) => setTtlMinutes(Number(e.target.value))}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
                      >
                        <option value={10}>10 {locale === 'zh-CN' ? '分钟' : 'Minutes'}</option>
                        <option value={60}>1 {locale === 'zh-CN' ? '小时' : 'Hour'}</option>
                        <option value={1440}>24 {locale === 'zh-CN' ? '小时' : 'Hours'}</option>
                        <option value={10080}>7 {locale === 'zh-CN' ? '天' : 'Days'}</option>
                        <option value={43200}>30 {locale === 'zh-CN' ? '天' : 'Days'}</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-slate-500 block">{t.transitModal.maxViews}</span>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={maxViews}
                        onChange={(e) => setMaxViews(e.target.value)}
                        placeholder={locale === 'zh-CN' ? '不限' : 'Unlimited'}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] font-mono tabular-nums"
                      />
                    </label>
                  </>
                )}

                <label className="sm:col-span-2 space-y-1">
                  <span className="text-slate-500 block">{t.transitModal.passwordOptional}</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4">
                {sendMode === 'server' && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={burnAfterRead}
                      onChange={(e) => setBurnAfterRead(e.target.checked)}
                      className="accent-rose-500"
                    />
                    <Flame className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t.transitModal.burnAfterRead}</span>
                  </label>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={readOnly}
                    onChange={(e) => setReadOnly(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>{t.transitModal.readOnly}</span>
                </label>
              </div>

              {sendError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{sendError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={sending}
                onClick={handleCreateTransit}
                className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {sendMode === 'direct'
                    ? zh
                      ? '生成本地直传分享链接'
                      : 'Generate Direct Share Link'
                    : t.transitModal.generateCode}
                </span>
              </button>

              {createdResult && (
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="space-y-2.5 flex-1 min-w-0 w-full">
                    {createdResult.mode === 'server' && createdResult.code ? (
                      <>
                        <div className="text-slate-500 dark:text-slate-400">{t.transitModal.pickupCodeLabel}</div>
                        <div className="flex items-center gap-3">
                          <span className="text-3xl font-mono font-bold tracking-[0.22em] tabular-nums text-emerald-500">
                            {createdResult.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy('code', createdResult.code!)}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/15 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{locale === 'zh-CN' ? '复制' : 'Copy'}</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {zh ? '本地直传链接已就绪' : 'Direct Transit Link Ready'}
                        </span>
                        {createdResult.encrypted && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300">
                            <Lock className="w-3 h-3" />
                            <span>{zh ? '已启用 AES-256 密码加密' : 'AES-256 Encrypted'}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={createdResult.shareUrl}
                        aria-label={t.transitModal.shareLink}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-black/30 font-mono text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy('url', createdResult.shareUrl)}
                        className="h-8 px-2.5 rounded border border-slate-300 dark:border-white/15 flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{zh ? '复制链接' : 'Copy Link'}</span>
                      </button>
                    </div>

                    {createdResult.mode === 'direct' && createdResult.token && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={createdResult.token}
                          aria-label={zh ? '直传口令' : 'Direct Token'}
                          className="flex-1 min-w-0 h-8 px-2.5 rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-black/30 font-mono text-[11px] text-slate-600 dark:text-slate-300"
                        />
                        <button
                          type="button"
                          onClick={() => handleCopy('token', createdResult.token!)}
                          className="h-8 px-2.5 rounded border border-slate-300 dark:border-white/15 flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{zh ? '复制口令' : 'Copy Token'}</span>
                        </button>
                      </div>
                    )}

                    {createdResult.expiresAt ? (
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {locale === 'zh-CN' ? '过期时间: ' : 'Expires: '}
                        {new Date(createdResult.expiresAt).toLocaleString()}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        {zh ? '链接永久有效（数据自包含于链接，不依赖任何云端空间）' : 'Link never expires (self-contained in URL)'}
                      </div>
                    )}
                  </div>

                  {createdResult.qrDataUrl ? (
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <div className="p-2 bg-white rounded-lg border border-slate-200">
                        <img
                          src={createdResult.qrDataUrl}
                          alt={t.transitModal.qrLabel}
                          className="w-[140px] h-[140px] block"
                        />
                      </div>
                      <span className="text-[11px] text-slate-500">{t.transitModal.qrLabel}</span>
                    </div>
                  ) : (
                    <div className="w-full sm:w-[156px] p-3 rounded-lg border border-dashed border-slate-300 dark:border-white/15 text-center text-[11px] text-slate-500 shrink-0">
                      {zh ? '工作区内容较长，已省略二维码；请直接复制上方链接或口令分享。' : 'Payload exceeds QR capacity; copy the link or token to share.'}
                    </div>
                  )}
                </div>
              )}

              {recentTransits.length > 0 && (
                <section aria-label={t.transitModal.recentlyViewedTitle} className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{t.transitModal.recentlyViewedTitle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('receive')}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {zh ? '查看全部 →' : 'View all →'}
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                    {recentTransits.slice(0, 3).map((item) => {
                      const isExpired = Boolean(item.expiresAt && item.expiresAt <= Date.now());
                      const unavailable = Boolean(item.burned || isExpired);
                      const openTarget = item.mode === 'direct' && item.directToken ? item.directToken : item.code;
                      return (
                        <div key={item.code} className="px-3 py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <span className="font-mono font-semibold tabular-nums tracking-wider text-slate-900 dark:text-white shrink-0">
                              {item.mode === 'direct' ? (zh ? '直传' : 'LINK') : item.code}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 truncate">{item.title}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {unavailable ? (
                              <span className="text-[11px] text-slate-400">
                                {item.burned ? t.transitModal.statusBurned : t.transitModal.statusExpired}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={receiving}
                                onClick={() => void handleFetchTransit(openTarget)}
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{t.transitModal.reopenBtn}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {tab === 'receive' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pickupCode}
                  onChange={(e) => setPickupCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleFetchTransit();
                  }}
                  placeholder={
                    relayAvailable
                      ? zh
                        ? '粘贴直传链接 / 口令，或输入 6 位提取码'
                        : 'Paste direct link / token or enter 6-digit code'
                      : zh
                        ? '粘贴直传分享链接或直传口令 (ct1:...)'
                        : 'Paste direct share link or token (ct1:...)'
                  }
                  className={`flex-1 h-11 px-4 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono ${
                    /^\d{0,6}$/.test(pickupCode.trim()) && pickupCode.trim().length > 0
                      ? 'text-lg tracking-[0.25em] text-center tabular-nums'
                      : 'text-xs text-left'
                  }`}
                />
                <button
                  type="button"
                  disabled={receiving}
                  onClick={() => handleFetchTransit()}
                  className="px-5 h-11 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer flex items-center gap-2 shrink-0"
                >
                  {receiving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{t.transitModal.fetchBtn}</span>
                </button>
              </div>

              {needsPassword && (
                <div className="p-4 rounded-lg border border-amber-500/30 bg-amber-500/10 space-y-2.5">
                  <div className="flex items-center gap-2 text-amber-500 font-medium">
                    <Lock className="w-4 h-4" />
                    <span>{t.transitModal.enterPasswordPrompt}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={unlockPassword}
                      onChange={(e) => setUnlockPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleVerifyPassword();
                      }}
                      className="flex-1 h-9 px-3 rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-black/30"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyPassword}
                      className="px-4 h-9 rounded bg-blue-600 text-white font-semibold cursor-pointer"
                    >
                      {t.transitModal.verifyUnlock}
                    </button>
                  </div>
                </div>
              )}

              {receiveError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{receiveError}</span>
                </div>
              )}

              {burnedNotice && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 flex items-center justify-between gap-2">
                  <span>{t.transitModal.burnedNotice}</span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    {locale === 'zh-CN' ? '进入画布' : 'Open Canvas'}
                  </button>
                </div>
              )}

              {/* Recently Viewed Section */}
              <section aria-label={t.transitModal.recentlyViewedTitle} className="pt-2 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t.transitModal.recentlyViewedTitle}</span>
                  </div>
                  {recentTransits.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearRecent}
                      className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 hover:underline cursor-pointer"
                    >
                      {t.transitModal.clearHistory}
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                  {recentTransits.length === 0 ? (
                    <div className="p-4 text-center text-slate-500 dark:text-slate-400">
                      {t.transitModal.recentlyViewedEmpty}
                    </div>
                  ) : (
                    recentTransits.map((item) => {
                      const isExpired = Boolean(item.expiresAt && item.expiresAt <= Date.now());
                      const unavailable = Boolean(item.burned || isExpired);
                      const isDirect = item.mode === 'direct' && Boolean(item.directToken);
                      const openTarget = isDirect ? item.directToken! : item.code;
                      const copyTarget = isDirect
                        ? `${window.location.origin}/?t=${encodeURIComponent(item.directToken!)}`
                        : item.code;
                      return (
                        <div key={item.code} className="p-3 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-sm tracking-[0.12em] tabular-nums text-slate-900 dark:text-white shrink-0">
                                {isDirect ? (zh ? '直传' : 'LINK') : item.code}
                              </span>
                              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                {item.title}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>
                                {item.payloadType === 'source'
                                  ? zh
                                    ? '源代码'
                                    : 'Source'
                                  : zh
                                    ? '工作区'
                                    : 'Workspace'}
                              </span>
                              {item.requiresPassword && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{t.transitModal.statusProtected}</span>
                                </>
                              )}
                              {item.burned && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-rose-600 dark:text-rose-400">
                                    {t.transitModal.statusBurned}
                                  </span>
                                </>
                              )}
                              {!item.burned && isExpired && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-600 dark:text-amber-400">
                                    {t.transitModal.statusExpired}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>
                                {new Date(item.viewedAt).toLocaleString(undefined, {
                                  month: 'numeric',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(`recent-${item.code}`, copyTarget)}
                              title={isDirect ? (zh ? '复制直传链接' : 'Copy direct link') : (zh ? '复制提取码' : 'Copy code')}
                              className="p-1.5 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                            >
                              {copiedKey === `recent-${item.code}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={receiving || unavailable}
                              onClick={() => void handleFetchTransit(openTarget)}
                              className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t.transitModal.reopenBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveRecent(item.code)}
                              title={zh ? '移除记录' : 'Remove'}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'local' && (
            <div className="space-y-4">
              <p className="text-slate-600 dark:text-slate-300">{t.transitModal.cloudSyncHint}</p>

              {/* Local Storage Overview Cards */}
              {localOverview && (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {zh ? '本地工作区存档' : 'Local Archives'}
                    </div>
                    <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {localOverview.workspaceCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {zh ? '版本快照' : 'Snapshots'}
                    </div>
                    <div className="mt-1 text-lg font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {localOverview.snapshotCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {zh ? '已用本地存储' : 'Local Size'}
                    </div>
                    <div className="mt-1 text-lg font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatBytes(localOverview.totalSavedBytes)}
                    </div>
                  </div>
                </div>
              )}

              {/* Save Current Workspace to Local Vault */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={archiveTitle}
                  onChange={(e) => setArchiveTitle(e.target.value)}
                  placeholder={t.transitModal.syncKeyPlaceholder}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30"
                />
                <button
                  type="button"
                  disabled={localLoading}
                  onClick={() => void handleSaveToLocalVault()}
                  className="px-4 h-9 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{t.transitModal.saveToCloud}</span>
                </button>
              </div>

              {/* Backup / Restore / Persistent Lock Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportFullBackup()}
                    className="h-8 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-500" />
                    <span>{zh ? '导出全部本地备份 (.json)' : 'Export All Backup (.json)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{zh ? '从本地文件恢复' : 'Restore Backup'}</span>
                  </button>
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportBackupFile(f);
                      e.target.value = '';
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleRequestPersistence()}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] flex items-center gap-1 cursor-pointer ${
                    localOverview?.persistentGranted
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                      : 'border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {localOverview?.persistentGranted
                      ? zh
                        ? '已锁定本地持久存储'
                        : 'Persistent Locked'
                      : zh
                        ? '开启持久存储保护'
                        : 'Lock Persistence'}
                  </span>
                </button>
              </div>

              {localError && (
                <div role="alert" className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
                  {localError}
                </div>
              )}
              {localNotice && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                  {localNotice}
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                {localWorkspaces.length === 0 ? (
                  <div className="p-5 text-center text-slate-500 dark:text-slate-400">
                    {zh
                      ? '暂无命名本地存档，点击上方「保存到本地存档」即可把当前工作区永久保留在本机浏览器中'
                      : 'No local archives yet. Click Save to Local Vault to store this workspace offline.'}
                  </div>
                ) : (
                  localWorkspaces.map((item) => (
                    <div key={item.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums flex items-center gap-2">
                          <span className="font-mono uppercase">{item.language}</span>
                          <span>·</span>
                          <span>{formatBytes(item.sizeBytes)}</span>
                          <span>·</span>
                          <span>{new Date(item.updatedAt).toLocaleString()}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExportSingleLocalArchive(item)}
                          title={zh ? '导出 JSON 文件' : 'Export JSON'}
                          className="p-1.5 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadWorkspace(item.workspace, false);
                            onClose();
                          }}
                          className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                        >
                          {t.transitModal.loadFromCloud}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLocalArchive(item.id)}
                          title={zh ? '删除存档' : 'Delete archive'}
                          className="p-1.5 rounded text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'dashboard' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.transitModal.dashboardTitle}
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400">
                    {t.transitModal.dashboardSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={dashboardLoading || ownedTransits.length === 0 || !relayAvailable}
                  onClick={() => void refreshDashboard()}
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-45 font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dashboardLoading ? 'animate-spin' : ''}`} />
                  <span>{t.transitModal.refreshBtn}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.transitModal.dashboardActiveCount}
                  </div>
                  <div className="mt-1 text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {ownedTransits.filter((item) => item.expiresAt > Date.now()).length}
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.transitModal.dashboardExpiringSoon}
                  </div>
                  <div className="mt-1 text-xl font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                    {
                      ownedTransits.filter(
                        (item) => item.expiresAt > Date.now() && item.expiresAt - Date.now() <= 60 * 60_000
                      ).length
                    }
                  </div>
                </div>
              </div>

              {dashboardError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{dashboardError}</span>
                </div>
              )}

              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                {ownedTransits.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 dark:text-slate-400 space-y-3">
                    <p>{t.transitModal.dashboardEmpty}</p>
                    <button
                      type="button"
                      onClick={() => setTab('send')}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                    >
                      {t.transitModal.tabSend}
                    </button>
                  </div>
                ) : (
                  ownedTransits.map((item) => {
                    const shareUrl = `${window.location.origin}/?code=${item.code}`;
                    const totalAllowed =
                      item.maxViews !== null
                        ? item.maxViews
                        : item.burnAfterRead
                          ? 1
                          : null;
                    const remainingCount =
                      totalAllowed !== null
                        ? Math.max(0, item.remainingViews ?? totalAllowed - item.viewsUsed)
                        : null;
                    const remainingPct =
                      totalAllowed !== null && totalAllowed > 0 && remainingCount !== null
                        ? Math.min(100, Math.max(0, Math.round((remainingCount / totalAllowed) * 100)))
                        : 100;
                    const barFillClass =
                      totalAllowed === null
                        ? 'fill-blue-500/65 dark:fill-blue-400/65'
                        : remainingPct > 50
                          ? 'fill-emerald-500'
                          : remainingPct > 20
                            ? 'fill-amber-500'
                            : 'fill-rose-500';
                    const remainingText =
                      item.burnAfterRead && item.maxViews === null
                        ? zh
                          ? '1 / 1 次（阅后即焚）'
                          : '1 / 1 (Burn)'
                        : item.maxViews !== null
                          ? `${remainingCount} / ${item.maxViews} (${remainingPct}%)`
                          : zh
                            ? `${t.transitModal.viewsUnlimited}（已用 ${item.viewsUsed} 次）`
                            : `${t.transitModal.viewsUnlimited} (${item.viewsUsed} used)`;
                    const isConfirming = confirmRevokeCode === item.code;
                    const isRevoking = revokingCode === item.code;

                    return (
                      <div key={item.code} className="p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <span className="font-mono font-bold text-base tracking-[0.16em] tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                              {item.code}
                            </span>
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {item.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(`dash-code-${item.code}`, item.code)}
                              title={zh ? '复制提取码' : 'Copy code'}
                              className="h-8 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                            >
                              {copiedKey === `dash-code-${item.code}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{zh ? '提取码' : 'Code'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(`dash-url-${item.code}`, shareUrl)}
                              title={zh ? '复制分享链接' : 'Copy share link'}
                              className="h-8 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                            >
                              {copiedKey === `dash-url-${item.code}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Link2 className="w-3.5 h-3.5" />
                              )}
                              <span>{zh ? '链接' : 'Link'}</span>
                            </button>

                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isRevoking}
                                  onClick={() => void handleRevokeTransit(item)}
                                  className="h-8 px-2.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  {isRevoking && <Loader2 className="w-3 h-3 animate-spin" />}
                                  <span>{t.transitModal.confirmRevokeBtn}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isRevoking}
                                  onClick={() => setConfirmRevokeCode(null)}
                                  className="h-8 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  {t.transitModal.cancelBtn}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(revokingCode) || !relayAvailable}
                                onClick={() => setConfirmRevokeCode(item.code)}
                                className="h-8 px-2.5 rounded border border-rose-300 dark:border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-45 font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>{t.transitModal.revokeBtn}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums items-start">
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="text-slate-500 dark:text-slate-400">
                              {t.transitModal.expiresLabel}:
                            </span>
                            <span>{new Date(item.expiresAt).toLocaleString()}</span>
                            <span className="text-slate-400">
                              ({formatRemainingDuration(item.expiresAt, zh)})
                            </span>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`${item.code} ${t.transitModal.viewsRemainingLabel}`}
                            aria-valuemin={0}
                            aria-valuemax={totalAllowed ?? undefined}
                            aria-valuenow={remainingCount ?? undefined}
                            className="space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>{t.transitModal.viewsRemainingLabel}</span>
                              </span>
                              <span className="font-medium text-slate-800 dark:text-slate-100">
                                {remainingText}
                              </span>
                            </div>
                            <svg
                              viewBox="0 0 100 6"
                              preserveAspectRatio="none"
                              aria-hidden="true"
                              className="w-full h-1.5 block rounded-sm overflow-hidden"
                            >
                              <rect
                                x="0"
                                y="0"
                                width="100"
                                height="6"
                                rx="3"
                                className="fill-slate-200 dark:fill-white/10"
                              />
                              <rect
                                x="0"
                                y="0"
                                width={remainingPct}
                                height="6"
                                rx="3"
                                className={`transition-all duration-300 ${barFillClass}`}
                              />
                            </svg>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
