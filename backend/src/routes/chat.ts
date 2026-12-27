import { Router, type IRouter } from "express";
import { ChatHealthBody, ChatHealthResponse } from "@workspace/api-zod";
import {
  FALLBACK_TIERS,
  MODEL_TIMEOUT_MS,
  resolveFallbackTiers,
  generateWithFallback,
  type TierLogEntry,
} from "../lib/ai-fallback.js";
import {
  buildRagContextBlock,
  RAG_SAFETY_SYSTEM_RULES,
  retrieveDiseaseContext,
} from "../rag/retriever.js";

const router: IRouter = Router();

// ---------------------------------------------------------------------------
// Interleaved multi-provider fallback chain (Gemini <-> Claude, 10s timeout):
// 1. gemini-3.8-flash      (Primary - GEMINI_PRO_MODEL)
// 2. claude-sonnet-5-6     (Fallback 1 - CLAUDE_SONNET_MODEL)
// 3. gemini-3.5-flash-lite (Fallback 2 - GEMINI_FLASH_MODEL)
// 4. claude-haiku-5-5      (Fallback 3 - CLAUDE_HAIKU_MODEL)
//
// Override individual slots via env vars above, or the full chain via AI_MODELS.
// ---------------------------------------------------------------------------
export const ROUTE_FALLBACK_TIERS = FALLBACK_TIERS;

// Returned as API metadata fields only; never appended into answerEnglish/answerHindi
// because the Health Chat UI already shows the persistent "Safety first:" banner.
const disclaimerEnglish = "This is AI-generated guidance for educational/reference use only, not a diagnosis. Items marked (Rx) require a licensed doctor's prescription — never self-medicate antibiotics, steroids, or chronic disease drugs.";
const disclaimerHindi = "यह AI द्वारा बनाई गई जानकारी केवल शैक्षिक/संदर्भ उपयोग के लिए है, यह कोई निदान नहीं है। (Rx) चिह्नित दवाओं के लिए लाइसेंस प्राप्त डॉक्टर का पर्चा आवश्यक है — एंटीबायोटिक्स, स्टेरॉयड या पुरानी बीमारी की दवाएं खुद से न लें।";

const DUPLICATE_DISCLAIMER_PATTERNS: readonly RegExp[] = [
  /If symptoms are severe,\s*last more than 2[–-]3 days,\s*or include difficulty breathing,\s*SpO2\s*<\s*94%,\s*severe pain,\s*lower-right abdominal pain\s*\(possible appendicitis\),\s*high fever,\s*confusion\s*\(e\.g\.,\s*heat stroke\),\s*fainting\s*\(e\.g\.,\s*hypoglycemia\),\s*heavy bleeding\s*\(e\.g\.,\s*dengue\),\s*or any other red-flag symptom,\s*call 108 or 112 immediately\s*\(India\)\s*or go to the nearest hospital\.?/gi,
  /This is AI-generated guidance for educational\/reference use only,\s*not a diagnosis\.\s*Items marked \(Rx\) require a licensed doctor['’]s prescription\s*[—–-]\s*never self-medicate antibiotics,\s*steroids,\s*or chronic disease drugs\.?/gi,
  /अगर लक्षण गंभीर हों,\s*2[–-]3 दिनों से ज़्यादा रहें,\s*या सांस लेने में दिक्कत,\s*SpO2\s*<\s*94%,\s*तेज दर्द,\s*पेट के निचले दाएं हिस्से में दर्द\s*\(संभावित अपेंडिसाइटिस\),\s*तेज बुखार,\s*भ्रम\s*\(जैसे हीट स्ट्रोक\),\s*बेहोशी\s*\(जैसे लो शुगर\),\s*अधिक रक्तस्राव\s*\(जैसे डेंगू\)\s*या कोई अन्य गंभीर चेतावनी हो,\s*तो तुरंत भारत में 108 या 112 पर कॉल करें या नज़दीकी अस्पताल जाएं[।.]?/g,
  /यह AI द्वारा बनाई गई जानकारी केवल शैक्षिक\/संदर्भ उपयोग के लिए है,\s*यह कोई निदान नहीं है[।.]\s*\(Rx\) चिह्नित दवाओं के लिए लाइसेंस प्राप्त डॉक्टर का पर्चा आवश्यक है\s*[—–-]\s*एंटीबायोटिक्स,\s*स्टेरॉयड या पुरानी बीमारी की दवाएं खुद से न लें[।.]?/g,
];

function stripDuplicateDisclaimers(text: string): string {
  let cleaned = text;
  for (const pattern of DUPLICATE_DISCLAIMER_PATTERNS) {
    cleaned = cleaned.replace(pattern, "");
  }
  return cleaned
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const chatPrompt = `You are a careful general health information assistant for families in India.

The user will describe any health concern in plain language. Return ONLY valid JSON, with no markdown fences and no extra commentary, matching this exact shape:
{
  "answerEnglish": "A detailed but easy-to-understand answer in plain English",
  "answerHindi": "A natural Hindi translation of the same answer"
}

Rules:
- Explain likely common, non-diagnostic causes when appropriate, using cautious wording such as "can be caused by".
- Give practical home-care, rest, hydration, food, and monitoring advice for mild common symptoms.
- You may mention over-the-counter (OTC) medicine categories, such as a fever reducer like paracetamol for mild fever, and keep inline (OTC) or (Rx) prescription notes where helpful, but do not give specific dosing instructions and do not assume a medicine is safe for this person.
- Never diagnose, prescribe, or imply that the user should delay urgent care.
- Do NOT append a generic disclaimer paragraph (such as "This is AI-generated guidance for educational/reference use only...") or a generic closing emergency paragraph (such as "If symptoms are severe, last more than 2–3 days... call 108 or 112 immediately...") because the app UI already displays a permanent "Safety first:" banner below the chat box.
- Only mention specific urgent care advice inline if the user's particular symptoms represent a genuine red flag.
- Keep both answers aligned in meaning and useful for a non-medical reader.

${RAG_SAFETY_SYSTEM_RULES}`;

function cleanJsonText(value: string): string {
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced?.[1] ?? value;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  return start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
}

/**
 * Parses raw text from the AI fallback chain into English and Hindi answers.
 * If JSON parsing fails (e.g. streaming stopped mid-JSON or raw text returned),
 * gracefully extracts text without breaking.
 */
function parseChatAnswers(rawText: string): { answerEnglish: string; answerHindi: string } {
  try {
    const parsed = JSON.parse(cleanJsonText(rawText));
    if (parsed && typeof parsed === "object") {
      const candidate = parsed as Record<string, unknown>;
      const answerEnglish =
        typeof candidate.answerEnglish === "string" && candidate.answerEnglish.trim()
          ? candidate.answerEnglish.trim()
          : "";
      const answerHindi =
        typeof candidate.answerHindi === "string" && candidate.answerHindi.trim()
          ? candidate.answerHindi.trim()
          : "";

      if (answerEnglish || answerHindi) {
        return {
          answerEnglish: answerEnglish || answerHindi,
          answerHindi: answerHindi || answerEnglish,
        };
      }
    }
  } catch {
    // Attempt regex extraction of JSON fields from partial or malformed text
    const enMatch = rawText.match(/"answerEnglish"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    const hiMatch = rawText.match(/"answerHindi"\s*:\s*"((?:[^"\\]|\\.)*)"/);

    if (enMatch || hiMatch) {
      const en = enMatch ? enMatch[1].replace(/\\"/g, '"').replace(/\\n/g, "\n").trim() : "";
      const hi = hiMatch ? hiMatch[1].replace(/\\"/g, '"').replace(/\\n/g, "\n").trim() : "";
      return {
        answerEnglish: en || hi,
        answerHindi: hi || en,
      };
    }
  }

  // Fallback to raw text if present
  const cleaned = rawText
    .replace(/^\s*\{?\s*"answerEnglish"\s*:\s*"?/i, "")
    .replace(/"?\s*,?\s*"answerHindi"\s*:\s*"?/i, " / ")
    .replace(/"?\s*\}?\s*$/i, "")
    .trim();

  return {
    answerEnglish: cleaned || "I need a little more detail to give useful general guidance. Please describe when the symptoms started and how severe they feel.",
    answerHindi: "सामान्य जानकारी देने के लिए मुझे थोड़ी और जानकारी चाहिए। कृपया बताएं कि लक्षण कब शुरू हुए और कितने गंभीर हैं।",
  };
}

router.post("/chat", async (req, res) => {
  const parsed = ChatHealthBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please describe your health concern in a little more detail." });
    return;
  }

  const tiers = resolveFallbackTiers();
  console.log(`[chat] Request started. Active fallback tiers: [${tiers.map((t) => t.id).join(", ")}]`);

  try {
    const ragResults = await retrieveDiseaseContext(parsed.data.message, 4);
    const ragContext = buildRagContextBlock(ragResults);
    if (ragResults.length > 0) {
      console.log(
        `[chat] RAG retrieved ${ragResults.length} match(es): [${ragResults
          .map((r) => `#${r.document.metadata.disease_id} ${r.document.metadata.disease_name}`)
          .join(", ")}]`,
      );
    }

    const userPrompt = ragContext
      ? `${ragContext}\n\nUser concern:\n${parsed.data.message}`
      : `User concern:\n${parsed.data.message}`;

    const chainResult = await generateWithFallback({
      tiers,
      systemPrompt: chatPrompt,
      originalUserPrompt: userPrompt,
      onTierLog: (log: TierLogEntry) => {
        // Backend console logging only - never logs user input or keys
        if (log.result === "timeout") {
          console.warn(
            `[Chat] Tier ${log.model} timed out after ${MODEL_TIMEOUT_MS}ms — switching to next tier`,
          );
        } else if (log.result === "stalled") {
          console.warn(
            `[Chat] Tier ${log.model} timed out after ${MODEL_TIMEOUT_MS}ms (stalled) — switching to next tier`,
          );
        }
        console.log(
          `[chat] Tier: ${log.model} (${log.provider}) | ` +
            `Start: ${log.startIso} | End: ${log.endIso} | Latency: ${log.latencyMs}ms | ` +
            `Result: ${log.result}${log.errorCode !== undefined ? ` [code=${log.errorCode}]` : ""}` +
            `${log.errorType ? ` (${log.errorType})` : ""} | ` +
            `Chars: ${log.charsCollectedSoFar} | Continuation: ${log.continuationUsed}` +
            (log.errorBody ? ` | ErrorBody: ${log.errorBody}` : "") +
            (log.emptyDetails ? ` | EmptyDetails: ${log.emptyDetails}` : ""),
        );
        req.log.info(
          {
            model: log.model,
            provider: log.provider,
            latencyMs: log.latencyMs,
            elapsedMs: log.elapsedMs,
            result: log.result,
            ...(log.errorCode !== undefined ? { errorCode: log.errorCode } : {}),
            ...(log.errorType ? { errorType: log.errorType } : {}),
            ...(log.errorBody ? { errorBody: log.errorBody } : {}),
            ...(log.emptyDetails ? { emptyDetails: log.emptyDetails } : {}),
            charsCollectedSoFar: log.charsCollectedSoFar,
            continuationUsed: log.continuationUsed,
          },
          "Chat tier attempt completed",
        );
      },
    });

    console.log(
      `[chat] Answered by: ${chainResult.answeredBy ?? "none"} (${chainResult.answeredProvider ?? "none"}) | ` +
        `Total request elapsed: ${chainResult.totalElapsedMs}ms | ` +
        `Chars collected: ${chainResult.text.length} | Completed: ${chainResult.completed}`,
    );
    req.log.info(
      {
        answeredBy: chainResult.answeredBy ?? "none",
        answeredProvider: chainResult.answeredProvider ?? "none",
        totalElapsedMs: chainResult.totalElapsedMs,
        completed: chainResult.completed,
      },
      "Chat request completed",
    );

    // If every tier failed and no partial text was produced: return existing hardcoded fallback
    if (!chainResult.text || chainResult.text.trim().length === 0) {
      console.error("[chat] All fallback tiers failed with empty text. Returning hardcoded fallback.");
      req.log.error({ tiers: tiers.map((t) => t.id) }, "All AI chat tiers failed with empty text");
      res.json(
        ChatHealthResponse.parse({
          answerEnglish: "We couldn't reach our health assistant right now. Please try again in a moment.",
          answerHindi: "अभी हमारा स्वास्थ्य सहायक उपलब्ध नहीं है। कृपया थोड़ी देर बाद पुनः प्रयास करें।",
          disclaimerEnglish,
          disclaimerHindi,
        }),
      );
      return;
    }

    const { answerEnglish, answerHindi } = parseChatAnswers(chainResult.text);
    const cleanedEnglish = stripDuplicateDisclaimers(answerEnglish);
    const cleanedHindi = stripDuplicateDisclaimers(answerHindi);

    res.json(
      ChatHealthResponse.parse({
        answerEnglish: cleanedEnglish || "We couldn't reach our health assistant right now. Please try again in a moment.",
        answerHindi: cleanedHindi || "अभी हमारा स्वास्थ्य सहायक उपलब्ध नहीं है। कृपया थोड़ी देर बाद पुनः प्रयास करें।",
        disclaimerEnglish,
        disclaimerHindi,
      }),
    );
  } catch (error) {
    console.error("[chat] Unhandled error during health chat:", error instanceof Error ? error.message : error);
    req.log.error({ err: error }, "General health chat failed");
    res.status(502).json({ error: "We couldn't answer that right now. Please try again." });
  }
});

export default router;
