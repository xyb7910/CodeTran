import { openDB, IDBPDatabase } from 'idb';
import { SEED_REPOSITORY } from '../constants/seedRepository';
import { Locale, RepositoryEntry, UIThemeMode, WorkspaceDocument, WorkspaceSnapshot } from '../types/workspace';

const DB_NAME = 'yanpb-codetransit-db';
const DB_VERSION = 2;

const FALLBACK_DRAFT_KEY = 'codetransit_active_draft_fallback_v1';
const FALLBACK_PREFS_KEY = 'codetransit_prefs_fallback_v1';
const FALLBACK_SAVED_WORKSPACES_KEY = 'codetransit_local_workspaces_fallback_v1';

export interface UserPreferences {
  locale: Locale;
  themeMode: UIThemeMode;
}

export interface LocalSavedWorkspace {
  id: string;
  title: string;
  language: string;
  updatedAt: number;
  sizeBytes: number;
  workspace: WorkspaceDocument;
}

export interface LocalStorageOverview {
  workspaceCount: number;
  snapshotCount: number;
  repoCount: number;
  totalSavedBytes: number;
  browserUsedBytes?: number;
  browserQuotaBytes?: number;
  persistentGranted?: boolean;
}

export interface LocalBackupBundle {
  version: 'codetransit-local-backup-v1';
  exportedAt: number;
  activeDraft?: WorkspaceDocument | null;
  savedWorkspaces: LocalSavedWorkspace[];
  snapshots: WorkspaceSnapshot[];
  customRepository: RepositoryEntry[];
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('workspaces')) {
          db.createObjectStore('workspaces', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('local_workspaces')) {
          db.createObjectStore('local_workspaces', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('repository')) {
          db.createObjectStore('repository', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences');
        }
      },
    });
  }
  return dbPromise;
}

function readLocalFallback<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalFallback(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore private mode / quota limits gracefully
  }
}

function estimateJsonBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

export async function loadActiveWorkspace(): Promise<WorkspaceDocument | null> {
  try {
    const db = await getDb();
    const doc = (await db.get('workspaces', 'active-draft')) as WorkspaceDocument | undefined;
    const fallback = readLocalFallback<WorkspaceDocument>(FALLBACK_DRAFT_KEY);
    if (doc && fallback) {
      return (fallback.updatedAt || 0) > (doc.updatedAt || 0) ? fallback : doc;
    }
    return doc || fallback || null;
  } catch {
    return readLocalFallback<WorkspaceDocument>(FALLBACK_DRAFT_KEY);
  }
}

export async function saveActiveWorkspace(workspace: WorkspaceDocument): Promise<void> {
  const payload: WorkspaceDocument = { ...workspace, id: 'active-draft', updatedAt: Date.now() };
  writeLocalFallback(FALLBACK_DRAFT_KEY, payload);
  try {
    const db = await getDb();
    await db.put('workspaces', payload);
  } catch {
    // Fallback mirror already persisted in localStorage
  }
}

export function flushActiveWorkspaceSync(workspace: WorkspaceDocument): void {
  const payload: WorkspaceDocument = { ...workspace, id: 'active-draft', updatedAt: Date.now() };
  writeLocalFallback(FALLBACK_DRAFT_KEY, payload);
}

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const db = await getDb();
    const prefs = await db.get('preferences', 'user-prefs');
    if (prefs && typeof prefs === 'object') {
      return {
        locale: prefs.locale === 'en-US' ? 'en-US' : 'zh-CN',
        themeMode: prefs.themeMode === 'light' ? 'light' : 'dark',
      };
    }
  } catch {
    // fallback to localStorage
  }
  const fallback = readLocalFallback<Partial<UserPreferences>>(FALLBACK_PREFS_KEY);
  return {
    locale: fallback?.locale === 'en-US' ? 'en-US' : 'zh-CN',
    themeMode: fallback?.themeMode === 'light' ? 'light' : 'dark',
  };
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  writeLocalFallback(FALLBACK_PREFS_KEY, prefs);
  try {
    const db = await getDb();
    await db.put('preferences', prefs, 'user-prefs');
  } catch {
    // ignore
  }
}

export async function loadLocalWorkspaces(): Promise<LocalSavedWorkspace[]> {
  try {
    const db = await getDb();
    const rows = (await db.getAll('local_workspaces')) as LocalSavedWorkspace[];
    if (rows.length > 0) {
      return [...rows].sort((a, b) => b.updatedAt - a.updatedAt);
    }
  } catch {
    // fallback below
  }
  const fallback = readLocalFallback<LocalSavedWorkspace[]>(FALLBACK_SAVED_WORKSPACES_KEY);
  return Array.isArray(fallback) ? [...fallback].sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export async function saveLocalWorkspace(
  rawId: string,
  rawTitle: string,
  workspace: WorkspaceDocument
): Promise<LocalSavedWorkspace> {
  const cleanId =
    rawId
      .trim()
      .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || `ws-${Date.now()}`;
  const title = rawTitle.trim() || workspace.titleData.problemTitle || workspace.name || 'Untitled Workspace';
  const now = Date.now();
  const cloned: WorkspaceDocument = {
    ...structuredClone(workspace),
    id: cleanId,
    name: title,
    updatedAt: now,
  };
  const record: LocalSavedWorkspace = {
    id: cleanId,
    title,
    language: workspace.codeData.language,
    updatedAt: now,
    sizeBytes: estimateJsonBytes(cloned),
    workspace: cloned,
  };

  try {
    const db = await getDb();
    await db.put('local_workspaces', record);
    const all = (await db.getAll('local_workspaces')) as LocalSavedWorkspace[];
    writeLocalFallback(FALLBACK_SAVED_WORKSPACES_KEY, all.slice(0, 30));
  } catch {
    const existing = readLocalFallback<LocalSavedWorkspace[]>(FALLBACK_SAVED_WORKSPACES_KEY) || [];
    const next = [record, ...existing.filter((item) => item.id !== cleanId)].slice(0, 30);
    writeLocalFallback(FALLBACK_SAVED_WORKSPACES_KEY, next);
  }
  return record;
}

export async function deleteLocalWorkspace(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete('local_workspaces', id);
    const all = (await db.getAll('local_workspaces')) as LocalSavedWorkspace[];
    writeLocalFallback(FALLBACK_SAVED_WORKSPACES_KEY, all.slice(0, 30));
  } catch {
    const existing = readLocalFallback<LocalSavedWorkspace[]>(FALLBACK_SAVED_WORKSPACES_KEY) || [];
    writeLocalFallback(
      FALLBACK_SAVED_WORKSPACES_KEY,
      existing.filter((item) => item.id !== id)
    );
  }
}

export async function getLocalStorageOverview(): Promise<LocalStorageOverview> {
  const [savedWorkspaces, snapshots, repoEntries] = await Promise.all([
    loadLocalWorkspaces(),
    loadSnapshots(),
    loadRepositoryEntries(),
  ]);
  const totalSavedBytes =
    savedWorkspaces.reduce((acc, w) => acc + (w.sizeBytes || estimateJsonBytes(w.workspace)), 0) +
    estimateJsonBytes(snapshots);

  let browserUsedBytes: number | undefined;
  let browserQuotaBytes: number | undefined;
  let persistentGranted: boolean | undefined;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') browserUsedBytes = est.usage;
        if (typeof est.quota === 'number') browserQuotaBytes = est.quota;
      }
      if (typeof navigator.storage.persisted === 'function') {
        persistentGranted = await navigator.storage.persisted();
      }
    }
  } catch {
    // ignore browser storage API restrictions
  }

  return {
    workspaceCount: savedWorkspaces.length,
    snapshotCount: snapshots.length,
    repoCount: repoEntries.length,
    totalSavedBytes,
    browserUsedBytes,
    browserQuotaBytes,
    persistentGranted,
  };
}

export async function requestPersistentLocalStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function exportLocalBackupBundle(): Promise<LocalBackupBundle> {
  const [activeDraft, savedWorkspaces, snapshots, repo] = await Promise.all([
    loadActiveWorkspace(),
    loadLocalWorkspaces(),
    loadSnapshots(),
    loadRepositoryEntries(),
  ]);
  const seedIds = new Set(SEED_REPOSITORY.map((s) => s.id));
  return {
    version: 'codetransit-local-backup-v1',
    exportedAt: Date.now(),
    activeDraft,
    savedWorkspaces,
    snapshots,
    customRepository: repo.filter((r) => !seedIds.has(r.id)),
  };
}

export async function importLocalBackupBundle(raw: unknown): Promise<{
  workspacesImported: number;
  snapshotsImported: number;
  repoImported: number;
}> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('INVALID_BACKUP');
  }
  const obj = raw as Partial<LocalBackupBundle> & Partial<WorkspaceDocument>;

  // Also support importing a single WorkspaceDocument directly
  if (!obj.version && obj.codeData && obj.titleData) {
    const ws = obj as WorkspaceDocument;
    await saveLocalWorkspace(
      ws.titleData.problemCode || ws.id || `ws-${Date.now()}`,
      ws.titleData.problemTitle || ws.name || 'Imported Workspace',
      ws
    );
    return { workspacesImported: 1, snapshotsImported: 0, repoImported: 0 };
  }

  if (obj.version !== 'codetransit-local-backup-v1') {
    throw new Error('INVALID_BACKUP');
  }

  let workspacesImported = 0;
  let snapshotsImported = 0;
  let repoImported = 0;

  if (Array.isArray(obj.savedWorkspaces)) {
    for (const item of obj.savedWorkspaces) {
      if (item && typeof item === 'object' && item.workspace && item.workspace.codeData) {
        await saveLocalWorkspace(
          item.id || `ws-${Date.now()}-${workspacesImported}`,
          item.title || item.workspace.name || 'Restored Workspace',
          item.workspace
        );
        workspacesImported += 1;
      }
    }
  }

  if (Array.isArray(obj.snapshots)) {
    for (const snap of obj.snapshots) {
      if (snap && typeof snap === 'object' && snap.id && snap.workspace) {
        await saveSnapshot(snap);
        snapshotsImported += 1;
      }
    }
  }

  if (Array.isArray(obj.customRepository)) {
    for (const entry of obj.customRepository) {
      if (entry && typeof entry === 'object' && entry.id && entry.workspace) {
        await saveRepositoryEntry(entry);
        repoImported += 1;
      }
    }
  }

  return { workspacesImported, snapshotsImported, repoImported };
}

export async function loadRepositoryEntries(): Promise<RepositoryEntry[]> {
  try {
    const db = await getDb();
    const existing = (await db.getAll('repository')) as RepositoryEntry[];
    if (existing.length === 0) {
      const tx = db.transaction('repository', 'readwrite');
      for (const item of SEED_REPOSITORY) {
        await tx.store.put(item);
      }
      await tx.done;
      return [...SEED_REPOSITORY];
    }
    return existing.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [...SEED_REPOSITORY];
  }
}

export async function saveRepositoryEntry(entry: RepositoryEntry): Promise<void> {
  const db = await getDb();
  await db.put('repository', { ...entry, updatedAt: Date.now() });
}

export async function deleteRepositoryEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('repository', id);
}

export async function loadSnapshots(): Promise<WorkspaceSnapshot[]> {
  try {
    const db = await getDb();
    const all = (await db.getAll('snapshots')) as WorkspaceSnapshot[];
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
  const db = await getDb();
  await db.put('snapshots', snapshot);
}

export async function deleteSnapshot(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('snapshots', id);
}
