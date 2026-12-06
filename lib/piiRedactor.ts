import nlp from "compromise";

export interface RedactionResult {
  redactedText: string;
  redactionMap: Record<string, string>;
  stats: Record<string, number>;
  totalRedacted: number;
}

const CURRENCY_PREFIX_REGEX =
  /(?:₹|\$|€|£|¥|INR|USD|EUR|GBP|JPY|CAD|AUD|CHF|BRL|SGD|AED|CNY|RMB|C\$|A\$|S\$|R\$|Rs\.?|Fr\.?)\s*$/i;
const FINANCIAL_SUFFIX_REGEX =
  /^\s*(?:%|months?|yrs?|years?|emi|p\.a\.|per\s+annum|apr|installments?)\b/i;

const NON_ID_THREE_LETTER_PREFIXES = new Set([
  "INR", "USD", "EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "BRL", "SGD", "AED", "CNY",
  "RMB", "REF", "INV", "DOC", "EMI", "APR", "TXN", "ORD", "POL", "REG", "SER", "LOT",
]);

/**
 * Validates a sequence of digits using the Luhn checksum algorithm.
 * Filters out loan reference IDs and random large numbers from false card or SIN detection.
 */
export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 19) return false;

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

export function isValidPaymentCard(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19) return false;
  if (!/^[2-6]/.test(digits)) return false;
  return isValidLuhn(digits);
}

/**
 * Validates an international bank account number (IBAN) via ISO 13616 Mod-97 checksum.
 * Covers EUR (DE, FR, ES, IT, NL, etc.), GBP (GB), CHF (CH/LI), and AED (AE).
 */
export function isValidIBAN(rawIban: string): boolean {
  const clean = rawIban.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (clean.length < 15 || clean.length > 34) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(clean)) return false;

  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let remainder = 0;

  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    const expanded = code >= 65 && code <= 90 ? String(code - 55) : rearranged[i];
    for (let j = 0; j < expanded.length; j++) {
      remainder = (remainder * 10 + parseInt(expanded[j], 10)) % 97;
    }
  }

  return remainder === 1;
}

/**
 * Validates Chinese 18-digit Resident Identity Card via ISO 7064 Mod 11-2 checksum.
 */
export function isValidChineseID(rawId: string): boolean {
  const id = rawId.trim().toUpperCase();
  if (!/^[1-8]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dX]$/.test(id)) {
    return false;
  }
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checkMap = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += parseInt(id[i], 10) * weights[i];
  }
  return checkMap[sum % 11] === id[17];
}

/**
 * Validates Singapore NRIC/FIN checksum (`[STFGM]\d{7}[A-Z]`).
 */
export function isValidSingaporeNRIC(rawId: string): boolean {
  const id = rawId.trim().toUpperCase();
  if (!/^[STFGM]\d{7}[A-Z]$/.test(id)) return false;
  const weights = [2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum += parseInt(id[i + 1], 10) * weights[i];
  }
  if (id[0] === "T" || id[0] === "G") sum += 4;
  else if (id[0] === "M") sum += 3;

  const stTable = ["J", "Z", "I", "H", "G", "F", "E", "D", "C", "B", "A"];
  const fgTable = ["X", "W", "U", "T", "R", "Q", "P", "N", "M", "L", "K"];
  const mTable = ["K", "L", "J", "N", "P", "Q", "R", "T", "U", "W", "X"];

  const rem = sum % 11;
  if (id[0] === "S" || id[0] === "T") return stTable[rem] === id[8];
  if (id[0] === "F" || id[0] === "G") return fgTable[rem] === id[8];
  return mTable[rem] === id[8];
}

/**
 * Checks whether a numeric match sits right next to currency indicators or financial units
 * so loan principal amounts, rates, or tenures are never corrupted.
 */
function hasFinancialContext(text: string, offset: number, matchLen: number): boolean {
  const prefixSlice = text.slice(Math.max(0, offset - 32), offset);
  const shortPrefix = text.slice(Math.max(0, offset - 12), offset);
  const suffixSlice = text.slice(offset + matchLen, offset + matchLen + 16);

  if (CURRENCY_PREFIX_REGEX.test(shortPrefix)) return true;
  if (
    /\b(?:Principal|Loan[ \t]*Amount|Total[ \t]*Payback|Total[ \t]*Interest|Sanctioned|Disbursed|EMI|Outstanding|Balance|Installment)[ \t]*(?:Amount|Sum)?[ \t]*[:\-]?[ \t]*$/i.test(
      prefixSlice
    )
  ) {
    return true;
  }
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
  /\b(?:bank|lender|finance|financial|capital|corp|corporation|ltd|limited|llc|inc|llp|gmbh|ag|sa|pte|pty|trust|insurance|period|date|clause|agreement|contract|schedule|arbitration|court|tribunal|penalty|interest|principal|exchange|rate|notice|act|code|section|article|currency|rupees|dollars|euros|pounds|yen|yuan|francs|reais|dirhams|mortgage|installment|repayment|account|statement|passport|license|licence)\b/i;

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

  if (words.every((w) => NON_PERSON_SINGLE_WORDS.has(w.toLowerCase()))) return false;
  return true;
}

const CONTEXTUAL_PERSON_REGEX =
  /(?:Borrower|Co-?[Bb]orrower|Co-?[Ss]igner|Co-?[Aa]pplicant|Primary[ \t]+Applicant|Applicant|Guarantor|Debtor|Mortgagor|Pledger|Authorized[ \t]+Signatory|Witness|S\/o|D\/o|W\/o|Name[ \t]+of[ \t]+(?:the[ \t]+)?(?:Borrower|Applicant|Guarantor))[ \t]*[:\-][ \t]*(?:(?:Mr\.?|Mrs\.?|Ms\.?|Miss|Dr\.?|Shri|Smt\.?)[ \t]+)?([A-Z][a-zA-Z.'-]+(?:[ \t]+[A-Z][a-zA-Z.'-]*){0,3})/g;

const HONORIFIC_PERSON_REGEX =
  /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Shri|Smt\.)[ \t]+([A-Z][a-zA-Z.'-]+(?:[ \t]+[A-Z][a-zA-Z.'-]*){0,2})/g;

const CONTEXTUAL_ADDRESS_REGEX =
  /((?<=(?:Residential|Permanent|Mailing|Current|Correspondence|Home|Billing|Street|Registered)[ \t]*Address[ \t]*[:\-][ \t]*)[^\n\r]{8,160}|(?<=Residing[ \t]+at[ \t]*[:\-]?[ \t]*)[^\n\r]{8,160})/gi;

const STREET_ADDRESS_REGEX =
  /\b\d{1,5}[, \t]+(?:Flat|Apt|Apartment|Suite|Unit|Floor|Plot|H\.?[ \t]*No\.?|Rua|Av\.?|Strasse|Straße|Rue|[A-Za-z][A-Za-z0-9 .'-]{1,28})[ \t]+(?:Street|St\.?|Road|Rd\.?|Marg|Lane|Ln\.?|Avenue|Ave\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Way|Close|Crescent|Colony|Nagar|Vihar|Layout|Enclave|Sector|Str\.?)\b[^\n\r]{0,95}?(?:\b[A-Z]{1,2}\d[A-Z\d]?[ \t]*\d[A-Z]{2}\b|\b[A-Z]\d[A-Z][ \t]*\d[A-Z]\d\b|\b\d{5}-\d{3,4}\b|\b\d{3}-\d{4}\b|\b\d{4,6}\b)/gi;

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
 * Executes a zero-cost, 100% local two-layer PII redaction pipeline across
 * all 12 supported currencies & regions (INR, USD, EUR, GBP, JPY, CAD, AUD, CHF, BRL, SGD, AED, CNY).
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
  // LAYER 1: Pattern & Checksum Pass (Multi-Region: 12 Supported Countries)
  // Ordered most-specific / checksum-verified -> general
  // =========================================================================

  // 1. Emails
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    (match) => getOrCreateToken("EMAIL", match)
  );

  // 2. International IBANs (EUR, GBP, CHF, AED) with Mod-97 Checksum Validation
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Z]{2}\d{2}[ \t]?(?:[A-Z0-9]{4}[ \t]?){2,7}[A-Z0-9]{1,4}\b/g,
    (match) => {
      if (!isValidIBAN(match)) return match;
      return getOrCreateToken("IBAN", match);
    }
  );

  // 3. Context-Anchored Bank Accounts, Routing/BSB/Sort Codes, SWIFT & Loan IDs
  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:Bank[ \t]+)?(?:Account|A\/C|Acct|Acc|Routing|ABA|BSB|Sort[ \t]*Code|Transit|Loan[ \t]+ID|Customer[ \t]+ID|CIF)\.?(?:[ \t]*(?:No\.?|Number|#|ID))?[ \t]*[:\-]?[ \t]*)(?:[A-Z]{2,4}-?)?\d[\d \t-]{4,20}\d\b/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      const digitsOnly = match.replace(/\D/g, "");
      if (digitsOnly.length < 6 || digitsOnly.length > 18) return match;
      return getOrCreateToken("BANK_ACCOUNT", match);
    }
  );

  // Indian IFSC Code (ABCD0XXXXXX)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Z]{4}0[A-Z0-9]{6}\b/g,
    (match) => getOrCreateToken("IFSC", match)
  );

  // SWIFT / BIC (label-anchored)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:SWIFT|BIC)(?:[ \t]*(?:Code|ID))?[ \t]*[:\-][ \t]*)[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b/gi,
    (match) => getOrCreateToken("SWIFT_BIC", match)
  );

  // 4. Credit / Debit Cards with Luhn Checksum Validation
  redactedText = replaceRegexMatches(
    redactedText,
    /\b(?:\d[ -]*?){13,19}\b/g,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      if (!isValidPaymentCard(match)) return match;
      return getOrCreateToken("CARD", match);
    }
  );

  // 5. Passports (Labeled Worldwide + Standalone Indian Passport Format)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:Passport|Passaporte|Passeport|Reisepass)(?:[ \t]*(?:No\.?|Number|#|ID))?[ \t]*[:\-][ \t]*)[A-Z0-9]{1,3}-?[A-Z0-9]{5,12}\b/gi,
    (match, offset, fullText) => {
      if (!/\d/.test(match) || hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("PASSPORT", match);
    }
  );

  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-PR-WY][1-9]\d{6}\b/g,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("PASSPORT", match);
    }
  );

  // 6. Driving Licenses (Labeled Worldwide + Indian State DL Format)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:(?<=(?:Driv(?:ing|er'?s?)[ \t]*Licen[sc]e|DL|CNH)(?:[ \t]*(?:No\.?|Number|#|ID))?[ \t]*[:\-][ \t]*)[A-Z0-9][A-Z0-9 \t-]{5,18}[A-Z0-9]\b|\b[A-Z]{2}[ \t-]?\d{2}[ \t-]?(?:19|20)\d{2}[ \t-]?\d{7}\b)/gi,
    (match, offset, fullText) => {
      if (!/\d/.test(match) || hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("DRIVING_LICENSE", match);
    }
  );

  // 7. Indian Aadhaar & Aadhaar VID
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b\d{4}[-\s]\d{4}[-\s]\d{4}\b|(?<=(?:Aadhaar|Aadhar|UID|UIDAI)(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-]?[ \t]*)\d{12}\b|(?<=(?:Aadhaar[ \t]+)?(?:VID|Virtual[ \t]+ID)(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-]?[ \t]*)(?:\d{4}[ \t-]?){3}\d{4}\b|\b[2-9]\d{11}\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("AADHAAR", match);
    }
  );

  // 8. Indian PAN Card & Context-Anchored Tax IDs (PAN, TIN, TFN, ITIN, EIN)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b[A-Z]{5}[0-9]{4}[A-Z]\b|(?<=PAN(?:[ \t]*(?:No\.?|Number|Card|#))?[ \t]*[:\-][ \t]*)[a-zA-Z]{5}[0-9]{4}[a-zA-Z]\b)/g,
    (match) => getOrCreateToken("PAN", match)
  );

  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:Tax(?:[ \t]*File)?[ \t]*(?:No\.?|Number|ID)|TIN|TFN|ITIN|EIN|Steuer-?ID)[ \t]*[:\-][ \t]*)\d[\d \t-]{6,14}\d\b/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("TAX_ID", match);
    }
  );

  // 9. Country-Specific Government / National IDs
  // US Social Security Number (XXX-XX-XXXX or SSN-labeled 9 digits)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b\d{3}-\d{2}-\d{4}\b|(?<=(?:SSN|Social[ \t]+Security)(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-][ \t]*)\d{9}\b)/gi,
    (match) => getOrCreateToken("SSN", match)
  );

  // China 18-digit Resident ID (Checksummed + labeled fallback)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b[1-8]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dX]\b|(?<=(?:Resident|National)[ \t]+ID(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-][ \t]*)\d{17}[\dX]\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      if (match.length === 18 && !isValidChineseID(match)) {
        const prefix = fullText.slice(Math.max(0, offset - 25), offset);
        if (!/(?:Resident|National)[ \t]+ID/i.test(prefix)) return match;
      }
      return getOrCreateToken("GOVT_ID", match);
    }
  );

  // UK National Insurance Number (QQ 12 34 56 C)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b(?!GB|BG|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][ \t-]?\d{2}[ \t-]?\d{2}[ \t-]?\d{2}[ \t-]?[A-D]\b/g,
    (match) => getOrCreateToken("GOVT_ID", match)
  );

  // Switzerland AHV/AVS Number (756.XXXX.XXXX.XX)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b756\.\d{4}\.\d{4}\.\d{2}\b/g,
    (match) => getOrCreateToken("GOVT_ID", match)
  );

  // UAE Emirates ID (784-YYYY-NNNNNNN-C)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b784[ \t-]?(?:19|20)\d{2}[ \t-]?\d{7}[ \t-]?\d\b/g,
    (match) => getOrCreateToken("GOVT_ID", match)
  );

  // Brazil CPF (XXX.XXX.XXX-XX) & CNPJ (XX.XXX.XXX/XXXX-XX)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b)/g,
    (match) => getOrCreateToken("GOVT_ID", match)
  );

  // Singapore NRIC / FIN ([STFGM]XXXXXXX[A-Z])
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[STFGM]\d{7}[A-Z]\b/g,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      const prefix = fullText.slice(Math.max(0, offset - 20), offset);
      if (!isValidSingaporeNRIC(match) && !/\b(?:NRIC|FIN)\b/i.test(prefix)) return match;
      return getOrCreateToken("GOVT_ID", match);
    }
  );

  // Canada SIN (XXX-XXX-XXX, Luhn-validated or SIN-labeled)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\b\d{3}[ \t-]\d{3}[ \t-]\d{3}\b|(?<=\b(?:SIN|Social[ \t]+Insurance)(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-][ \t]*)\d{9}\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      const digitsOnly = match.replace(/\D/g, "");
      if (digitsOnly.length !== 9) return match;
      const prefix = fullText.slice(Math.max(0, offset - 28), offset);
      if (!isValidLuhn(digitsOnly) && !/\b(?:SIN|Social[ \t]+Insurance)\b/i.test(prefix)) {
        return match;
      }
      return getOrCreateToken("GOVT_ID", match);
    }
  );

  // Indian Voter ID / EPIC ([A-Z]{3}\d{7}, excluding currencies & doc codes)
  redactedText = replaceRegexMatches(
    redactedText,
    /\b[A-Z]{3}\d{7}\b/g,
    (match, offset, fullText) => {
      if (NON_ID_THREE_LETTER_PREFIXES.has(match.slice(0, 3))) return match;
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("VOTER_ID", match);
    }
  );

  // Generic Labeled Government / National / Voter / Medicare / My Number / CKYC IDs
  redactedText = replaceRegexMatches(
    redactedText,
    /(?<=(?:National[ \t]*ID|Govt\.?[ \t]*ID|Government[ \t]*ID|Citizen[ \t]*ID|Emirates[ \t]*ID|Voter[ \t]*ID|EPIC|Medicare|My[ \t]*Number|Individual[ \t]*Number|CKYC|NINO|NRIC|FIN|CPF|DNI|NIE|Codice[ \t]*Fiscale|AHV|AVS|RG)(?:[ \t]*(?:No\.?|Number|Card|#))?[ \t]*[:\-][ \t]*)[A-Z0-9][A-Z0-9./ \t-]{5,20}[A-Z0-9]\b/gi,
    (match, offset, fullText) => {
      if (!/\d/.test(match) || hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("GOVT_ID", match);
    }
  );

  // 10. Phone Numbers (India, US/CA, UK, EU, JP, AU, CH, BR, SG, UAE, CN + International)
  redactedText = replaceRegexMatches(
    redactedText,
    /(?:\+\d{1,3}[-. \t]?(?:\(?\d{1,5}\)?[-. \t]?)?(?:\d{2,5}[-. \t]?){1,3}\d{2,5}\b|\(\d{2,4}\)[-. \t]?\d{3,5}[-. \t]?\d{4}\b|\b\d{3}[-. \t]\d{3}[-. \t]\d{4}\b|(?<=(?:Phone|Ph|Tel|Telephone|Mobile|Mob|Cell|Contact|WhatsApp|Fax)\.?(?:[ \t]*(?:No\.?|Number|#))?[ \t]*[:\-]?[ \t]*)(?:\+?\d{1,3}[-. \t]?)?(?:\(?\d{1,4}\)?[-. \t]?)?\d[\d \t.-]{6,14}\d\b|\b(?:\+91[-. \t]?)?[6-9]\d{4}[ \t.-]\d{5}\b|\b0[6-9]\d{9}\b|\b0\d{2,4}[-]\d{6,8}\b|\b(?:\+91)?[6-9]\d{9}\b|\b07\d{3}[ \t-]?\d{6}\b|\b04\d{2}[ \t-]?\d{3}[ \t-]?\d{3}\b|\b05[024568][ \t-]?\d{7}\b|\b0(?:[789]0|[1-9]\d{1,3})-\d{1,4}-\d{4}\b|\b1[3-9]\d{9}\b)/gi,
    (match, offset, fullText) => {
      if (hasFinancialContext(fullText, offset, match.length)) return match;
      return getOrCreateToken("PHONE", match);
    }
  );

  // =========================================================================
  // LAYER 2: Local NLP (`compromise`) + Contextual Loan-Role NER Pass
  // =========================================================================

  // A. Street & Residential Addresses (Global Postal + Keyword Anchored)
  redactedText = replaceRegexMatches(redactedText, CONTEXTUAL_ADDRESS_REGEX, (match) => {
    const trimmed = match.trim();
    if (/^(?:n\/a|none|not applicable|\[ADDRESS_\d+\])$/i.test(trimmed)) return match;
    return getOrCreateToken("ADDRESS", trimmed);
  });

  redactedText = replaceRegexMatches(redactedText, STREET_ADDRESS_REGEX, (match) =>
    getOrCreateToken("ADDRESS", match)
  );

  // B. Employer Names (context-anchored so lender terms remain clear)
  redactedText = replaceRegexMatches(redactedText, CONTEXTUAL_EMPLOYER_REGEX, (match) => {
    const trimmed = match.trim();
    if (/^(?:n\/a|none|self-employed|\[EMPLOYER_\d+\])$/i.test(trimmed)) return match;
    return getOrCreateToken("EMPLOYER", trimmed);
  });

  // C. Person Names (`compromise` NLP + role/honorific contextual NER)
  const doc = nlp(redactedText);
  const nlpPeople: string[] = doc.people().out("array");

  const candidateSet = new Set<string>();

  for (const rawName of nlpPeople) {
    const cleaned = rawName.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (isLikelyPersonCandidate(cleaned, false)) {
      candidateSet.add(cleaned);
    }
  }

  for (const match of redactedText.matchAll(new RegExp(CONTEXTUAL_PERSON_REGEX.source, "g"))) {
    const captured = match[1]?.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (captured && isLikelyPersonCandidate(captured, true)) {
      candidateSet.add(captured);
    }
  }

  for (const match of redactedText.matchAll(new RegExp(HONORIFIC_PERSON_REGEX.source, "g"))) {
    const captured = match[1]?.replace(/^[\s:.,-]+|[\s:.,-]+$/g, "").trim();
    if (captured && isLikelyPersonCandidate(captured, true)) {
      candidateSet.add(captured);
    }
  }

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
