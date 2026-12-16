// frontend/src/lib/pdfUtils.ts

/**
 * Extracts total page count from a PDF file in the browser without large heavy dependencies.
 * Checks PDF page catalog /Count entries and /Type /Page references.
 */
export async function getPdfPageCount(file: File): Promise<number> {
  if (!file || !file.name.toLowerCase().endsWith(".pdf")) {
    return 1;
  }

  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const text = new TextDecoder("latin1").decode(bytes);

    // Method 1: Look for /Type /Pages ... /Count N using [\s\S] without regex 's' flag
    const pagesMatches = text.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/g);
    if (pagesMatches && pagesMatches.length > 0) {
      let maxCount = 0;
      for (const m of pagesMatches) {
        const countMatch = m.match(/\/Count\s+(\d+)/);
        if (countMatch && countMatch[1]) {
          const val = parseInt(countMatch[1], 10);
          if (val > maxCount) maxCount = val;
        }
      }
      if (maxCount > 0) return maxCount;
    }

    // Method 2: Count individual page objects (/Type /Page not followed by s)
    const pageObjMatches = text.match(/\/Type\s*\/Page\b/g);
    if (pageObjMatches && pageObjMatches.length > 0) {
      return pageObjMatches.length;
    }

    // Method 3: General fallback search for /Count (\d+)
    const countFallback = text.match(/\/Count\s+(\d+)/);
    if (countFallback && countFallback[1]) {
      const val = parseInt(countFallback[1], 10);
      if (val > 0) return val;
    }

    return 1;
  } catch (err) {
    console.warn("Could not determine PDF page count client-side:", err);
    return 1;
  }
}
