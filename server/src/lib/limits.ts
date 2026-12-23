import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';

/** Shared by every route that signs people in, signs them up or takes a password. */
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.isTest ? 1000 : 30, standardHeaders: true, legacyHeaders: false });
