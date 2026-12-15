import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://maisie-ai-blog-dpzk3bkvliav.edgeone.dev/",
    title: "Maisie's Notes",
    description:
      "一手 AI 信息、构建与思考 | First-hand AI insights, building & reflections.",
    author: "Maisie",
    profile: "https://lantu2019.feishu.cn/wiki/SmYFwrr2YiHbk9kAKh2cywaqnsb",
    ogImage: "default-og.jpg",
    lang: "zh",
    timezone: "Asia/Shanghai",
    dir: "ltr",
  },
  posts: {
    perPage: 6,
    perIndex: 6,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: false,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: false,
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    { name: "x", url: "https://x.com/" },
    { name: "github", url: "https://github.com/maisieyang" },
    { name: "mail", url: "mailto:maisieyang@outlook.com" },
  ],
  shareLinks: [
    { name: "x", url: "https://x.com/intent/post?url=" },
    { name: "telegram", url: "https://t.me/share/url?url=" },
    { name: "whatsapp", url: "https://wa.me/?text=" },
    { name: "mail", url: "mailto:?subject=See%20this%20post&body=" },
  ],
});
