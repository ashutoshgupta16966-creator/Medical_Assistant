/**
 * Vercel Serverless Function — API handler
 *
 * This file exposes the Express app as a Vercel serverless function.
 * Vercel routes all `/api/**` requests here (see vercel.json).
 *
 * Environment variables required (set in Vercel Project Settings → Environment):
 *   GEMINI_API_KEY     — Google Generative AI key
 *   ANTHROPIC_API_KEY  — Anthropic Claude API key
 *   AI_MODELS          — (optional) comma-separated fallback model override
 */

import app from "../backend/src/app.js";

export default app;
