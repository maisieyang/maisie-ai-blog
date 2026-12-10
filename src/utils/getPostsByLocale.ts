import type { CollectionEntry } from "astro:content";
import config from "@/config";

export type SupportedLocale = "zh" | "en";

export function getPostLocale(post: CollectionEntry<"posts">): SupportedLocale {
  if (post.data.lang === "en" || post.data.lang === "zh") {
    return post.data.lang;
  }
  const normalizedId = post.id.replace(/^\/+/, "");
  if (normalizedId.startsWith("en/")) return "en";
  if (normalizedId.startsWith("zh/")) return "zh";
  return config.site.lang === "en" ? "en" : "zh";
}

export function getPostsByLocale(
  posts: CollectionEntry<"posts">[],
  locale: string | undefined = config.site.lang
): CollectionEntry<"posts">[] {
  const target: SupportedLocale = locale === "en" ? "en" : "zh";
  return posts.filter(post => getPostLocale(post) === target);
}
