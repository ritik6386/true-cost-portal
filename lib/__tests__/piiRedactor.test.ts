import test from "node:test";
import assert from "node:assert/strict";
import {
  redactPII,
  restorePII,
  isValidLuhn,
  isValidIBAN,
  isValidChineseID,
  isValidSingaporeNRIC,
} from "../piiRedactor.ts";

test("Layer 1: isValidLuhn validates real card numbers and rejects random loan figures", () => {
  assert.strictEqual(isValidLuhn("4111 1111 1111 1111"), true);
  assert.strictEqual(isValidLuhn("4242-4242-4242-4242"), true);
  assert.strictEqual(isValidLuhn("4111111111111112"), false);
  assert.strictEqual(isValidLuhn("10000000000000"), false); // Starts with 1 & fails Luhn
  assert.strictEqual(isValidLuhn("500000"), false); // Too short
});

test("Layer 1: Redacts structured Indian & US financial PII cleanly", () => {
  const sampleContract = `
    PERSONAL LOAN AGREEMENT
    Borrower Email: rahul.sharma@example.com
    Secondary Contact: support.team@fintech.co.in
    Phone: +91 98765 43210
    US Contact: (555) 234-5678
    PAN Number: ABCDE1234F
    Aadhaar No: 2345 6789 0123
    IFSC Code: HDFC0001234
    SSN: 123-45-6789
    Card Reference: 4111-1111-1111-1111
    Bank Account No: 918273645510
    Loan ID: LN-99887766
  `;

  const result = redactPII(sampleContract);

  assert.ok(!result.redactedText.includes("rahul.sharma@example.com"));
  assert.ok(!result.redactedText.includes("+91 98765 43210"));
  assert.ok(!result.redactedText.includes("(555) 234-5678"));
  assert.ok(!result.redactedText.includes("ABCDE1234F"));
  assert.ok(!result.redactedText.includes("2345 6789 0123"));
  assert.ok(!result.redactedText.includes("HDFC0001234"));
  assert.ok(!result.redactedText.includes("123-45-6789"));
  assert.ok(!result.redactedText.includes("4111-1111-1111-1111"));
  assert.ok(!result.redactedText.includes("918273645510"));
  assert.ok(!result.redactedText.includes("LN-99887766"));

  assert.match(result.redactedText, /\[EMAIL_1\]/);
  assert.match(result.redactedText, /\[EMAIL_2\]/);
  assert.match(result.redactedText, /\[PHONE_1\]/);
  assert.match(result.redactedText, /\[PHONE_2\]/);
  assert.match(result.redactedText, /\[PAN_1\]/);
  assert.match(result.redactedText, /\[AADHAAR_1\]/);
  assert.match(result.redactedText, /\[IFSC_1\]/);
  assert.match(result.redactedText, /\[SSN_1\]/);
  assert.match(result.redactedText, /\[CARD_1\]/);
  assert.match(result.redactedText, /\[BANK_ACCOUNT_1\]/);
  assert.ok(result.totalRedacted >= 11);
});

test("Layer 2: Local NLP + contextual loan NER redacts Borrower, Co-Applicant, Address, and Employer", () => {
  const contract = `
    LOAN & CREDIT FACILITY AGREEMENT
    Borrower: Rajesh Kumar Sharma
    Co-Applicant: Priya Nair
    Witness: Johnathan Miller
    Residential Address: Flat 402, Sunshine Towers, MG Road, Bengaluru 560001
    Employer Name: Acme FinTech Systems Pvt Ltd

    Principal Amount: ₹5,00,000 (INR 500000)
    Interest Rate: 14.5% APR
    Loan Term: 60 months
    Lender: HDFC Bank Limited reserves the right to charge a Grant Date fee after Grace Period of 10 days starting April 15, 2026.
  `;

  const result = redactPII(contract);

  // Real PII scrubbed
  assert.ok(!result.redactedText.includes("Rajesh Kumar Sharma"), "Borrower name redacted");
  assert.ok(!result.redactedText.includes("Priya Nair"), "Co-applicant Indian name redacted");
  assert.ok(!result.redactedText.includes("Johnathan Miller"), "Witness name redacted");
  assert.ok(!result.redactedText.includes("Sunshine Towers"), "Street address redacted");
  assert.ok(!result.redactedText.includes("Acme FinTech Systems Pvt Ltd"), "Employer redacted");

  // Financial figures and legal/lender terms preserved cleanly
  assert.ok(result.redactedText.includes("₹5,00,000"), "Formatted INR principal preserved");
  assert.ok(result.redactedText.includes("INR 500000"), "Unformatted INR principal preserved");
  assert.ok(result.redactedText.includes("14.5% APR"), "APR preserved");
  assert.ok(result.redactedText.includes("60 months"), "Loan term preserved");
  assert.ok(result.redactedText.includes("HDFC Bank Limited"), "Lender bank preserved");
  assert.ok(result.redactedText.includes("Grant Date"), "Common financial word Grant preserved");
  assert.ok(result.redactedText.includes("Grace Period"), "Grace Period preserved");
  assert.ok(result.redactedText.includes("April 15, 2026"), "Month April preserved");
});

test("Protects large unformatted loan amounts from phone/card false positives", () => {
  const contract = `
    Borrower: Ananya Deshmukh
    Sanctioned Loan Amount: ₹1500000
    Maximum Exposure: USD 2500000.00
    EMI: 34500.50 per month
    Reference Contact: 9820198201
  `;

  const result = redactPII(contract);

  assert.ok(result.redactedText.includes("₹1500000"), "7-digit ₹ amount intact");
  assert.ok(result.redactedText.includes("USD 2500000.00"), "7-digit USD amount intact");
  assert.ok(!result.redactedText.includes("9820198201"), "Indian mobile phone redacted");
  assert.match(result.redactedText, /\[PHONE_1\]/);
});

test("Reversible redaction map restores placeholders identically on client", () => {
  const original = "Borrower: John Doe | Email: john@doe.org | PAN: ABCDE1234F";
  const { redactedText, redactionMap } = redactPII(original);

  assert.notStrictEqual(redactedText, original);
  assert.ok(!redactedText.includes("John Doe"));
  assert.ok(!redactedText.includes("john@doe.org"));

  const restored = restorePII(redactedText, redactionMap);
  assert.strictEqual(restored, original);
});

test("Multi-country checksums verify IBAN, Chinese Resident ID, and Singapore NRIC", () => {
  assert.strictEqual(isValidIBAN("DE89 3704 0044 0532 0130 00"), true);
  assert.strictEqual(isValidIBAN("GB29 NWBK 6016 1331 9268 19"), true);
  assert.strictEqual(isValidIBAN("CH93 0076 2011 6238 5295 7"), true);
  assert.strictEqual(isValidIBAN("AE07 0331 2345 6789 0123 456"), true);
  assert.strictEqual(isValidIBAN("DE00 3704 0044 0532 0130 00"), false);

  assert.strictEqual(isValidChineseID("11010519491231002X"), true);
  assert.strictEqual(isValidChineseID("110105194912310021"), false);

  assert.strictEqual(isValidSingaporeNRIC("S1234567D"), true);
  assert.strictEqual(isValidSingaporeNRIC("S1234567A"), false);
});

test("Redacts passports, govt IDs, tax IDs, IBANs, and phones across all 12 supported currency regions", () => {
  const multiCountryAgreement = `
    GLOBAL SYNDICATED LOAN SCHEDULE
    1. India (INR): Mobile 98765 43210, Alt 09876543210, Landline 022-23456789, Aadhaar 234567890123, PAN ABCDE1234F, Passport No: Z1234567, Voter ID: XWB1234567, DL-1420110012345
    2. USA (USD): SSN 123-45-6789, Passport: C01928374, Driver's License: D98765432, Routing No: 021000021, EIN: 12-3456789, Phone: +1-415-555-0199
    3. Eurozone (EUR): IBAN DE89 3704 0044 0532 0130 00, SWIFT: DEUTDEFFXXX, Phone: +49 30 901820
    4. UK (GBP): IBAN GB29 NWBK 6016 1331 9268 19, NINO: QQ 12 34 56 C, Sort Code: 20-00-00, Phone: 07700 900077
    5. Japan (JPY): My Number: 123456789012, Passport: TK1234567, Phone: 090-1234-5678
    6. Canada (CAD): SIN: 046-454-286, Transit No: 123456, Phone: (416) 555-0142
    7. Australia (AUD): TFN: 123456789, BSB: 062-000, Phone: 0412 345 678
    8. Switzerland (CHF): AHV: 756.1234.5678.90, IBAN CH93 0076 2011 6238 5295 7, Phone: +41 79 123 45 67
    9. Brazil (BRL): CPF: 529.982.247-25, CNPJ: 12.345.678/0001-95, Phone: +55 11 91234-5678
    10. Singapore (SGD): NRIC: S1234567D, Phone: +65 9123 4567
    11. UAE (AED): Emirates ID: 784-1990-1234567-1, IBAN AE07 0331 2345 6789 0123 456, Phone: 050 123 4567
    12. China (CNY): Resident ID: 11010519491231002X, Phone: 13812345678

    FINANCIAL TERMS (MUST NOT BE REDACTED):
    Principal Amount: INR 5000000
    Reference Currency Sums: USD 1250000, JPY 15000000, EUR 250000, GBP 180000, SGD 300000, AED 950000, CNY 800000, CHF 120000, BRL 400000
    APR: 11.75% over 48 months. Passport No: Not Applicable.
  `;

  const result = redactPII(multiCountryAgreement);
  const s = result.redactedText;

  // Verify sensitive PII tokens across all 12 countries were scrubbed
  const shouldBeScrubbed = [
    "98765 43210", "09876543210", "022-23456789", "234567890123", "ABCDE1234F", "Z1234567", "XWB1234567", "DL-1420110012345",
    "123-45-6789", "C01928374", "D98765432", "021000021", "12-3456789", "+1-415-555-0199",
    "DE89 3704 0044 0532 0130 00", "DEUTDEFFXXX", "+49 30 901820",
    "GB29 NWBK 6016 1331 9268 19", "QQ 12 34 56 C", "20-00-00", "07700 900077",
    "123456789012", "TK1234567", "090-1234-5678",
    "046-454-286", "123456", "(416) 555-0142",
    "123456789", "062-000", "0412 345 678",
    "756.1234.5678.90", "CH93 0076 2011 6238 5295 7", "+41 79 123 45 67",
    "529.982.247-25", "12.345.678/0001-95", "+55 11 91234-5678",
    "S1234567D", "+65 9123 4567",
    "784-1990-1234567-1", "AE07 0331 2345 6789 0123 456", "050 123 4567",
    "11010519491231002X", "13812345678",
  ];

  for (const raw of shouldBeScrubbed) {
    assert.ok(!s.includes(raw), `Expected sensitive value '${raw}' to be redacted, got:\n${s}`);
  }

  // Verify non-PII financial values & N/A phrases stayed untouched
  assert.ok(s.includes("INR 5000000"), "INR principal preserved");
  assert.ok(s.includes("USD 1250000"), "USD sum preserved");
  assert.ok(s.includes("JPY 15000000"), "JPY sum preserved");
  assert.ok(s.includes("EUR 250000"), "EUR sum preserved");
  assert.ok(s.includes("GBP 180000"), "GBP sum preserved");
  assert.ok(s.includes("SGD 300000"), "SGD sum preserved");
  assert.ok(s.includes("AED 950000"), "AED sum preserved");
  assert.ok(s.includes("CNY 800000"), "CNY sum preserved");
  assert.ok(s.includes("CHF 120000"), "CHF sum preserved");
  assert.ok(s.includes("BRL 400000"), "BRL sum preserved");
  assert.ok(s.includes("11.75% over 48 months"), "APR and tenure preserved");
  assert.ok(s.includes("Passport No: Not Applicable"), "Non-digit text after Passport label not falsely redacted");
});
