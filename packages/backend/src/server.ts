import "dotenv/config";
import cors from "cors";
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { PrismaClient, AdminRole, UserStatus, TaskStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const prisma = new PrismaClient();
const app = express();
const port = Number(process.env.PORT ?? 4000);
const sessionCookie = "taskora_session";
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;
const normalizeOrigin = (value: string | undefined) => {
  if (!value?.trim()) return null;
  try { return new URL(value.trim()).origin; } catch { return null; }
};
const allowedOrigins = [normalizeOrigin(process.env.WEB_ORIGIN), normalizeOrigin(process.env.ADMIN_ORIGIN)].filter((origin): origin is string => Boolean(origin));
const emailVerificationRequired = process.env.EMAIL_VERIFICATION_REQUIRED !== "false";

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(normalizeOrigin(origin) ?? "")) return callback(null, true);
    return callback(new Error("Origin is not allowed by Taskora API CORS policy."));
  },
  credentials: true,
}));
app.use("/api/v1/webhooks/paystack", express.raw({ type: "application/json", limit: "1mb" }));
app.use(express.json({ limit: "1mb" }));
app.use((request, response, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && request.headers.origin && !allowedOrigins.includes(normalizeOrigin(request.headers.origin) ?? "")) {
    return response.status(403).json({ error: "ORIGIN_NOT_ALLOWED" });
  }
  return next();
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const emailSchema = z.string().trim().email().max(254).transform(value => value.toLowerCase());
const passwordSchema = z.string().min(12).max(128);
const registerSchema = z.object({ email: emailSchema, password: passwordSchema, fullName: z.string().trim().min(2).max(100) }).strict();
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).strict();
const verifySchema = z.object({ token: z.string().min(32).max(256) }).strict();
const createCampaignSchema = z.object({
  name: z.string().trim().min(3).max(120),
  clientName: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional(),
  budgetPesewas: z.number().int().positive().max(1000000000000),
}).strict();
const recordFundingSchema = z.object({
  amountPesewas: z.number().int().positive().max(1000000000000),
  providerReference: z.string().trim().min(6).max(120),
  evidenceUrl: z.string().url().refine(value => value.startsWith("https://"), "Evidence URL must use HTTPS."),
  note: z.string().trim().min(10).max(1000),
}).strict();
const createTaskSchema = z.object({
  campaignId: z.string().min(1),
  categoryId: z.string().min(1),
  title: z.string().trim().min(5).max(120),
  summary: z.string().trim().min(10).max(300),
  instructions: z.string().trim().min(20).max(10000),
  rewardPesewas: z.number().int().positive().max(100000000),
  estimatedMinutes: z.number().int().min(1).max(1440),
  maxParticipants: z.number().int().min(1).max(100000),
  submissionSchema: z.record(z.string(), z.any()).default({}),
}).strict();
const submitSchema = z.object({
  answers: z.record(z.string(), z.any()).optional(),
  evidence: z.array(z.object({
    type: z.enum(["url", "text", "file"]),
    value: z.string().trim().min(1).max(2000),
    label: z.string().trim().max(120).optional(),
  }).strict()).max(10).optional(),
}).strict().refine(value => value.answers !== undefined || (value.evidence?.length ?? 0) > 0, "Provide answers or evidence.");
const payoutRecipientSchema = z.object({
  recipientName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^(?:0[0-9]{9}|233[0-9]{9}|\+233[0-9]{9})$/),
  telco: z.enum(["MTN", "ATL", "VOD"]),
}).strict();
const withdrawalSchema = z.object({
  amountPesewas: z.number().int().min(1000).max(100000000),
  recipientId: z.string().min(8).max(40),
}).strict();
const transferOtpSchema = z.object({ otp: z.string().regex(/^[0-9]{4,8}$/) }).strict();
const withdrawalCancelSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
const paystackTopupSchema = z.object({
  amountPesewas: z.number().int().positive().max(1000000000000),
  providerReference: z.string().trim().min(6).max(120),
  evidenceUrl: z.string().url().refine(value => value.startsWith("https://"), "Evidence URL must use HTTPS."),
  note: z.string().trim().min(10).max(1000),
}).strict();

const reviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().min(5).max(1000).optional(),
}).strict().refine(value => value.decision !== "REJECT" || Boolean(value.reason), "A rejection reason is required.");

type AuthContext = { userId?: string; adminId?: string; role?: AdminRole };
type AuthRequest = Request & { auth?: AuthContext };
type AsyncHandler = (request: AuthRequest, response: Response, next: NextFunction) => Promise<unknown>;
const asyncRoute = (handler: AsyncHandler): RequestHandler => (request, response, next) => {
  void handler(request as AuthRequest, response, next).catch(next);
};
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const getPayoutEncryptionKey = () => {
  const configured = process.env.PAYOUT_TOKEN_ENCRYPTION_KEY;
  if (!configured) return null;
  const key = Buffer.from(configured, "base64");
  return key.length === 32 ? key : null;
};
const decryptPayoutToken = (value: string, key: Buffer) => {
  const [version, iv, tag, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("INVALID_ENCRYPTED_PAYOUT_TOKEN");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
};
const encryptPayoutToken = (value: string, key: Buffer) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
};
const issueToken = () => randomBytes(32).toString("base64url");
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: (process.env.NODE_ENV === "production" ? "none" : "lax") as "none" | "lax", path: "/", maxAge: sessionDurationMs };
const readCookie = (request: Request, name: string) => {
  const entry = request.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : undefined;
};

async function createSession(response: Response, identity: { userId?: string; adminId?: string }) {
  const rawToken = issueToken();
  await prisma.session.create({ data: { tokenHash: hash(rawToken), ...identity, expiresAt: new Date(Date.now() + sessionDurationMs) } });
  response.cookie(sessionCookie, rawToken, cookieOptions);
}

const requireSession: RequestHandler = async (request, response, next) => {
  try {
    const rawToken = readCookie(request, sessionCookie);
    if (!rawToken) return response.status(401).json({ error: "UNAUTHENTICATED", message: "Please sign in." });
    const session = await prisma.session.findUnique({
      where: { tokenHash: hash(rawToken) },
      include: { user: true, admin: true },
    });
    if (!session || session.expiresAt <= new Date()) {
      if (session) await prisma.session.delete({ where: { id: session.id } });
      response.clearCookie(sessionCookie, { path: "/" });
      return response.status(401).json({ error: "SESSION_EXPIRED", message: "Please sign in again." });
    }
    if (session.userId && session.user?.status !== UserStatus.ACTIVE) {
      return response.status(403).json({ error: "ACCOUNT_NOT_ACTIVE", message: "Verify your email or contact support." });
    }
    if (session.adminId && !session.admin?.active) {
      return response.status(403).json({ error: "ADMIN_DISABLED", message: "This administrator account is disabled." });
    }
    (request as AuthRequest).auth = {
      userId: session.userId ?? undefined,
      adminId: session.adminId ?? undefined,
      role: session.admin?.role,
    };
    return next();
  } catch (error) { return next(error); }
};

const requireAdmin = (roles: AdminRole[] = [AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS, AdminRole.FINANCE, AdminRole.SUPPORT]): RequestHandler =>
  (request, response, next) => {
    const auth = (request as AuthRequest).auth;
    if (!auth?.adminId || !auth.role || !roles.includes(auth.role)) {
      return response.status(403).json({ error: "FORBIDDEN", message: "You do not have permission to perform this action." });
    }
    return next();
  };

app.get("/health", (_request, response) => response.status(200).json({
  status: "ok", service: "taskora-api", environment: process.env.NODE_ENV ?? "development", timestamp: new Date().toISOString(),
}));

// Render and other orchestrators should use readiness, not liveness, before routing traffic.
app.get("/health/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return response.status(200).json({ status: "ready", service: "taskora-api", database: "connected" });
  } catch {
    return response.status(503).json({ status: "not_ready", service: "taskora-api", database: "unavailable" });
  }
});
app.get("/api/v1", (_request, response) => response.json({ name: "Taskora API", version: "v1", status: "foundation" }));

app.post("/api/v1/auth/register", authLimiter, asyncRoute(async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  if (emailVerificationRequired && process.env.NODE_ENV === "production" && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.WEB_ORIGIN)) {
    return response.status(503).json({ error: "EMAIL_NOT_CONFIGURED", message: "Registration is temporarily unavailable while email verification is configured." });
  }
  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return response.status(409).json({ error: "EMAIL_IN_USE", message: "An account with this email already exists." });
  const token = emailVerificationRequired ? issueToken() : null;
  const user = await prisma.user.create({
    data: {
      email: parsed.data.email,
      fullName: parsed.data.fullName,
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
      status: emailVerificationRequired ? UserStatus.PENDING : UserStatus.ACTIVE,
      ...(token ? { verificationToken: { create: { tokenHash: hash(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } } } : {}),
      ...(!emailVerificationRequired ? { emailVerifiedAt: new Date() } : {}),
    },
    select: { id: true, email: true, fullName: true, status: true },
  });
  if (emailVerificationRequired && process.env.NODE_ENV === "production") {
    const verificationUrl = `${normalizeOrigin(process.env.WEB_ORIGIN)}/verify-email?token=${encodeURIComponent(token!)}`;
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [user.email],
        subject: "Verify your Taskora email",
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#202a24"><h1>Welcome to Taskora</h1><p>Confirm your email address to activate your account.</p><p><a href="${verificationUrl}" style="display:inline-block;background:#1d2b23;color:white;padding:13px 20px;border-radius:7px;text-decoration:none">Verify email address</a></p><p>This link expires in 24 hours. If you did not create this account, you can ignore this email.</p></div>`,
      }),
    });
    if (!emailResponse.ok) {
      await prisma.user.delete({ where: { id: user.id } });
      console.error("Taskora verification email provider returned", emailResponse.status);
      return response.status(502).json({ error: "VERIFICATION_EMAIL_FAILED", message: "We could not send your verification email. Please try again." });
    }
  }
  if (!emailVerificationRequired) await createSession(response, { userId: user.id });
  response.status(201).json({
    message: emailVerificationRequired ? "Account created. Verify your email before signing in." : "Account created successfully. You are now signed in.",
    sessionCreated: !emailVerificationRequired,
    user,
  });
}));
app.post("/api/v1/auth/verify-email", authLimiter, asyncRoute(async (request, response) => {
  const parsed = verifySchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR" });
  const record = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: hash(parsed.data.token) } });
  if (!record || record.expiresAt <= new Date()) return response.status(400).json({ error: "INVALID_OR_EXPIRED_TOKEN", message: "Request a new verification email." });
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { status: UserStatus.ACTIVE, emailVerifiedAt: new Date() } }),
    prisma.emailVerificationToken.delete({ where: { id: record.id } }),
  ]);
  response.json({ message: "Email verified. You can now sign in." });
}));

app.post("/api/v1/auth/login", authLimiter, asyncRoute(async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR" });
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return response.status(401).json({ error: "INVALID_CREDENTIALS", message: "Email or password is incorrect." });
  }
  if (user.status !== UserStatus.ACTIVE) return response.status(403).json({ error: "EMAIL_NOT_VERIFIED", message: "Verify your email before signing in." });
  await createSession(response, { userId: user.id });
  response.json({ user: { id: user.id, email: user.email, fullName: user.fullName } });
}));

app.post("/api/v1/auth/admin/login", authLimiter, asyncRoute(async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR" });
  const admin = await prisma.adminUser.findUnique({ where: { email: parsed.data.email } });
  if (!admin || !admin.active || !(await bcrypt.compare(parsed.data.password, admin.passwordHash))) {
    return response.status(401).json({ error: "INVALID_CREDENTIALS", message: "Administrator email or password is incorrect." });
  }
  await createSession(response, { adminId: admin.id });
  response.json({ admin: { id: admin.id, email: admin.email, fullName: admin.fullName, role: admin.role } });
}));

app.get("/api/v1/auth/me", requireSession, asyncRoute(async (request, response) => {
  const auth = (request as AuthRequest).auth!;
  if (auth.userId) {
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { id: true, email: true, fullName: true } });
    return response.json({ user });
  }
  if (auth.adminId) {
    const admin = await prisma.adminUser.findUnique({ where: { id: auth.adminId }, select: { id: true, email: true, fullName: true, role: true } });
    return response.json({ admin });
  }
  return response.status(401).json({ error: "UNAUTHENTICATED" });
}));

app.post("/api/v1/auth/logout", requireSession, asyncRoute(async (request, response) => {
  const rawToken = readCookie(request, sessionCookie);
  if (rawToken) await prisma.session.deleteMany({ where: { tokenHash: hash(rawToken) } });
  response.clearCookie(sessionCookie, { path: "/" });
  response.status(204).end();
}));

app.get("/api/v1/admin/me", requireSession, requireAdmin(), asyncRoute(async (request, response) => {
  const admin = await prisma.adminUser.findUnique({
    where: { id: (request as AuthRequest).auth!.adminId! },
    select: { id: true, email: true, fullName: true, role: true },
  });
  if (!admin) return response.status(401).json({ error: "UNAUTHENTICATED" });
  response.json({ admin });
}));

app.get("/api/v1/admin/campaigns", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS, AdminRole.FINANCE]), asyncRoute(async (_request, response) => {
  const campaigns = await prisma.campaign.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  response.json({ campaigns: campaigns.map(campaign => ({
    ...campaign,
    budgetPesewas: campaign.budgetPesewas.toString(),
    fundedPesewas: campaign.fundedPesewas.toString(),
    reservedPesewas: campaign.reservedPesewas.toString(),
  })) });
}));

app.post("/api/v1/admin/campaigns", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]), asyncRoute(async (request, response) => {
  const parsed = createCampaignSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const campaign = await prisma.campaign.create({ data: {
    name: parsed.data.name,
    clientName: parsed.data.clientName,
    description: parsed.data.description,
    budgetPesewas: BigInt(parsed.data.budgetPesewas),
  }});
  await prisma.auditLog.create({ data: {
    adminId: (request as AuthRequest).auth!.adminId!,
    action: "CAMPAIGN_CREATED",
    entityType: "Campaign",
    entityId: campaign.id,
    metadata: { budgetPesewas: parsed.data.budgetPesewas },
  }});
  response.status(201).json({ campaign: {
    id: campaign.id, name: campaign.name, clientName: campaign.clientName,
    budgetPesewas: campaign.budgetPesewas.toString(), fundedPesewas: "0",
  }});
}));

app.post("/api/v1/admin/campaigns/:id/funding/manual", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (request, response) => {
  const parsed = recordFundingSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const campaignId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return response.status(404).json({ error: "CAMPAIGN_NOT_FOUND" });
  try {
    await prisma.$transaction(async tx => {
      const amount = BigInt(parsed.data.amountPesewas);
      const updated = await tx.$executeRaw`UPDATE "Campaign"
        SET "fundedPesewas" = "fundedPesewas" + ${amount}
        WHERE "id" = ${campaign.id}
          AND ("fundedPesewas" + ${amount}) <= "budgetPesewas"`;
      if (updated !== 1) throw new Error("FUNDING_EXCEEDS_BUDGET");
      await tx.paymentRecord.create({ data: {
        provider: "manual_bank_transfer",
        providerReference: parsed.data.providerReference,
        eventType: "CAMPAIGN_FUNDING_MANUALLY_VERIFIED",
        amountPesewas: amount,
        verified: true,
        payload: { evidenceUrl: parsed.data.evidenceUrl, note: parsed.data.note, verifiedByAdminId: (request as AuthRequest).auth!.adminId! },
      }});
      const bank = await tx.ledgerAccount.upsert({
        where: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS" },
        create: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS", name: "Paystack disbursement balance", type: "ASSET", currency: "GHS" },
        update: {},
      });
      const campaignFunds = await tx.ledgerAccount.upsert({
        where: { code: `CAMPAIGN_FUNDS_GHS:${campaign.id}` },
        create: { code: `CAMPAIGN_FUNDS_GHS:${campaign.id}`, name: `Client campaign funds — ${campaign.name}`, type: "LIABILITY", currency: "GHS" },
        update: {},
      });
      await tx.ledgerTransaction.create({ data: {
        reference: `FND-${parsed.data.providerReference}`,
        description: `Verified campaign funding: ${campaign.name}`,
        idempotencyKey: `campaign-funding:${parsed.data.providerReference}`,
        sourceType: "CAMPAIGN_FUNDING", sourceId: campaign.id,
        entries: { create: [
          { accountId: bank.id, side: "DEBIT", amountPesewas: amount },
          { accountId: campaignFunds.id, side: "CREDIT", amountPesewas: amount },
        ] },
      }});
      await tx.auditLog.create({ data: {
        adminId: (request as AuthRequest).auth!.adminId!,
        action: "CAMPAIGN_FUNDING_RECORDED",
        entityType: "Campaign",
        entityId: campaign.id,
        metadata: { amountPesewas: parsed.data.amountPesewas, providerReference: parsed.data.providerReference },
      }});
    });
  } catch (error) {
    if (error instanceof Error && error.message === "FUNDING_EXCEEDS_BUDGET") {
      return response.status(409).json({ error: "FUNDING_EXCEEDS_BUDGET", message: "This funding amount exceeds the campaign's agreed budget." });
    }
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return response.status(409).json({ error: "PAYMENT_REFERENCE_ALREADY_USED" });
    }
    throw error;
  }
  const updatedCampaign = await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } });
  response.json({ campaign: {
    id: updatedCampaign.id, fundedPesewas: updatedCampaign.fundedPesewas.toString(),
    budgetPesewas: updatedCampaign.budgetPesewas.toString(), reservedPesewas: updatedCampaign.reservedPesewas.toString(),
  }});
}));

app.get("/api/v1/admin/tasks", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]), asyncRoute(async (_request, response) => {
  const tasks = await prisma.task.findMany({
    orderBy: { createdAt: "desc" }, take: 100,
    include: { category: { select: { name: true } }, campaign: { select: { name: true, currency: true } } },
  });
  response.json({ tasks });
}));

app.post("/api/v1/admin/tasks", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]), asyncRoute(async (request, response) => {
  const parsed = createTaskSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const [campaign, category] = await Promise.all([
    prisma.campaign.findUnique({ where: { id: parsed.data.campaignId } }),
    prisma.taskCategory.findUnique({ where: { id: parsed.data.categoryId } }),
  ]);
  if (!campaign || !category) return response.status(404).json({ error: "CAMPAIGN_OR_CATEGORY_NOT_FOUND" });
  const slugBase = parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
  const task = await prisma.task.create({ data: {
    ...parsed.data,
    submissionSchema: parsed.data.submissionSchema,
    slug: `${slugBase}-${randomBytes(3).toString("hex")}`,
    status: TaskStatus.DRAFT,
  }});
  response.status(201).json({ task });
}));

app.post("/api/v1/admin/tasks/:id/publish", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]), asyncRoute(async (request, response) => {
  const taskId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) return response.status(404).json({ error: "TASK_NOT_FOUND" });
  if (task.status !== TaskStatus.DRAFT) {
    return response.status(409).json({ error: "INVALID_TASK_STATE", message: "Only draft tasks can be published." });
  }
  const reserve = BigInt(task.rewardPesewas) * BigInt(task.maxParticipants);
  const published = await prisma.$transaction(async tx => {
    const reserved = await tx.$executeRaw`UPDATE "Campaign"
      SET "reservedPesewas" = "reservedPesewas" + ${reserve}
      WHERE "id" = ${task.campaignId}
        AND ("fundedPesewas" - "reservedPesewas" - "spentPesewas") >= ${reserve}`;
    if (reserved !== 1) throw new Error("CAMPAIGN_NOT_FUNDED");
    return tx.task.update({ where: { id: task.id }, data: {
      status: TaskStatus.PUBLISHED,
      reservedBudgetPesewas: reserve,
      startsAt: task.startsAt ?? new Date(),
    }});
  }).catch(error => {
    if (error instanceof Error && error.message === "CAMPAIGN_NOT_FUNDED") return null;
    throw error;
  });
  if (!published) return response.status(409).json({ error: "INSUFFICIENT_CAMPAIGN_FUNDS", message: "This campaign does not have enough unreserved funds to cover every available reward." });
  response.json({ task: { ...published, reservedBudgetPesewas: published.reservedBudgetPesewas.toString() }, reservedPesewas: reserve.toString() });
}));

app.get("/api/v1/tasks", asyncRoute(async (_request, response) => {
  const tasks = await prisma.task.findMany({
    where: { status: TaskStatus.PUBLISHED, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, slug: true, summary: true, rewardPesewas: true, estimatedMinutes: true, maxParticipants: true, publishedCount: true, endsAt: true, category: { select: { name: true } } },
  });
  response.json({ tasks: tasks.filter(task => task.publishedCount < task.maxParticipants) });
}));


/**
 * Participants can only claim tasks published by Taskora administrators.
 * Capacity is reserved with a conditional database update inside the same
 * transaction as participation creation, so duplicate/concurrent claims roll back.
 */
app.get("/api/v1/my/tasks", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const participations = await prisma.taskParticipation.findMany({
    where: { userId },
    orderBy: { startedAt: "desc" },
    take: 100,
    include: {
      task: { select: {
        id: true, title: true, slug: true, summary: true, instructions: true, rewardPesewas: true,
        estimatedMinutes: true, status: true, endsAt: true,
        category: { select: { name: true } },
      }},
      submission: { select: {
        id: true, status: true, submittedAt: true, reviewedAt: true, rejectionReason: true,
      }},
    },
  });
  response.json({ tasks: participations });
}));

app.post("/api/v1/tasks/:id/participate", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const taskId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const now = new Date();
  try {
    const participation = await prisma.$transaction(async tx => {
      // This conditional increment is the capacity lock. If another request
      // claims the final slot first, this update affects zero rows.
      const claimed = await tx.$executeRaw`UPDATE "Task"
        SET "publishedCount" = "publishedCount" + 1
        WHERE "id" = ${taskId}
          AND "status" = 'PUBLISHED'
          AND "publishedCount" < "maxParticipants"
          AND ("startsAt" IS NULL OR "startsAt" <= ${now})
          AND ("endsAt" IS NULL OR "endsAt" > ${now})`;
      if (claimed !== 1) throw new Error("TASK_UNAVAILABLE");
      const created = await tx.taskParticipation.create({
        data: {
          taskId,
          userId,
          submission: { create: { status: "IN_PROGRESS" } },
        },
        include: {
          task: { select: { id: true, title: true, instructions: true, rewardPesewas: true, estimatedMinutes: true, submissionSchema: true, endsAt: true } },
          submission: { select: { id: true, status: true } },
        },
      });
      return created;
    });
    response.status(201).json({ participation });
  } catch (error) {
    if (error instanceof Error && error.message === "TASK_UNAVAILABLE") {
      return response.status(409).json({ error: "TASK_UNAVAILABLE", message: "This task is not open, has expired, or has reached its participant limit." });
    }
    if (error instanceof Error && (error.message.includes("Unique constraint") || error.message.includes("P2002"))) {
      return response.status(409).json({ error: "ALREADY_PARTICIPATING", message: "You have already claimed this task." });
    }
    throw error;
  }
}));

app.post("/api/v1/participations/:id/submit", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const parsed = submitSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const serialized = JSON.stringify({ answers: parsed.data.answers ?? {}, evidence: parsed.data.evidence ?? [] });
  if (Buffer.byteLength(serialized, "utf8") > 20000) {
    return response.status(413).json({ error: "SUBMISSION_TOO_LARGE", message: "Keep your submission under 20 KB. Uploads are not enabled yet." });
  }
  const participationId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const participation = await prisma.taskParticipation.findFirst({
    where: { id: participationId, userId },
    include: { task: { select: { endsAt: true, status: true } }, submission: true },
  });
  if (!participation || !participation.submission) return response.status(404).json({ error: "PARTICIPATION_NOT_FOUND" });
  if (participation.submission.status !== "IN_PROGRESS") {
    return response.status(409).json({ error: "SUBMISSION_LOCKED", message: "This submission has already been submitted. Contact support if it needs to be reopened." });
  }
  if (participation.task.endsAt && participation.task.endsAt <= new Date()) {
    return response.status(409).json({ error: "TASK_DEADLINE_PASSED" });
  }
  const submittedAt = new Date();
  const result = await prisma.$transaction(async tx => {
    const changed = await tx.submission.updateMany({
      where: { id: participation.submission!.id, status: "IN_PROGRESS" },
      data: {
        status: "SUBMITTED",
        answers: parsed.data.answers ?? undefined,
        evidence: parsed.data.evidence ?? undefined,
        submittedAt,
      },
    });
    if (changed.count !== 1) throw new Error("SUBMISSION_ALREADY_FINALIZED");
    await tx.taskParticipation.update({ where: { id: participationId }, data: { submittedAt } });
    return tx.submission.findUniqueOrThrow({
      where: { id: participation.submission!.id },
      select: { id: true, status: true, submittedAt: true },
    });
  }).catch(error => {
    if (error instanceof Error && error.message === "SUBMISSION_ALREADY_FINALIZED") return null;
    throw error;
  });
  if (!result) return response.status(409).json({ error: "SUBMISSION_LOCKED" });
  response.status(201).json({ message: "Your work has been submitted for review.", submission: result });
}));

/** Register a Ghana mobile-money recipient with Paystack. Raw phone numbers are sent to Paystack but never stored by Taskora. */
app.get("/api/v1/payout-recipients", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const recipients = await prisma.payoutRecipient.findMany({
    where: { userId, active: true }, orderBy: { createdAt: "desc" },
    select: { id: true, recipientName: true, maskedPhone: true, telco: true, createdAt: true },
  });
  response.json({ recipients });
}));

app.post("/api/v1/payout-recipients", requireSession, authLimiter, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const parsed = payoutRecipientSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const encryptionKey = getPayoutEncryptionKey();
  if (!secret || !encryptionKey) return response.status(503).json({ error: "PAYOUT_SETUP_NOT_CONFIGURED", message: "Secure mobile-money recipient setup is not configured yet." });
  const localPhone = parsed.data.phone.startsWith("+233") ? `0${parsed.data.phone.slice(4)}` : parsed.data.phone.startsWith("233") ? `0${parsed.data.phone.slice(3)}` : parsed.data.phone;
  const phoneHash = hash(`${parsed.data.telco}:${localPhone}`);
  const existing = await prisma.payoutRecipient.findFirst({ where: { userId, phoneHash, active: true } });
  if (existing) return response.json({ recipient: { id: existing.id, recipientName: existing.recipientName, maskedPhone: existing.maskedPhone, telco: existing.telco } });
  const providerResponse = await fetch("https://api.paystack.co/transferrecipient", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "mobile_money", name: parsed.data.recipientName, account_number: localPhone, bank_code: parsed.data.telco, currency: "GHS" }),
    signal: AbortSignal.timeout(15000),
  });
  const providerResult = await providerResponse.json() as { status?: boolean; message?: string; data?: { recipient_code?: string; active?: boolean } };
  if (!providerResponse.ok || !providerResult.status || !providerResult.data?.recipient_code || providerResult.data.active === false) {
    return response.status(502).json({ error: "PAYOUT_RECIPIENT_PROVIDER_ERROR", message: "The payout provider could not register this recipient. Check the details or try again." });
  }
  const recipientCode = providerResult.data.recipient_code;
  const recipient = await prisma.payoutRecipient.create({ data: {
    userId, provider: "PAYSTACK",
    providerRecipientCode: encryptPayoutToken(recipientCode, encryptionKey),
    providerRecipientCodeHash: hash(recipientCode),
    phoneHash, recipientName: parsed.data.recipientName,
    maskedPhone: `${localPhone.slice(0, 3)}••••${localPhone.slice(-3)}`,
    telco: parsed.data.telco,
  }, select: { id: true, recipientName: true, maskedPhone: true, telco: true } });
  response.status(201).json({ recipient });
}));

/** Wallet figures are derived from immutable ledger entries, never a mutable balance column. */
app.get("/api/v1/wallet", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const account = await prisma.ledgerAccount.findUnique({ where: { code: `PARTICIPANT_AVAILABLE_GHS:${userId}` } });
  if (!account) return response.json({ currency: "GHS", availablePesewas: "0", pendingPesewas: "0", transactions: [] });
  const [entries, totals] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { transaction: { select: { reference: true, description: true, sourceType: true, sourceId: true, createdAt: true } } },
    }),
    prisma.ledgerEntry.groupBy({ by: ["side"], where: { accountId: account.id }, _sum: { amountPesewas: true } }),
  ]);
  const credits = totals.find(item => item.side === "CREDIT")?._sum.amountPesewas ?? 0n;
  const debits = totals.find(item => item.side === "DEBIT")?._sum.amountPesewas ?? 0n;
  const balance = credits - debits;
  response.json({
    currency: "GHS",
    availablePesewas: balance.toString(),
    pendingPesewas: "0",
    transactions: entries.map(entry => ({
      id: entry.id, side: entry.side, amountPesewas: entry.amountPesewas.toString(),
      reference: entry.transaction.reference, description: entry.transaction.description,
      sourceType: entry.transaction.sourceType, createdAt: entry.createdAt,
    })),
  });
}));

/** Requesting a withdrawal reserves funds in the ledger; it never initiates or confirms a payout. */
app.get("/api/v1/admin/paystack-balance", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (_request, response) => {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return response.status(503).json({ error: "PAYSTACK_NOT_CONFIGURED" });
  const [providerResponse, account] = await Promise.all([
    fetch("https://api.paystack.co/balance", { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000) }),
    prisma.ledgerAccount.findUnique({ where: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS" } }),
  ]);
  const providerResult = await providerResponse.json() as { status?: boolean; data?: Array<{ currency?: string; balance?: number }> };
  if (!providerResponse.ok || !providerResult.status) return response.status(502).json({ error: "PAYSTACK_BALANCE_UNAVAILABLE" });
  const providerBalance = BigInt(providerResult.data?.find(item => item.currency === "GHS")?.balance ?? 0);
  const entries = account ? await prisma.ledgerEntry.findMany({ where: { accountId: account.id } }) : [];
  const ledgerBalance = entries.reduce((total, entry) => total + (entry.side === "DEBIT" ? entry.amountPesewas : -entry.amountPesewas), 0n);
  response.json({ currency: "GHS", providerBalancePesewas: providerBalance.toString(), ledgerBalancePesewas: ledgerBalance.toString(), differencePesewas: (providerBalance - ledgerBalance).toString() });
}));

app.post("/api/v1/admin/paystack-balance/topups", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (request, response) => {
  const parsed = paystackTopupSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return response.status(503).json({ error: "PAYSTACK_NOT_CONFIGURED" });
  const providerReference = `PAYSTACK_TOPUP:${parsed.data.providerReference}`;
  if (await prisma.paymentRecord.findUnique({ where: { providerReference } })) return response.status(409).json({ error: "TOPUP_ALREADY_RECORDED" });
  const providerResponse = await fetch("https://api.paystack.co/balance", { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000) });
  const providerResult = await providerResponse.json() as { status?: boolean; data?: Array<{ currency?: string; balance?: number }> };
  if (!providerResponse.ok || !providerResult.status) return response.status(502).json({ error: "PAYSTACK_BALANCE_UNAVAILABLE" });
  const providerBalance = BigInt(providerResult.data?.find(item => item.currency === "GHS")?.balance ?? 0);
  const amount = BigInt(parsed.data.amountPesewas);
  try {
    await prisma.$transaction(async tx => {
      const paystack = await tx.ledgerAccount.upsert({
        where: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS" },
        create: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS", name: "Paystack disbursement balance", type: "ASSET", currency: "GHS" },
        update: {},
      });
      const bank = await tx.ledgerAccount.findUnique({ where: { code: "TASKORA_BANK_SETTLEMENT_GHS" } });
      if (!bank) throw new Error("BANK_SETTLEMENT_ACCOUNT_MISSING");
      const [paystackEntries, bankEntries] = await Promise.all([
        tx.ledgerEntry.findMany({ where: { accountId: paystack.id } }),
        tx.ledgerEntry.findMany({ where: { accountId: bank.id } }),
      ]);
      const paystackLedger = paystackEntries.reduce((total, entry) => total + (entry.side === "DEBIT" ? entry.amountPesewas : -entry.amountPesewas), 0n);
      const bankLedger = bankEntries.reduce((total, entry) => total + (entry.side === "DEBIT" ? entry.amountPesewas : -entry.amountPesewas), 0n);
      // The provider's live balance must exceed the previously recorded balance by
      // at least this top-up; merely having enough cash in the account is not proof.
      if (providerBalance < paystackLedger + amount) throw new Error("PROVIDER_TOPUP_NOT_VISIBLE");
      if (bankLedger < amount) throw new Error("BANK_LEDGER_FUNDS_INSUFFICIENT");
      await tx.ledgerTransaction.create({ data: {
        reference: `PST-TOPUP-${parsed.data.providerReference}`,
        description: "Finance-recorded transfer from bank settlement to Paystack disbursement balance",
        idempotencyKey: `paystack-balance-topup:${parsed.data.providerReference}`,
        sourceType: "PAYSTACK_BALANCE_TOPUP", sourceId: parsed.data.providerReference,
        entries: { create: [
          { accountId: paystack.id, side: "DEBIT", amountPesewas: amount },
          { accountId: bank.id, side: "CREDIT", amountPesewas: amount },
        ] },
      }});
      await tx.paymentRecord.create({ data: {
        provider: "PAYSTACK", providerReference, eventType: "DISBURSEMENT_BALANCE_TOPUP_RECORDED",
        amountPesewas: amount, currency: "GHS", verified: true,
        payload: { externalReference: parsed.data.providerReference, evidenceUrl: parsed.data.evidenceUrl, note: parsed.data.note, verifiedByAdminId: (request as AuthRequest).auth!.adminId! },
        processedAt: new Date(),
      }});
      await tx.auditLog.create({ data: {
        adminId: (request as AuthRequest).auth!.adminId!, action: "PAYSTACK_BALANCE_TOPUP_RECORDED",
        entityType: "PaystackBalance", entityId: parsed.data.providerReference,
        metadata: { amountPesewas: amount.toString(), evidenceUrl: parsed.data.evidenceUrl, note: parsed.data.note },
      }});
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof Error && error.message === "PROVIDER_TOPUP_NOT_VISIBLE") return response.status(409).json({ error: "PROVIDER_TOPUP_NOT_VISIBLE", message: "Paystack's live GHS balance does not exceed the recorded ledger balance by the full top-up amount. Verify the transfer and reconcile before recording it." });
    if (error instanceof Error && error.message === "BANK_LEDGER_FUNDS_INSUFFICIENT") return response.status(409).json({ error: "BANK_LEDGER_FUNDS_INSUFFICIENT", message: "The Taskora bank-settlement ledger balance does not cover this transfer." });
    if (error instanceof Error && error.message === "BANK_SETTLEMENT_ACCOUNT_MISSING") return response.status(409).json({ error: "BANK_SETTLEMENT_ACCOUNT_MISSING" });
    if (error instanceof Error && error.message.includes("P2002")) return response.status(409).json({ error: "TOPUP_ALREADY_RECORDED" });
    if (error instanceof Error && error.message.includes("P2034")) return response.status(409).json({ error: "TOPUP_RECONCILIATION_CONFLICT", message: "Another finance transaction changed the ledger. Refresh the Paystack balance and retry after reconciliation." });
    throw error;
  }
  response.status(201).json({ message: "Paystack balance top-up recorded after provider-balance and bank-ledger checks." });
}));

app.get("/api/v1/admin/withdrawals", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (_request, response) => {
  const withdrawals = await prisma.withdrawalRequest.findMany({
    orderBy: { requestedAt: "asc" }, take: 100,
    include: {
      user: { select: { id: true, fullName: true, email: true } },
      payoutRecipient: { select: { recipientName: true, maskedPhone: true, telco: true } },
    },
  });
  response.json({ withdrawals: withdrawals.map(item => ({
    id: item.id, amountPesewas: item.amountPesewas.toString(), currency: item.currency,
    status: item.status, destinationType: item.destinationType,
    requestedAt: item.requestedAt, processedAt: item.processedAt,
    user: item.user, recipient: item.payoutRecipient,
    providerReference: item.providerReference, providerTransferCode: item.providerTransferCode,
    providerStatus: item.providerStatus, failureReason: item.failureReason,
  })) });
}));

app.post("/api/v1/admin/withdrawals/:id/cancel", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (request, response) => {
  const parsed = withdrawalCancelSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const id = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const adminId = (request as AuthRequest).auth!.adminId!;
  const result = await prisma.$transaction(async tx => {
    const withdrawal = await tx.withdrawalRequest.findUnique({ where: { id } });
    if (!withdrawal) return { kind: "NOT_FOUND" as const };
    if (withdrawal.status !== "REQUESTED" || withdrawal.providerReference) return { kind: "NOT_CANCELLABLE" as const };
    const changed = await tx.withdrawalRequest.updateMany({
      where: { id, status: "REQUESTED", providerReference: null },
      data: { status: "CANCELLED", processedAt: new Date(), failureReason: parsed.data.reason },
    });
    if (changed.count !== 1) return { kind: "NOT_CANCELLABLE" as const };
    const payable = await tx.ledgerAccount.findUnique({ where: { code: "WITHDRAWALS_PAYABLE_GHS" } });
    const available = await tx.ledgerAccount.findUnique({ where: { code: `PARTICIPANT_AVAILABLE_GHS:${withdrawal.userId}` } });
    if (!payable || !available) throw new Error("WITHDRAWAL_LEDGER_ACCOUNT_MISSING");
    await tx.ledgerTransaction.create({ data: {
      reference: `WDR-CANCEL-${withdrawal.id}`,
      description: "Uninitiated withdrawal cancelled; reserved rewards returned to participant",
      idempotencyKey: `withdrawal-cancel:${withdrawal.id}`,
      sourceType: "WITHDRAWAL_CANCELLED", sourceId: withdrawal.id,
      entries: { create: [
        { accountId: payable.id, side: "DEBIT", amountPesewas: withdrawal.amountPesewas },
        { accountId: available.id, side: "CREDIT", amountPesewas: withdrawal.amountPesewas },
      ] },
    }});
    await tx.auditLog.create({ data: {
      adminId, action: "WITHDRAWAL_CANCELLED", entityType: "WithdrawalRequest", entityId: id,
      metadata: { reason: parsed.data.reason, amountPesewas: withdrawal.amountPesewas.toString() },
    }});
    return { kind: "CANCELLED" as const };
  });
  if (result.kind === "NOT_FOUND") return response.status(404).json({ error: "WITHDRAWAL_NOT_FOUND" });
  if (result.kind === "NOT_CANCELLABLE") return response.status(409).json({ error: "WITHDRAWAL_NOT_CANCELLABLE", message: "Only requests that have not been submitted to Paystack can be cancelled." });
  response.json({ message: "Withdrawal cancelled and reserved funds returned to the participant's available wallet balance." });
}));

app.post("/api/v1/admin/withdrawals/:id/finalize", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (request, response) => {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return response.status(503).json({ error: "PAYSTACK_NOT_CONFIGURED" });
  const parsed = transferOtpSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const id = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { id } });
  if (!withdrawal || withdrawal.status !== "PROCESSING" || !withdrawal.providerTransferCode) return response.status(409).json({ error: "TRANSFER_NOT_AWAITING_OTP" });
  if ((withdrawal.providerStatus ?? "").toLowerCase() !== "otp") return response.status(409).json({ error: "TRANSFER_DOES_NOT_REQUIRE_OTP", providerStatus: withdrawal.providerStatus });
  const providerResponse = await fetch("https://api.paystack.co/transfer/finalize_transfer", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ transfer_code: withdrawal.providerTransferCode, otp: parsed.data.otp }),
    signal: AbortSignal.timeout(15000),
  });
  const providerResult = await providerResponse.json() as { status?: boolean; message?: string; data?: { status?: string } };
  if (!providerResponse.ok || !providerResult.status) return response.status(502).json({ error: "TRANSFER_OTP_FINALIZATION_FAILED", message: "Paystack did not accept the OTP. Check the code and try again." });
  await prisma.$transaction([
    prisma.withdrawalRequest.update({ where: { id }, data: { providerStatus: providerResult.data?.status ?? "PENDING" } }),
    prisma.auditLog.create({ data: {
      adminId: (request as AuthRequest).auth!.adminId!, action: "WITHDRAWAL_PAYOUT_OTP_FINALIZED",
      entityType: "WithdrawalRequest", entityId: id,
      metadata: { provider: "PAYSTACK", providerStatus: providerResult.data?.status ?? "PENDING" },
    }}),
  ]);
  response.json({ message: "Paystack accepted the transfer approval. Final payout status still depends on the signed webhook.", providerStatus: providerResult.data?.status ?? "PENDING" });
}));

app.get("/api/v1/my/withdrawals", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const withdrawals = await prisma.withdrawalRequest.findMany({
    where: { userId }, orderBy: { requestedAt: "desc" }, take: 50,
    include: { payoutRecipient: { select: { recipientName: true, maskedPhone: true, telco: true } } },
  });
  response.json({ withdrawals: withdrawals.map(item => ({
    id: item.id, amountPesewas: item.amountPesewas.toString(), currency: item.currency,
    status: item.status, providerStatus: item.providerStatus, failureReason: item.failureReason,
    requestedAt: item.requestedAt, processedAt: item.processedAt,
    recipient: item.payoutRecipient,
  })) });
}));

app.post("/api/v1/admin/withdrawals/:id/initiate", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]), asyncRoute(async (request, response) => {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const encryptionKey = getPayoutEncryptionKey();
  if (!secret || !encryptionKey) return response.status(503).json({ error: "PAYSTACK_NOT_CONFIGURED" });
  const id = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { id }, include: { payoutRecipient: true } });
  if (!withdrawal) return response.status(404).json({ error: "WITHDRAWAL_NOT_FOUND" });
  if (!withdrawal.payoutRecipient?.active || withdrawal.payoutRecipient.provider !== "PAYSTACK") return response.status(409).json({ error: "PAYOUT_RECIPIENT_UNAVAILABLE" });
  if (["PAID", "FAILED", "REVERSED", "CANCELLED"].includes(withdrawal.status)) return response.status(409).json({ error: "WITHDRAWAL_ALREADY_FINAL", status: withdrawal.status });
  if (withdrawal.providerTransferCode) return response.status(409).json({ error: "TRANSFER_ALREADY_SUBMITTED", status: withdrawal.status, providerStatus: withdrawal.providerStatus });
  const reference = withdrawal.providerReference ?? `taskora_${withdrawal.id}`;

  // Always look up an existing stable reference before checking balances or attempting another transfer.
  if (withdrawal.providerReference) {
    const verified = await fetch(`https://api.paystack.co/transfer/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000),
    });
    if (verified.ok) {
      const result = await verified.json() as { status?: boolean; data?: { status?: string; transfer_code?: string } };
      if (result.status && result.data?.transfer_code) {
        await prisma.withdrawalRequest.update({ where: { id }, data: { providerTransferCode: result.data.transfer_code, providerStatus: result.data.status ?? "PENDING" } });
        return response.json({ message: "Existing Paystack transfer located. Final settlement is still confirmed by webhook.", status: result.data.status ?? "pending", reference, transferCode: result.data.transfer_code });
      }
    }
  }

  const [balanceResponse, payoutAccount] = await Promise.all([
    fetch("https://api.paystack.co/balance", { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000) }),
    prisma.ledgerAccount.findUnique({ where: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS" } }),
  ]);
  const balanceResult = await balanceResponse.json() as { status?: boolean; data?: Array<{ currency?: string; balance?: number }> };
  if (!balanceResponse.ok || !balanceResult.status) return response.status(502).json({ error: "PAYSTACK_BALANCE_UNAVAILABLE" });
  const providerBalance = BigInt(balanceResult.data?.find(item => item.currency === "GHS")?.balance ?? 0);
  const payoutEntries = payoutAccount ? await prisma.ledgerEntry.findMany({ where: { accountId: payoutAccount.id } }) : [];
  const ledgerBalance = payoutEntries.reduce((total, entry) => total + (entry.side === "DEBIT" ? entry.amountPesewas : -entry.amountPesewas), 0n);
  if (providerBalance < withdrawal.amountPesewas) return response.status(409).json({ error: "PAYSTACK_PROVIDER_BALANCE_INSUFFICIENT", message: "Paystack's available GHS balance does not cover this withdrawal. Replenish and reconcile the provider balance first." });
  if (ledgerBalance < withdrawal.amountPesewas) return response.status(409).json({ error: "PAYSTACK_LEDGER_BALANCE_INSUFFICIENT", message: "The recorded Paystack disbursement balance does not cover this withdrawal. Finance must record a verified top-up before sending it." });

  if (!withdrawal.providerReference) {
    const claimed = await prisma.withdrawalRequest.updateMany({
      where: { id, status: { in: ["REQUESTED", "RESERVED"] }, providerReference: null },
      data: { status: "PROCESSING", providerReference: reference, providerStatus: "INITIATING" },
    });
    if (claimed.count !== 1) return response.status(409).json({ error: "WITHDRAWAL_STATE_CHANGED" });
  }

  const recipientCode = decryptPayoutToken(withdrawal.payoutRecipient.providerRecipientCode, encryptionKey);
  const providerResponse = await fetch("https://api.paystack.co/transfer", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ source: "balance", amount: Number(withdrawal.amountPesewas), currency: "GHS", reference, recipient: recipientCode, reason: `Taskora withdrawal ${withdrawal.id}` }),
    signal: AbortSignal.timeout(20000),
  });
  const providerResult = await providerResponse.json() as { status?: boolean; data?: { status?: string; transfer_code?: string } };
  if (!providerResponse.ok || !providerResult.status || !providerResult.data?.transfer_code) {
    if (!withdrawal.providerReference) await prisma.withdrawalRequest.update({ where: { id }, data: { providerStatus: "INITIATION_UNCONFIRMED" } });
    else await prisma.withdrawalRequest.update({ where: { id }, data: { providerStatus: "INITIATION_UNCONFIRMED" } });
    return response.status(502).json({ error: "PAYOUT_INITIATION_UNCONFIRMED", message: "Paystack did not confirm the request. Funds remain reserved; reconcile the same reference before retrying.", reference });
  }
  await prisma.$transaction([
    prisma.withdrawalRequest.update({ where: { id }, data: { providerTransferCode: providerResult.data.transfer_code, providerStatus: providerResult.data.status ?? "PENDING" } }),
    prisma.auditLog.create({ data: {
      adminId: (request as AuthRequest).auth!.adminId!, action: "WITHDRAWAL_PAYOUT_INITIATED",
      entityType: "WithdrawalRequest", entityId: id,
      metadata: { provider: "PAYSTACK", reference, transferCode: providerResult.data.transfer_code, amountPesewas: withdrawal.amountPesewas.toString() },
    }}),
  ]);
  response.status(202).json({ message: "Payout submitted. The withdrawal remains processing until a verified final webhook arrives.", reference, transferCode: providerResult.data.transfer_code, providerStatus: providerResult.data.status ?? "PENDING" });
}));

app.post("/api/v1/withdrawals", requireSession, asyncRoute(async (request, response) => {
  const userId = (request as AuthRequest).auth!.userId;
  if (!userId) return response.status(403).json({ error: "PARTICIPANT_ACCOUNT_REQUIRED" });
  const parsed = withdrawalSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const idempotencyKey = request.header("Idempotency-Key");
  if (!idempotencyKey || !/^[A-Za-z0-9:_-]{12,120}$/.test(idempotencyKey)) {
    return response.status(400).json({ error: "IDEMPOTENCY_KEY_REQUIRED", message: "Provide a unique Idempotency-Key header." });
  }
  try {
    const result = await prisma.$transaction(async tx => {
      const existing = await tx.withdrawalRequest.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.userId !== userId || existing.amountPesewas !== BigInt(parsed.data.amountPesewas) || existing.payoutRecipientId !== parsed.data.recipientId) throw new Error("IDEMPOTENCY_CONFLICT");
        return { existing: true, withdrawal: existing };
      }
      const recipient = await tx.payoutRecipient.findFirst({
        where: { id: parsed.data.recipientId, userId, active: true, provider: "PAYSTACK" },
      });
      if (!recipient) throw new Error("PAYOUT_RECIPIENT_NOT_FOUND");
      const available = await tx.ledgerAccount.findUnique({ where: { code: `PARTICIPANT_AVAILABLE_GHS:${userId}` } });
      if (!available) throw new Error("INSUFFICIENT_AVAILABLE_BALANCE");
      const entries = await tx.ledgerEntry.findMany({ where: { accountId: available.id } });
      const balance = entries.reduce((total, entry) => total + (entry.side === "CREDIT" ? entry.amountPesewas : -entry.amountPesewas), 0n);
      const amount = BigInt(parsed.data.amountPesewas);
      if (balance < amount) throw new Error("INSUFFICIENT_AVAILABLE_BALANCE");
      const reserved = await tx.ledgerAccount.upsert({
        where: { code: "WITHDRAWALS_PAYABLE_GHS" },
        create: { code: "WITHDRAWALS_PAYABLE_GHS", name: "Participant withdrawals payable", type: "LIABILITY", currency: "GHS" },
        update: {},
      });
      const withdrawal = await tx.withdrawalRequest.create({ data: {
        userId, amountPesewas: amount, destinationType: "MOBILE_MONEY",
        destinationToken: recipient.providerRecipientCode,
        destinationTokenHash: recipient.providerRecipientCodeHash,
        payoutRecipientId: recipient.id,
        idempotencyKey, status: "REQUESTED",
      }});
      const ledger = await tx.ledgerTransaction.create({ data: {
        reference: `WDR-${withdrawal.id}`, description: "Participant withdrawal requested; funds reserved pending provider payout",
        idempotencyKey: `withdrawal-request:${withdrawal.id}`, sourceType: "WITHDRAWAL", sourceId: withdrawal.id,
        entries: { create: [
          { accountId: available.id, side: "DEBIT", amountPesewas: amount },
          { accountId: reserved.id, side: "CREDIT", amountPesewas: amount },
        ] },
      }});
      return { existing: false, withdrawal, ledgerReference: ledger.reference };
    }, { isolationLevel: "Serializable" });
    response.status(result.existing ? 200 : 201).json({
      message: result.existing ? "This withdrawal request was already received." : "Withdrawal request received. Funds are reserved pending Finance review.",
      withdrawal: { id: result.withdrawal.id, amountPesewas: result.withdrawal.amountPesewas.toString(), currency: "GHS", status: result.withdrawal.status, requestedAt: result.withdrawal.requestedAt },
      ledgerReference: result.ledgerReference,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_AVAILABLE_BALANCE") return response.status(409).json({ error: "INSUFFICIENT_AVAILABLE_BALANCE", message: "Your available reward balance is not enough for this withdrawal." });
    if (error instanceof Error && error.message === "PAYOUT_RECIPIENT_NOT_FOUND") return response.status(404).json({ error: "PAYOUT_RECIPIENT_NOT_FOUND", message: "Choose an active mobile-money recipient registered to your account." });
    if (error instanceof Error && error.message === "IDEMPOTENCY_CONFLICT") return response.status(409).json({ error: "IDEMPOTENCY_CONFLICT" });
    if (error instanceof Error && (error.message.includes("P2002") || error.message.includes("Unique constraint"))) return response.status(409).json({ error: "DUPLICATE_WITHDRAWAL_REQUEST" });
    throw error;
  }
}));

app.get("/api/v1/admin/submissions", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS, AdminRole.SUPPORT]), asyncRoute(async (request, response) => {
  const status = typeof request.query.status === "string" ? request.query.status : undefined;
  const allowedStatuses = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "DISPUTED"];
  if (status && !allowedStatuses.includes(status)) return response.status(400).json({ error: "INVALID_STATUS_FILTER" });
  const submissions = await prisma.submission.findMany({
    where: status ? { status: status as "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "DISPUTED" } : { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
    orderBy: { submittedAt: "asc" },
    take: 100,
    include: {
      participation: {
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          task: { select: { id: true, title: true, rewardPesewas: true, campaign: { select: { name: true } } } },
        },
      },
      reviews: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  response.json({ submissions });
}));

app.post("/api/v1/admin/submissions/:id/review", requireSession, requireAdmin([AdminRole.SUPER_ADMIN, AdminRole.OPERATIONS]), asyncRoute(async (request, response) => {
  const parsed = reviewSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
  const submissionId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const adminId = (request as AuthRequest).auth!.adminId!;
  const decisionStatus = parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const result = await prisma.$transaction(async tx => {
    const submission = await tx.submission.findUnique({
      where: { id: submissionId },
      include: { participation: { include: { task: true } } },
    });
    if (!submission) return { kind: "NOT_FOUND" as const };
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(submission.status)) return { kind: "INVALID_STATE" as const };
    const changed = await tx.submission.updateMany({
      where: { id: submissionId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      data: {
        status: decisionStatus,
        reviewedAt: new Date(),
        reviewedById: adminId,
        rejectionReason: parsed.data.decision === "REJECT" ? parsed.data.reason : null,
        rewardPesewas: parsed.data.decision === "APPROVE" ? submission.participation.task.rewardPesewas : null,
      },
    });
    if (changed.count !== 1) return { kind: "INVALID_STATE" as const };
    if (parsed.data.decision === "APPROVE") {
      const amount = BigInt(submission.participation.task.rewardPesewas);
      const available = await tx.ledgerAccount.upsert({
        where: { code: `PARTICIPANT_AVAILABLE_GHS:${submission.participation.userId}` },
        create: {
          code: `PARTICIPANT_AVAILABLE_GHS:${submission.participation.userId}`,
          name: "Participant available rewards", type: "LIABILITY", currency: "GHS",
        },
        update: {},
      });
      const campaignFunds = await tx.ledgerAccount.upsert({
        where: { code: `CAMPAIGN_FUNDS_GHS:${submission.participation.task.campaignId}` },
        create: {
          code: `CAMPAIGN_FUNDS_GHS:${submission.participation.task.campaignId}`,
          name: `Client campaign funds — ${submission.participation.task.title}`,
          type: "LIABILITY", currency: "GHS",
        },
        update: {},
      });
      const campaignLedgerTotals = await tx.ledgerEntry.groupBy({
        by: ["side"], where: { accountId: campaignFunds.id }, _sum: { amountPesewas: true },
      });
      const campaignCredits = campaignLedgerTotals.find(item => item.side === "CREDIT")?._sum.amountPesewas ?? 0n;
      const campaignDebits = campaignLedgerTotals.find(item => item.side === "DEBIT")?._sum.amountPesewas ?? 0n;
      if (campaignCredits - campaignDebits < amount) throw new Error("REWARD_LEDGER_UNFUNDED");
      const campaignSpend = await tx.$executeRaw`UPDATE "Campaign"
        SET "reservedPesewas" = "reservedPesewas" - ${amount},
            "spentPesewas" = "spentPesewas" + ${amount}
        WHERE "id" = ${submission.participation.task.campaignId}
          AND "reservedPesewas" >= ${amount}`;
      const taskSpend = await tx.$executeRaw`UPDATE "Task"
        SET "reservedBudgetPesewas" = "reservedBudgetPesewas" - ${amount},
            "rewardedPesewas" = "rewardedPesewas" + ${amount}
        WHERE "id" = ${submission.participation.task.id}
          AND "reservedBudgetPesewas" >= ${amount}`;
      if (campaignSpend !== 1 || taskSpend !== 1) throw new Error("REWARD_RESERVATION_MISMATCH");
      await tx.ledgerTransaction.create({
        data: {
          reference: `RWD-${submissionId}`,
          description: `Approved task reward: ${submission.participation.task.title}`,
          idempotencyKey: `submission-approved:${submissionId}`,
          sourceType: "SUBMISSION_REWARD", sourceId: submissionId,
          entries: { create: [
            { accountId: campaignFunds.id, side: "DEBIT", amountPesewas: amount },
            { accountId: available.id, side: "CREDIT", amountPesewas: amount },
          ] },
        },
      });
    }
    await tx.submissionReview.create({ data: {
      submissionId,
      adminId,
      decision: parsed.data.decision,
      reason: parsed.data.reason,
    }});
    await tx.auditLog.create({ data: {
      adminId,
      action: parsed.data.decision === "APPROVE" ? "SUBMISSION_APPROVED" : "SUBMISSION_REJECTED",
      entityType: "Submission",
      entityId: submissionId,
      metadata: { reason: parsed.data.reason ?? null, rewardPesewas: parsed.data.decision === "APPROVE" ? submission.participation.task.rewardPesewas : null },
    }});
    return { kind: "UPDATED" as const, status: decisionStatus };
  });
  if (result.kind === "NOT_FOUND") return response.status(404).json({ error: "SUBMISSION_NOT_FOUND" });
  if (result.kind === "INVALID_STATE") return response.status(409).json({ error: "SUBMISSION_NOT_REVIEWABLE", message: "Only submitted or under-review work can be reviewed." });
  response.json({
    message: result.status === "APPROVED"
      ? "Submission approved. The reward has been credited to the participant’s Taskora available balance; withdrawal requires separate review and verified payout settlement."
      : "Submission rejected. The participant can see the recorded reason.",
    submission: { id: submissionId, status: result.status },
  });
}));

app.post("/api/v1/webhooks/paystack", async (request, response, next) => {
  try {
    const rawBody = request.body;
    if (!Buffer.isBuffer(rawBody)) return response.status(400).json({ error: "RAW_WEBHOOK_BODY_REQUIRED" });
    const modernSignature = request.header("paystack-signature");
    const legacySignature = request.header("x-paystack-signature");
    let valid = false;
    if (modernSignature && process.env.PAYSTACK_WEBHOOK_SECRET) {
      const fields = modernSignature.split(",");
      const timestamp = fields.find(value => value.startsWith("t="))?.slice(2);
      const signatures = fields.filter(value => value.startsWith("v1=")).map(value => value.slice(3).split(":").at(-1) ?? "");
      const seconds = Number(timestamp);
      if (timestamp && Number.isFinite(seconds) && Math.abs(Date.now() / 1000 - seconds) <= 300) {
        const expected = createHmac("sha512", process.env.PAYSTACK_WEBHOOK_SECRET).update(`${timestamp}.`).update(rawBody).digest("hex");
        valid = signatures.some(signature => {
          if (!/^[a-f0-9]{128}$/i.test(signature)) return false;
          const left = Buffer.from(expected, "hex"), right = Buffer.from(signature, "hex");
          return left.length === right.length && timingSafeEqual(left, right);
        });
      }
    } else if (legacySignature && process.env.PAYSTACK_SECRET_KEY && /^[a-f0-9]{128}$/i.test(legacySignature)) {
      const expected = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(rawBody).digest("hex");
      const left = Buffer.from(expected, "hex"), right = Buffer.from(legacySignature, "hex");
      valid = left.length === right.length && timingSafeEqual(left, right);
    }
    if (!valid) return response.status(401).json({ error: "INVALID_PAYSTACK_SIGNATURE" });
    const event = JSON.parse(rawBody.toString("utf8")) as { event?: string; data?: { reference?: string; transfer_code?: string; amount?: number; currency?: string; status?: string; reason?: string } };
    if (!["transfer.success", "transfer.failed", "transfer.reversed"].includes(event.event ?? "")) return response.sendStatus(200);
    const data = event.data;
    if (!data?.reference || !data.transfer_code || !Number.isSafeInteger(data.amount) || data.currency !== "GHS") return response.status(400).json({ error: "INVALID_TRANSFER_EVENT" });
    const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { providerReference: data.reference } });
    if (!withdrawal) return response.sendStatus(200);
    if (BigInt(data.amount!) !== withdrawal.amountPesewas) return response.status(400).json({ error: "TRANSFER_AMOUNT_MISMATCH" });
    if (withdrawal.providerTransferCode && withdrawal.providerTransferCode !== data.transfer_code) return response.status(400).json({ error: "TRANSFER_CODE_MISMATCH" });
    const eventName = event.event!;
    await prisma.$transaction(async tx => {
      const eventReference = `PAYSTACK:${eventName}:${data.reference}`;
      if (await tx.paymentRecord.findUnique({ where: { providerReference: eventReference } })) return;
      const current = await tx.withdrawalRequest.findUnique({ where: { id: withdrawal.id } });
      if (!current) return;
      const payable = await tx.ledgerAccount.findUnique({ where: { code: "WITHDRAWALS_PAYABLE_GHS" } });
      if (!payable) throw new Error("WITHDRAWALS_PAYABLE_ACCOUNT_MISSING");
      const available = await tx.ledgerAccount.findUnique({ where: { code: `PARTICIPANT_AVAILABLE_GHS:${withdrawal.userId}` } });
      const bank = await tx.ledgerAccount.upsert({
        where: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS" },
        create: { code: "PAYSTACK_DISBURSEMENT_BALANCE_GHS", name: "Paystack disbursement balance", type: "ASSET", currency: "GHS" },
        update: {},
      });
      if (eventName === "transfer.success" && current.status === "PROCESSING") {
        await tx.ledgerTransaction.create({ data: {
          reference: `PAYOUT-SUCCESS-${withdrawal.id}`, description: "Paystack confirmed participant payout",
          idempotencyKey: `paystack-transfer-success:${withdrawal.id}`, sourceType: "WITHDRAWAL_PAYOUT", sourceId: withdrawal.id,
          entries: { create: [
            { accountId: payable.id, side: "DEBIT", amountPesewas: withdrawal.amountPesewas },
            { accountId: bank.id, side: "CREDIT", amountPesewas: withdrawal.amountPesewas },
          ] },
        }});
        await tx.withdrawalRequest.update({ where: { id: withdrawal.id }, data: { status: "PAID", providerStatus: "SUCCESS", providerTransferCode: data.transfer_code, processedAt: new Date() } });
      } else if (eventName === "transfer.failed" && current.status === "PROCESSING") {
        if (!available) throw new Error("PARTICIPANT_AVAILABLE_ACCOUNT_MISSING");
        await tx.ledgerTransaction.create({ data: {
          reference: `PAYOUT-FAILED-${withdrawal.id}`, description: "Failed Paystack payout returned to participant available rewards",
          idempotencyKey: `paystack-transfer-failed:${withdrawal.id}`, sourceType: "WITHDRAWAL_PAYOUT_REVERSAL", sourceId: withdrawal.id,
          entries: { create: [
            { accountId: payable.id, side: "DEBIT", amountPesewas: withdrawal.amountPesewas },
            { accountId: available.id, side: "CREDIT", amountPesewas: withdrawal.amountPesewas },
          ] },
        }});
        await tx.withdrawalRequest.update({ where: { id: withdrawal.id }, data: { status: "FAILED", providerStatus: "FAILED", failureReason: data.reason ?? "Paystack reported a failed transfer.", providerTransferCode: data.transfer_code, processedAt: new Date() } });
      } else if (eventName === "transfer.reversed" && ["PROCESSING", "PAID"].includes(current.status)) {
        if (!available) throw new Error("PARTICIPANT_AVAILABLE_ACCOUNT_MISSING");
        await tx.ledgerTransaction.create({ data: {
          reference: `PAYOUT-REVERSED-${withdrawal.id}`, description: "Reversed Paystack payout returned to participant available rewards",
          idempotencyKey: `paystack-transfer-reversed:${withdrawal.id}`, sourceType: "WITHDRAWAL_PAYOUT_REVERSAL", sourceId: withdrawal.id,
          entries: { create: [
            ...(current.status === "PROCESSING" ? [{ accountId: payable.id, side: "DEBIT" as const, amountPesewas: withdrawal.amountPesewas }] : [{ accountId: bank.id, side: "DEBIT" as const, amountPesewas: withdrawal.amountPesewas }]),
            { accountId: available.id, side: "CREDIT", amountPesewas: withdrawal.amountPesewas },
          ] },
        }});
        await tx.withdrawalRequest.update({ where: { id: withdrawal.id }, data: { status: "REVERSED", providerStatus: "REVERSED", failureReason: data.reason ?? "Paystack reversed the transfer.", processedAt: new Date() } });
      }
      await tx.paymentRecord.create({ data: {
        provider: "PAYSTACK", providerReference: eventReference, eventType: eventName,
        amountPesewas: BigInt(data.amount!), currency: "GHS", verified: true,
        payload: { reference: data.reference, transferCode: data.transfer_code, status: data.status ?? eventName },
        processedAt: new Date(),
      }});
    });
    return response.sendStatus(200);
  } catch (error) { return next(error); }
});

app.use((_request, response) => response.status(404).json({ error: "NOT_FOUND", message: "The requested API route does not exist." }));
app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  console.error("Taskora API error", error);
  response.status(500).json({ error: "INTERNAL_SERVER_ERROR", message: "Something went wrong. Please try again." });
});

async function bootstrapAdministrator() {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !password || password.length < 12) {
    console.warn("Admin bootstrap skipped: ADMIN_BOOTSTRAP_EMAIL and a 12+ character ADMIN_BOOTSTRAP_PASSWORD are required.");
    return;
  }
  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Bootstrap administrator already exists: ${email}`);
    return;
  }
  await prisma.adminUser.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(password, 12),
      fullName: "Taskora Super Admin",
      role: AdminRole.SUPER_ADMIN,
      active: true,
    },
  });
  console.log(`Bootstrap administrator created: ${email}`);
}
const server = app.listen(port, "0.0.0.0", () => {
  void bootstrapAdministrator().catch(error => console.error("Admin bootstrap failed", error));
  console.log(`Taskora API listening on 0.0.0.0:${port}`);
});
async function shutdown() {
  server.close();
  await prisma.$disconnect();
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
