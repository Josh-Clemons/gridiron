import { z } from 'zod';

/**
 * A support message from a signed-in player.
 *
 * The sender's identity travels in the session, never the body: the API reads the
 * authenticated user's email and display name, so a caller can't spoof either or
 * redirect the conversation to someone else's inbox.
 */
export const contactRequestSchema = z.object({
  subject: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(5000),
});
