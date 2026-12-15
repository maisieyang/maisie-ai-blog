#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const ZH_DIR = path.join(ROOT, "src/content/posts/zh");
const IMG_DIR = path.join(ROOT, "public/images/feishu");
const STATE_PATH = path.join(ROOT, "scripts/.sync-state.json");

function loadDotEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv();

const APP_ID = process.env.FEISHU_APP_ID;
const APP_SECRET = process.env.FEISHU_APP_SECRET;
const SPACE_ID = process.env.FEISHU_SPACE_ID;

if (!APP_ID || !APP_SECRET || !SPACE_ID) {
  console.error(
    "Missing FEISHU_APP_ID, FEISHU_APP_SECRET, or FEISHU_SPACE_ID in environment / .env"
  );
  process.exit(1);
}

const FEISHU_API = "https://open.feishu.cn/open-apis";

const CODE_LANG_MAP = {
  1: "text",
  2: "abap",
  3: "ada",
  7: "bash",
  9: "c",
  10: "csharp",
  11: "cpp",
  12: "css",
  15: "dart",
  18: "dockerfile",
  22: "go",
  24: "html",
  28: "java",
  29: "json",
  30: "javascript",
  32: "kotlin",
  34: "latex",
  39: "markdown",
  43: "php",
  49: "python",
  52: "ruby",
  53: "rust",
  56: "sql",
  60: "shell",
  61: "swift",
  63: "typescript",
  66: "xml",
  67: "yaml",
};

async function getTenantToken() {
  const res = await fetch(`${FEISHU_API}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: APP_ID, app_secret: APP_SECRET }),
  });
  const data = await res.json();
  if (data.code !== 0 || !data.tenant_access_token) {
    throw new Error(`Feishu auth failed: ${JSON.stringify(data)}`);
  }
  return data.tenant_access_token;
}

async function feishuGet(endpoint, token) {
  const res = await fetch(`${FEISHU_API}${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (data.code !== 0) {
    throw new Error(`Feishu API error on ${endpoint}: ${JSON.stringify(data)}`);
  }
  return data.data;
}

async function listWikiNodes(spaceId, token, parentNodeToken = "", ancestry = []) {
  const results = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ page_size: "50" });
    if (parentNodeToken) params.set("parent_node_token", parentNodeToken);
    if (pageToken) params.set("page_token", pageToken);
    const data = await feishuGet(
      `/wiki/v2/spaces/${spaceId}/nodes?${params.toString()}`,
      token
    );
    const items = data.items ?? [];
    for (const item of items) {
      results.push({ ...item, ancestry });
      if (item.has_child) {
        const children = await listWikiNodes(spaceId, token, item.node_token, [
          ...ancestry,
          item.title,
        ]);
        results.push(...children);
      }
    }
    pageToken = data.has_more ? data.page_token : "";
  } while (pageToken);
  return results;
}

async function fetchAllBlocks(docId, token) {
  const blocks = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ page_size: "500" });
    if (pageToken) params.set("page_token", pageToken);
    const data = await feishuGet(
      `/docx/v1/documents/${docId}/blocks?${params.toString()}`,
      token
    );
    blocks.push(...(data.items ?? []));
    pageToken = data.has_more ? data.page_token : "";
  } while (pageToken);
  return blocks;
}

async function downloadImage(fileToken, token) {
  fs.mkdirSync(IMG_DIR, { recursive: true });
  const existing = fs
    .readdirSync(IMG_DIR)
    .find(f => f.startsWith(`${fileToken}.`));
  if (existing) {
    return `/images/feishu/${existing}`;
  }
  const res = await fetch(
    `${FEISHU_API}/drive/v1/medias/${fileToken}/download`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    console.warn(`Warning: failed to download image ${fileToken}: ${res.status}`);
    return null;
  }
  const ct = (res.headers.get("content-type") || "image/png").toLowerCase();
  let ext = "png";
  if (ct.includes("jpeg") || ct.includes("jpg")) ext = "jpg";
  else if (ct.includes("webp")) ext = "webp";
  else if (ct.includes("gif")) ext = "gif";
  else if (ct.includes("svg")) ext = "svg";

  const buf = Buffer.from(await res.arrayBuffer());
  const filename = `${fileToken}.${ext}`;
  fs.writeFileSync(path.join(IMG_DIR, filename), buf);
  return `/images/feishu/${filename}`;
}

function renderElements(elements = []) {
  return elements
    .map(el => {
      if (el.text_run) {
        let text = el.text_run.content ?? "";
        if (!text) return "";
        const style = el.text_run.text_element_style ?? {};
        if (style.inline_code) {
          text = `\`${text.replace(/`/g, "\\`")}\``;
        } else {
          if (style.bold) text = `**${text}**`;
          if (style.italic) text = `*${text}*`;
          if (style.strikethrough) text = `~~${text}~~`;
        }
        if (style.link?.url) {
          const url = decodeURIComponent(style.link.url);
          text = `[${text}](${url})`;
        }
        return text;
      }
      if (el.equation) {
        return `$${(el.equation.content ?? "").trim()}$`;
      }
      if (el.mention_doc) {
        const title = el.mention_doc.title || "Link";
        const url = el.mention_doc.url || "#";
        return `[${title}](${url})`;
      }
      return "";
    })
    .join("");
}

async function renderBlock(blockId, blockMap, token, depth = 0) {
  const block = blockMap.get(blockId);
  if (!block) return "";
  const type = block.block_type;
  const children = block.children ?? [];
  const indent = "  ".repeat(depth);

  // Page root
  if (type === 1) {
    const parts = [];
    for (const cid of children) {
      const rendered = await renderBlock(cid, blockMap, token, 0);
      if (rendered !== null && rendered !== undefined) parts.push(rendered);
    }
    return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  // Paragraph
  if (type === 2) {
    const txt = renderElements(block.text?.elements).trim();
    return txt;
  }

  // Headings 1..6 (block types 3..8)
  if (type >= 3 && type <= 8) {
    const level = Math.min(type - 1, 6); // H1 in doc -> ## in post body (H1 is post title)
    const key = `heading${type - 2}`;
    const txt = renderElements(block[key]?.elements).trim();
    return txt ? `${"#".repeat(level)} ${txt}` : "";
  }

  // Bullet list
  if (type === 12) {
    const txt = renderElements(block.bullet?.elements).trim();
    const lines = [`${indent}- ${txt}`];
    for (const cid of children) {
      const sub = await renderBlock(cid, blockMap, token, depth + 1);
      if (sub) lines.push(sub);
    }
    return lines.join("\n");
  }

  // Ordered list
  if (type === 13) {
    const txt = renderElements(block.ordered?.elements).trim();
    const lines = [`${indent}1. ${txt}`];
    for (const cid of children) {
      const sub = await renderBlock(cid, blockMap, token, depth + 1);
      if (sub) lines.push(sub);
    }
    return lines.join("\n");
  }

  // Code block
  if (type === 14) {
    const langId = block.code?.style?.language;
    const lang = CODE_LANG_MAP[langId] ?? "";
    const code = (block.code?.elements ?? [])
      .map(el => el.text_run?.content ?? "")
      .join("");
    return `\`\`\`${lang}\n${code}\n\`\`\``;
  }

  // Quote
  if (type === 15) {
    const txt = renderElements(block.quote?.elements).trim();
    return txt
      .split("\n")
      .map(l => `> ${l}`)
      .join("\n");
  }

  // Todo
  if (type === 17) {
    const done = block.todo?.style?.done ? "x" : " ";
    const txt = renderElements(block.todo?.elements).trim();
    return `${indent}- [${done}] ${txt}`;
  }

  // Callout (type 19) -> Obsidian/AstroPaper callout syntax
  if (type === 19) {
    const inner = [];
    for (const cid of children) {
      const sub = await renderBlock(cid, blockMap, token, 0);
      if (sub) inner.push(sub);
    }
    const body = inner
      .join("\n\n")
      .split("\n")
      .map(l => `> ${l}`)
      .join("\n");
    return body ? `> [!NOTE]\n${body}` : "";
  }

  // Divider
  if (type === 22) {
    return "---";
  }

  // Image
  if (type === 27) {
    const fileToken = block.image?.token;
    if (!fileToken) return "";
    const imgUrl = await downloadImage(fileToken, token);
    return imgUrl ? `![](${imgUrl})` : "";
  }

  // Table (type 31)
  if (type === 31 && block.table) {
    const rows = block.table.property?.row_size ?? 0;
    const cols = block.table.property?.column_size ?? 0;
    const cells = block.table.cells ?? [];
    if (rows > 0 && cols > 0 && cells.length >= rows * cols) {
      const matrix = [];
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          const cellId = cells[r * cols + c];
          const cellBlock = blockMap.get(cellId);
          const cellParts = [];
          for (const cid of cellBlock?.children ?? []) {
            const sub = await renderBlock(cid, blockMap, token, 0);
            if (sub) cellParts.push(sub.replace(/\n+/g, " "));
          }
          row.push(cellParts.join(" ").replace(/\|/g, "\\|"));
        }
        matrix.push(row);
      }
      const header = `| ${matrix[0].join(" | ")} |`;
      const sep = `| ${matrix[0].map(() => "---").join(" | ")} |`;
      const rest = matrix.slice(1).map(r => `| ${r.join(" | ")} |`);
      return [header, sep, ...rest].join("\n");
    }
  }

  // Quote container (type 34)
  if (type === 34) {
    const inner = [];
    for (const cid of children) {
      const sub = await renderBlock(cid, blockMap, token, 0);
      if (sub) inner.push(sub);
    }
    return inner
      .join("\n\n")
      .split("\n")
      .map(l => `> ${l}`)
      .join("\n");
  }

  // Fallback: render children if any
  if (children.length > 0) {
    const parts = [];
    for (const cid of children) {
      const sub = await renderBlock(cid, blockMap, token, depth);
      if (sub) parts.push(sub);
    }
    return parts.join("\n\n");
  }

  return "";
}

function makeStableSlug(node) {
  const ascii = (node.title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48);
  const shortToken = node.node_token.slice(-8).toLowerCase();
  return ascii ? `${ascii}-${shortToken}` : `post-${shortToken}`;
}

function extractDescription(markdown, title) {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/^>\s*(\[![A-Z]+\])?\s*/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return title;
  return plain.length > 140 ? `${plain.slice(0, 140)}…` : plain;
}

function yamlStr(str) {
  return JSON.stringify(String(str ?? ""));
}

function loadState() {
  if (!fs.existsSync(STATE_PATH)) return { posts: {} };
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
  } catch {
    return { posts: {} };
  }
}

async function main() {
  fs.mkdirSync(ZH_DIR, { recursive: true });
  fs.mkdirSync(IMG_DIR, { recursive: true });

  const token = await getTenantToken();
  const nodes = await listWikiNodes(SPACE_ID, token);
  const state = loadState();
  const activeSlugs = new Set();

  let syncedCount = 0;

  for (const node of nodes) {
    if (node.obj_type !== "docx") continue;
    const title = (node.title || "").trim();
    if (
      !title ||
      title.startsWith("_") ||
      /^\[(草稿|draft)\]/i.test(title)
    ) {
      console.log(`Skipping draft/hidden node: ${title || node.node_token}`);
      continue;
    }

    const blocks = await fetchAllBlocks(node.obj_token, token);
    const blockMap = new Map(blocks.map(b => [b.block_id, b]));
    const rootBlock = blocks.find(b => b.block_type === 1) ?? blocks[0];
    const body = rootBlock
      ? await renderBlock(rootBlock.block_id, blockMap, token, 0)
      : "";

    // Skip Feishu's empty or default boilerplate Wiki home page ("首页")
    if (
      (title === "首页" || title.toLowerCase() === "home") &&
      (!body.trim() || body.includes("在首页你可以对空间进行说明"))
    ) {
      console.log(`Skipping default Feishu home template node: ${title}`);
      continue;
    }

    const slug =
      state.posts[node.node_token]?.slug || makeStableSlug(node);
    activeSlugs.add(slug);

    const pubDate = new Date(Number(node.obj_create_time || Date.now() / 1000) * 1000).toISOString();
    const modDate = new Date(Number(node.obj_edit_time || node.obj_create_time || Date.now() / 1000) * 1000).toISOString();
    const tags = Array.from(
      new Set([
        ...node.ancestry.filter(t => t && t !== "首页" && t.toLowerCase() !== "home"),
        "AI",
      ])
    );
    const description = extractDescription(body, title);

    const feishuUrl =
      node.url || `https://feishu.cn/wiki/${node.node_token}`;

    const frontmatter = [
      "---",
      `title: ${yamlStr(title)}`,
      `author: "Maisie"`,
      `pubDatetime: ${pubDate}`,
      `modDatetime: ${modDate}`,
      `description: ${yamlStr(description)}`,
      `tags: [${tags.map(yamlStr).join(", ")}]`,
      `lang: "zh"`,
      `feishuUrl: ${yamlStr(feishuUrl)}`,
      `feishuNodeToken: ${yamlStr(node.node_token)}`,
      "---",
    ].join("\n");

    const markdown = `${frontmatter}\n\n${body || title}\n`;
    const hash = crypto
      .createHash("sha256")
      .update(`${title}\n${description}\n${tags.join(",")}\n${body}`)
      .digest("hex");

    const outFile = path.join(ZH_DIR, `${slug}.md`);
    fs.writeFileSync(outFile, markdown, "utf8");

    const prev = state.posts[node.node_token] ?? {};
    const changed = prev.zhHash !== hash || prev.title !== title || prev.slug !== slug;
    state.posts[node.node_token] = {
      ...prev,
      slug,
      title,
      zhHash: hash,
      updatedAt: changed ? new Date().toISOString() : prev.updatedAt,
    };

    syncedCount++;
    console.log(`Synced ZH post: ${title} -> src/content/posts/zh/${slug}.md`);
  }

  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n", "utf8");
  console.log(`\nDone! Synced ${syncedCount} post(s) from Feishu Wiki.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
