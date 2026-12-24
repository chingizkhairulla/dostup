import { TAXONOMY_DEFINITIONS } from "../src/lib/taxonomyData.js";

export const config = {
  runtime: "edge",
};

const MAX_TITLE_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 4000;
const MAX_FAQ_LENGTH = 2000;

type ProductText = {
  title: string;
  description: string;
  faq: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function asString(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function readProduct(body: Record<string, unknown>): ProductText {
  const faq = Array.isArray(body.faq) ? body.faq : [];
  return {
    title: asString(body.title, MAX_TITLE_LENGTH),
    description: asString(body.description, MAX_DESCRIPTION_LENGTH).replace(/<[^>]*>?/gm, " "),
    faq: faq
      .map((item: { question?: string; answer?: string } | null) => `В: ${item?.question || ""} О: ${item?.answer || ""}`)
      .join("; ")
      .slice(0, MAX_FAQ_LENGTH),
  };
}

async function isSeller(token: string, cookie: string) {
  const url =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;

  const response = await fetch(`${url}/functions/v1/validate-creator-session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
      Cookie: cookie,
    },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) return false;

  const session = await response.json();
  return session.valid === true && !session.needsOnboarding && session.profileType !== "buyer";
}

function categoryPrompt(product: ProductText) {
  const taxonomy = TAXONOMY_DEFINITIONS.map((category) => ({
    slug: category.slug,
    name: category.name_ru,
    subcategories: category.subcategories.map((subcategory) => ({
      slug: subcategory.slug,
      name: subcategory.name_ru,
      topics: subcategory.topics,
    })),
  }));

  return `Ты — AI-классификатор маркетплейса Dostup.
Определи категорию, подкатегорию и тему продукта.
СТРУКТУРА:
${JSON.stringify(taxonomy)}

Верни ТОЛЬКО JSON формата:
{
  "categorySlug": "lessons" | "consultations" | "courses" | "guides" | "checklists" | "templates" | "books" | "programs" | "memberships" | "services" | "communities" | "events" | null,
  "subcategorySlug": string | null,
  "topic": string | null
}
Если категорию или тему нельзя уверенно определить по тексту, верни null для этого поля.
Если у категории нет подкатегорий, верни subcategorySlug: null.
Если тема найдена в списке тем для выбранной категории, верни её ТОЧНО так, как она записана (включая эмодзи).

ПРОДУКТ:
Название: ${product.title}
Описание: ${product.description}
FAQ: ${product.faq}`;
}

function topicPrompt(product: ProductText, categorySlug: string, subcategorySlug: string) {
  return `Ты — AI-помощник на платформе Dostup. По названию, описанию и FAQ продукта определи или сформулируй точную, лаконичную и привлекательную тему (1-3 слова) на русском языке.
ОБЯЗАТЕЛЬНО: первым символом должен быть подходящий эмодзи/смайлик (флаг страны для языка 🇩🇪, предмет 💼, 🛍️, 📈, 💻, 🎸, 🧪, 🎨, 🥗, 🤖, ♟️ и т.д.), затем один пробел, затем название темы с заглавной буквы.
Важные правила:
1. Тема должна точно передавать тематику и специализацию продукта (например: "💼 Бизнес на маркетплейсах", "🛍️ Продажи на Kaspi", "🇩🇪 Немецкий язык", "🐍 Python с нуля", "📈 Финансовая грамотность", "🎯 Таргетированная реклама").
2. КРИТИЧЕСКИ ВАЖНО: НЕ путай географические упоминания (например, "в Казахстане", "по Казахстану", "Алматы", "Астана", "РК") с темой языка! Если продукт про бизнес, торговлю или продажи в Казахстане, тема должна быть про бизнес/продажи ("💼 Бизнес на маркетплейсах", "🛍️ Продажи на Kaspi", "💼 Бизнес в Казахстане"), но НИ В КОЕМ СЛУЧАЕ НЕ "Казахский язык". Тему "Казахский язык" выбирай ТОЛЬКО если продукт непосредственно обучает казахскому языку или правилам грамматики.
Ответь ТОЛЬКО валидным JSON формата: {"topic": "💼 Бизнес на маркетплейсах"}

Категория: ${categorySlug || "не указана"}
Подкатегория: ${subcategorySlug || "не указана"}
Название: ${product.title}
Описание: ${product.description.slice(0, 700)}
FAQ: ${product.faq.slice(0, 400)}`;
}

async function askGemini(apiKey: string, prompt: string) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
      }),
    },
  );
  if (!response.ok) throw new Error(`Gemini ${response.status}`);
  const data = await response.json();
  return JSON.parse(data.candidates[0].content.parts[0].text);
}

async function askOpenAi(apiKey: string, prompt: string) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
    }),
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}`);
  const data = await response.json();
  return JSON.parse(data.choices[0].message.content);
}

export default async function handler(req: Request) {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openAiKey) return json({ error: "AI is not configured" }, 503);

  const body: Record<string, unknown> | null = await req.json().catch(() => null);
  if (!body) return json({ error: "Bad request" }, 400);

  try {
    const token = asString(body.token, 200);
    if (!token || !(await isSeller(token, req.headers.get("cookie") || ""))) return json({ error: "Unauthorized" }, 401);

    const product = readProduct(body);
    if (!product.title && !product.description && !product.faq) {
      return json({ error: "Empty product" }, 400);
    }

    const prompt =
      body.action === "topic"
        ? topicPrompt(product, asString(body.categorySlug, 100), asString(body.subcategorySlug, 100))
        : categoryPrompt(product);

    if (geminiKey) {
      try {
        return json(await askGemini(geminiKey, prompt));
      } catch (error) {
        console.error("Gemini request failed:", error);
      }
    }
    if (openAiKey) return json(await askOpenAi(openAiKey, prompt));
    return json({ error: "AI request failed" }, 502);
  } catch (error) {
    console.error("predict-category error:", error);
    return json({ error: "AI request failed" }, 502);
  }
}
