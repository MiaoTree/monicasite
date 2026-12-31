import type { APIRoute } from "astro";
import { getNewsStore, type NewsMonthIndexFile } from "@/utils/news";

export function getStaticPaths() {
  const store = getNewsStore();
  return store.monthIndexes.map(indexFile => ({
    params: { file: indexFile.file },
    props: { indexFile },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const { indexFile } = props as { indexFile: NewsMonthIndexFile };
  return new Response(JSON.stringify(indexFile.records), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
};
