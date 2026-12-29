import type { CollectionEntry } from "astro:content";

export function getSortedTools(
  tools: CollectionEntry<"tools">[]
): CollectionEntry<"tools">[] {
  return tools
    .filter(({ data }) => !data.draft)
    .sort((a, b) => {
      if (Boolean(b.data.featured) !== Boolean(a.data.featured)) {
        return (
          Number(Boolean(b.data.featured)) - Number(Boolean(a.data.featured))
        );
      }
      return a.data.title.localeCompare(b.data.title, "zh-CN");
    });
}
