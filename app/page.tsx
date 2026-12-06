"use client";

import React, { useState, useEffect } from "react";
import {
  UploadCloud,
  ShieldCheck,
  Calculator,
  Lock,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  Sparkles,
  FileText,
  CheckCircle2,
  TrendingDown,
  Code2,
  Sun,
  Moon,
  Coins,
  ExternalLink,
  Eye,
  EyeOff,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  CurrencyConfig,
  SUPPORTED_CURRENCIES,
  formatCurrency,
  formatCompactCurrency,
  adaptSummaryCurrency,
} from "@/lib/currencies";
import {
  redactPII,
  restorePII,
  RedactionResult,
} from "@/lib/piiRedactor";
import { extractTextFromPDF } from "@/lib/pdfExtractor";
import { PiiPreviewModal } from "@/components/PiiPreviewModal";

export type { CurrencyConfig };
export {
  SUPPORTED_CURRENCIES,
  formatCurrency,
  formatCompactCurrency,
  adaptSummaryCurrency,
};

interface AnalysisResult {
  principal: number;
  apr: number;
  termMonths: number;
  currency?: string;
  currencySymbol?: string;
  gotchas: string[];
  plainEnglishSummary: string;
  totalPayback: number | "Error";
  schedule: {
    name: string;
    Interest: number;
    Principal: number;
    Remaining: number;
  }[];
}

/**
 * High-performance, lag-free Typewriter component.
 * Displays character-by-character reveals with a retro cyan/purple cursor.
 */
function TypewriterText({
  text,
  speed = 14,
  delay = 0,
  className = "",
  cursor = true,
}: {
  text: string;
  speed?: number;
  delay?: number;
  className?: string;
  cursor?: boolean;
}) {
  const [charCount, setCharCount] = useState(0);

  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    let current = 0;

    const startTimer = setTimeout(() => {
      timer = setInterval(() => {
        if (current < text.length) {
          current += 1;
          setCharCount(current);
        } else if (timer) {
          clearInterval(timer);
        }
      }, speed);
    }, delay);

    return () => {
      clearTimeout(startTimer);
      if (timer) clearInterval(timer);
    };
  }, [text, speed, delay]);

  const displayed = text.slice(0, charCount);
  const isDone = charCount >= text.length;

  return (
    <span className={className}>
      {displayed}
      {cursor && !isDone && (
        <span className="inline-block w-1.5 h-3.5 bg-cyan-400 dark:bg-cyan-300 animate-pulse ml-0.5 align-middle shadow-[0_0_8px_#22d3ee]" />
      )}
    </span>
  );
}

const SAMPLE_CONTRACT: AnalysisResult = {
  principal: 500000,
  apr: 14.5,
  termMonths: 60,
  currency: "INR",
  currencySymbol: "₹",
  gotchas: [
    "Foreclosure / Prepayment Penalty: 2.5% fee if settled in full before month 24.",
    "Surge Default Rate: APR surges to 24.00% p.a. immediately upon any 30-day late EMI.",
    "Mandatory Arbitration: Strips consumer court forum rights and requires private arbitration.",
  ],
  plainEnglishSummary:
    "This is a 5-year loan of ₹5,00,000 at a 14.5% APR. Over 60 months, you will pay ₹2,06,455 in interest alone, bringing your total payback to ₹7,06,455 with a monthly payment of ₹11,774.",
  totalPayback: 706455,
  schedule: [
    { name: "Year 1", Interest: 68195, Principal: 73096, Remaining: 426904 },
    { name: "Year 2", Interest: 123694, Principal: 157597, Remaining: 342403 },
    { name: "Year 3", Interest: 165084, Principal: 256207, Remaining: 243793 },
    { name: "Year 4", Interest: 193240, Principal: 368051, Remaining: 131949 },
    { name: "Year 5", Interest: 206455, Principal: 500000, Remaining: 0 },
  ],
};

export default function Home() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [selectedCurrency, setSelectedCurrency] = useState<string>("INR");
  const [isMounted, setIsMounted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isCurrencyInfoOpen, setIsCurrencyInfoOpen] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string>("Initializing forensic audit...");
  const [redactionResult, setRedactionResult] = useState<RedactionResult | null>(null);
  const [scrubbedTextDraft, setScrubbedTextDraft] = useState<string>("");
  const [reviewBeforeSend, setReviewBeforeSend] = useState<boolean>(false);
  const [piiModalMode, setPiiModalMode] = useState<"pre-analyze" | "inspect" | null>(null);
  const [restoreLocalPii, setRestoreLocalPii] = useState<boolean>(false);
  const [pendingScannedFile, setPendingScannedFile] = useState<File | null>(null);

  // Synchronize theme with localStorage and root DOM (Primary: Light Mode, Primary Currency: INR)
  useEffect(() => {
    setIsMounted(true);
    const saved = localStorage.getItem("truecost_theme") as "light" | "dark" | null;
    const initialTheme = saved || "light"; // Primary mode is Light (Daylight)

    setTheme(initialTheme);
    if (initialTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    const savedCurr = localStorage.getItem("truecost_currency");
    if (savedCurr && SUPPORTED_CURRENCIES.some((c) => c.code === savedCurr)) {
      setSelectedCurrency(savedCurr);
    } else {
      setSelectedCurrency("INR"); // Primary calculation currency is INR
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    localStorage.setItem("truecost_theme", nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const handleCurrencyChange = (newCode: string) => {
    setSelectedCurrency(newCode);
    localStorage.setItem("truecost_currency", newCode);
  };

  const applyAuditResult = (result: AnalysisResult) => {
    setAnalysis(result);
    if (result.currency) {
      const found = SUPPORTED_CURRENCIES.find(
        (c) => c.code.toUpperCase() === String(result.currency).toUpperCase()
      );
      if (found) {
        handleCurrencyChange(found.code);
      }
    }
  };

  const executeAuditRequest = async (
    streamEndpoint: string,
    fallbackEndpoint: string,
    createInit: () => RequestInit
  ) => {
    let completedResult: AnalysisResult | null = null;
    let streamFailed = false;
    let streamErrorDetail: string | null = null;

    try {
      const response = await fetch(streamEndpoint, createInit());

      if (!response.ok || !response.body) {
        streamFailed = true;
      } else {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pendingChunk = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          pendingChunk += decoder.decode(value, { stream: true });
          const lines = pendingChunk.split("\n\n");
          pendingChunk = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;

            const jsonPayload = trimmed.replace(/^data:\s*/, "");
            let parsedEvent: { type?: string; message?: string; data?: AnalysisResult } | null = null;
            try {
              parsedEvent = JSON.parse(jsonPayload);
            } catch {
              continue;
            }

            if (parsedEvent?.type === "status" && parsedEvent.message) {
              setStreamStatus(parsedEvent.message);
            } else if (parsedEvent?.type === "complete" && parsedEvent.data) {
              completedResult = parsedEvent.data;
              applyAuditResult(completedResult);
            } else if (parsedEvent?.type === "error") {
              streamErrorDetail = parsedEvent.message || "Streaming analysis failed.";
              streamFailed = true;
              break;
            }
          }
          if (streamFailed) break;
        }
      }
    } catch (streamErr) {
      console.warn("Streaming connection error, falling back to standard API:", streamErr);
      streamFailed = true;
    }

    if (!completedResult || streamFailed) {
      setStreamStatus("Connecting to standard analysis engine...");
      let fallbackRes: Response;
      try {
        fallbackRes = await fetch(fallbackEndpoint, createInit());
      } catch (networkErr: unknown) {
        if (streamErrorDetail) {
          throw new Error(streamErrorDetail);
        }
        throw networkErr;
      }

      if (!fallbackRes.ok) {
        let errDetail = `HTTP ${fallbackRes.status} (${fallbackRes.statusText || "Server Error"})`;
        try {
          const errorData = await fallbackRes.json();
          errDetail = errorData.error || errorData.detail || errDetail;
        } catch {
          const rawText = await fallbackRes.text().catch(() => "");
          if (rawText) errDetail += `: ${rawText.slice(0, 150)}`;
        }

        if (fallbackRes.status === 504 || fallbackRes.status === 502) {
          throw new Error(
            `Backend waking up or timed out (${errDetail}). If your Render service was idle, it may take 45-60s to wake up on the free tier. Please retry in a moment.`
          );
        } else if (fallbackRes.status === 404) {
          throw new Error(
            `Backend route not found (404). Ensure your latest backend with ${fallbackEndpoint} is deployed on Render and BACKEND_URL in Vercel has no trailing slash.`
          );
        } else {
          throw new Error(errDetail);
        }
      }

      const fallbackData = (await fallbackRes.json()) as AnalysisResult;
      applyAuditResult(fallbackData);
    }
  };

  const formatAuditError = (err: unknown): string => {
    let message =
      err instanceof Error
        ? err.message
        : "Analysis failed. Please check your PDF and try again.";

    if (message.includes("Failed to fetch") || message.includes("NetworkError")) {
      message =
        "Network Error: Unable to reach backend server. Ensure FastAPI is running on port 8000 locally (npm.cmd run dev:all) or check your Vercel BACKEND_URL & active Render service.";
    }
    return message;
  };

  const analyzeScrubbedText = async (scrubbedText: string, redactedCount: number) => {
    setLoading(true);
    setAnalysis(null);
    setError(null);
    setPiiModalMode(null);
    setPendingScannedFile(null);
    setStreamStatus(
      redactedCount > 0
        ? `Redacted ${redactedCount} PII item${redactedCount === 1 ? "" : "s"} locally • Auditing scrubbed contract...`
        : "Zero PII found • Auditing scrubbed text in volatile RAM..."
    );

    try {
      await executeAuditRequest("/api/analyze/text/stream", "/api/analyze/text", () => ({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: scrubbedText }),
      }));
    } catch (err: unknown) {
      const formatted = formatAuditError(err);
      console.warn("Scrubbed text analysis failed:", formatted);
      setError(formatted);
      setAnalysis(null);
    } finally {
      setLoading(false);
    }
  };

  const handleProceedScannedVision = async () => {
    if (!pendingScannedFile) return;
    const file = pendingScannedFile;

    setLoading(true);
    setAnalysis(null);
    setError(null);
    setRedactionResult(null);
    setPendingScannedFile(null);
    setStreamStatus("Running Multimodal Vision audit on scanned PDF in volatile RAM...");

    try {
      await executeAuditRequest("/api/analyze/stream", "/api/analyze", () => {
        const formData = new FormData();
        formData.append("file", file);
        return { method: "POST", body: formData };
      });
    } catch (err: unknown) {
      const formatted = formatAuditError(err);
      console.warn("Vision PDF analysis failed:", formatted);
      setError(formatted);
      setAnalysis(null);
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    if (!file) return;

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please upload a valid PDF document.");
      return;
    }

    setLoading(true);
    setAnalysis(null);
    setError(null);
    setFileName(file.name);
    setRedactionResult(null);
    setScrubbedTextDraft("");
    setRestoreLocalPii(false);
    setPendingScannedFile(null);
    setStreamStatus("Extracting PDF text & running 2-layer local PII redaction in browser...");

    try {
      const extracted = await extractTextFromPDF(file);

      if (!extracted.isDigital) {
        // Scanned / image-only PDF: pause and ask before transmitting raw PDF images
        setPendingScannedFile(file);
        setLoading(false);
        return;
      }

      const scrubbed = redactPII(extracted.text);
      setRedactionResult(scrubbed);
      setScrubbedTextDraft(scrubbed.redactedText);

      if (reviewBeforeSend) {
        setLoading(false);
        setPiiModalMode("pre-analyze");
        return;
      }

      await analyzeScrubbedText(scrubbed.redactedText, scrubbed.totalRedacted);
    } catch (err: unknown) {
      const formatted = formatAuditError(err);
      console.warn("Local extraction or analysis failed:", formatted);
      setError(formatted);
      setAnalysis(null);
      setLoading(false);
    }
  };

  const handleSample = () => {
    setLoading(true);
    setError(null);
    setFileName("Sample-Auto-Loan-Agreement.pdf");
    setRedactionResult(null);
    setRestoreLocalPii(false);
    setPendingScannedFile(null);
    setStreamStatus("Scanning loan agreement & decompiling repayment schedule in volatile RAM...");

    setTimeout(() => {
      setAnalysis(SAMPLE_CONTRACT);
      setSelectedCurrency("INR");
      setLoading(false);
    }, 1400);
  };

  const handleReset = () => {
    setAnalysis(null);
    setError(null);
    setFileName(null);
    setRedactionResult(null);
    setScrubbedTextDraft("");
    setPiiModalMode(null);
    setRestoreLocalPii(false);
    setPendingScannedFile(null);
    setLoading(false);
  };

  const isDark = theme === "dark";

  return (
    <div className="relative min-h-screen xl:h-screen xl:overflow-hidden bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 font-sans selection:bg-blue-500/20 dark:selection:bg-cyan-500/30 selection:text-blue-900 dark:selection:text-cyan-200 transition-colors duration-300 flex flex-col justify-between">
      {/* Ambient Glow & Grid Accents */}
      <div
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        aria-hidden="true"
      >
        {isDark ? (
          <>
            <div className="absolute -top-32 left-1/4 w-[500px] h-[350px] bg-purple-600/12 rounded-full blur-[140px]" />
            <div className="absolute top-20 right-1/4 w-[450px] h-[300px] bg-cyan-500/10 rounded-full blur-[130px]" />
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[600px] h-[350px] bg-purple-900/10 rounded-full blur-[160px]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#27272a12_1px,transparent_1px),linear-gradient(to_bottom,#27272a12_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_80%_60%_at_50%_15%,#000_60%,transparent_100%)]" />
          </>
        ) : (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,rgba(37,99,235,0.08),rgba(255,255,255,0))]" />
            <div className="absolute top-10 right-1/3 w-[450px] h-[250px] bg-blue-100/50 rounded-full blur-[120px]" />
          </>
        )}
      </div>

      {/* Top Navigation Header (Exact h-14 box model) */}
      <header className="w-full shrink-0 border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/85 dark:bg-zinc-950/80 backdrop-blur-xl z-50 transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-5 h-14 flex items-center justify-between">
          {/* Brand Logo & Name */}
          <div className="flex items-center gap-2.5">
            <div
              className={`size-8 rounded-xl flex items-center justify-center transition-all duration-300 ${
                isDark
                  ? "bg-gradient-to-br from-purple-500/20 via-zinc-900 to-cyan-500/20 border border-purple-500/40 text-cyan-400 shadow-[0_0_12px_rgba(168,85,247,0.25)]"
                  : "bg-blue-600 text-white shadow-sm shadow-blue-500/20"
              }`}
            >
              <TrendingDown size={16} strokeWidth={2.2} />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                True Cost Portal
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border transition-colors ${
                  isDark
                    ? "bg-cyan-950/60 border-cyan-800/60 text-cyan-300"
                    : "bg-blue-50 border-blue-200/70 text-blue-700"
                }`}
              >
                v1.2
              </span>
            </div>
          </div>

          {/* Privacy Indicator, Multi-Currency Info, Theme Toggle, & GitHub */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className={`hidden md:inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono font-semibold border transition-colors ${
                isDark
                  ? "bg-zinc-900/80 border-zinc-800 text-zinc-300"
                  : "bg-slate-100 border-slate-200 text-slate-700"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  isDark
                    ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse"
                    : "bg-emerald-500"
                }`}
              />
              <span>100% IN-MEMORY AUDIT</span>
            </div>

            {/* Multi-Currency Interactive Info Pill & Modal / Popover */}
            {isMounted && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsCurrencyInfoOpen((prev) => !prev)}
                  title="Multi-Currency Support & Automatic Detection"
                  aria-label="Multi-Currency Support Information"
                  className={`size-8 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-200 cursor-pointer border shadow-sm ${
                    isDark
                      ? isCurrencyInfoOpen
                        ? "bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                        : "bg-zinc-900 hover:bg-zinc-800 text-cyan-400 border-zinc-800 hover:border-cyan-500/50 hover:shadow-[0_0_12px_rgba(6,182,212,0.25)]"
                      : isCurrencyInfoOpen
                      ? "bg-blue-100 text-blue-700 border-blue-400 shadow-blue-500/20 shadow-md"
                      : "bg-slate-100 hover:bg-slate-200/90 text-blue-600 border-slate-200 hover:border-blue-300"
                  }`}
                >
                  <span className="font-serif italic font-black text-sm select-none leading-none">
                    i
                  </span>
                </button>

                <AnimatePresence>
                  {isCurrencyInfoOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setIsCurrencyInfoOpen(false)}
                      />

                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -6 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className={`absolute right-0 top-11 z-50 w-72 sm:w-80 p-4 rounded-2xl border shadow-xl backdrop-blur-xl ${
                          isDark
                            ? "bg-zinc-900/95 border-zinc-800 text-zinc-200 shadow-[0_10px_35px_rgba(0,0,0,0.6),0_0_20px_rgba(6,182,212,0.15)]"
                            : "bg-white/95 border-slate-200/90 text-slate-800 shadow-xl shadow-slate-300/40"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`size-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isDark
                                ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                                : "bg-blue-50 text-blue-600 border border-blue-200/70"
                            }`}
                          >
                            <Coins size={16} />
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                                Multi-Currency Support
                              </h4>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full border ${
                                  isDark
                                    ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/60"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                Auto-Detect
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 dark:text-zinc-300 mt-1.5 leading-relaxed font-medium">
                              This portal automatically detects and standardizes contract currencies (e.g. ₹ INR, $ USD, € EUR, £ GBP, ¥ JPY) directly from your uploaded loan document.
                            </p>
                          </div>
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Theme Toggle Button */}
            {isMounted && (
              <button
                id="theme-toggle-btn"
                onClick={toggleTheme}
                aria-label="Toggle Light/Dark Theme"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all duration-200 cursor-pointer ${
                  isDark
                    ? "bg-zinc-900 hover:bg-zinc-800 text-amber-300 border-zinc-800 shadow-[0_0_12px_rgba(251,191,36,0.15)]"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                }`}
              >
                {isDark ? (
                  <>
                    <Sun size={13} className="text-amber-400" />
                    <span className="hidden sm:inline">Light</span>
                  </>
                ) : (
                  <>
                    <Moon size={13} className="text-indigo-600" />
                    <span className="hidden sm:inline">Dark</span>
                  </>
                )}
              </button>
            )}

            {/* GitHub Link */}
            <a
              href="https://github.com/ritik6386/true-cost-portal"
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all duration-200 ${
                isDark
                  ? "text-zinc-300 bg-zinc-900/90 hover:bg-zinc-800 hover:text-white border-zinc-800/90"
                  : "text-slate-700 bg-white hover:bg-slate-100 border-slate-200 shadow-sm"
              }`}
            >
              <Code2
                size={13}
                className={isDark ? "text-purple-400" : "text-blue-600"}
              />
              <span className="hidden sm:inline">GitHub</span>
              <ExternalLink size={10} className="text-slate-400 ml-0.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Single-Viewport Geometric Layout Container */}
      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-2 sm:py-3 flex-1 flex flex-col justify-center min-h-0">
        {loading ? (
          /* ==========================================================
             VIEW C: Modern Circular Orbit Loading Screen
             Minimalist geometric radial spinner with live typewriter status
             ========================================================== */
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3 }}
            className="w-full max-w-lg mx-auto p-8 sm:p-10 rounded-3xl border shadow-2xl backdrop-blur-xl flex flex-col items-center justify-center text-center my-auto transition-all"
            style={{
              backgroundColor: isDark ? "rgba(9, 9, 11, 0.85)" : "rgba(255, 255, 255, 0.95)",
              borderColor: isDark ? "rgba(168, 85, 247, 0.3)" : "rgba(219, 234, 254, 1)",
              boxShadow: isDark ? "0 0 50px rgba(168,85,247,0.15)" : "0 20px 45px rgba(37,99,235,0.08)",
            }}
          >
            {/* Concentric Neon Radial Orbit Spinner */}
            <div className="relative size-28 sm:size-32 flex items-center justify-center mb-6">
              {/* Outer Glow Halo */}
              <div
                className={`absolute inset-0 rounded-full blur-xl opacity-40 transition-all ${
                  isDark ? "bg-cyan-500" : "bg-blue-400"
                }`}
              />

              {/* Outer Counter-Clockwise Orbit Ring */}
              <div
                className={`absolute inset-0 rounded-full border-2 border-dashed animate-spin ${
                  isDark
                    ? "border-purple-500/40 border-t-purple-400"
                    : "border-blue-200 border-t-blue-500"
                }`}
                style={{ animationDuration: "6s", animationDirection: "reverse" }}
              />

              {/* Inner High-Speed Ring */}
              <div
                className={`absolute inset-2 rounded-full border-2 border-transparent animate-spin ${
                  isDark
                    ? "border-t-cyan-400 border-r-cyan-400/30"
                    : "border-t-blue-600 border-r-blue-400/40"
                }`}
                style={{ animationDuration: "1.2s" }}
              />

              {/* Center Core Badge */}
              <div
                className={`size-14 sm:size-16 rounded-2xl flex items-center justify-center shadow-lg transition-transform ${
                  isDark
                    ? "bg-zinc-950 border border-purple-500/40 text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.35)]"
                    : "bg-blue-50 text-blue-600 border border-blue-200 shadow-blue-500/10"
                }`}
              >
                <Sparkles size={24} className="animate-pulse" />
              </div>
            </div>

            {/* Document Target & Live Typewriter Status */}
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight mb-1">
              Auditing Contract Parameters
            </h3>

            {fileName && (
              <p className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-200 mb-4 px-3.5 py-1 rounded-full border border-slate-300 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-900 inline-block truncate max-w-[280px]">
                {fileName}
              </p>
            )}

            {redactionResult && (
              <div className="mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck size={13} />
                <span>
                  Redacted {redactionResult.totalRedacted} PII item
                  {redactionResult.totalRedacted === 1 ? "" : "s"} locally before sending
                </span>
              </div>
            )}

            {/* Single Clean Typewriter Stream Status */}
            <div
              className={`w-full p-4 rounded-2xl border text-sm font-semibold leading-relaxed min-h-[56px] flex items-center justify-center ${
                isDark
                  ? "bg-zinc-950/80 border-zinc-700 text-zinc-100"
                  : "bg-slate-50 border-slate-300 text-slate-900"
              }`}
            >
              <TypewriterText
                text={streamStatus}
                speed={14}
                delay={50}
              />
            </div>
          </motion.div>
        ) : !analysis ? (
          /* ==========================================================
             VIEW A: Pre-Analysis Compact Viewport (Hero + Uploader + Feature Grid)
             Fits 100% within 1080p and 900p displays with 0 scroll needed
             ========================================================== */
          <div className="flex flex-col items-center justify-between gap-3 sm:gap-4 my-auto">
            {/* Compressed Hero Headline Box */}
            <div className="text-center max-w-2xl">
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium mb-2 border transition-all ${
                  isDark
                    ? "bg-zinc-900/90 text-purple-300 border-purple-500/30 font-mono shadow-[0_0_15px_rgba(168,85,247,0.15)]"
                    : "bg-blue-50 text-blue-700 border-blue-200/80 shadow-sm"
                }`}
              >
                <Sparkles
                  size={12}
                  className={isDark ? "text-cyan-400" : "text-blue-600"}
                />
                <span>
                  {isDark
                    ? "ZERO-KNOWLEDGE LOAN AUDIT"
                    : "AI-Powered Financial Audit"}
                </span>
              </motion.div>

              <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                Expose the{" "}
                {isDark ? (
                  <span className="bg-gradient-to-r from-purple-400 via-purple-300 to-cyan-400 bg-clip-text text-transparent drop-shadow-[0_0_25px_rgba(168,85,247,0.3)]">
                    True Cost of Loans.
                  </span>
                ) : (
                  <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                    True Cost of Loans.
                  </span>
                )}
              </h1>

              <p className="text-xs sm:text-sm text-slate-700 dark:text-zinc-300 mt-2 max-w-lg mx-auto leading-normal font-medium">
                Upload any credit agreement or loan PDF to reverse-engineer predatory APR compounding and reveal hidden costs.
              </p>
            </div>

            {/* Geometric Compact Dropzone Box */}
            <div className="w-full max-w-xl">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files[0];
                  if (dropped) handleFile(dropped);
                }}
                className={`group relative rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all duration-200 overflow-hidden cursor-pointer ${
                  isDark
                    ? isDragging
                      ? "border-cyan-400 bg-cyan-950/25 shadow-[0_0_40px_rgba(6,182,212,0.35)] scale-[1.01]"
                      : "border-zinc-850 bg-zinc-900/50 hover:border-cyan-400/80 hover:bg-zinc-900/70 hover:shadow-[0_0_25px_rgba(6,182,212,0.2)] backdrop-blur-xl"
                    : isDragging
                    ? "border-blue-600 bg-blue-50/70 shadow-md scale-[1.01]"
                    : "border-slate-300 bg-white hover:border-blue-500 hover:shadow-md shadow-sm"
                }`}
                onClick={() => document.getElementById("file-upload")?.click()}
              >
                <input
                  type="file"
                  id="file-upload"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = "";
                    if (selected) handleFile(selected);
                  }}
                />

                <div className="flex flex-col items-center justify-center space-y-3">
                  <div
                    className={`size-12 rounded-xl flex items-center justify-center transition-all duration-200 ${
                      isDark
                        ? isDragging
                          ? "bg-gradient-to-br from-purple-600 to-cyan-500 text-white scale-105 shadow-[0_0_20px_rgba(6,182,212,0.5)]"
                          : "bg-zinc-950/90 border border-purple-500/30 text-cyan-400 shadow-[0_0_15px_rgba(168,85,247,0.2)] group-hover:border-cyan-400/60"
                        : isDragging
                        ? "bg-blue-600 text-white scale-105 shadow-md shadow-blue-500/20"
                        : "bg-blue-50 text-blue-600 group-hover:bg-blue-100 shadow-sm"
                    }`}
                  >
                    <UploadCloud size={24} strokeWidth={1.9} />
                  </div>

                  <div>
                    <p className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                      Click or drag PDF to analyze
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-300 mt-1 font-medium">
                      Evaluated 100% in volatile RAM. Never stored on disk.
                    </p>
                    {fileName && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200">
                        <FileText size={12} className={isDark ? "text-cyan-400" : "text-blue-600"} />
                        <span className="truncate max-w-[220px]">{fileName}</span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div
                    className="pt-1 flex flex-row items-center justify-center gap-3 z-10"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      id="select-document-btn"
                      className={`px-5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 disabled:opacity-50 ${
                        isDark
                          ? "bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-400 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)]"
                          : "bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20"
                      }`}
                      onClick={() =>
                        document.getElementById("file-upload")?.click()
                      }
                      disabled={loading}
                    >
                      <FileText size={14} />
                      <span>Select PDF</span>
                    </button>

                    {!analysis && !loading && (
                      <button
                        id="sample-demo-btn"
                        className={`px-4 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                          isDark
                            ? "border border-zinc-800 hover:border-zinc-700 bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300"
                            : "border border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-100 text-slate-700 shadow-sm"
                        }`}
                        onClick={handleSample}
                      >
                        <span>Try Sample</span>
                        <ArrowRight size={13} className={isDark ? "text-cyan-400" : "text-slate-500"} />
                      </button>
                    )}
                  </div>

                  {/* Zero-Cost Local PII Scrubbing & Preview Toggle */}
                  <div
                    className="pt-2 flex flex-wrap items-center justify-center gap-2 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono font-semibold border ${
                        isDark
                          ? "bg-emerald-950/50 border-emerald-500/35 text-emerald-300"
                          : "bg-emerald-50 border-emerald-200 text-emerald-700"
                      }`}
                    >
                      <ShieldCheck size={12} />
                      <span>Local PII Redactor Ready (Regex + NLP)</span>
                    </span>

                    <label
                      htmlFor="review-scrubbed-toggle"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold cursor-pointer select-none transition-colors ${
                        reviewBeforeSend
                          ? isDark
                            ? "bg-cyan-950/70 border-cyan-500/50 text-cyan-200"
                            : "bg-blue-50 border-blue-300 text-blue-800"
                          : isDark
                          ? "bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-600"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <input
                        id="review-scrubbed-toggle"
                        type="checkbox"
                        checked={reviewBeforeSend}
                        onChange={(e) => setReviewBeforeSend(e.target.checked)}
                        className="accent-emerald-500 size-3 rounded cursor-pointer"
                      />
                      <span>Preview Redacted Text before Analyze</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Scanned / Non-Digital PDF Privacy Guard Banner */}
            {pendingScannedFile && (
              <div
                className={`w-full max-w-xl p-4 rounded-2xl border flex flex-col gap-2.5 text-xs ${
                  isDark
                    ? "bg-amber-950/35 border-amber-500/40 text-amber-100"
                    : "bg-amber-50 border-amber-300 text-amber-950"
                }`}
                role="alert"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="size-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      Scanned Image PDF Detected ({pendingScannedFile.name})
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed font-medium">
                      No embedded text layer was found locally in your browser, so local text-level PII redaction cannot mask names or IDs inside flat images.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingScannedFile(null)}
                    className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                      isDark
                        ? "bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                        : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleProceedScannedVision}
                    className="px-3 py-1.5 rounded-lg font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                  >
                    Proceed with Multimodal Vision
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div
                className="w-full max-w-xl p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-700 dark:text-red-300 flex items-center gap-2.5 text-xs"
                role="alert"
              >
                <AlertTriangle className="size-4 text-red-500 shrink-0" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            {/* Compact 3-Column Geometric Feature Shelf */}
            <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-3 gap-3">
              <div
                className={`rounded-xl p-3.5 border transition-all ${
                  isDark
                    ? "bg-zinc-900/40 border-zinc-800/80"
                    : "bg-white border-slate-200/80 shadow-xs"
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div
                    className={`size-6 rounded-md flex items-center justify-center ${
                      isDark
                        ? "bg-cyan-950/70 text-cyan-400"
                        : "bg-emerald-50 text-emerald-600"
                    }`}
                  >
                    <ShieldCheck size={14} />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    In-Memory Enclave
                  </h3>
                </div>
                <p className="text-xs text-slate-700 dark:text-zinc-300 leading-snug font-medium">
                  Processed in volatile RAM. No server logs, zero disk persistence.
                </p>
              </div>

              <div
                className={`rounded-xl p-3.5 border transition-all ${
                  isDark
                    ? "bg-zinc-900/40 border-zinc-800/80"
                    : "bg-white border-slate-200/80 shadow-xs"
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div
                    className={`size-6 rounded-md flex items-center justify-center ${
                      isDark
                        ? "bg-purple-950/70 text-purple-400"
                        : "bg-blue-50 text-blue-600"
                    }`}
                  >
                    <Calculator size={14} />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Deterministic Math
                  </h3>
                </div>
                <p className="text-xs text-slate-700 dark:text-zinc-300 leading-snug font-medium">
                  Zero AI hallucination on numbers; exact amortization formulas verify real APR.
                </p>
              </div>

              <div
                className={`rounded-xl p-3.5 border transition-all ${
                  isDark
                    ? "bg-zinc-900/40 border-zinc-800/80"
                    : "bg-white border-slate-200/80 shadow-xs"
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div
                    className={`size-6 rounded-md flex items-center justify-center ${
                      isDark
                        ? "bg-cyan-950/70 text-cyan-400"
                        : "bg-indigo-50 text-indigo-600"
                    }`}
                  >
                    <Lock size={14} />
                  </div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Open Source & Verifiable
                  </h3>
                </div>
                <p className="text-xs text-slate-700 dark:text-zinc-300 leading-snug font-medium">
                  Transparent architecture. Review parsing routines or self-host on GitHub.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* ==========================================================
             VIEW B: Post-Analysis Unified Geometric Dashboard
             Two-column split view fitting completely within 1 viewport height
             ========================================================== */
          <div className="w-full flex flex-col justify-between h-full gap-2.5 my-auto">
            {/* Top Toolbar Strip (Height: 38px) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2
                  size={16}
                  className={isDark ? "text-cyan-400" : "text-blue-600"}
                />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Contract Audit Overview
                </h2>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                    isDark
                      ? "bg-zinc-900 border-zinc-800 text-cyan-300"
                      : "bg-blue-50 border-blue-200 text-blue-700"
                  }`}
                >
                  Detected: {selectedCurrency}
                </span>

                {redactionResult && (
                  <button
                    type="button"
                    id="preview-redacted-text-btn"
                    onClick={() => setPiiModalMode("inspect")}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full border cursor-pointer transition-colors ${
                      isDark
                        ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                    }`}
                  >
                    <ShieldCheck size={12} />
                    <span>
                      Redacted {redactionResult.totalRedacted} PII item
                      {redactionResult.totalRedacted === 1 ? "" : "s"} locally • Preview Scrubbed Text
                    </span>
                  </button>
                )}

                {redactionResult && redactionResult.totalRedacted > 0 && (
                  <button
                    type="button"
                    id="restore-local-pii-btn"
                    onClick={() => setRestoreLocalPii((prev) => !prev)}
                    title="Toggle local placeholder restoration inside your browser only"
                    className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md border cursor-pointer transition-colors ${
                      restoreLocalPii
                        ? isDark
                          ? "bg-amber-950/60 border-amber-500/40 text-amber-200"
                          : "bg-amber-50 border-amber-300 text-amber-800"
                        : isDark
                        ? "bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {restoreLocalPii ? <EyeOff size={11} /> : <Eye size={11} />}
                    <span>{restoreLocalPii ? "Re-mask PII" : "Restore Local PII"}</span>
                  </button>
                )}
              </div>

              <button
                onClick={handleReset}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer border ${
                  isDark
                    ? "text-zinc-300 hover:text-white bg-zinc-900 border-zinc-800 hover:border-zinc-700"
                    : "text-slate-700 hover:text-slate-900 bg-white border-slate-200 hover:bg-slate-50 shadow-xs"
                }`}
              >
                <RotateCcw size={12} />
                <span>Audit Another</span>
              </button>
            </div>

            {/* Split Screen 2-Column Geometric Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1 min-h-0 items-stretch">
              {/* LEFT COLUMN: Metric Cards & Predatory Clauses (5 cols) */}
              <div className="lg:col-span-5 flex flex-col gap-3 justify-between">
                {/* The Final Bill Hero Metric Card */}
                <div
                  className={`rounded-2xl p-4 sm:p-5 border flex flex-col justify-between transition-all ${
                    isDark
                      ? "bg-zinc-900/90 border-cyan-500/30 shadow-[0_0_25px_rgba(6,182,212,0.12)] backdrop-blur-md"
                      : "bg-slate-900 text-white border-slate-800 shadow-md"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                      <span className="text-xs font-bold text-slate-200">
                        The Final Bill
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold border ${
                          isDark
                            ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                            : "bg-blue-500/20 text-blue-400 border-blue-500/30"
                        }`}
                      >
                        {analysis.apr}% APR
                      </span>
                    </div>

                    <div className="my-3">
                      <span className="text-[11px] uppercase tracking-wider text-slate-300 font-mono font-semibold">
                        Total Amount You Pay Back
                      </span>
                      <p
                        className={`text-2xl sm:text-3xl font-extrabold mt-0.5 font-mono tracking-tight ${
                          isDark
                            ? "text-transparent bg-clip-text bg-gradient-to-r from-white via-cyan-100 to-cyan-400"
                            : "text-white"
                        }`}
                      >
                        {formatCurrency(analysis.totalPayback, selectedCurrency)}
                      </p>
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed min-h-[34px] font-medium">
                      <TypewriterText
                        text={
                          restoreLocalPii && redactionResult
                            ? restorePII(
                                adaptSummaryCurrency(analysis.plainEnglishSummary, selectedCurrency),
                                redactionResult.redactionMap
                              )
                            : adaptSummaryCurrency(analysis.plainEnglishSummary, selectedCurrency)
                        }
                        speed={12}
                        delay={100}
                      />
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-slate-800/80 text-xs font-mono">
                    <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700">
                      <span className="text-slate-300 block text-[11px] font-semibold">Principal</span>
                      <span className="font-bold text-slate-100 text-xs sm:text-sm">
                        {typeof analysis.principal === "number"
                          ? formatCurrency(analysis.principal, selectedCurrency)
                          : "N/A"}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700">
                      <span className="text-slate-300 block text-[11px] font-semibold">Loan Term</span>
                      <span className="font-bold text-slate-100 text-xs sm:text-sm">
                        {analysis.termMonths} Months
                      </span>
                    </div>
                  </div>
                </div>

                {/* Predatory Gotchas Card */}
                <div
                  className={`rounded-2xl p-4 sm:p-5 border flex-1 flex flex-col justify-between transition-all ${
                    isDark
                      ? "bg-zinc-900/70 border-purple-500/30 shadow-[0_0_20px_rgba(168,85,247,0.1)] backdrop-blur-md"
                      : "bg-white border-red-200/80 shadow-xs"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <AlertTriangle
                        size={15}
                        className={isDark ? "text-purple-400" : "text-red-600"}
                      />
                      <h3
                        className={`font-bold text-xs sm:text-sm ${
                          isDark ? "text-white" : "text-red-800"
                        }`}
                      >
                        Hidden Traps & Predatory Terms
                      </h3>
                    </div>

                    <ul className="space-y-2 mt-2">
                      {(analysis.gotchas ?? []).slice(0, 3).map((gotcha, index) => {
                        const displayGotcha =
                          restoreLocalPii && redactionResult
                            ? restorePII(gotcha, redactionResult.redactionMap)
                            : gotcha;
                        return (
                        <li
                          key={index}
                          className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-800 dark:text-zinc-100 leading-snug font-medium"
                        >
                          <span
                            className={`size-4 rounded-md font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5 ${
                              isDark
                                ? "bg-purple-500/25 text-purple-200 border border-purple-500/50 font-bold"
                                : "bg-red-100 text-red-700 font-bold"
                            }`}
                          >
                            0{index + 1}
                          </span>
                          <span className="line-clamp-2 text-slate-800 dark:text-zinc-100">
                            <TypewriterText
                              text={displayGotcha}
                              speed={10}
                              delay={350 + index * 400}
                              className="dark:text-zinc-100"
                            />
                          </span>
                        </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="text-[11px] font-mono font-semibold text-slate-500 dark:text-zinc-300 pt-2 border-t border-slate-100 dark:border-zinc-800 mt-2">
                    FORENSIC_FLAG: 3_HIGH_RISK_CONDITIONS
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Amortization Timeline AreaChart (7 cols) */}
              <div
                className={`lg:col-span-7 rounded-2xl p-4 sm:p-5 border flex flex-col justify-between transition-all ${
                  isDark
                    ? "bg-zinc-900/60 border-zinc-800/80 backdrop-blur-md"
                    : "bg-white border-slate-200/80 shadow-xs"
                }`}
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-zinc-800 mb-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      Where Your Money Goes Over Time
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-350 font-medium">
                      Principal Repaid vs. Interest Accrual ({selectedCurrency})
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs font-mono font-semibold">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`size-2 rounded-full ${
                          isDark ? "bg-cyan-400 shadow-[0_0_6px_#22d3ee]" : "bg-blue-600"
                        }`}
                      />
                      <span className="text-slate-700 dark:text-zinc-200">Principal</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`size-2 rounded-full ${
                          isDark ? "bg-purple-500 shadow-[0_0_6px_#a855f7]" : "bg-red-500"
                        }`}
                      />
                      <span className="text-slate-700 dark:text-zinc-200">Interest</span>
                    </div>
                  </div>
                </div>

                {/* Geometric Chart Canvas - Pixel calibrated for zero overflow */}
                <div className="w-full h-[220px] sm:h-[260px] lg:h-[280px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                    <AreaChart
                      data={analysis.schedule}
                      margin={{ top: 8, right: 8, left: -14, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="chartPrincipal" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={isDark ? "#06b6d4" : "#2563eb"}
                            stopOpacity={isDark ? 0.4 : 0.7}
                          />
                          <stop
                            offset="95%"
                            stopColor={isDark ? "#06b6d4" : "#2563eb"}
                            stopOpacity={0.05}
                          />
                        </linearGradient>
                        <linearGradient id="chartInterest" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="5%"
                            stopColor={isDark ? "#a855f7" : "#ef4444"}
                            stopOpacity={isDark ? 0.4 : 0.7}
                          />
                          <stop
                            offset="95%"
                            stopColor={isDark ? "#a855f7" : "#ef4444"}
                            stopOpacity={0.05}
                          />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="name"
                        stroke={isDark ? "#71717a" : "#94a3b8"}
                        fontSize={10}
                        fontFamily="monospace"
                        tickLine={false}
                        axisLine={{ stroke: isDark ? "#27272a" : "#e2e8f0" }}
                      />
                      <YAxis
                        stroke={isDark ? "#71717a" : "#94a3b8"}
                        fontSize={10}
                        fontFamily="monospace"
                        tickLine={false}
                        axisLine={{ stroke: isDark ? "#27272a" : "#e2e8f0" }}
                        tickFormatter={(val) =>
                          formatCompactCurrency(val, selectedCurrency)
                        }
                      />
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={isDark ? "#27272a" : "#f1f5f9"}
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatCurrency(Number(value || 0), selectedCurrency),
                        ]}
                        contentStyle={{
                          backgroundColor: isDark ? "#09090b" : "#0f172a",
                          borderColor: isDark ? "#3f3f46" : "#1e293b",
                          borderRadius: "10px",
                          color: "#fff",
                          fontSize: "11px",
                          fontFamily: "monospace",
                          padding: "6px 10px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="Principal"
                        stroke={isDark ? "#22d3ee" : "#2563eb"}
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#chartPrincipal)"
                        stackId="1"
                      />
                      <Area
                        type="monotone"
                        dataKey="Interest"
                        stroke={isDark ? "#c084fc" : "#ef4444"}
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#chartInterest)"
                        stackId="1"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Compact Disclaimer Bar at Bottom of Card */}
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                  <span>Informational algorithmic estimate only. Not certified financial advice.</span>
                  <span className="font-mono font-bold">STATUS: 100% DETERMINISTIC</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Local PII Redaction Inspection & Pre-Send Edit Modal */}
      {redactionResult && piiModalMode && (
        <PiiPreviewModal
          isOpen={true}
          isDark={isDark}
          mode={piiModalMode}
          fileName={fileName}
          redaction={redactionResult}
          editableText={scrubbedTextDraft || redactionResult.redactedText}
          onEditableTextChange={
            piiModalMode === "pre-analyze" ? setScrubbedTextDraft : undefined
          }
          onConfirmAnalyze={
            piiModalMode === "pre-analyze"
              ? () => {
                  const finalText = scrubbedTextDraft.trim();
                  if (finalText) {
                    void analyzeScrubbedText(finalText, redactionResult.totalRedacted);
                  }
                }
              : undefined
          }
          onClose={() => setPiiModalMode(null)}
        />
      )}

      {/* Geometric Compact Footer (Height: 36px) */}
      <footer className="w-full shrink-0 border-t border-slate-200/80 dark:border-zinc-850 bg-white/80 dark:bg-zinc-950/80 py-2 text-xs text-slate-600 dark:text-zinc-400 font-medium backdrop-blur-md transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-5 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-500 shadow-sm" />
            <span className="font-mono text-slate-800 dark:text-zinc-200 font-semibold text-xs">
              True Cost Portal v1.2
            </span>
          </div>
          <div className="flex items-center gap-4 text-slate-600 dark:text-zinc-400 font-mono text-[11px] font-medium">
            <span>100% In-Memory</span>
            <span>•</span>
            <span>Zero Third-Party Storage</span>
            <span>•</span>
            <a
              href="https://github.com/ritik6386/true-cost-portal"
              target="_blank"
              rel="noreferrer"
              className="hover:text-blue-600 dark:hover:text-cyan-400 transition-colors underline-offset-2 hover:underline font-semibold"
            >
              ritik.2vedi
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}