#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ZH_DIR = path.join(ROOT, "src/content/posts/zh");
const EN_DIR = path.join(ROOT, "src/content/posts/en");
const SUBSTACK_DIR = path.join(ROOT, "exports/substack");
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

function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return { fm: {}, body: raw };
  const fm = {};
  for (const line of m[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    try {
      fm[k] = JSON.parse(v);
    } catch {
      fm[k] = v;
    }
  }
  return { fm, body: m[2].trim() };
}

async function translateWithGemini({ title, description, tags, body }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const preferred = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const candidates = Array.from(
    new Set([
      preferred,
      "gemini-flash-latest",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
    ])
  );
  const prompt = `You are a bilingual AI technology editor translating a Chinese blog post by Maisie into crisp, natural, publication-grade English (like Substack / Stratechery / Simon Willison's blog).

Rules:
1. Preserve ALL Markdown structure, headings, callouts (> [!NOTE]), code blocks, links, and image paths (/images/feishu/...) verbatim.
2. Do NOT add filler intros or explanations.
3. Return ONLY valid JSON with keys: "title", "description", "tags" (array of concise English tags), "body" (Markdown string).

Input JSON:
${JSON.stringify({ title, description, tags, body })}`;

  let lastErr = null;
  for (const model of candidates) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text) {
      console.log(`  Translated via Gemini model: ${model}`);
      return JSON.parse(text);
    }
    lastErr = `model=${model} -> ${JSON.stringify(data)}`;
    if (data.error?.code === 503 || data.error?.code === 429 || data.error?.code === 404) {
      console.warn(`  Model ${model} unavailable (${data.error?.code}), trying fallback...`);
      continue;
    }
    break;
  }
  throw new Error(`Gemini translation failed: ${lastErr}`);
}

async function translateWithOpenAI({ title, description, tags, body }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl = (
    process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            'Translate the Chinese AI blog post into crisp, natural English. Preserve all Markdown, code blocks, links, and image paths verbatim. Return JSON with keys: "title", "description", "tags" (string[]), "body" (Markdown string).',
        },
        {
          role: "user",
          content: JSON.stringify({ title, description, tags, body }),
        },
      ],
    }),
  });
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error(`OpenAI translation failed: ${JSON.stringify(data)}`);
  }
  return JSON.parse(text);
}

async function translatePost(payload) {
  if (process.env.GEMINI_API_KEY) return translateWithGemini(payload);
  if (process.env.OPENAI_API_KEY) return translateWithOpenAI(payload);
  return null;
}

function yamlStr(str) {
  return JSON.stringify(String(str ?? ""));
}

async function main() {
  fs.mkdirSync(EN_DIR, { recursive: true });
  fs.mkdirSync(SUBSTACK_DIR, { recursive: true });

  const state = fs.existsSync(STATE_PATH)
    ? JSON.parse(fs.readFileSync(STATE_PATH, "utf8"))
    : { posts: {} };

  const zhFiles = fs.existsSync(ZH_DIR)
    ? fs.readdirSync(ZH_DIR).filter(f => f.endsWith(".md"))
    : [];

  const hasApiKey = Boolean(
    process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY
  );
  if (!hasApiKey) {
    console.log(
      "Note: No GEMINI_API_KEY or OPENAI_API_KEY configured yet. Creating mirror EN files where missing (configure GEMINI_API_KEY in .env or GitHub Secrets to enable automatic AI translation)."
    );
  }

  let translatedCount = 0;

  for (const file of zhFiles) {
    const slug = file.replace(/\.md$/, "");
    const raw = fs.readFileSync(path.join(ZH_DIR, file), "utf8");
    const { fm, body } = parseFrontmatter(raw);
    const nodeToken = fm.feishuNodeToken;
    const entry = nodeToken ? state.posts[nodeToken] : null;
    const enFile = path.join(EN_DIR, file);

    // Skip if already translated for this exact zhHash
    if (
      entry?.zhHash &&
      entry.enTranslatedHash === entry.zhHash &&
      fs.existsSync(enFile)
    ) {
      console.log(`Up-to-date EN post: ${slug}`);
      continue;
    }

    let en = null;
    if (hasApiKey) {
      console.log(`Translating to English: ${fm.title || slug} ...`);
      en = await translatePost({
        title: fm.title || slug,
        description: fm.description || fm.title || slug,
        tags: Array.isArray(fm.tags) ? fm.tags : ["AI"],
        body,
      });
    } else if (!fs.existsSync(enFile)) {
      en = {
        title: fm.title || slug,
        description: fm.description || fm.title || slug,
        tags: Array.isArray(fm.tags) ? fm.tags : ["AI"],
        body,
      };
    } else {
      continue;
    }

    const frontmatter = [
      "---",
      `title: ${yamlStr(en.title)}`,
      `author: "Maisie"`,
      `pubDatetime: ${fm.pubDatetime}`,
      fm.modDatetime ? `modDatetime: ${fm.modDatetime}` : null,
      `description: ${yamlStr(en.description)}`,
      `tags: [${(en.tags || ["AI"]).map(yamlStr).join(", ")}]`,
      `lang: "en"`,
      fm.feishuUrl ? `feishuUrl: ${yamlStr(fm.feishuUrl)}` : null,
      fm.feishuNodeToken
        ? `feishuNodeToken: ${yamlStr(fm.feishuNodeToken)}`
        : null,
      "---",
    ]
      .filter(Boolean)
      .join("\n");

    const enMarkdown = `${frontmatter}\n\n${en.body}\n`;
    fs.writeFileSync(enFile, enMarkdown, "utf8");

    // Also export a clean Substack-ready Markdown copy
    const substackMd = `# ${en.title}\n\n*${en.description}*\n\n${en.body}\n`;
    fs.writeFileSync(path.join(SUBSTACK_DIR, file), substackMd, "utf8");

    if (entry && hasApiKey) {
      entry.enTranslatedHash = entry.zhHash;
    }
    translatedCount++;
    console.log(`Wrote EN post: src/content/posts/en/${file}`);
  }

  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n", "utf8");
  console.log(`\nDone! Processed ${translatedCount} EN post(s).`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
