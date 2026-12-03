import { z } from "zod";

export const emailSchema = z.string().trim().min(3).max(200).email();
export const passwordSchema = z.string().min(8, "Password must be at least 8 characters.").max(200);

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: passwordSchema,
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(200).optional(),
  avatarUrl: z.string().url().max(500).nullable().optional(),
});

export const projectKindSchema = z.enum([
  "video",
  "music",
  "image",
  "animation",
  "story",
  "editor",
  "clipper",
]);

export const createProjectSchema = z.object({
  title: z.string().trim().min(1, "Give your project a title.").max(120),
  description: z.string().trim().max(2000).optional(),
  kind: projectKindSchema,
  settings: z.record(z.string(), z.unknown()).optional(),
});

export const updateProjectSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(3000).nullable().optional(),
  status: z.enum(["draft", "active", "rendered", "archived"]).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  thumbnailAssetId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").nullable().optional(),
});

const aspectRatio = z.enum(["16:9", "9:16", "1:1", "4:5", "4:3", "3:2", "2:3", "3:4"]);

export const textRequestSchema = z.object({
  projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional(),
  prompt: z.string().min(3, "Describe what you need.").max(8000),
  system: z.string().max(4000).optional(),
  maxTokens: z.number().int().min(50).max(8000).optional(),
  jsonMode: z.boolean().optional(),
});

export const imageRequestSchema = z.object({
  projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional(),
  prompt: z.string().min(3, "Describe your image.").max(4000),
  negativePrompt: z.string().max(1500).optional(),
  aspectRatio: aspectRatio.default("1:1"),
  count: z.number().int().min(1).max(4).default(1),
  provider: z.enum(["openai", "stability"]).optional(),
  sourceAssetId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional(),
  style: z.string().max(120).optional(),
});

export const musicRequestSchema = z.object({
  projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional(),
  prompt: z.string().min(3).max(3000),
  lyrics: z.string().max(8000).optional(),
  instrumental: z.boolean().default(false),
  style: z.string().max(120).optional(),
  mood: z.string().max(120).optional(),
  language: z.string().max(60).optional(),
  durationSeconds: z.number().int().min(5).max(300).default(30),
});

export const videoRequestSchema = z.object({
  projectId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID").optional(),
  prompt: z.string().min(3).max(3000),
  script: z.string().max(20000).optional(),
  style: z.string().max(120).optional(),
  aspectRatio: aspectRatio.default("16:9"),
  durationSeconds: z.number().int().min(2).max(120).default(8),
  resolution: z.enum(["480p", "720p", "1080p"]).default("720p"),
  voice: z.string().max(60).optional(),
  language: z.string().max(60).optional(),
  subtitles: z.boolean().default(false),
});

export const speechRequestSchema = z.object({
  text: z.string().min(1).max(8000),
  voice: z.string().max(60).default("alloy"),
  format: z.enum(["mp3", "wav", "opus"]).default("mp3"),
});

export const mediaIdSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");
