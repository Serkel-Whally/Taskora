-- Taskora initial PostgreSQL schema. Generated to match packages/database/prisma/schema.prisma.
CREATE TYPE "UserStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','CLOSED');
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN','OPERATIONS','FINANCE','SUPPORT');
CREATE TYPE "TaskStatus" AS ENUM ('DRAFT','SCHEDULED','PUBLISHED','PAUSED','COMPLETED','CANCELLED');
CREATE TYPE "SubmissionStatus" AS ENUM ('IN_PROGRESS','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','DISPUTED','PAID');
CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET','LIABILITY','REVENUE','EXPENSE','EQUITY');
CREATE TYPE "LedgerEntrySide" AS ENUM ('DEBIT','CREDIT');
CREATE TYPE "WithdrawalStatus" AS ENUM ('REQUESTED','UNDER_REVIEW','RESERVED','PROCESSING','PAID','FAILED','REVERSED','CANCELLED');

CREATE TABLE "User" ("id" TEXT NOT NULL, "email" TEXT NOT NULL, "passwordHash" TEXT NOT NULL, "fullName" TEXT NOT NULL, "phone" TEXT, "status" "UserStatus" NOT NULL DEFAULT 'PENDING', "emailVerifiedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "User_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_status_createdAt_idx" ON "User"("status","createdAt");

CREATE TABLE "UserProfile" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "countryCode" TEXT NOT NULL DEFAULT 'GH', "city" TEXT, "avatarUrl" TEXT, CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

CREATE TABLE "AdminUser" ("id" TEXT NOT NULL, "email" TEXT NOT NULL, "passwordHash" TEXT NOT NULL, "fullName" TEXT NOT NULL, "role" "AdminRole" NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

CREATE TABLE "Campaign" ("id" TEXT NOT NULL, "name" TEXT NOT NULL, "clientName" TEXT NOT NULL, "description" TEXT, "currency" TEXT NOT NULL DEFAULT 'GHS', "budgetPesewas" BIGINT NOT NULL, "fundedPesewas" BIGINT NOT NULL DEFAULT 0, "reservedPesewas" BIGINT NOT NULL DEFAULT 0, "spentPesewas" BIGINT NOT NULL DEFAULT 0, "startsAt" TIMESTAMP(3), "endsAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Campaign_startsAt_endsAt_idx" ON "Campaign"("startsAt","endsAt");

CREATE TABLE "TaskCategory" ("id" TEXT NOT NULL, "name" TEXT NOT NULL, "slug" TEXT NOT NULL, CONSTRAINT "TaskCategory_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "TaskCategory_name_key" ON "TaskCategory"("name");
CREATE UNIQUE INDEX "TaskCategory_slug_key" ON "TaskCategory"("slug");

CREATE TABLE "Task" ("id" TEXT NOT NULL, "campaignId" TEXT NOT NULL, "categoryId" TEXT NOT NULL, "title" TEXT NOT NULL, "slug" TEXT NOT NULL, "summary" TEXT NOT NULL, "instructions" TEXT NOT NULL, "rewardPesewas" INTEGER NOT NULL, "estimatedMinutes" INTEGER NOT NULL, "maxParticipants" INTEGER NOT NULL, "publishedCount" INTEGER NOT NULL DEFAULT 0, "reservedBudgetPesewas" BIGINT NOT NULL DEFAULT 0, "rewardedPesewas" BIGINT NOT NULL DEFAULT 0, "status" "TaskStatus" NOT NULL DEFAULT 'DRAFT', "eligibility" JSONB, "submissionSchema" JSONB NOT NULL, "startsAt" TIMESTAMP(3), "endsAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Task_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Task_slug_key" ON "Task"("slug");
CREATE INDEX "Task_status_startsAt_endsAt_idx" ON "Task"("status","startsAt","endsAt");
CREATE INDEX "Task_categoryId_status_idx" ON "Task"("categoryId","status");

CREATE TABLE "TaskParticipation" ("id" TEXT NOT NULL, "taskId" TEXT NOT NULL, "userId" TEXT NOT NULL, "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "submittedAt" TIMESTAMP(3), CONSTRAINT "TaskParticipation_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "TaskParticipation_taskId_userId_key" ON "TaskParticipation"("taskId","userId");
CREATE INDEX "TaskParticipation_userId_startedAt_idx" ON "TaskParticipation"("userId","startedAt");

CREATE TABLE "Submission" ("id" TEXT NOT NULL, "participationId" TEXT NOT NULL, "status" "SubmissionStatus" NOT NULL DEFAULT 'IN_PROGRESS', "answers" JSONB, "evidence" JSONB, "submittedAt" TIMESTAMP(3), "reviewedAt" TIMESTAMP(3), "reviewedById" TEXT, "rejectionReason" TEXT, "rewardPesewas" INTEGER, CONSTRAINT "Submission_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Submission_participationId_key" ON "Submission"("participationId");
CREATE INDEX "Submission_status_submittedAt_idx" ON "Submission"("status","submittedAt");

CREATE TABLE "SubmissionReview" ("id" TEXT NOT NULL, "submissionId" TEXT NOT NULL, "adminId" TEXT NOT NULL, "decision" TEXT NOT NULL, "reason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "SubmissionReview_pkey" PRIMARY KEY ("id"));
CREATE INDEX "SubmissionReview_adminId_createdAt_idx" ON "SubmissionReview"("adminId","createdAt");

CREATE TABLE "LedgerAccount" ("id" TEXT NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "type" "LedgerAccountType" NOT NULL, "currency" TEXT NOT NULL DEFAULT 'GHS', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "LedgerAccount_code_key" ON "LedgerAccount"("code");

CREATE TABLE "LedgerTransaction" ("id" TEXT NOT NULL, "reference" TEXT NOT NULL, "description" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL, "sourceType" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "LedgerTransaction_reference_key" ON "LedgerTransaction"("reference");
CREATE UNIQUE INDEX "LedgerTransaction_idempotencyKey_key" ON "LedgerTransaction"("idempotencyKey");
CREATE INDEX "LedgerTransaction_sourceType_sourceId_idx" ON "LedgerTransaction"("sourceType","sourceId");

CREATE TABLE "LedgerEntry" ("id" TEXT NOT NULL, "transactionId" TEXT NOT NULL, "accountId" TEXT NOT NULL, "side" "LedgerEntrySide" NOT NULL, "amountPesewas" BIGINT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id"));
CREATE INDEX "LedgerEntry_accountId_createdAt_idx" ON "LedgerEntry"("accountId","createdAt");

CREATE TABLE "PayoutRecipient" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "provider" TEXT NOT NULL DEFAULT 'PAYSTACK', "providerRecipientCode" TEXT NOT NULL, "providerRecipientCodeHash" TEXT NOT NULL, "phoneHash" TEXT NOT NULL, "recipientName" TEXT NOT NULL, "maskedPhone" TEXT NOT NULL, "telco" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "PayoutRecipient_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PayoutRecipient_providerRecipientCodeHash_key" ON "PayoutRecipient"("providerRecipientCodeHash");
CREATE UNIQUE INDEX "PayoutRecipient_userId_phoneHash_key" ON "PayoutRecipient"("userId","phoneHash");
CREATE INDEX "PayoutRecipient_userId_active_idx" ON "PayoutRecipient"("userId","active");

CREATE TABLE "WithdrawalRequest" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "amountPesewas" BIGINT NOT NULL, "currency" TEXT NOT NULL DEFAULT 'GHS', "status" "WithdrawalStatus" NOT NULL DEFAULT 'REQUESTED', "destinationType" TEXT NOT NULL, "destinationToken" TEXT NOT NULL, "destinationTokenHash" TEXT NOT NULL, "providerReference" TEXT, "providerTransferCode" TEXT, "providerStatus" TEXT, "failureReason" TEXT, "payoutRecipientId" TEXT, "idempotencyKey" TEXT NOT NULL, "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "processedAt" TIMESTAMP(3), CONSTRAINT "WithdrawalRequest_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "WithdrawalRequest_providerReference_key" ON "WithdrawalRequest"("providerReference");
CREATE UNIQUE INDEX "WithdrawalRequest_idempotencyKey_key" ON "WithdrawalRequest"("idempotencyKey");
CREATE INDEX "WithdrawalRequest_userId_requestedAt_idx" ON "WithdrawalRequest"("userId","requestedAt");
CREATE INDEX "WithdrawalRequest_status_requestedAt_idx" ON "WithdrawalRequest"("status","requestedAt");

CREATE TABLE "PaymentRecord" ("id" TEXT NOT NULL, "provider" TEXT NOT NULL, "providerReference" TEXT NOT NULL, "eventType" TEXT NOT NULL, "amountPesewas" BIGINT NOT NULL, "currency" TEXT NOT NULL DEFAULT 'GHS', "verified" BOOLEAN NOT NULL DEFAULT false, "payload" JSONB NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "processedAt" TIMESTAMP(3), CONSTRAINT "PaymentRecord_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PaymentRecord_providerReference_key" ON "PaymentRecord"("providerReference");
CREATE INDEX "PaymentRecord_provider_receivedAt_idx" ON "PaymentRecord"("provider","receivedAt");

CREATE TABLE "Notification" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "title" TEXT NOT NULL, "body" TEXT NOT NULL, "readAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId","createdAt");

CREATE TABLE "SupportTicket" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "subject" TEXT NOT NULL, "message" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id"));
CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status","createdAt");

CREATE TABLE "AuditLog" ("id" TEXT NOT NULL, "adminId" TEXT, "action" TEXT NOT NULL, "entityType" TEXT NOT NULL, "entityId" TEXT NOT NULL, "metadata" JSONB, "ipAddress" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"));
CREATE INDEX "AuditLog_entityType_entityId_createdAt_idx" ON "AuditLog"("entityType","entityId","createdAt");
CREATE INDEX "AuditLog_adminId_createdAt_idx" ON "AuditLog"("adminId","createdAt");

CREATE TABLE "Session" ("id" TEXT NOT NULL, "tokenHash" TEXT NOT NULL, "userId" TEXT, "adminId" TEXT, "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "Session_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId","expiresAt");
CREATE INDEX "Session_adminId_expiresAt_idx" ON "Session"("adminId","expiresAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

CREATE TABLE "EmailVerificationToken" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "tokenHash" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "EmailVerificationToken_userId_key" ON "EmailVerificationToken"("userId");
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX "EmailVerificationToken_expiresAt_idx" ON "EmailVerificationToken"("expiresAt");

ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "TaskCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaskParticipation" ADD CONSTRAINT "TaskParticipation_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaskParticipation" ADD CONSTRAINT "TaskParticipation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "TaskParticipation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SubmissionReview" ADD CONSTRAINT "SubmissionReview_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayoutRecipient" ADD CONSTRAINT "PayoutRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WithdrawalRequest" ADD CONSTRAINT "WithdrawalRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WithdrawalRequest" ADD CONSTRAINT "WithdrawalRequest_payoutRecipientId_fkey" FOREIGN KEY ("payoutRecipientId") REFERENCES "PayoutRecipient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
