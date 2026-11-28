import express from 'express';
import crypto from 'node:crypto';
import {
  createAIProvider,
  InvalidBaseUrlError,
  MissingApiKeyError,
  SUPPORTED_PROVIDERS,
  type SupportedAIProvider,
  type UserRuntimeAIConfig,
} from './aiProvider.ts';
import {
  createTransitStore,
  StorageNotConfiguredError,
  type CloudWorkspaceRecord,
  type TransitRecord,
} from './transitStore.ts';
import {
  cancelExecutionJob,
  detectExecutionCapabilities,
  executeNativeRun,
  executeNativeStressBatch,
  type ExecCompilerProfile,
  type ExecRunCaseInput,
  type ExecSourceFile,
  type StressBatchRequest,
} from './executionEngine.ts';

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !/^[0-9a-f]{128}$/i.test(originalHex)) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function hashSyncKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function hashManageToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyManageToken(token: string, expectedHash: string | null | undefined): boolean {
  if (!token || !expectedHash || !/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
  const actualBuf = crypto.createHash('sha256').update(token).digest();
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

// Rate limiter buckets for AI routes
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = rateBuckets.get(key) ?? [];
  const valid = timestamps.filter((t) => now - t < windowMs);
  if (valid.length >= maxRequests) {
    rateBuckets.set(key, valid);
    return false;
  }
  valid.push(now);
  rateBuckets.set(key, valid);
  return true;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

export function createApiApp({ hosted = false } = {}) {
  const app = express();
  app.set('trust proxy', hosted ? 1 : true);
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const jsonParser = express.json({ limit: '2.5mb' });
  app.use((req, res, next) => {
    if (req.readableEnded && req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  const store = createTransitStore(hosted);
  const storageRoute =
    (handler: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler =>
    (req, res, next) => {
      void handler(req, res).catch(next);
    };

  function notFound(res: express.Response) {
    res.status(404).json({ error: 'NOT_FOUND', message: '提取码不存在、已过期或已销毁' });
  }

  async function deliver(record: TransitRecord, res: express.Response) {
    const viewsUsed = await store.consume(record);
    if (viewsUsed === null) {
      notFound(res);
      return;
    }
    res.json({
      found: true,
      requiresPassword: false,
      code: record.code,
      payloadType: record.payloadType,
      payload: record.payload,
      readOnly: record.readOnly,
      burnAfterRead: record.burnAfterRead,
      burnedNow: record.burnAfterRead || (record.maxViews !== null && viewsUsed >= record.maxViews),
      maxViews: record.maxViews,
      viewsUsed,
      expiresAt: record.expiresAt,
    });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Multi-provider user-key AI routes
  const aiProvider = createAIProvider();

  function extractUserAiConfig(req: express.Request): UserRuntimeAIConfig {
    const rawKey = req.headers['x-ai-api-key'];
    const apiKey = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!apiKey) {
      throw new MissingApiKeyError();
    }
    const rawProvider =
      typeof req.headers['x-ai-provider'] === 'string' ? req.headers['x-ai-provider'].trim() : '';
    const provider: SupportedAIProvider = SUPPORTED_PROVIDERS.includes(
      rawProvider as SupportedAIProvider
    )
      ? (rawProvider as SupportedAIProvider)
      : 'gemini';
    const rawModel = req.headers['x-ai-model'];
    const model = typeof rawModel === 'string' ? rawModel.trim().slice(0, 120) : '';
    const rawBaseUrl = req.headers['x-ai-base-url'];
    const baseUrl = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim().slice(0, 300) : undefined;
    return { provider, apiKey, model, baseUrl };
  }

  app.get('/api/ai/status', (_req, res) => {
    res.json(aiProvider.getStatus());
  });

  app.post('/api/ai/verify', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`ai-verify:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: '验证请求过于频繁，请稍后再试' });
      return;
    }
    try {
      const cfg = extractUserAiConfig(req);
      const result = await aiProvider.verifyConnection(cfg);
      res.json(result);
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        res.status(401).json({ error: err.code, message: err.message });
        return;
      }
      if (err instanceof InvalidBaseUrlError) {
        res.status(400).json({ error: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        error: 'AI_VERIFY_FAILED',
        message: err instanceof Error ? err.message : 'API Key 验证失败',
      });
    }
  });

  app.post('/api/ai/plan', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`ai-plan:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'AI 规划请求过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || body.userConsent !== true) {
      res.status(400).json({
        error: 'CONSENT_REQUIRED',
        message: '调用外部 AI 模型前必须先由用户确认同意发送题目与代码文本',
      });
      return;
    }
    try {
      const cfg = extractUserAiConfig(req);
      const plan = await aiProvider.generatePlan(cfg, {
        mode: typeof body.mode === 'string' ? body.mode : 'natural-language',
        naturalLanguage: typeof body.naturalLanguage === 'string' ? body.naturalLanguage.slice(0, 8000) : '',
        cppCode: typeof body.cppCode === 'string' ? body.cppCode.slice(0, 12000) : '',
        markdownSolution: typeof body.markdownSolution === 'string' ? body.markdownSolution.slice(0, 12000) : '',
        sampleInput: typeof body.sampleInput === 'string' ? body.sampleInput.slice(0, 4000) : '',
        sampleOutput: typeof body.sampleOutput === 'string' ? body.sampleOutput.slice(0, 4000) : '',
        formulaLatex: typeof body.formulaLatex === 'string' ? body.formulaLatex.slice(0, 2000) : '',
        teachingTier: typeof body.teachingTier === 'string' ? body.teachingTier : 'CSP-J',
      });
      res.json({ ok: true, plan });
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        res.status(401).json({ error: err.code, message: err.message });
        return;
      }
      if (err instanceof InvalidBaseUrlError) {
        res.status(400).json({ error: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        error: 'AI_PROVIDER_ERROR',
        message: err instanceof Error ? err.message : 'AI 服务调用失败',
      });
    }
  });

  app.post('/api/ai/generate-scene', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`ai-gen:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'AI 场景生成过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || body.userConsent !== true) {
      res.status(400).json({
        error: 'CONSENT_REQUIRED',
        message: '调用外部 AI 模型前必须先由用户确认同意发送题目与代码文本',
      });
      return;
    }
    if (typeof body.planSummary !== 'string' || !body.planSummary.trim()) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: '缺少已审核的设计方案摘要' });
      return;
    }
    try {
      const cfg = extractUserAiConfig(req);
      const dsl = await aiProvider.generateSceneDsl(cfg, {
        planSummary: body.planSummary.slice(0, 8000),
        naturalLanguage: typeof body.naturalLanguage === 'string' ? body.naturalLanguage.slice(0, 8000) : '',
        cppCode: typeof body.cppCode === 'string' ? body.cppCode.slice(0, 12000) : '',
        sampleInput: typeof body.sampleInput === 'string' ? body.sampleInput.slice(0, 4000) : '',
        sampleOutput: typeof body.sampleOutput === 'string' ? body.sampleOutput.slice(0, 4000) : '',
        teachingTier: typeof body.teachingTier === 'string' ? body.teachingTier : 'CSP-J',
        teachingStyle: typeof body.teachingStyle === 'string' ? body.teachingStyle : 'deductive',
      });
      res.json({ ok: true, dsl });
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        res.status(401).json({ error: err.code, message: err.message });
        return;
      }
      if (err instanceof InvalidBaseUrlError) {
        res.status(400).json({ error: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        error: 'AI_PROVIDER_ERROR',
        message: err instanceof Error ? err.message : 'AI 场景生成失败',
      });
    }
  });

  app.post('/api/ai/patch-scene', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`ai-patch:${ip}`, 25, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'AI 局部修改请求过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || body.userConsent !== true) {
      res.status(400).json({
        error: 'CONSENT_REQUIRED',
        message: '调用外部 AI 模型前必须先由用户确认同意发送当前场景摘要',
      });
      return;
    }
    if (typeof body.prompt !== 'string' || !body.prompt.trim() || !body.sceneSummary) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: '缺少修改指令或场景摘要' });
      return;
    }
    try {
      const cfg = extractUserAiConfig(req);
      const patch = await aiProvider.generateScenePatch(cfg, {
        prompt: body.prompt.slice(0, 4000),
        sceneSummary: body.sceneSummary as Parameters<typeof aiProvider.generateScenePatch>[1]['sceneSummary'],
      });
      res.json({ ok: true, patch });
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        res.status(401).json({ error: err.code, message: err.message });
        return;
      }
      if (err instanceof InvalidBaseUrlError) {
        res.status(400).json({ error: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        error: 'AI_PROVIDER_ERROR',
        message: err instanceof Error ? err.message : 'AI 局部修改生成失败',
      });
    }
  });

  // Transit storage health probe
  app.get(
    '/api/transit/status',
    storageRoute(async (_req, res) => {
      await store.ready();
      res.json({ ok: true, backend: store.backend });
    })
  );

  // Create 6-digit transit share
  app.post(
    '/api/transit',
    storageRoute(async (req, res) => {
      const ip = getClientIp(req);
      if ((await store.take(`create:${ip}`, 60_000)) > 25) {
        res.status(429).json({ error: 'RATE_LIMITED', message: '创建过于频繁，请稍后再试' });
        return;
      }

      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'INVALID_BODY', message: '无效请求体' });
        return;
      }

      const payloadType =
        body.payloadType === 'source' ? 'source' : body.payloadType === 'workspace' ? 'workspace' : null;
      if (!payloadType || body.payload === undefined || body.payload === null) {
        res.status(400).json({ error: 'INVALID_PAYLOAD', message: '缺少有效传输内容' });
        return;
      }

      const serializedSize = Buffer.byteLength(JSON.stringify(body.payload), 'utf-8');
      if (serializedSize > MAX_PAYLOAD_BYTES) {
        res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: '内容体积超过 2MB 限制' });
        return;
      }

      const ttlMinutesRaw = Number(body.ttlMinutes);
      const ttlMinutes = Number.isFinite(ttlMinutesRaw)
        ? Math.min(Math.max(Math.round(ttlMinutesRaw), 5), 43200)
        : 1440;

      let maxViews: number | null = null;
      if (body.maxViews !== null && body.maxViews !== undefined && body.maxViews !== '') {
        const mv = Number(body.maxViews);
        if (!Number.isFinite(mv) || mv < 1 || mv > 1000) {
          res.status(400).json({ error: 'INVALID_MAX_VIEWS', message: '访问次数限制需在 1 至 1000 之间' });
          return;
        }
        maxViews = Math.floor(mv);
      }

      const burnAfterRead = Boolean(body.burnAfterRead);
      const readOnly = body.readOnly !== false;
      const password =
        typeof body.password === 'string' && body.password.trim().length > 0 ? body.password.trim() : null;

      if (password && password.length > 64) {
        res.status(400).json({ error: 'PASSWORD_TOO_LONG', message: '访问密码长度不能超过 64 个字符' });
        return;
      }

      const now = Date.now();
      const expiresAt = now + ttlMinutes * 60_000;
      const manageToken = crypto.randomBytes(24).toString('base64url');
      const record: TransitRecord = {
        code: '',
        payloadType,
        payload: body.payload,
        readOnly,
        passwordHash: password ? hashPassword(password) : null,
        manageTokenHash: hashManageToken(manageToken),
        maxViews,
        viewsUsed: 0,
        burnAfterRead,
        createdAt: now,
        expiresAt,
      };

      let created = false;
      for (let attempt = 0; attempt < 16 && !created; attempt++) {
        record.code = String(crypto.randomInt(100000, 1000000));
        created = await store.create(record);
      }
      if (!created) {
        res.status(503).json({ error: 'CODE_EXHAUSTED', message: '当前提取码资源繁忙，请重试' });
        return;
      }

      res.status(201).json({
        code: record.code,
        manageToken,
        payloadType,
        readOnly,
        burnAfterRead,
        maxViews,
        hasPassword: Boolean(record.passwordHash),
        createdAt: now,
        expiresAt,
      });
    })
  );

  // Batch inspect creator-owned active transit codes (verified by per-code manageToken)
  app.post(
    '/api/transit/dashboard',
    storageRoute(async (req, res) => {
      const ip = getClientIp(req);
      if ((await store.take(`dash:${ip}`, 60_000)) > 60) {
        res.status(429).json({ error: 'RATE_LIMITED', message: '查询过于频繁，请稍后再试' });
        return;
      }

      const body = req.body as { items?: unknown } | undefined;
      if (!body || !Array.isArray(body.items)) {
        res.status(400).json({ error: 'INVALID_REQUEST', message: '无效查询列表' });
        return;
      }

      const entries = body.items
        .filter(
          (entry): entry is { code: string; manageToken: string } =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            typeof (entry as { code?: unknown }).code === 'string' &&
            /^\d{6}$/.test((entry as { code: string }).code) &&
            typeof (entry as { manageToken?: unknown }).manageToken === 'string' &&
            (entry as { manageToken: string }).manageToken.length >= 16 &&
            (entry as { manageToken: string }).manageToken.length <= 128
        )
        .slice(0, 50);

      const records = await Promise.all(entries.map((entry) => store.find(entry.code)));
      const active: Array<{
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
      }> = [];
      const inactiveCodes: string[] = [];

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const record = records[i];
        if (!record || !verifyManageToken(entry.manageToken, record.manageTokenHash)) {
          inactiveCodes.push(entry.code);
          continue;
        }
        const remainingViews =
          record.maxViews !== null
            ? Math.max(0, record.maxViews - record.viewsUsed)
            : record.burnAfterRead
              ? Math.max(0, 1 - record.viewsUsed)
              : null;

        active.push({
          code: record.code,
          payloadType: record.payloadType,
          readOnly: record.readOnly,
          burnAfterRead: record.burnAfterRead,
          maxViews: record.maxViews,
          viewsUsed: record.viewsUsed,
          remainingViews,
          hasPassword: Boolean(record.passwordHash),
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
        });
      }

      res.json({ active, inactiveCodes, checkedAt: Date.now() });
    })
  );

  // Revoke an active 6-digit transit code (verified by per-code x-manage-token)
  app.delete(
    '/api/transit/:code',
    storageRoute(async (req, res) => {
      const ip = getClientIp(req);
      if ((await store.take(`revoke:${ip}`, 60_000)) > 30) {
        res.status(429).json({ error: 'RATE_LIMITED', message: '撤销请求过于频繁，请稍后再试' });
        return;
      }

      const code = String(req.params.code || '').trim();
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'INVALID_CODE', message: '提取码格式应为 6 位数字' });
        return;
      }

      const rawToken = req.headers['x-manage-token'];
      const manageToken = typeof rawToken === 'string' ? rawToken.trim() : '';
      if (!manageToken) {
        res.status(401).json({ error: 'MANAGE_TOKEN_REQUIRED', message: '缺少提取码管理凭证' });
        return;
      }

      const record = await store.find(code);
      if (!record) {
        notFound(res);
        return;
      }

      if (!verifyManageToken(manageToken, record.manageTokenHash)) {
        res.status(403).json({ error: 'FORBIDDEN', message: '无权撤销此提取码' });
        return;
      }

      const revoked = await store.revoke(code, record.createdAt);
      if (!revoked) {
        notFound(res);
        return;
      }

      res.json({ ok: true, code });
    })
  );

  // Retrieve transit metadata or unlocked payload
  app.get(
    '/api/transit/:code',
    storageRoute(async (req, res) => {
      const ip = getClientIp(req);
      if ((await store.take(`read:${ip}`, 60_000)) > 60) {
        res.status(429).json({ error: 'RATE_LIMITED', message: '查询过于频繁，请稍后再试' });
        return;
      }

      const code = String(req.params.code || '').trim();
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'INVALID_CODE', message: '提取码格式应为 6 位数字' });
        return;
      }

      const record = await store.find(code);
      if (!record) {
        notFound(res);
        return;
      }

      if (record.passwordHash) {
        res.json({
          found: true,
          requiresPassword: true,
          code: record.code,
          payloadType: record.payloadType,
          readOnly: record.readOnly,
          burnAfterRead: record.burnAfterRead,
          maxViews: record.maxViews,
          viewsUsed: record.viewsUsed,
          expiresAt: record.expiresAt,
        });
        return;
      }

      await deliver(record, res);
    })
  );

  // Verify password for protected transit
  app.post(
    '/api/transit/:code/verify',
    storageRoute(async (req, res) => {
      const ip = getClientIp(req);
      if ((await store.take(`verify:${ip}`, 60_000)) > 30) {
        res.status(429).json({ error: 'RATE_LIMITED', message: '验证过于频繁，请稍后再试' });
        return;
      }

      const code = String(req.params.code || '').trim();
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'INVALID_CODE', message: '提取码格式应为 6 位数字' });
        return;
      }

      const lockKey = `${ip}:${code}`;
      if ((await store.take(`password:${lockKey}`, 5 * 60_000)) > 5) {
        res.status(429).json({ error: 'LOCKED', message: '密码尝试失败次数过多，请 5 分钟后再试' });
        return;
      }

      const record = await store.find(code);
      if (!record) {
        notFound(res);
        return;
      }

      const body = req.body as { password?: unknown } | undefined;
      const password = typeof body?.password === 'string' ? body.password.trim() : '';

      if (password.length > 64 || !record.passwordHash || !verifyPassword(password, record.passwordHash)) {
        res.status(403).json({ error: 'WRONG_PASSWORD', message: '提取密码错误' });
        return;
      }

      await store.reset(`password:${lockKey}`);
      await deliver(record, res);
    })
  );

  // Private Cloud Workspace Sync (isolated by x-sync-key)
  app.get(
    '/api/cloud/workspaces',
    storageRoute(async (req, res) => {
      const syncKey = String(req.headers['x-sync-key'] || '').trim();
      if (syncKey.length < 8) {
        res.status(401).json({ error: 'SYNC_KEY_REQUIRED', message: '请提供至少 8 位的同步密钥' });
        return;
      }
      const ownerHash = hashSyncKey(syncKey);
      const items = (await store.listWorkspaces(ownerHash))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(({ id, title, updatedAt, workspace }) => ({ id, title, updatedAt, workspace }));
      res.json({ items });
    })
  );

  app.post(
    '/api/cloud/workspaces',
    storageRoute(async (req, res) => {
      const syncKey = String(req.headers['x-sync-key'] || '').trim();
      if (syncKey.length < 8) {
        res.status(401).json({ error: 'SYNC_KEY_REQUIRED', message: '请提供至少 8 位的同步密钥' });
        return;
      }
      const body = req.body as { id?: unknown; title?: unknown; workspace?: unknown } | undefined;
      if (!body || typeof body.id !== 'string' || !body.workspace) {
        res.status(400).json({ error: 'INVALID_WORKSPACE', message: '工作区数据无效' });
        return;
      }

      const size = Buffer.byteLength(JSON.stringify(body.workspace), 'utf-8');
      if (size > MAX_PAYLOAD_BYTES) {
        res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: '工作区体积超过 2MB 限制' });
        return;
      }

      const ownerHash = hashSyncKey(syncKey);
      const record: CloudWorkspaceRecord = {
        id: body.id,
        ownerHash,
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Untitled Workspace',
        updatedAt: Date.now(),
        workspace: body.workspace,
      };

      await store.putWorkspace(record);
      res.json({ ok: true, id: record.id, updatedAt: record.updatedAt });
    })
  );

  app.delete(
    '/api/cloud/workspaces/:id',
    storageRoute(async (req, res) => {
      const syncKey = String(req.headers['x-sync-key'] || '').trim();
      if (syncKey.length < 8) {
        res.status(401).json({ error: 'SYNC_KEY_REQUIRED', message: '请提供至少 8 位的同步密钥' });
        return;
      }
      const ownerHash = hashSyncKey(syncKey);
      if (!(await store.deleteWorkspace(ownerHash, req.params.id))) {
        res.status(404).json({ error: 'NOT_FOUND', message: '云端工作区不存在' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // IDE / Debug AI Assistant endpoint (uses user-supplied key via headers + explicit consent)
  app.post('/api/ai/ide-assist', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`ai-ide:${ip}`, 25, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'AI 编程助手请求过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || body.userConsent !== true) {
      res.status(400).json({
        error: 'CONSENT_REQUIRED',
        message: '调用外部 AI 模型前必须先由用户确认同意发送当前代码与诊断上下文',
      });
      return;
    }
    try {
      const cfg = extractUserAiConfig(req);
      const task = typeof body.task === 'string' ? body.task : 'explain';
      const validTasks = ['explain', 'diagnose', 'refactor', 'generate_brute', 'generate_gen', 'fix_diff'];
      const assist = await aiProvider.generateIdeAssist(cfg, {
        task: (validTasks.includes(task) ? task : 'explain') as Parameters<typeof aiProvider.generateIdeAssist>[1]['task'],
        assistLevel: ([1, 2, 3, 4, 5].includes(Number(body.assistLevel)) ? Number(body.assistLevel) : 5) as 1 | 2 | 3 | 4 | 5,
        language: typeof body.language === 'string' ? body.language.slice(0, 40) : 'cpp17',
        code: typeof body.code === 'string' ? body.code.slice(0, 24000) : '',
        selectedCode: typeof body.selectedCode === 'string' ? body.selectedCode.slice(0, 8000) : undefined,
        problemStatement: typeof body.problemStatement === 'string' ? body.problemStatement.slice(0, 8000) : undefined,
        diagnosticsText: typeof body.diagnosticsText === 'string' ? body.diagnosticsText.slice(0, 4000) : undefined,
        stderrText: typeof body.stderrText === 'string' ? body.stderrText.slice(0, 4000) : undefined,
        failingInput: typeof body.failingInput === 'string' ? body.failingInput.slice(0, 4000) : undefined,
        expectedOutput: typeof body.expectedOutput === 'string' ? body.expectedOutput.slice(0, 4000) : undefined,
        actualOutput: typeof body.actualOutput === 'string' ? body.actualOutput.slice(0, 4000) : undefined,
        customPrompt: typeof body.customPrompt === 'string' ? body.customPrompt.slice(0, 2000) : undefined,
      });
      res.json({ ok: true, assist });
    } catch (err) {
      if (err instanceof MissingApiKeyError) {
        res.status(401).json({ error: err.code, message: err.message });
        return;
      }
      if (err instanceof InvalidBaseUrlError) {
        res.status(400).json({ error: err.code, message: err.message });
        return;
      }
      res.status(502).json({
        error: 'AI_PROVIDER_ERROR',
        message: err instanceof Error ? err.message : 'AI 辅助请求失败',
      });
    }
  });

  // Execution Engine capabilities & sandboxed compile/run/stress endpoints
  app.get('/api/exec/capabilities', (_req, res) => {
    res.json(detectExecutionCapabilities(hosted));
  });

  app.post('/api/exec/run', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`exec-run:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: '编译运行请求过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as {
      jobId?: unknown;
      files?: unknown;
      profile?: unknown;
      compileOnly?: unknown;
      cases?: unknown;
    } | undefined;

    if (!body || !Array.isArray(body.files) || !body.profile || typeof body.profile !== 'object') {
      res.status(400).json({ error: 'INVALID_REQUEST', message: '缺少编译文件或编译配置' });
      return;
    }

    const jobId = typeof body.jobId === 'string' && /^[A-Za-z0-9_-]{4,48}$/.test(body.jobId)
      ? body.jobId
      : `job-${crypto.randomBytes(6).toString('hex')}`;

    const onClose = () => {
      if (!res.writableEnded) {
        cancelExecutionJob(jobId);
      }
    };
    res.on('close', onClose);

    try {
      const result = await executeNativeRun({
        hosted,
        jobId,
        files: body.files as ExecSourceFile[],
        profile: body.profile as ExecCompilerProfile,
        compileOnly: Boolean(body.compileOnly),
        cases: Array.isArray(body.cases) ? (body.cases as ExecRunCaseInput[]) : [{ id: 'stdin', input: '' }],
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '执行引擎调用失败';
      const status = msg.includes('unavailable') || msg.includes('does not execute') ? 503 : 400;
      res.status(status).json({ error: status === 503 ? 'EXEC_NOT_AVAILABLE' : 'EXEC_ERROR', message: msg });
    } finally {
      res.off('close', onClose);
    }
  });

  app.post('/api/exec/stress', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`exec-stress:${ip}`, 15, 60_000)) {
      res.status(429).json({ error: 'RATE_LIMITED', message: '自动对拍请求过于频繁，请稍后再试' });
      return;
    }
    const body = req.body as Partial<StressBatchRequest> | undefined;
    if (
      !body ||
      !Array.isArray(body.mainFiles) ||
      !Array.isArray(body.bruteFiles) ||
      !Array.isArray(body.genFiles)
    ) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: '对拍需要 main、brute 与 gen 程序源码' });
      return;
    }

    const jobId = typeof body.jobId === 'string' && /^[A-Za-z0-9_-]{4,48}$/.test(body.jobId)
      ? body.jobId
      : `stress-${crypto.randomBytes(6).toString('hex')}`;

    const onClose = () => {
      if (!res.writableEnded) {
        cancelExecutionJob(jobId);
      }
    };
    res.on('close', onClose);

    try {
      const result = await executeNativeStressBatch(hosted, {
        ...(body as StressBatchRequest),
        jobId,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '自动对拍失败';
      const status = msg.includes('unavailable') || msg.includes('does not execute') ? 503 : 400;
      res.status(status).json({ error: status === 503 ? 'EXEC_NOT_AVAILABLE' : 'EXEC_ERROR', message: msg });
    } finally {
      res.off('close', onClose);
    }
  });

  app.post('/api/exec/cancel', (req, res) => {
    const body = req.body as { jobId?: unknown } | undefined;
    const jobId = typeof body?.jobId === 'string' ? body.jobId : '';
    const cancelled = jobId ? cancelExecutionJob(jobId) : false;
    res.json({ ok: true, cancelled });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API_NOT_FOUND', message: '接口不存在' });
  });

  const handleError: express.ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (!req.path.startsWith('/api')) return next(error);
    if (error.type === 'entity.too.large') {
      res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', message: '内容体积超过 2MB 限制' });
    } else if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'INVALID_BODY', message: '无效请求体' });
    } else if (error instanceof StorageNotConfiguredError) {
      res.status(503).json({ error: 'TRANSIT_NOT_CONFIGURED', message: '中转服务尚未配置，请联系站点管理员。' });
    } else {
      res.status(503).json({ error: 'TRANSIT_UNAVAILABLE', message: '中转存储暂不可用，请稍后重试。' });
    }
  };
  app.use(handleError);

  return app;
}
