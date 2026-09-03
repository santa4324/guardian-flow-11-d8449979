/**
 * Badge/certificate generator for StackShield scan results.
 *
 * Generates a shareable SVG badge showing the security grade and a
 * copy-paste embed snippet for landing pages.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const GRADE_COLORS: Record<string, { bg: string; fg: string; label: string }> = {
  A: { bg: "#10b981", fg: "#ffffff", label: "Secure" },
  "B+": { bg: "#0ea5e9", fg: "#ffffff", label: "Good" },
  B: { bg: "#0ea5e9", fg: "#ffffff", label: "Good" },
  C: { bg: "#f59e0b", fg: "#000000", label: "Fair" },
  D: { bg: "#f97316", fg: "#ffffff", label: "Needs Work" },
  F: { bg: "#ef4444", fg: "#ffffff", label: "Critical" },
};

/** Generate an SVG badge string */
function generateBadgeSvg(grade: string, projectName: string): string {
  const colors = GRADE_COLORS[grade] ?? GRADE_COLORS.F;
  const width = 280;
  const height = 80;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#18181b"/>
      <stop offset="100%" stop-color="#27272a"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="12" fill="url(#bg)"/>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="11" fill="none" stroke="#3f3f46" stroke-width="1"/>
  <!-- Shield icon -->
  <g transform="translate(16, 16)">
    <path d="M24 4L6 12v12c0 10 8 20 18 22 10-2 18-12 18-22V12L24 4z" fill="${colors.bg}" opacity="0.15"/>
    <path d="M24 4L6 12v12c0 10 8 20 18 22 10-2 18-12 18-22V12L24 4z" fill="none" stroke="${colors.bg}" stroke-width="1.5"/>
    <text x="24" y="32" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="20" fill="${colors.bg}">${grade}</text>
  </g>
  <!-- Text -->
  <text x="80" y="32" font-family="system-ui, sans-serif" font-weight="600" font-size="14" fill="#fafafa">Scanned by StackShield</text>
  <text x="80" y="52" font-family="system-ui, sans-serif" font-weight="500" font-size="12" fill="#a1a1aa">${colors.label}${projectName ? ` · ${projectName.slice(0, 25)}` : ""}</text>
</svg>`;
}

/** Generate the embed HTML snippet */
function generateEmbedCode(grade: string, projectName: string, pageUrl: string): string {
  const svg = generateBadgeSvg(grade, projectName);
  const encodedSvg = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return `<!-- StackShield Security Badge -->
<a href="${pageUrl}" target="_blank" rel="noopener noreferrer">
  <img src="${encodedSvg}" alt="StackShield Security Grade: ${grade}" width="280" height="80" />
</a>`;
}

/** Generate badge for a scan result */
export const generateBadge = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        grade: z.string(),
        projectName: z.string().optional(),
        pageUrl: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const svg = generateBadgeSvg(data.grade, data.projectName ?? "");
    const embedCode = generateEmbedCode(
      data.grade,
      data.projectName ?? "",
      data.pageUrl ?? "https://stackshield.org",
    );

    return {
      ok: true as const,
      svg,
      embedCode,
      grade: data.grade,
    };
  });
