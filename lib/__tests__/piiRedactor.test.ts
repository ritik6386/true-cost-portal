import test from "node:test";
import assert from "node:assert/strict";
import { redactPII, restorePII, isValidLuhn } from "../piiRedactor.ts";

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
