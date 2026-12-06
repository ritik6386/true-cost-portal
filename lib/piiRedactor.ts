import nlp from "compromise";

export interface RedactionResult {
  redactedText: string;
  redactionMap: Record<string, string>;
  stats: Record<string, number>;
  totalRedacted: number;
}

const CURRENCY_PREFIX_REGEX = /(?:₹|\$|€|£|¥|INR|USD|EUR|GBP|JPY|CAD|AUD|CHF|BRL|SGD|AED|CNY|Rs\.?)\s*$/i;
const FINANCIAL_SUFFIX_REGEX = /^\s*(?:%|months?|yrs?|years?|emi|p\.a\.|per\s+annum|apr)\b/i;

/**
 * Validates a sequence of digits using the Luhn checksum algorithm.
 * Filters out loan reference IDs and random large numbers from false card detection.
 */
export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  if (!/^[2-6]/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/**
 * Checks whether a numeric match sits right next to currency indicators or financial units
 * so loan principal amounts, rates, or tenures are never corrupted.
 */
function hasFinancialContext(text: string, offset: number, matchLen: number): boolean {
  const prefixSlice = text.slice(Math.max(0, offset - 12), offset);
  const suffixSlice = text.slice(offset + matchLen, offset + matchLen + 16);

  if (CURRENCY_PREFIX_REGEX.test(prefixSlice)) return true;
  if (/^\.\d+/.test(suffixSlice)) return true;
  if (offset > 0 && text.charAt(offset - 1) === ".") return true;
  if (FINANCIAL_SUFFIX_REGEX.test(suffixSlice)) return true;

  return false;
}

const NON_PERSON_SINGLE_WORDS = new Set([
  "grant", "grace", "bill", "penny", "mark", "will", "may", "april", "june",
  "july", "august", "trust", "credit", "loan", "bank", "rate", "fee", "note",
  "lien", "deed", "bond", "cash", "paid", "due", "late", "days", "term",
  "risk", "fair", "max", "min", "net", "per", "pre", "sub", "art", "act",
  "sec", "cap", "sum", "tax", "vat", "gst", "emi", "apr", "irr", "india",
  "borrower", "lender", "applicant", "guarantor", "witness", "person",
  "principal", "interest", "amount", "tenure", "month", "months", "year",
  "years", "arbitration", "foreclosure", "prepayment", "default", "penalty",
  "agreement", "contract", "schedule", "clause", "clauses", "section",
]);

const NON_PERSON_CONTAINS_WORDS =
  /\b(?:bank|lender|finance|financial|capital|corp|corporation|ltd|limited|llc|inc|llp|trust|insurance|period|date|clause|agreement|contract|schedule|arbitration|court|tribunal|penalty|interest|principal|exchange|rate|notice|act|code|section|article|currency|rupees|dollars|mortgage|installment|repayment|account|statement)\b/i;

function isLikelyPersonCandidate(candidate: string, fromExplicitContext: boolean): boolean {
  const cleaned = candidate.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
  if (cleaned.length < 3 || cleaned.length > 60) return false;
  if (/[\[\]0-9@#*/\\]/.test(cleaned)) return false;
  if (NON_PERSON_CONTAINS_WORDS.test(cleaned)) return false;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 5) return false;

  if (words.length === 1) {
    if (!fromExplicitContext) return false;
    if (NON_PERSON_SINGLE_WORDS.has(words[0].toLowerCase())) return false;
    return cleaned.length >= 3;
  }

  // Reject if ALL words are common non-person terms
  if (words.every((w) => NON_PERSON_SINGLE_WORDS.has(w.toLowerCase()))) return false;
  return true;
}

const CONTEXTUAL_PERSON_REGEX =
  /(?:Borrower|Co-?[Bb]orrower|Co-?[Ss]igner|Co-?[Aa]pplicant|Primary[ \t]+Applicant|Applicant|Guarantor|Debtor|Mortgagor|Pledger|Authorized[ \t]+Signatory|Witness|S\/o|D\/o|W\/o|Name[ \t]+of[ \t]+(?:the[ \t]+)?(?:Borrower|Applicant|Guarantor))[ \t]*[:\-][ \t]*(?:(?:Mr\.?|Mrs\.?|Ms\.?|Miss|Dr\.?|Shri|Smt\.?)[ \t]+)?([A-Z][a-zA-Z.'-]+(?:[ \t]+[A-Z][a-zA-Z.'-]*){0,3})/g;

const HONORIFIC_PERSON_REGEX =
  /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Shri|Smt\.)[ \t]+([A-Z][a-zA-Z.'-]+(?:[ \t]+[A-Z][a-zA-Z.'-]*){0,2})/g;

const CONTEXTUAL_ADDRESS_REGEX =
  /((?<=(?:Residential|Permanent|Mailing|Current|Correspondence|Home|Billing)?[ \t]*Address[ \t]*[:\-][ \t]*)[^\n\r]{8,140}|(?<=Residing[ \t]+at[ \t]*[:\-]?[ \t]*)[^\n\r]{8,140})/gi;

const STREET_ADDRESS_REGEX =
  /\b\d{1,5}[, \t]+(?:Flat|Apt|Apartment|Suite|Unit|Floor|Plot|H\.?[ \t]*No\.?|[A-Za-z][A-Za-z0-9 .'-]{1,28})[ \t]+(?:Street|St\.?|Road|Rd\.?|Marg|Lane|Ln\.?|Avenue|Ave\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Colony|Nagar|Vihar|Layout|Enclave|Sector)\b[^\n\r]{0,90}?\b\d{5,6}(?:-\d{4})?\b/gi;

const CONTEXTUAL_EMPLOYER_REGEX =
  /(?<=(?:Employer(?:[ \t]+Name)?|Employed[ \t]+(?:at|by)|Working[ \t]+at|Employer[ \t]*\/[ \t]*Company)[ \t]*[:\-][ \t]*)([A-Za-z0-9&.,'() -]{2,80}?)(?=\r?\n|$|;)/gi;

function replaceRegexMatches(
  text: string,
  regex: RegExp,
  handler: (match: string, offset: number, fullText: string) => string
): string {
  const safeRegex = new RegExp(regex.source, regex.flags);
  return text.replace(safeRegex, (match, ...args) => {
    const offset = args[args.length - 2] as number;
    const fullText = args[args.length - 1] as string;
    return handler(match, offset, fullText);
  });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Executes a zero-cost, 100% local two-layer PII redaction pipeline:
 * Layer 1: Deterministic Pattern & Checksum (Email, Bank Account, Luhn-verified Card, Aadhaar, PAN, IFSC, SSN, Phone)
 * Layer 2: Lightweight local NLP (`compromise` + contextual loan-role NER for Borrower/Co-signer names, Addresses, Employers)
 */
export function redactPII(rawText: string): RedactionResult {
  let redactedText = rawText;
  const redactionMap: Record<string, string> = {};
  const valueToToken = new Map<string, string>();
  const stats: Record<string, number> = {};

  const getOrCreateToken = (type: string, originalValue: string): string => {
    const normalized = originalValue.trim();
    if (valueToToken.has(normalized)) {
      return valueToToken.get(normalized)!;
    }
    stats[type] = (stats[type] || 0) + 1;
    const token = `[${type}_${stats[type]}]`;
    valueToToken.set(normalized, token);
    redactionMap[token] = normalized;
    return token;
  };

  // =========================================================================
  // LAYER 1: Deterministic Pattern & Checksum Pass (Specific -> General)
  // =========================================================================

  // 1. Emails
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    (match) => getOrCreateToken("EMAIL", match)
  );

  // 2. Context-Anchored Bank Account / Loan ID Numbers (avoids masking principal or tenor numbers)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:Bank[ \t]+)?(?:Account|A\/C|Acct|Acc|Loan[ \t]+ID|Customer[ \t]+ID|CIF)\.?(?:[ \t]*(?:No\.?|Number|#|ID))?[ \t]*[:\-]?[ \t]*)(?:[A-Z]{2,4}-?)?\d[\d \t-]{5,20}\d\b/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      const digitsOnly = match.replace(/\D/g, "");
      if (digitsOnly.length < 6 || digitsOnly.length > 18) return match;
      return getOrCreateToken("BANK_ACCOUNT", match);
    }
  );

  // 3. Credit / Debit Cards with Luhn Checksum validation
  redactedText = replaceRegexMatches(
    redactedText,
    /\b(?:\d[ -]*?){13,19}\b/g,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      if (!isValidLuhn(match)) return match;
      return getOrCreateToken("CARD", match);
    }
  );

  // 4. Indian Aadhaar Numbers (formatted 4-4-4 or contextual 12 digits)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b\d{4}[-\s]\d{4}[-\s]\d{4}\b|(?<=(?:Aadhaar|Aadhar|UID|UIDAI)\.?\s*(?:No\.?|Number|#)?\s*[:\-]?\s*)\d{12}\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("AADHAAR", match);
    }
  );

  // 5. Indian PAN Card (ABCDE1234F)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
    (match) => getOrCreateToken("PAN", match)
  );

  // 6. Indian IFSC Code (ABCD0XXXXXX)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
    (match) => getOrCreateToken("IFSC", match)
  );

  // 7. US Social Security Number (XXX-XX-XXXX or SSN-anchored)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b\d{3}-\d{2}-\d{4}\b/g,
    (match) => getOrCreateToken("SSN", match)
  );

  // 8. Phone Numbers (India + International; protects numeric loan principals)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\+\d{1,3}[-.\s]?(?:\(?\d{3,5}\)?[-.\s]?)?\d{3,5}[-.\s]?\d{4,5}\b|\(\d{3}\)[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b|(?<=(?:Phone|Ph|Tel|Telephone|Mobile|Mob|Cell|Contact|Fax)\.?\s*(?:No\.?|Number|#)?\s*[:\-]?\s*)(?:\+?\d{1,3}[-.\s]?)?\d{5}[-.\s]?\d{5}\b|(?<=(?:Phone|Ph|Tel|Telephone|Mobile|Mob|Cell|Contact|Fax)\.?\s*(?:No\.?|Number|#)?\s*[:\-]?\s*)\d{10}\b|\b(?:\+91[-.\s]?)?[6-9]\d{9}\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("PHONE", match);
    }
  );

  // =========================================================================
  // LAYER 2: Local NLP (`compromise`) + Contextual Loan-Role NER Pass
  // =========================================================================

  // A. Street & Residential Addresses
  redactedText = replaceRegexMatches(redactedText, CONTEXTUAL_ADDRESS_REGEX, (match) => {
    const trimmed = match.trim();
    if (/^(?:n\/a|none|not applicable|\[ADDRESS_\d+\])$/i.test(trimmed)) return match;
    return getOrCreateToken("ADDRESS", trimmed);
  });

  redactedText = replaceRegexMatches(redactedText, STREET_ADDRESS_REGEX, (match) =>
    getOrCreateToken("ADDRESS", match)
  );

  // B. Employer Names (context-anchored so lender terms are kept visible)
  redactedText = replaceRegexMatches(redactedText, CONTEXTUAL_EMPLOYER_REGEX, (match) => {
    const trimmed = match.trim();
    if (/^(?:n\/a|none|self-employed|\[EMPLOYER_\d+\])$/i.test(trimmed)) return match;
    return getOrCreateToken("EMPLOYER", trimmed);
  });

  // C. Person Names (compromise NLP + role/honorific contextual NER)
  const doc = nlp(redactedText);
  const nlpPeople: string[] = doc.people().out("array");

  const candidateSet = new Set<string>();

  for (const rawName of nlpPeople) {
    const cleaned = rawName.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (isLikelyPersonCandidate(cleaned, false)) {
      candidateSet.add(cleaned);
    }
  }

  // Contextual borrower / co-applicant / guarantor role names
  for (const match of redactedText.matchAll(new RegExp(CONTEXTUAL_PERSON_REGEX.source, "g"))) {
    const captured = match[1]?.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (captured && isLikelyPersonCandidate(captured, true)) {
      candidateSet.add(captured);
    }
  }

  // Honorific-prefixed names (e.g., Mr. Sharma, Ms. Priya Nair)
  for (const match of redactedText.matchAll(new RegExp(HONORIFIC_PERSON_REGEX.source, "g"))) {
    const captured = match[1]?.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (captured && isLikelyPersonCandidate(captured, true)) {
      candidateSet.add(captured);
    }
  }

  // Replace longest names first so multi-part names aren't partially masked
  const sortedNames = Array.from(candidateSet).sort((a, b) => b.length - a.length);

  for (const personName of sortedNames) {
    const token = getOrCreateToken("PERSON", personName);
    const nameRegex = new RegExp(`(?<!\\[)\\b${escapeRegex(personName)}(?:\\b|(?<=\\.))(?!\\]|\\w)`, "g");
    redactedText = redactedText.replace(nameRegex, token);
  }

  const totalRedacted = Object.values(stats).reduce((acc, count) => acc + count, 0);

  return {
    redactedText,
    redactionMap,
    stats,
    totalRedacted,
  };
}

/**
 * Restores local placeholder tokens inside text using the client-only redactionMap.
 */
export function restorePII(text: string, redactionMap: Record<string, string>): string {
  let restored = text;
  for (const [token, original] of Object.entries(redactionMap)) {
    restored = restored.replace(new RegExp(escapeRegex(token), "g"), original);
  }
  return restored;
}
