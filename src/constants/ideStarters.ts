import { IdeLanguage } from '../types/ideDebug';
import { ProgrammingLanguage } from '../types/workspace';

export function normalizeToIdeLanguage(lang: ProgrammingLanguage | string): IdeLanguage {
  if (lang === 'python') return 'python';
  if (lang === 'typescript') return 'typescript';
  if (lang === 'javascript') return 'javascript';
  if (
    lang === 'c11' ||
    lang === 'cpp11' ||
    lang === 'cpp14' ||
    lang === 'cpp17' ||
    lang === 'cpp20' ||
    lang === 'cpp23'
  ) {
    return lang;
  }
  if (lang === 'c') return 'c11';
  return 'cpp17';
}

export function getExtensionForIdeLanguage(lang: IdeLanguage): string {
  switch (lang) {
    case 'c11':
      return 'c';
    case 'cpp11':
    case 'cpp14':
    case 'cpp17':
    case 'cpp20':
    case 'cpp23':
      return 'cpp';
    case 'python':
      return 'py';
    case 'typescript':
      return 'ts';
    case 'javascript':
      return 'js';
  }
}

export interface IdeStarterTemplate {
  id: string;
  nameZh: string;
  nameEn: string;
  language: IdeLanguage;
  fileName: string;
  stdin: string;
  code: string;
}

export const IDE_STARTER_TEMPLATES: IdeStarterTemplate[] = [
  {
    id: 'knapsack-cpp',
    nameZh: '0/1 背包 (C++17)',
    nameEn: '0/1 Knapsack (C++17)',
    language: 'cpp17',
    fileName: 'knapsack.cpp',
    stdin: '70 3\n71 100\n69 1\n1 2',
    code: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int T, M;
    if (!(cin >> T >> M)) return 0;

    vector<int> dp(T + 1, 0);
    for (int i = 0; i < M; ++i) {
        int cost, val;
        cin >> cost >> val;
        for (int j = T; j >= cost; --j) {
            dp[j] = max(dp[j], dp[j - cost] + val);
        }
    }

    cout << dp[T] << '\\n';
    return 0;
}`,
  },
  {
    id: 'dfs-perms-cpp',
    nameZh: 'DFS 递归全排列 (C++17)',
    nameEn: 'DFS Permutations (C++17)',
    language: 'cpp17',
    fileName: 'dfs_perm.cpp',
    stdin: '3',
    code: `#include <bits/stdc++.h>
using namespace std;

int n;
vector<int> path;
vector<int> used;

void dfs(int depth) {
    if (depth == n) {
        for (int i = 0; i < n; ++i) {
            cout << path[i] << (i + 1 == n ? "\\n" : " ");
        }
        return;
    }
    for (int x = 1; x <= n; ++x) {
        if (used[x]) continue;
        used[x] = 1;
        path.push_back(x);
        dfs(depth + 1);
        path.pop_back();
        used[x] = 0;
    }
}

int main() {
    cin >> n;
    used = vector<int>(n + 1, 0);
    dfs(0);
    return 0;
}`,
  },
  {
    id: 'bsearch-py',
    nameZh: '二分查找 (Python 3)',
    nameEn: 'Binary Search (Python 3)',
    language: 'python',
    fileName: 'binary_search.py',
    stdin: '6 9\n-1 0 3 5 9 12',
    code: `def binary_search(nums, target):
    left, right = 0, len(nums) - 1
    while left <= right:
        mid = (left + right) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1

n, target = map(int, input().split())
nums = list(map(int, input().split()))
ans = binary_search(nums, target)
print(ans)`,
  },
  {
    id: 'two-sum-ts',
    nameZh: '两数之和哈希表 (TypeScript)',
    nameEn: 'Two Sum Hash Map (TypeScript)',
    language: 'typescript',
    fileName: 'two_sum.ts',
    stdin: '9\n2 7 11 15',
    code: `function twoSum(nums: number[], target: number): number[] {
  const seen: Record<number, number> = {};
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (need in seen) {
      return [seen[need], i];
    }
    seen[nums[i]] = i;
  }
  return [];
}

const target = Number(readline().trim());
const nums = readline().trim().split(/\\s+/).map(Number);
const res = twoSum(nums, target);
console.log(res.join(' '));`,
  },
];
