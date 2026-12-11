import { z } from "zod";

export const currencySchema = z.literal("GHS");
export const pesewasSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const taskStatusSchema = z.enum(["DRAFT", "SCHEDULED", "PUBLISHED", "PAUSED", "COMPLETED", "CANCELLED"]);
export const submissionStatusSchema = z.enum(["IN_PROGRESS", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "DISPUTED", "PAID"]);

export const createTaskDraftSchema = z.object({
  campaignId: z.string().min(1),
  categoryId: z.string().min(1),
  title: z.string().trim().min(5).max(120),
  summary: z.string().trim().min(10).max(300),
  instructions: z.string().trim().min(20).max(10000),
  rewardPesewas: z.number().int().positive().max(100000000),
  estimatedMinutes: z.number().int().min(1).max(1440),
  maxParticipants: z.number().int().min(1).max(100000),
}).strict();

export const withdrawalRequestSchema = z.object({
  amountPesewas: z.number().int().positive().max(100000000),
  destinationType: z.enum(["MOBILE_MONEY"]),
  destinationToken: z.string().min(8).max(256),
  idempotencyKey: z.string().uuid(),
}).strict();

export type CreateTaskDraftInput = z.infer<typeof createTaskDraftSchema>;
export type WithdrawalRequestInput = z.infer<typeof withdrawalRequestSchema>;
