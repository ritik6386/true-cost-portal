"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  X,
  Eye,
  EyeOff,
  Lock,
  Send,
  FileCheck2,
} from "lucide-react";
import { RedactionResult } from "@/lib/piiRedactor";

interface PiiPreviewModalProps {
  isOpen: boolean;
  isDark: boolean;
  mode: "pre-analyze" | "inspect";
  fileName: string | null;
  redaction: RedactionResult;
  editableText: string;
  onEditableTextChange?: (nextText: string) => void;
  onConfirmAnalyze?: () => void;
  onClose: () => void;
}

export function PiiPreviewModal({
  isOpen,
  isDark,
  mode,
  fileName,
  redaction,
  editableText,
  onEditableTextChange,
  onConfirmAnalyze,
  onClose,
}: PiiPreviewModalProps) {
  const [showOriginalValues, setShowOriginalValues] = useState(false);

  if (!isOpen) return null;

  const statEntries = Object.entries(redaction.stats).filter(([, count]) => count > 0);
  const mapEntries = Object.entries(redaction.redactionMap);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pii-preview-title"
    >
      <div
        className={`w-full max-w-3xl max-h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden transition-all ${
          isDark
            ? "bg-zinc-900 border-emerald-500/35 text-zinc-100 shadow-[0_0_50px_rgba(16,185,129,0.18)]"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDark
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/35"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}
            >
              <ShieldCheck size={18} />
            </div>
            <div className="min-w-0">
              <h3
                id="pii-preview-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
              >
                {mode === "pre-analyze"
                  ? "Preview Redacted Text Before Sending"
                  : "Local PII Redaction Audit Log"}
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-300 font-medium truncate">
                {fileName ? `${fileName} • ` : ""}
                Redacted {redaction.totalRedacted} PII item
                {redaction.totalRedacted === 1 ? "" : "s"} locally in browser RAM
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PII preview"
            className={`size-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
              isDark
                ? "bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white hover:bg-zinc-700"
                : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <X size={16} />
          </button>
        </div>

        {/* Category Stats Bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
            <Lock size={12} />
            <span>ZERO_CLOUD_DLP:</span>
          </span>
          {statEntries.length > 0 ? (
            statEntries.map(([category, count]) => (
              <span
                key={category}
                className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border ${
                  isDark
                    ? "bg-zinc-900 border-emerald-500/35 text-emerald-300"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}
              >
                {category}: {count}
              </span>
            ))
          ) : (
            <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
              No personal identifiers detected in extracted text.
            </span>
          )}
        </div>

        {/* Body Content */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="scrubbed-payload-preview"
                className="text-xs font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5"
              >
                <FileCheck2 size={14} className="text-emerald-600 dark:text-emerald-400" />
                <span>
                  {mode === "pre-analyze"
                    ? "Scrubbed Payload to Send (Editable — Mask Any Edge Cases Below)"
                    : "Exact Scrubbed Text Transmitted to Analysis Engine"}
                </span>
              </label>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                {editableText.length.toLocaleString()} chars
              </span>
            </div>

            {mode === "pre-analyze" && onEditableTextChange ? (
              <textarea
                id="scrubbed-payload-preview"
                value={editableText}
                onChange={(e) => onEditableTextChange(e.target.value)}
                rows={10}
                className={`w-full rounded-xl border p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 ${
                  isDark
                    ? "bg-zinc-950 border-zinc-700 text-zinc-100 focus:ring-emerald-500/40"
                    : "bg-slate-50 border-slate-300 text-slate-900 focus:ring-blue-500/30"
                }`}
              />
            ) : (
              <pre
                id="scrubbed-payload-preview"
                className={`w-full rounded-xl border p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words max-h-60 overflow-y-auto ${
                  isDark
                    ? "bg-zinc-950 border-zinc-800 text-zinc-100"
                    : "bg-slate-50 border-slate-200 text-slate-900"
                }`}
              >
                {editableText}
              </pre>
            )}
          </div>

          {/* Reversible Local Token Vault */}
          {mapEntries.length > 0 && (
            <div
              className={`rounded-xl border p-3.5 ${
                isDark
                  ? "bg-zinc-950/70 border-zinc-800"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Local Redaction Map (Browser Memory Only)
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400 font-medium">
                    Used locally to restore masked labels in your UI without exposing raw values to the backend.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOriginalValues((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    isDark
                      ? "bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                      : "bg-white border-slate-300 text-slate-800 hover:bg-slate-100"
                  }`}
                >
                  {showOriginalValues ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{showOriginalValues ? "Hide Values" : "Reveal Local Values"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                {mapEntries.map(([token, original]) => (
                  <div
                    key={token}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono ${
                      isDark
                        ? "bg-zinc-900 border-zinc-800 text-zinc-200"
                        : "bg-white border-slate-200 text-slate-800"
                    }`}
                  >
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                      {token}
                    </span>
                    <span className="truncate text-slate-700 dark:text-zinc-200">
                      {showOriginalValues ? original : "••••••••••••"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
              isDark
                ? "bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {mode === "pre-analyze" ? "Cancel" : "Close"}
          </button>

          {mode === "pre-analyze" && onConfirmAnalyze && (
            <button
              type="button"
              id="confirm-redacted-analyze-btn"
              onClick={onConfirmAnalyze}
              disabled={!editableText.trim()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all disabled:opacity-50 ${
                isDark
                  ? "bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.25)]"
                  : "bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
              }`}
            >
              <Send size={13} />
              <span>Analyze Scrubbed Text</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
