export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatShortDate(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Parses a quick page-range string like "1-3, 5, 8-10" into sorted unique
 * 1-based page numbers within [1, totalPages].
 */
export function parsePageRangeExpression(
  input: string,
  totalPages: number,
): { pages: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { pages: [], error: "Enter page numbers or ranges (e.g. 1-3, 5)." };
  }

  const out = new Set<number>();
  const tokens = trimmed.split(",").map((t) => t.trim()).filter(Boolean);

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        return {
          pages: [],
          error: `Page ${page} is out of range (1–${totalPages}).`,
        };
      }
      out.add(page);
    } else if (/^\d+\s*-\s*\d+$/.test(token)) {
      const [rawStart, rawEnd] = token.split("-").map((part) => Number(part.trim()));
      if (rawStart < 1 || rawEnd < 1 || rawStart > totalPages || rawEnd > totalPages) {
        return {
          pages: [],
          error: `Range "${token}" is out of range (1–${totalPages}).`,
        };
      }
      const start = Math.min(rawStart, rawEnd);
      const end = Math.max(rawStart, rawEnd);
      for (let p = start; p <= end; p++) {
        out.add(p);
      }
    } else {
      return {
        pages: [],
        error: `Could not understand "${token}". Use formats like 1, 2-4, 7.`,
      };
    }
  }

  return { pages: Array.from(out).sort((a, b) => a - b), error: null };
}
