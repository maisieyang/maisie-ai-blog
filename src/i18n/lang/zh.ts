import type { UIStrings } from "../types";

export default {
  nav: {
    home: "首页",
    posts: "文章",
    tags: "标签",
    about: "关于",
    archives: "归档",
    search: "搜索",
  },
  post: {
    publishedAt: "发布于",
    updatedAt: "更新于",
    sharePostIntro: "分享这篇文章：",
    sharePostOn: "分享到 {{platform}}",
    sharePostViaEmail: "通过邮件分享",
    tagLabel: "标签",
    backToTop: "返回顶部",
    tableOfContents: "目录",
    goBack: "返回",
    editPage: "编辑此页",
    previousPost: "上一篇",
    nextPost: "下一篇",
  },
  pagination: {
    prev: "上一页",
    next: "下一页",
    page: "第",
  },
  home: {
    socialLinks: "找到我",
    featured: "精选文章",
    recentPosts: "最新文章",
    allPosts: "查看全部文章",
  },
  footer: {
    copyright: "版权所有",
    allRightsReserved: "保留所有权利。",
  },
  pages: {
    tagTitle: "标签",
    tagDesc: "包含该标签的全部文章：",

    tagsTitle: "标签",
    tagsDesc: "博客中使用的全部主题标签。",

    postsTitle: "全部文章",
    postsDesc: "一手 AI 观察、产品拆解与深度思考笔记。",

    archivesTitle: "文章归档",
    archivesDesc: "按时间线整理的历年文章。",

    searchTitle: "搜索",
    searchDesc: "搜索任意中英文文章与关键词...",
  },
  a11y: {
    skipToContent: "跳转到正文",
    skipTableOfContents: "跳过目录",
    openMenu: "打开菜单",
    closeMenu: "关闭菜单",
    toggleTheme: "切换深浅模式",
    searchPlaceholder: "搜索文章...",
    noResults: "未找到相关结果",
    goToPreviousPage: "前往上一页",
    goToNextPage: "前往下一页",
  },
  notFound: {
    title: "404 页面未找到",
    message: "找不到你访问的页面",
    goHome: "返回首页",
  },
} satisfies UIStrings;
