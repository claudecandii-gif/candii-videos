/** Creative IDs look like CND-GLO-001 (brand – product code – number per product). */
export const CREATIVE_CODE_RE = /CND-[A-Z]{3}-\d{3,}/;

/** Finds a Creative ID in a Meta ad name such as "CND-GLO-001 | Doctor Explains Glow | Test 01". */
export function extractCreativeCode(adName: string | null | undefined): string | null {
  if (!adName) return null;
  const m = adName.toUpperCase().replace(/[–—]/g, "-").match(CREATIVE_CODE_RE);
  return m ? m[0] : null;
}

export function formatCreativeCode(productCode: string, n: number): string {
  return `CND-${productCode.toUpperCase()}-${String(n).padStart(3, "0")}`;
}

/** Suggested Meta ad name so future imports match automatically. */
export function suggestedAdName(code: string, creativeName: string, testNumber: number): string {
  return `${code} | ${creativeName} | Test ${String(testNumber).padStart(2, "0")}`;
}
