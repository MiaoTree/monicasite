import type { APIRoute } from "astro";
import { getNewsStore } from "@/utils/news";

export const GET: APIRoute = () => {
  const store = getNewsStore();
  return new Response(JSON.stringify(store.manifest), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
};
