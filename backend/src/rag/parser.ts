import fs from "node:fs/promises";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  DISEASE_KB_SOURCE,
  type DiseaseDocument,
  type MedicineCategory,
} from "./types.js";

interface TextRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ParseResult {
  documents: DiseaseDocument[];
  repairedArtifacts: Array<{
    disease_id: number;
    field: string;
    before: string;
    after: string;
  }>;
  pageCount: number;
}

/**
 * Fixes broken PDF encoding artifacts, soft/non-breaking hyphens, smart quotes,
 * line wraps, and stray whitespace while preserving intentional punctuation (e.g. en-dashes in ranges).
 */
export function normalizePdfText(raw: string): string {
  return raw
    // Normalize non-breaking spaces and zero-width characters
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    // Fix corrupted/non-breaking/soft hyphens inside compound words (e.g. self-antibiotics, upper-right, B-complex)
    .replace(/([A-Za-z0-9])[\uFFFD\u2010\u2011\u00AD\u001F\u25A1]([A-Za-z0-9])/g, "$1-$2")
    .replace(/\uFFFD/g, "-")
    // Normalize smart quotes
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    // Collapse whitespace
    .replace(/\s+/g, " ")
    // Fix spacing around punctuation
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/-\s+/g, (match, offset: number, full: string) => {
      // Only tighten hyphenated word breaks, not list dashes
      const prev = full[offset - 1] ?? "";
      return /[A-Za-z0-9]/.test(prev) ? "-" : match;
    })
    .trim();
}

/**
 * Extracts normalized medicine category tag strictly into one of the 4 schema values.
 */
export function extractMedicineCategory(commonMedicine: string): MedicineCategory {
  const hasCombined = /\(\s*OTC\s*\/\s*Rx\s*\)/i.test(commonMedicine);
  if (hasCombined) return "OTC/Rx";

  const hasOtc = /\(\s*OTC\s*\)/i.test(commonMedicine);
  const hasRx = /\(\s*Rx\s*\)/i.test(commonMedicine);

  if (hasOtc && hasRx) return "OTC/Rx";
  if (hasRx) return "Rx";
  if (hasOtc) return "OTC";
  return "Lifestyle / Screening";
}

/**
 * Joins text runs inside a single table cell in top-to-bottom, left-to-right reading order.
 */
function joinCellRuns(runs: TextRun[]): string {
  if (runs.length === 0) return "";
  const sorted = [...runs].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.5) {
      // PDF y-axis increases upward: higher y = higher on the page
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  // Group runs into visual lines so spaces inside a line and between wrapped lines stay clean
  const lines: TextRun[][] = [];
  for (const run of sorted) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine[0].y - run.y) <= 3.5) {
      lastLine.push(run);
    } else {
      lines.push([run]);
    }
  }

  const lineStrings = lines.map((line) => {
    const ordered = line.sort((a, b) => a.x - b.x);
    let text = "";
    for (let i = 0; i < ordered.length; i += 1) {
      const curr = ordered[i];
      if (!curr.str) continue;
      if (i > 0 && text.length > 0 && !text.endsWith(" ") && !curr.str.startsWith(" ")) {
        const prev = ordered[i - 1];
        const gap = curr.x - (prev.x + prev.width);
        // Add space only when horizontally separated beyond tight kerning
        if (gap > 1.2) {
          text += " ";
        }
      }
      text += curr.str;
    }
    return text.trim();
  });

  return lineStrings.filter(Boolean).join(" ");
}

function detectColumnStarts(runs: TextRun[]): {
  headerY: number;
  headerBottomY: number;
  boundaries: [number, number, number, number];
} {
  const findHeader = (pattern: RegExp) => runs.find((r) => pattern.test(r.str.trim()));

  const col0 = findHeader(/^#\s*&?\s*Disease/i);
  const col1 = findHeader(/^Details\s*\/?\s*Symptoms/i);
  const col2 = findHeader(/^Common\s+Medicine/i);
  const col3 = findHeader(/^Solution\s*\/?\s*Precautions/i);

  if (!col0 || !col1 || !col2 || !col3) {
    throw new Error(
      `Could not detect all 4 table column headers on page. Found: ` +
        `col0=${col0?.str ?? "missing"}, col1=${col1?.str ?? "missing"}, ` +
        `col2=${col2?.str ?? "missing"}, col3=${col3?.str ?? "missing"}`,
    );
  }

  // Table header text in col 2 wraps to "Category" just beneath "Common Medicine /"
  const categorySub = runs.find(
    (r) =>
      /^Category$/i.test(r.str.trim()) &&
      r.x >= col2.x - 10 &&
      r.x < col3.x &&
      r.y < col2.y &&
      col2.y - r.y < 24,
  );

  const headerY = Math.max(col0.y, col1.y, col2.y, col3.y);
  const headerBottomY = categorySub ? categorySub.y - 4 : Math.min(col0.y, col1.y, col2.y, col3.y) - 6;

  // Slightly left of each column header's x coordinate gives clean cell boundaries
  return {
    headerY,
    headerBottomY,
    boundaries: [col0.x - 8, col1.x - 8, col2.x - 8, col3.x - 8],
  };
}

function getColumnIndex(x: number, boundaries: [number, number, number, number]): number {
  if (x >= boundaries[3]) return 3;
  if (x >= boundaries[2]) return 2;
  if (x >= boundaries[1]) return 1;
  return 0;
}

export function formatDiseaseDocumentText(
  diseaseId: number,
  diseaseName: string,
  symptoms: string,
  commonMedicine: string,
  precautions: string,
): string {
  return (
    `Disease: ${diseaseId}. ${diseaseName} | ` +
    `Symptoms: ${symptoms} | ` +
    `Common Medicine: ${commonMedicine} | ` +
    `Precautions: ${precautions}`
  );
}

/**
 * Parses the structured 4-column table across all pages of the diseases PDF
 * using PDF text item coordinates so each disease becomes exactly one atomic chunk.
 */
export async function parseDiseasesPdf(pdfPath: string): Promise<ParseResult> {
  const fileBuffer = await fs.readFile(pdfPath);
  const sourceName = path.basename(pdfPath) || DISEASE_KB_SOURCE;

  const loadingTask = getDocument({
    data: new Uint8Array(fileBuffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const documents: DiseaseDocument[] = [];
  const repairedArtifacts: ParseResult["repairedArtifacts"] = [];
  const nowIso = new Date().toISOString();

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();

    const runs: TextRun[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const text = item.str;
      if (!text || text.trim() === "") continue;
      const transform = item.transform as number[];
      runs.push({
        str: text,
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
        width: typeof item.width === "number" ? item.width : 0,
        height: typeof item.height === "number" ? item.height : 0,
      });
    }

    const { headerBottomY, boundaries } = detectColumnStarts(runs);

    // Detect footer line y-coordinate to exclude page footers cleanly
    const footerRuns = runs.filter(
      (r) =>
        r.y < 80 &&
        (/Page\s+\d+\s+of\s+\d+/i.test(r.str) ||
          /Medical Assistant Reference/i.test(r.str) ||
          /105\+\s*Common Diseases/i.test(r.str)),
    );
    const footerTopY = footerRuns.length > 0
      ? Math.max(...footerRuns.map((r) => r.y + Math.max(r.height, 8))) + 2
      : 48;

    // Keep only runs strictly inside the table body vertical window
    const bodyRuns = runs.filter((r) => r.y < headerBottomY && r.y > footerTopY);

    // Identify numbered row anchors in column 0 (e.g. "1. Common Cold", "105. Chronic Fatigue")
    const rowAnchors = bodyRuns
      .filter((r) => {
        if (getColumnIndex(r.x, boundaries) !== 0) return false;
        return /^\d{1,3}\.\s*/.test(r.str.trim());
      })
      .sort((a, b) => b.y - a.y);

    if (rowAnchors.length === 0) {
      throw new Error(`No numbered disease rows detected on page ${pageNum}.`);
    }

    for (let i = 0; i < rowAnchors.length; i += 1) {
      const anchor = rowAnchors[i];
      const nextAnchor = rowAnchors[i + 1];

      // Rows are top-aligned inside each cell; generous +5pt offset catches ascenders/alignment jitter
      const rowTopY = anchor.y + 5.5;
      const rowBottomY = nextAnchor ? nextAnchor.y + 5.5 : footerTopY;

      const rowRuns = bodyRuns.filter((r) => r.y <= rowTopY && r.y > rowBottomY);
      const cells: [TextRun[], TextRun[], TextRun[], TextRun[]] = [[], [], [], []];
      for (const r of rowRuns) {
        cells[getColumnIndex(r.x, boundaries)].push(r);
      }

      const rawCol0 = joinCellRuns(cells[0]);
      const rawCol1 = joinCellRuns(cells[1]);
      const rawCol2 = joinCellRuns(cells[2]);
      const rawCol3 = joinCellRuns(cells[3]);

      const idMatch = rawCol0.match(/^(\d{1,3})\.\s*(.+)$/);
      if (!idMatch) {
        throw new Error(
          `Failed to parse disease ID & name on page ${pageNum} from column 0: "${rawCol0}"`,
        );
      }

      const diseaseId = Number(idMatch[1]);
      const rawName = idMatch[2];

      const recordArtifact = (field: string, before: string, after: string) => {
        if (/[\uFFFD\u2010\u2011\u00AD\u001F\u25A1]/.test(before) && before !== after) {
          repairedArtifacts.push({ disease_id: diseaseId, field, before, after });
        }
      };

      const diseaseName = normalizePdfText(rawName);
      const symptoms = normalizePdfText(rawCol1);
      const commonMedicine = normalizePdfText(rawCol2);
      const precautions = normalizePdfText(rawCol3);

      recordArtifact("disease_name", rawName, diseaseName);
      recordArtifact("symptoms", rawCol1, symptoms);
      recordArtifact("common_medicine", rawCol2, commonMedicine);
      recordArtifact("precautions", rawCol3, precautions);

      if (!diseaseName || !symptoms || !commonMedicine || !precautions) {
        throw new Error(
          `Incomplete row detected for disease #${diseaseId} on page ${pageNum}: ` +
            JSON.stringify({ diseaseName, symptoms, commonMedicine, precautions }),
        );
      }

      const medicineCategory = extractMedicineCategory(commonMedicine);
      const text = formatDiseaseDocumentText(
        diseaseId,
        diseaseName,
        symptoms,
        commonMedicine,
        precautions,
      );

      documents.push({
        id: `${sourceName}::${diseaseId}`,
        text,
        disease_name: diseaseName,
        symptoms,
        common_medicine: commonMedicine,
        precautions,
        metadata: {
          source: sourceName,
          disease_id: diseaseId,
          disease_name: diseaseName,
          medicine_category: medicineCategory,
          page_number: pageNum,
        },
        updated_at: nowIso,
      });
    }
  }

  return {
    documents: documents.sort((a, b) => a.metadata.disease_id - b.metadata.disease_id),
    repairedArtifacts,
    pageCount: pdfDoc.numPages,
  };
}

/**
 * Validates that parsed documents contain every disease ID from 1..expectedCount
 * with zero gaps, zero duplicates, and zero replacement-character artifacts.
 */
export function validateParsedDocuments(
  documents: DiseaseDocument[],
  expectedCount = 105,
): void {
  const seen = new Set<number>();
  const duplicates: number[] = [];

  for (const doc of documents) {
    const id = doc.metadata.disease_id;
    if (seen.has(id)) {
      duplicates.push(id);
    }
    seen.add(id);

    if (doc.text.includes("\uFFFD")) {
      throw new Error(`Unrepaired replacement character (U+FFFD) in disease #${id}: ${doc.text}`);
    }
  }

  const missing: number[] = [];
  for (let id = 1; id <= expectedCount; id += 1) {
    if (!seen.has(id)) missing.push(id);
  }

  if (duplicates.length > 0) {
    throw new Error(`Duplicate disease IDs found: ${duplicates.join(", ")}`);
  }
  if (missing.length > 0) {
    throw new Error(`Missing disease IDs (${missing.length}): ${missing.join(", ")}`);
  }
  if (documents.length !== expectedCount) {
    throw new Error(`Expected ${expectedCount} disease records, got ${documents.length}`);
  }
}
