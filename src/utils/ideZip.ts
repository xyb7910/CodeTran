import JSZip from 'jszip';
import { IdeProject, IdeVirtualFile } from '../types/ideDebug';

const MAX_ZIP_ENTRIES = 64;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 2 * 1024 * 1024;

function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes('\0') || entryPath.includes('\\')) return false;
  if (entryPath.startsWith('/')) return false;
  const parts = entryPath.split('/').filter(Boolean);
  if (parts.length === 0) return false;
  return !parts.some((p) => p === '.' || p === '..');
}

function inferLanguageFromPath(filePath: string): IdeVirtualFile['language'] {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.c')) return 'c11';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx') || lower.endsWith('.hpp') || lower.endsWith('.h')) {
    return 'cpp17';
  }
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.json')) return 'json';
  return 'text';
}

function inferRoleFromPath(filePath: string): IdeVirtualFile['role'] {
  const name = filePath.split('/').pop()?.toLowerCase() || '';
  if (name === 'main.cpp' || name === 'main.py' || name === 'main.js') return 'main';
  if (name === 'brute.cpp' || name === 'std.cpp') return 'brute';
  if (name === 'gen.cpp' || name === 'gen.py') return 'gen';
  if (name === 'checker.cpp' || name === 'spj.cpp') return 'checker';
  if (name.endsWith('.in')) return 'input';
  if (name.endsWith('.out') || name.endsWith('.ans')) return 'output';
  if (name.endsWith('.md')) return 'doc';
  return 'other';
}

export async function exportProjectToZipBlob(project: IdeProject): Promise<Blob> {
  const zip = new JSZip();
  for (const file of project.files) {
    if (file.kind === 'folder') {
      zip.folder(file.path);
    } else {
      zip.file(file.path, file.content);
    }
  }
  const manifest = {
    name: project.name,
    contestConfig: project.contestConfig,
    compilerProfile: project.compilerProfile,
    testCases: project.testCases.map((tc) => ({
      name: tc.name,
      subtask: tc.subtask,
      score: tc.score,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      diffMode: tc.diffMode,
    })),
    exportedAt: new Date().toISOString(),
  };
  zip.file('codetransit.json', JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: 'blob' });
}

export async function importProjectFromZipFile(file: File): Promise<{
  projectName: string;
  files: IdeVirtualFile[];
  skippedUnsafe: number;
}> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('ZIP 文件大小超出 5MB 安全限制');
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const files: IdeVirtualFile[] = [];
  let totalBytes = 0;
  let skippedUnsafe = 0;

  const entries = Object.values(zip.files);
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`压缩包内文件数量超过 ${MAX_ZIP_ENTRIES} 个限制`);
  }

  for (const entry of entries) {
    const cleanPath = entry.name.replace(/\/+$/, '');
    const rawOriginal = (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName;
    if (rawOriginal && !isSafeZipEntryPath(rawOriginal.replace(/\/+$/, ''))) {
      skippedUnsafe++;
      continue;
    }
    if (!cleanPath || cleanPath.startsWith('__MACOSX')) continue;
    if (!isSafeZipEntryPath(cleanPath)) {
      skippedUnsafe++;
      continue;
    }
    if (entry.dir) {
      files.push({
        id: `vf-dir-${files.length}-${Date.now()}`,
        path: cleanPath,
        name: cleanPath.split('/').pop() || cleanPath,
        kind: 'folder',
        language: 'text',
        content: '',
        updatedAt: Date.now(),
      });
      continue;
    }
    const content = await entry.async('string');
    totalBytes += content.length;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('解压后文本体积超出 2MB 安全限制');
    }
    files.push({
      id: `vf-${files.length}-${Date.now()}`,
      path: cleanPath,
      name: cleanPath.split('/').pop() || cleanPath,
      kind: 'file',
      language: inferLanguageFromPath(cleanPath),
      role: inferRoleFromPath(cleanPath),
      content,
      savedContent: content,
      updatedAt: Date.now(),
    });
  }

  return {
    projectName: file.name.replace(/\.zip$/i, '') || 'Imported-Project',
    files,
    skippedUnsafe,
  };
}
