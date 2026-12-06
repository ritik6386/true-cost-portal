export interface PDFExtractionResult {
  text: string;
  pageCount: number;
  isDigital: boolean;
}

/**
 * Extracts embedded text from an uploaded PDF 100% locally in the browser
 * via Mozilla PDF.js (`pdfjs-dist`) so raw PII never crosses the network.
 */
export async function extractTextFromPDF(
  file: File,
  minDigitalChars: number = 30
): Promise<PDFExtractionResult> {
  if (typeof window === "undefined") {
    throw new Error("Client PDF extraction must run inside the browser.");
  }

  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
  });

  try {
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      let currentPageStr = "";
      for (const item of textContent.items) {
        if ("str" in item) {
          currentPageStr += item.str;
          currentPageStr += item.hasEOL ? "\n" : " ";
        }
      }

      const normalized = currentPageStr
        .replace(/[ \t]+\n/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .trim();

      if (normalized) {
        pageTexts.push(normalized);
      }
    }

    const fullText = pageTexts.join("\n\n").trim();
    return {
      text: fullText,
      pageCount: pdf.numPages,
      isDigital: fullText.length >= minDigitalChars,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "PasswordException") {
      throw new Error("The uploaded PDF is password-protected. Please upload an unlocked PDF.");
    }
    throw err;
  }
}
