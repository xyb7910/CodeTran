import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { IdeLeftActivity, IdeProject, IdeVirtualFile } from '../../../types/ideDebug';
import { getIdeFileExtension } from '../../../utils/ideProjectStorage';

interface IdeFileExplorerProps {
  zh: boolean;
  activity: IdeLeftActivity;
  projects: IdeProject[];
  project: IdeProject;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onDuplicateProject: () => void;
  onRenameProject: (name: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenFile: (fileId: string) => void;
  onCreateFile: (path: string, role?: IdeVirtualFile['role']) => void;
  onRenameFile: (fileId: string, newPath: string) => void;
  onDuplicateFile: (fileId: string) => void;
  onDeleteFile: (fileId: string) => void;
  onExportZip: () => void;
  onImportZip: (file: File) => void;
  onBatchImportSamples: (files: FileList) => void;
  onJumpToMatch: (fileId: string, line: number) => void;
  onCreateSnapshot: () => void;
  onRestoreSnapshot: (snapId: string) => void;
}

export const IdeFileExplorer: React.FC<IdeFileExplorerProps> = ({
  zh,
  activity,
  projects,
  project,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onOpenFile,
  onCreateFile,
  onRenameFile,
  onDuplicateFile,
  onDeleteFile,
  onExportZip,
  onImportZip,
  onBatchImportSamples,
  onJumpToMatch,
  onCreateSnapshot,
  onRestoreSnapshot,
}) => {
  const [newFileName, setNewFileName] = useState('');
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [editingProjName, setEditingProjName] = useState(false);
  const [projNameDraft, setProjNameDraft] = useState(project.name);

  // Search panel state
  const [searchQuery, setSearchQuery] = useState('');
  const [useRegex, setUseRegex] = useState(false);

  const zipInputRef = useRef<HTMLInputElement>(null);
  const sampleBatchRef = useRef<HTMLInputElement>(null);

  const sortedFiles = useMemo(() => {
    return [...project.files].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.path.localeCompare(b.path);
    });
  }, [project.files]);

  const searchMatches = useMemo(() => {
    if (activity !== 'search' || !searchQuery.trim()) return [];
    const results: Array<{ fileId: string; path: string; line: number; preview: string }> = [];
    let re: RegExp | null = null;
    if (useRegex) {
      try {
        re = new RegExp(searchQuery, 'i');
      } catch {
        return [];
      }
    }
    const qLower = searchQuery.toLowerCase();
    for (const f of project.files) {
      if (f.kind !== 'file') continue;
      const lines = f.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const hit = re ? re.test(line) : line.toLowerCase().includes(qLower);
        if (hit) {
          results.push({ fileId: f.id, path: f.path, line: i + 1, preview: line.trim() });
          if (results.length >= 80) return results;
        }
      }
    }
    return results;
  }, [activity, searchQuery, useRegex, project.files]);

  if (activity === 'search') {
    return (
      <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 text-xs">
        <div className="font-semibold text-slate-800 dark:text-slate-100">
          {zh ? '工程全局搜索' : 'Global Search'}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={zh ? '搜索全部源码与样例...' : 'Search across all files...'}
              className="w-full h-8 pl-8 pr-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setUseRegex((v) => !v)}
            title={zh ? '正则表达式' : 'Use Regular Expression'}
            className={`h-8 px-2 rounded-lg border font-mono text-[11px] cursor-pointer ${
              useRegex
                ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'border-slate-300 dark:border-white/15 text-slate-500'
            }`}
          >
            .*
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10">
          {!searchQuery.trim() ? (
            <div className="p-4 text-center text-slate-500">
              {zh ? '输入关键词即可跨文件定位代码行。' : 'Type to search across all project files.'}
            </div>
          ) : searchMatches.length === 0 ? (
            <div className="p-4 text-center text-slate-500">
              {zh ? '未找到匹配内容' : 'No matches found'}
            </div>
          ) : (
            searchMatches.map((m, idx) => (
              <button
                key={`${m.fileId}-${m.line}-${idx}`}
                type="button"
                onClick={() => onJumpToMatch(m.fileId, m.line)}
                className="w-full py-2 px-1 text-left hover:bg-slate-100 dark:hover:bg-white/[0.04] cursor-pointer"
              >
                <div className="flex items-center justify-between font-mono text-[11px] text-blue-600 dark:text-blue-400">
                  <span className="truncate">{m.path}</span>
                  <span className="tabular-nums text-slate-400">:{m.line}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate mt-0.5">
                  {m.preview}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  if (activity === 'history') {
    return (
      <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-blue-500" />
            <span>{zh ? '工程版本快照' : 'Project Snapshots'}</span>
          </span>
          <button
            type="button"
            onClick={onCreateSnapshot}
            className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>{zh ? '保存' : 'Save'}</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto space-y-2">
          {project.snapshots.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-center text-slate-500">
              {zh
                ? '暂无工程快照。点击「保存」可备份当前全部代码文件。'
                : 'No snapshots yet. Click Save to checkpoint all project files.'}
            </div>
          ) : (
            project.snapshots.map((snap) => (
              <div
                key={snap.id}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-white/10 space-y-1.5"
              >
                <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                  {snap.label}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                  <span>{new Date(snap.createdAt).toLocaleTimeString()}</span>
                  <button
                    type="button"
                    onClick={() => onRestoreSnapshot(snap.id)}
                    className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer font-sans font-medium"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{zh ? '恢复' : 'Restore'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 gap-3 text-xs">
      {/* Multi-Project Switcher */}
      <div className="space-y-1.5 pb-2 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>{zh ? '当前工程' : 'Project'}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onCreateProject}
              title={zh ? '新建工程' : 'New Project'}
              className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDuplicateProject}
              title={zh ? '复制当前工程' : 'Duplicate Project'}
              className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            {projects.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteProject(project.id)}
                title={zh ? '删除当前工程' : 'Delete Project'}
                className="p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <select
          aria-label={zh ? '切换工程' : 'Select project'}
          value={project.id}
          onChange={(e) => onSelectProject(e.target.value)}
          className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs font-medium"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {editingProjName ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (projNameDraft.trim()) onRenameProject(projNameDraft.trim());
              setEditingProjName(false);
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              value={projNameDraft}
              onChange={(e) => setProjNameDraft(e.target.value)}
              className="flex-1 h-7 px-2 rounded border border-blue-500 bg-transparent text-xs"
              autoFocus
            />
            <button type="submit" className="p-1 text-emerald-500 cursor-pointer">
              <Check className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setProjNameDraft(project.name);
              setEditingProjName(true);
            }}
            className="text-[11px] text-slate-500 hover:text-blue-500 cursor-pointer"
          >
            {zh ? '重命名当前工程' : 'Rename project'}
          </button>
        )}
      </div>

      {/* File Tree Actions */}
      <div className="flex items-center justify-between gap-1">
        <span className="font-semibold text-slate-800 dark:text-slate-100">
          {zh ? '工作区文件' : 'Files'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const ext = getIdeFileExtension(project.compilerProfile.language);
              setNewFileName(`helper.${ext}`);
              setShowNewFileInput((v) => !v);
            }}
            title={zh ? '新建文件或目录路径 (如 tests/02.in)' : 'New file (e.g. tests/02.in)'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => sampleBatchRef.current?.click()}
            title={zh ? '批量导入 .in / .out 测试文件' : 'Import .in/.out files'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zipInputRef.current?.click()}
            title={zh ? '导入 ZIP 工程' : 'Import ZIP'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onExportZip}
            title={zh ? '导出 ZIP 工程' : 'Export ZIP'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <input
        ref={zipInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportZip(f);
          e.target.value = '';
        }}
      />
      <input
        ref={sampleBatchRef}
        type="file"
        multiple
        accept=".in,.out,.ans,.txt,.cpp,.py,.h,.hpp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onBatchImportSamples(e.target.files);
          e.target.value = '';
        }}
      />

      {showNewFileInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newFileName.trim();
            if (!trimmed) return;
            onCreateFile(trimmed);
            setShowNewFileInput(false);
            setNewFileName('');
          }}
          className="flex items-center gap-1"
        >
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="tests/01.in or solve2.cpp"
            className="flex-1 h-7 px-2 rounded border border-blue-500 bg-transparent font-mono text-[11px]"
            autoFocus
          />
          <button
            type="submit"
            className="h-7 px-2 rounded bg-blue-600 text-white text-[11px] font-medium cursor-pointer"
          >
            {zh ? '创建' : 'Add'}
          </button>
        </form>
      )}

      {/* Virtual File List */}
      <div className="flex-1 overflow-y-auto space-y-0.5">
        {sortedFiles.map((file) => {
          const isActive = file.id === project.activeFileId;
          const isDirty = file.kind === 'file' && file.savedContent !== undefined && file.savedContent !== file.content;

          if (renamingFileId === file.id) {
            return (
              <form
                key={file.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (renameDraft.trim()) onRenameFile(file.id, renameDraft.trim());
                  setRenamingFileId(null);
                }}
                className="flex items-center gap-1 px-1 py-1"
              >
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="flex-1 h-6 px-1.5 rounded border border-blue-500 bg-transparent font-mono text-[11px]"
                  autoFocus
                />
                <button type="submit" className="text-emerald-500 cursor-pointer">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            );
          }

          return (
            <div
              key={file.id}
              className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg transition-colors ${
                isActive
                  ? 'bg-blue-600/12 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
              }`}
            >
              <button
                type="button"
                onClick={() => file.kind === 'file' && onOpenFile(file.id)}
                onDoubleClick={() => {
                  setRenamingFileId(file.id);
                  setRenameDraft(file.path);
                }}
                className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="font-mono text-[11px] truncate">{file.path}</span>
                {isDirty && <span className="text-amber-500 font-bold">*</span>}
              </button>

              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onDuplicateFile(file.id)}
                  title={zh ? '复制文件' : 'Duplicate'}
                  className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                {project.files.filter((f) => f.kind === 'file').length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(file.id)}
                    title={zh ? '删除文件' : 'Delete'}
                    className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
