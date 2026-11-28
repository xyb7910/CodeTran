# CodeTransit — IDE Studio & Debug Studio 部署与架构说明

## 1. 本地开发与启动

```bash
npm install
npm run dev
```

服务默认监听 `http://localhost:3000`。

## 2. 环境变量配置

参考根目录 `.env.example`：

- `LOCAL_EXECUTION_ENABLED="true"`（可选）：在非本地环境显式允许原生工具链编译与运行。默认在未设置该变量且处于托管模式（如 Vercel Serverless）时禁用服务器本地原生编译，前端自动回退至浏览器 Web Worker 隔离沙盒。
- `EXECUTION_SERVICE_URL` / `EXECUTION_SERVICE_TOKEN`（可选）：预留用于对接独立容器化远程判题/编译节点。

## 3. 执行能力与能力边界说明

后端提供 `GET /api/exec/capabilities` 真实探测本地工具链并向前端诚实汇报：

| 能力项 | 本地容器/桌面端 (GCC/Python/Node 可用) | 无本地编译器托管环境 |
| --- | --- | --- |
| C11 / C++11~23 (`bits/stdc++.h`) | 调用本地 `g++`/`gcc` 真实编译与执行 | 浏览器 Worker 算法子集解释执行 |
| `-fsanitize=address,undefined` | 真实捕获数组越界 / UAF / UBSan | 不强行伪造 ASan 报告 |
| 编译错误诊断波浪线 | 解析 `g++` 行号与列号并标注 | Worker/Acorn 语法定位 |
| 自动对拍 / 反例最小化 (`ddmin`) | 真实编译并执行 `gen` / `brute` / `main` | 隔离 Worker 真实执行比对 |
| `clangd` LSP / `GDB` MI | 按实际二进制检测 (`clangdAvailable`/`gdbAvailable`) | 清晰标注 STL 补全 / 沙盒单步引擎 |

## 4. 安全隔离机制

- 所有编译器和运行子进程均使用 `child_process.spawn(..., { shell: false })` 与严格白名单（仅放行标准编译选项、优化等级与合法预处理宏 `-DNAME=VAL`）。
- 每次执行分配独立临时目录，全部文件读写经过 `path.resolve` 路径越界校验（防目录穿越 / Zip-Slip）。
- 进程强制施加时间限制（`SIGKILL` 触发 `TLE`）、输出大小上限（`256KB` 触发 `OLE`）与并发上限控制，请求断开时自动终止后台进程并清理临时目录。
- AI 编程辅助沿用用户自带 API Key 请求头透传模式，不在服务端保存密钥；开启 OI/CSP/NOIP 考场模式可一键隐藏并禁用全部 AI 功能。
