// Server-only copy of the Production Readiness Checklist.
//
// SECURITY: this file must never be imported from client code. The PDF is
// deliberately NOT in public/ — anything there is served by Cloudflare with no
// auth, so a free account could fetch it directly (the filename was even
// present in the client bundle). It is delivered as bytes by the gated server
// function in checklist.functions.ts instead.
import encoded from "@/assets/production-readiness-checklist-7b186d92.pdf.b64?raw";

export const CHECKLIST_PDF_FILENAME = "stackshield-production-readiness-checklist.pdf";

export function checklistPdfBase64(): string {
  return encoded.replace(/\s+/g, "");
}
