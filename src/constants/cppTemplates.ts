export interface CppTemplateItem {
  id: string;
  trigger: string;
  category: string;
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  code: string;
}

export const DEFAULT_COMPETITIVE_CPP_MAIN = `#include <bits/stdc++.h>
using namespace std;

using i64 = long long;
using u64 = unsigned long long;
using u32 = unsigned int;
using i128 = __int128;
using u128 = unsigned __int128;

using pii = pair<int, int>;
using vi = vector<int>;
using vii = vector<pii>;
using vvi = vector<vi>;

#define _sin

void solve() {
    int T, M;
    if (!(cin >> T >> M)) return;
    vi dp(T + 1, 0);
    for (int i = 0; i < M; ++i) {
        int cost, val;
        cin >> cost >> val;
        for (int j = T; j >= cost; --j) {
            dp[j] = max(dp[j], dp[j - cost] + val);
        }
    }
    cout << dp[T] << '\\n';
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t = 1;

#ifndef _sin
    cin >> t;
#endif

    while (t--) solve();

    return 0;
}
`;

export const DEFAULT_COMPETITIVE_BRUTE_CPP = `#include <bits/stdc++.h>
using namespace std;

using i64 = long long;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T, M;
    if (!(cin >> T >> M)) return 0;
    vector<int> c(M), v(M);
    for (int i = 0; i < M; ++i) cin >> c[i] >> v[i];
    int best = 0;
    int lim = 1 << min(M, 20);
    for (int mask = 0; mask < lim; ++mask) {
        int sc = 0, sv = 0;
        for (int i = 0; i < M; ++i) {
            if (mask >> i & 1) {
                sc += c[i];
                sv += v[i];
            }
        }
        if (sc <= T) best = max(best, sv);
    }
    cout << best << '\\n';
    return 0;
}
`;

export const DEFAULT_COMPETITIVE_GEN_CPP = `#include <bits/stdc++.h>
using namespace std;

int main(int argc, char** argv) {
    unsigned int seed = 2026;
    if (argc > 1) seed = static_cast<unsigned int>(stoul(argv[1]));
    else {
        unsigned int s;
        if (cin >> s) seed = s;
    }
    mt19937 rng(seed);
    int T = uniform_int_distribution<int>(10, 60)(rng);
    int M = uniform_int_distribution<int>(3, 10)(rng);
    cout << T << ' ' << M << '\\n';
    for (int i = 0; i < M; ++i) {
        int cost = uniform_int_distribution<int>(1, 35)(rng);
        int val = uniform_int_distribution<int>(1, 50)(rng);
        cout << cost << ' ' << val << '\\n';
    }
    return 0;
}
`;

export const CPP_TEMPLATE_LIBRARY: CppTemplateItem[] = [
  {
    id: 'tpl-main-sin',
    trigger: 'cp_main',
    category: 'C++ 主程序模板',
    titleZh: '标准竞赛主程序 (#define _sin)',
    titleEn: 'Standard Competitive Main',
    summaryZh: '包含 i64/vi/vii 类型别名、快读与单/多测切换宏',
    code: DEFAULT_COMPETITIVE_CPP_MAIN,
  },
  {
    id: 'tpl-dsu',
    trigger: 'cp_dsu',
    category: '数据结构',
    titleZh: '并查集 (路径压缩 + 按秩合并)',
    titleEn: 'Disjoint Set Union',
    summaryZh: '支持 find、unite 与连通分量统计',
    code: `struct DSU {
    vi p, sz;
    int comps;
    DSU(int n) : p(n + 1), sz(n + 1, 1), comps(n) {
        iota(p.begin(), p.end(), 0);
    }
    int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); }
    bool unite(int a, int b) {
        a = find(a); b = find(b);
        if (a == b) return false;
        if (sz[a] < sz[b]) swap(a, b);
        p[b] = a;
        sz[a] += sz[b];
        --comps;
        return true;
    }
};`,
  },
  {
    id: 'tpl-bit',
    trigger: 'cp_bit',
    category: '数据结构',
    titleZh: '树状数组 (Fenwick Tree)',
    titleEn: 'Binary Indexed Tree',
    summaryZh: '单点加与前缀区间求和 O(log n)',
    code: `struct Fenwick {
    int n;
    vector<i64> tr;
    Fenwick(int n) : n(n), tr(n + 1, 0) {}
    void add(int idx, i64 delta) {
        for (; idx <= n; idx += idx & -idx) tr[idx] += delta;
    }
    i64 sum(int idx) const {
        i64 res = 0;
        for (; idx > 0; idx -= idx & -idx) res += tr[idx];
        return res;
    }
    i64 range_sum(int l, int r) const { return sum(r) - sum(l - 1); }
};`,
  },
  {
    id: 'tpl-segtree',
    trigger: 'cp_seg',
    category: '数据结构',
    titleZh: '懒标记线段树 (区间加/区间和)',
    titleEn: 'Lazy Segment Tree',
    summaryZh: '动态下传懒标记支持区间修改与查询',
    code: `struct SegTree {
    int n;
    vector<i64> sum, tag;
    SegTree(int n) : n(n), sum(4 * n + 5), tag(4 * n + 5) {}
    void apply(int p, int l, int r, i64 v) {
        sum[p] += v * (r - l + 1);
        tag[p] += v;
    }
    void push(int p, int l, int r) {
        if (!tag[p]) return;
        int mid = (l + r) >> 1;
        apply(p << 1, l, mid, tag[p]);
        apply(p << 1 | 1, mid + 1, r, tag[p]);
        tag[p] = 0;
    }
    void update(int p, int l, int r, int ql, int qr, i64 v) {
        if (ql <= l && r <= qr) { apply(p, l, r, v); return; }
        push(p, l, r);
        int mid = (l + r) >> 1;
        if (ql <= mid) update(p << 1, l, mid, ql, qr, v);
        if (qr > mid) update(p << 1 | 1, mid + 1, r, ql, qr, v);
        sum[p] = sum[p << 1] + sum[p << 1 | 1];
    }
    i64 query(int p, int l, int r, int ql, int qr) {
        if (ql <= l && r <= qr) return sum[p];
        push(p, l, r);
        int mid = (l + r) >> 1;
        i64 res = 0;
        if (ql <= mid) res += query(p << 1, l, mid, ql, qr);
        if (qr > mid) res += query(p << 1 | 1, mid + 1, r, ql, qr);
        return res;
    }
};`,
  },
  {
    id: 'tpl-dijkstra',
    trigger: 'cp_dijk',
    category: '图论',
    titleZh: '堆优化 Dijkstra 最短路',
    titleEn: 'Dijkstra Shortest Path',
    summaryZh: '非负权图单源最短路径 O((V+E) log V)',
    code: `vector<i64> dijkstra(int n, int s, const vector<vii>& adj) {
    const i64 INF = (1LL << 60);
    vector<i64> dist(n + 1, INF);
    using pli = pair<i64, int>;
    priority_queue<pli, vector<pli>, greater<pli>> pq;
    dist[s] = 0;
    pq.push({0, s});
    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d != dist[u]) continue;
        for (auto [v, w] : adj[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.push({dist[v], v});
            }
        }
    }
    return dist;
}`,
  },
  {
    id: 'tpl-kmp',
    trigger: 'cp_kmp',
    category: '字符串',
    titleZh: 'KMP 前缀函数与匹配',
    titleEn: 'KMP Prefix Function',
    summaryZh: 'O(|S| + |T|) 线性字符串模式匹配',
    code: `vi prefix_function(const string& s) {
    int n = (int)s.size();
    vi pi(n, 0);
    for (int i = 1; i < n; ++i) {
        int j = pi[i - 1];
        while (j > 0 && s[i] != s[j]) j = pi[j - 1];
        if (s[i] == s[j]) ++j;
        pi[i] = j;
    }
    return pi;
}`,
  },
  {
    id: 'tpl-qpow',
    trigger: 'cp_qpow',
    category: '数论',
    titleZh: '快速幂与费马逆元',
    titleEn: 'Fast Modular Exponentiation',
    summaryZh: 'O(log e) 模幂运算与质数模数求逆',
    code: `i64 qpow(i64 a, i64 e, i64 mod) {
    i64 res = 1 % mod;
    a %= mod;
    while (e > 0) {
        if (e & 1) res = (i128)res * a % mod;
        a = (i128)a * a % mod;
        e >>= 1;
    }
    return res;
}`,
  },
  {
    id: 'tpl-lca',
    trigger: 'cp_lca',
    category: '树论',
    titleZh: '倍增 LCA 最近公共祖先',
    titleEn: 'Binary Lifting LCA',
    summaryZh: 'O(n log n) 预处理，O(log n) 单次查询',
    code: `struct LCA {
    int n, LOG;
    vvi up;
    vi dep;
    LCA(int n, const vvi& adj, int root = 1) : n(n), LOG(20), up(20, vi(n + 1, 0)), dep(n + 1, 0) {
        auto dfs = [&](auto& self, int u, int p) -> void {
            up[0][u] = p;
            for (int k = 1; k < LOG; ++k) up[k][u] = up[k - 1][up[k - 1][u]];
            for (int v : adj[u]) if (v != p) { dep[v] = dep[u] + 1; self(self, v, u); }
        };
        dfs(dfs, root, 0);
    }
    int query(int u, int v) const {
        if (dep[u] < dep[v]) swap(u, v);
        int diff = dep[u] - dep[v];
        for (int k = 0; k < LOG; ++k) if (diff >> k & 1) u = up[k][u];
        if (u == v) return u;
        for (int k = LOG - 1; k >= 0; --k) if (up[k][u] != up[k][v]) { u = up[k][u]; v = up[k][v]; }
        return up[0][u];
    }
};`,
  },
  {
    id: 'tpl-bsearch',
    trigger: 'cp_bsearch',
    category: '二分',
    titleZh: '整数二分答案模板',
    titleEn: 'Binary Search on Answer',
    summaryZh: '避免死循环的闭区间二分模板',
    code: `i64 l = 0, r = 1e18, ans = r;
while (l <= r) {
    i64 mid = l + ((r - l) >> 1);
    if (check(mid)) {
        ans = mid;
        r = mid - 1;
    } else {
        l = mid + 1;
    }
}`,
  },
  {
    id: 'tpl-freopen',
    trigger: 'cp_io',
    category: '文件读写',
    titleZh: 'OI / CSP 文件输入输出宏',
    titleEn: 'OI File I/O Setup',
    summaryZh: '用于本地及 OI 赛制文件重定向读写',
    code: `#ifndef ONLINE_JUDGE
freopen("sample.in", "r", stdin);
freopen("sample.out", "w", stdout);
#endif`,
  },
];
