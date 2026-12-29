/**
 * Estimate reading time in minutes for mixed Chinese (CJK) and English content.
 */
export function getReadingTimeMinutes(body: string | undefined): number {
  if (!body) return 1;

  const plainText = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_~\-|]/g, " ");

  const cjkChars = (plainText.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? [])
    .length;
  const nonCjkText = plainText.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const latinWords = nonCjkText.trim().split(/\s+/).filter(Boolean).length;

  const minutes = cjkChars / 300 + latinWords / 200;
  return Math.max(1, Math.ceil(minutes));
}
