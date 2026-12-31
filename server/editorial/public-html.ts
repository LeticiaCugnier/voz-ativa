import { ENV } from "../_core/env";
import {
  getPublicArticleBySlug,
  listPublicArticles,
} from "./review";
import {
  getPublicCategoryPage,
  getPublicTagPage,
  listPublicCategories,
  listPublicTags,
} from "./catalog";

type PublicArticle = NonNullable<Awaited<ReturnType<typeof getPublicArticleBySlug>>>;
type PublicArticleMedia = PublicArticle["media"][number];
type PublicCategoryPage = NonNullable<Awaited<ReturnType<typeof getPublicCategoryPage>>>;
type PublicTagPage = NonNullable<Awaited<ReturnType<typeof getPublicTagPage>>>;
type TaxonomyPage = PublicCategoryPage | PublicTagPage;
type ArticleCardData = {
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  bylineName: string | null;
  publishedAt: Date | string | null;
  categoryName: string | null;
  categorySlug: string | null;
};

const BRAND_LOGO = "/vozativa-brand.webp";
const BRAND_DESCRIPTION = "Notícia daqui, feita com quem vive aqui. Jornalismo local que amplifica as vozes da comunidade.";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function publicOrigin(): string | null {
  try {
    const parsed = new URL(ENV.publicOrigin);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function formatDate(value: Date | string | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeZone: "America/Sao_Paulo",
  }).format(date);
}

function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function mediaPath(objectKey: string): string {
  if (/^https?:\/\//i.test(objectKey) || objectKey.startsWith("/uploads/")) return objectKey;
  const normalized = objectKey.replace(/^\/+/, "").replace(/^manus-storage\//, "");
  return `/manus-storage/${normalized.split("/").map(encodeURIComponent).join("/")}`;
}

function headerMarkup(): string {
  return `<div class="ticker-bar"><span>JORNALISMO DE BAIRRO</span><span class="ticker-wave" aria-hidden="true">)))</span><span>A CIDADE FALA. A GENTE ESCUTA.</span><span class="ticker-wave" aria-hidden="true">)))</span><span>NOTÍCIA DAQUI, FEITA COM QUEM VIVE AQUI.</span></div><header class="public-header"><a class="brand-lockup public-brand" href="/" aria-label="VOZ ATIVA — início"><img class="brand-logo-image" src="${BRAND_LOGO}" alt="VOZ ATIVA"/><span class="public-brand-kicker">JORNALISMO LOCAL</span></a><nav class="public-nav" aria-label="Navegação principal"><a href="/">Início</a><a href="/#noticias">Notícias</a></nav><a class="public-admin-link" href="/admin">Painel da redação</a></header>`;
}

function footerMarkup(): string {
  return `<footer class="public-footer"><a class="footer-brand" href="/" aria-label="VOZ ATIVA — voltar ao início"><img class="footer-brand-image" src="${BRAND_LOGO}" alt=""/></a><p>Notícia daqui, feita com quem vive aqui.</p><a class="footer-admin-link" href="/admin">Acesso da redação</a></footer>`;
}

function articleCard(article: ArticleCardData): string {
  const path = `/noticias/${encodeURIComponent(article.slug)}`;
  const category = article.categoryName && article.categorySlug
    ? `<a href="/categorias/${encodeURIComponent(article.categorySlug)}">${escapeHtml(article.categoryName)}</a>`
    : "Notícia local";
  return `<article class="public-news-card"><p class="public-news-meta">${category} · ${escapeHtml(formatDate(article.publishedAt))}</p><h3><a href="${path}">${escapeHtml(article.title)}</a></h3><p>${escapeHtml(article.summary || article.subtitle || "Acompanhe esta notícia da comunidade no portal VOZ ATIVA.")}</p><span class="public-news-byline">${escapeHtml(article.bylineName || "Redação VOZ ATIVA")}</span><a class="public-news-read" href="${path}">Ler mais <span aria-hidden="true">→</span></a></article>`;
}

function taxonomyLinksMarkup(
  categories: Awaited<ReturnType<typeof listPublicCategories>>,
  tags: Awaited<ReturnType<typeof listPublicTags>>,
): string {
  if (!categories.length && !tags.length) return "";
  const categoryLinks = categories
    .map(category => `<a href="/categorias/${encodeURIComponent(category.slug)}">${escapeHtml(category.name)}</a>`)
    .join("");
  const tagLinks = tags
    .map(tag => `<a href="/tags/${encodeURIComponent(tag.slug)}">#${escapeHtml(tag.name)}</a>`)
    .join("");
  return `<nav class="taxonomy-strip" aria-label="Explorar notícias por assunto"><span>Explore por assunto</span>${categoryLinks}${tagLinks}</nav>`;
}

function homeMarkup(
  articles: Awaited<ReturnType<typeof listPublicArticles>>,
  categories: Awaited<ReturnType<typeof listPublicCategories>>,
  tags: Awaited<ReturnType<typeof listPublicTags>>,
): string {
  const feed = articles.length
    ? `<div class="public-news-grid">${articles.map(article => articleCard(article)).join("")}</div>`
    : `<div class="news-empty-grid"><div><p class="eyebrow">NOTÍCIAS PUBLICADAS</p><h2>A conversa<br/>está começando.</h2></div><div class="empty-note"><span class="empty-wave" aria-hidden="true">)))</span><p>Ainda estamos preparando a primeira edição. Quando uma matéria for revisada e publicada pela redação, ela aparece aqui — sem rascunhos, sem atalhos.</p><span class="empty-note-foot">CONTEÚDO PUBLICADO, SEMPRE.</span></div></div>`;
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main id="topo"><section class="hero-section" aria-labelledby="hero-title"><div class="hero-copy"><p class="eyebrow"><span class="red-dot" aria-hidden="true"></span> JORNALISMO FEITO PERTO</p><h1 id="hero-title">O que acontece <em>por aqui,</em> importa.</h1><p class="hero-description">A vida da cidade contada por quem vive nela. Um espaço aberto para as histórias, as perguntas e as vozes da nossa comunidade.</p><a class="text-link" href="#noticias">Explore as notícias <span aria-hidden="true">↓</span></a></div><figure class="hero-art"><img src="${BRAND_LOGO}" alt="Logo VOZ ATIVA com lettering azul, megafone laranja, ondas sonoras, ponte e rio."/><figcaption><span>VOZ ATIVA</span><span>AMPLIFICANDO O QUE É DAQUI</span></figcaption></figure></section>${taxonomyLinksMarkup(categories, tags)}<section class="news-empty-section" id="noticias" aria-labelledby="news-title"><div class="section-rule"><span>01</span><span>AGORA DA CIDADE</span><span class="section-rule-line"></span></div><div class="public-news-heading"><div><p class="eyebrow">NOTÍCIAS PUBLICADAS</p><h2 id="news-title">As vozes que movem <em>a cidade.</em></h2></div><p>Histórias, decisões e acontecimentos locais — publicados depois de revisão editorial.</p></div>${feed}</section><section class="identity-strip" id="identidade"><span class="identity-mark" aria-hidden="true">◖</span><p>Porque uma cidade que se escuta <strong>se entende melhor.</strong></p><span class="identity-stamp">DAQUI<br/>PRA TODO MUNDO</span></section></main>${footerMarkup()}</div>`;
}

function articleMediaMarkup(media: PublicArticleMedia[]): string {
  return media.map(item => {
    const src = mediaPath(item.objectKey);
    const caption = item.caption ? `<figcaption>${escapeHtml(item.caption)}</figcaption>` : "";
    if (item.mediaType === "image") {
      return `<figure class="public-article-media"><img src="${escapeHtml(src)}" alt="${escapeHtml(item.altText || "Imagem da notícia")}" loading="lazy"/>${caption}</figure>`;
    }
    if (item.mediaType === "video") {
      return `<figure class="public-article-media"><video controls preload="metadata" aria-label="${escapeHtml(item.altText || "Vídeo da notícia")}"><source src="${escapeHtml(src)}" type="${escapeHtml(item.mimeType)}"/></video>${caption}</figure>`;
    }
    if (item.mediaType === "audio") {
      return `<figure class="public-article-media"><audio controls preload="metadata"><source src="${escapeHtml(src)}" type="${escapeHtml(item.mimeType)}"/></audio>${caption}</figure>`;
    }
    return "";
  }).join("");
}

function articleMarkup(article: PublicArticle): string {
  const paragraphs = article.body
    .split(/\r?\n\s*\r?\n/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => `<p>${escapeHtml(block).replace(/\r?\n/g, "<br/>")}</p>`)
    .join("");
  const references = article.references.length
    ? `<section class="public-article-sources" id="fontes" aria-labelledby="sources-title"><h2 id="sources-title">Fontes e referências</h2><ol>${article.references.map(reference => { const safeUrl = safeHttpUrl(reference.url); return `<li>${safeUrl ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(reference.title)}</a>` : escapeHtml(reference.title)}${reference.organization ? ` — ${escapeHtml(reference.organization)}` : ""}${reference.referenceNote ? `<p>${escapeHtml(reference.referenceNote)}</p>` : ""}</li>`; }).join("")}</ol></section>`
    : "";
  const category = article.categoryName && article.categorySlug
    ? `<a href="/categorias/${encodeURIComponent(article.categorySlug)}">${escapeHtml(article.categoryName)}</a>`
    : escapeHtml(article.categoryName || "JORNALISMO LOCAL");
  const tags = article.tags.length
    ? `<nav class="public-article-tags" aria-label="Tags da notícia">${article.tags.map(tag => `<a href="/tags/${encodeURIComponent(tag.slug)}">#${escapeHtml(tag.name)}</a>`).join("")}</nav>`
    : "";
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main class="public-article-wrap"><nav class="public-breadcrumb" aria-label="Você está aqui"><a href="/">Início</a><span aria-hidden="true">/</span><span>Notícia</span></nav><article class="public-article" aria-labelledby="article-title"><p class="public-article-kicker">${category}</p><h1 id="article-title">${escapeHtml(article.title)}</h1>${article.subtitle ? `<p class="public-article-subtitle">${escapeHtml(article.subtitle)}</p>` : ""}${article.summary ? `<p class="public-article-summary">${escapeHtml(article.summary)}</p>` : ""}<div class="public-article-byline"><strong>${escapeHtml(article.bylineName || "Redação VOZ ATIVA")}</strong>${article.bylineTitle ? `<span>${escapeHtml(article.bylineTitle)}</span>` : ""}<time datetime="${escapeHtml(article.publishedAt?.toISOString?.() ?? article.publishedAt ?? "")}">${escapeHtml(formatDate(article.publishedAt))}</time></div>${tags}${articleMediaMarkup(article.media)}<div class="public-article-body">${paragraphs}</div>${references}<div class="public-article-actions"><a href="/">← Voltar às notícias</a><button type="button" data-share-article="true">Compartilhar notícia</button></div></article></main>${footerMarkup()}</div>`;
}

function taxonomyDescription(page: TaxonomyPage, kind: "category" | "tag"): string | null {
  if (kind !== "category" || !("description" in page) || typeof page.description !== "string" || !page.description.trim()) {
    return null;
  }
  return page.description;
}

function taxonomyMarkup(page: TaxonomyPage, kind: "category" | "tag"): string {
  const label = kind === "category" ? "Categoria" : "Tag";
  const eyebrow = kind === "category" ? "CATEGORIA" : "ASSUNTO";
  const description = taxonomyDescription(page, kind);
  const cards = page.articles.map(article => articleCard(article)).join("");
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main class="public-taxonomy-wrap"><nav class="public-breadcrumb" aria-label="Você está aqui"><a href="/">Início</a><span aria-hidden="true">/</span><span>${label}</span></nav><section class="public-taxonomy" aria-labelledby="taxonomy-title"><p class="eyebrow">${eyebrow}</p><h1 id="taxonomy-title">${escapeHtml(page.name)}</h1>${description ? `<p class="public-taxonomy-description">${escapeHtml(description)}</p>` : ""}<p class="public-taxonomy-count">${page.articles.length} ${page.articles.length === 1 ? "notícia publicada" : "notícias publicadas"}</p><div class="public-news-grid">${cards}</div></section></main>${footerMarkup()}</div>`;
}

function notFoundMarkup(): string {
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main class="public-404"><p class="eyebrow">A FREQUÊNCIA SUMIU</p><h1>Essa notícia não entrou no ar.</h1><p>O endereço pode ter mudado ou a matéria ainda não foi publicada.</p><a class="public-news-read" href="/">Voltar ao portal</a></main>${footerMarkup()}</div>`;
}

function taxonomyNotFoundMarkup(): string {
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main class="public-404"><p class="eyebrow">ASSUNTO NÃO ENCONTRADO</p><h1>Não há notícias publicadas neste endereço.</h1><p>Categorias e tags só aparecem no portal quando têm conteúdo publicado.</p><a class="public-news-read" href="/">Voltar ao portal</a></main>${footerMarkup()}</div>`;
}

function serviceUnavailableMarkup(): string {
  return `<div class="public-site public-ssr-site">${headerMarkup()}<main class="public-404"><p class="eyebrow">PORTAL TEMPORARIAMENTE INDISPONÍVEL</p><h1>Estamos reconectando as notícias.</h1><p>Tente novamente em instantes.</p><a class="public-news-read" href="/">Atualizar portal</a></main>${footerMarkup()}</div>`;
}

function documentHtml(template: string, input: { title: string; description: string; path: string; type: "website" | "article"; body: string; image?: string | null; noindex?: boolean }): string {
  const origin = publicOrigin();
  const canonical = origin ? new URL(input.path, origin).toString() : null;
  const title = escapeHtml(input.title);
  const description = escapeHtml(input.description.slice(0, 300));
  const appOriginMeta = `<meta name="app-public-origin" content="${escapeHtml(origin || "")}"/>`;
  const canonicalTag = canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}"/>` : "";
  const robotsTag = input.noindex ? `<meta name="robots" content="noindex, nofollow"/>` : "";
  const ogUrl = canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}"/>` : "";
  const imageUrl = input.image && origin ? new URL(input.image, origin).toString() : null;
  const socialImage = imageUrl
    ? `<meta property="og:image" content="${escapeHtml(imageUrl)}"/><meta name="twitter:image" content="${escapeHtml(imageUrl)}"/><meta name="twitter:card" content="summary_large_image"/>`
    : `<meta name="twitter:card" content="summary"/>`;
  const metadata = `<title>${title}</title><meta name="description" content="${description}"/><meta property="og:site_name" content="VOZ ATIVA — Jornalismo local"/><meta property="og:type" content="${input.type}"/><meta property="og:title" content="${title}"/><meta property="og:description" content="${description}"/>${ogUrl}${socialImage}<meta name="twitter:title" content="${title}"/><meta name="twitter:description" content="${description}"/>${canonicalTag}${robotsTag}${appOriginMeta}`;
  const withoutDynamicHead = template
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\b(?=[^>]*\b(?:name|property)=["'](?:description|og:[^"']+|twitter:[^"']+|robots|app-public-origin)["'])[^>]*\/?\s*>/gi, "")
    .replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\/?\s*>/gi, "");
  const withHead = withoutDynamicHead.replace("</head>", `${metadata}</head>`);
  return withHead.replace(/<div id=["']root["']><\/div>/, `<div id="root" data-server-rendered="true">${input.body}</div>`);
}

function notFoundResponse(template: string, pathname: string, type: "article" | "website", taxonomy = false) {
  return {
    status: 404,
    html: documentHtml(template, {
      title: taxonomy ? "Assunto não encontrado — VOZ ATIVA" : "Notícia não encontrada — VOZ ATIVA",
      description: taxonomy ? "Esta categoria ou tag não tem notícias publicadas." : "Esta notícia não está disponível.",
      path: pathname,
      type,
      body: taxonomy ? taxonomyNotFoundMarkup() : notFoundMarkup(),
      noindex: true,
    }),
  };
}

function unavailableResponse(template: string, pathname: string, type: "article" | "website") {
  return {
    status: 503,
    html: documentHtml(template, {
      title: "Portal temporariamente indisponível — VOZ ATIVA",
      description: "Tente novamente em instantes.",
      path: pathname,
      type,
      body: serviceUnavailableMarkup(),
      noindex: true,
    }),
  };
}

export async function renderPublicPage(pathname: string, template: string) {
  if (pathname === "/") {
    try {
      const [articles, categories, tags] = await Promise.all([
        listPublicArticles(8),
        listPublicCategories(),
        listPublicTags(),
      ]);
      return {
        status: 200,
        html: documentHtml(template, {
          title: "VOZ ATIVA — Jornalismo local",
          description: BRAND_DESCRIPTION,
          path: "/",
          type: "website",
          body: homeMarkup(articles, categories, tags),
          image: BRAND_LOGO,
        }),
      };
    } catch {
      return unavailableResponse(template, "/", "website");
    }
  }

  const taxonomyMatch = pathname.match(/^\/(categorias|tags)\/([^/]+)\/?$/);
  if (taxonomyMatch) {
    const kind = taxonomyMatch[1] === "categorias" ? "category" : "tag";
    let slug = "";
    try {
      slug = decodeURIComponent(taxonomyMatch[2]);
    } catch {
      slug = "";
    }
    if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return notFoundResponse(template, pathname, "website", true);
    }
    try {
      const page = kind === "category"
        ? await getPublicCategoryPage(slug)
        : await getPublicTagPage(slug);
      if (!page) return notFoundResponse(template, pathname, "website", true);
      const description = taxonomyDescription(page, kind)
        || `Notícias publicadas sobre ${page.name}, no jornalismo local da VOZ ATIVA.`;
      return {
        status: 200,
        html: documentHtml(template, {
          title: `${page.name} — ${kind === "category" ? "Categoria" : "Tag"} | VOZ ATIVA`,
          description,
          path: `/${taxonomyMatch[1]}/${encodeURIComponent(page.slug)}`,
          type: "website",
          body: taxonomyMarkup(page, kind),
          image: BRAND_LOGO,
        }),
      };
    } catch {
      return unavailableResponse(template, pathname, "website");
    }
  }

  const match = pathname.match(/^\/noticias\/([^/]+)\/?$/);
  let slug = "";
  if (match) {
    try {
      slug = decodeURIComponent(match[1]);
    } catch {
      slug = "";
    }
  }
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return notFoundResponse(template, pathname, "article");
  }

  try {
    const article = await getPublicArticleBySlug(slug);
    if (!article) return notFoundResponse(template, pathname, "article");
    const description = article.summary || article.subtitle || article.body.slice(0, 160) || BRAND_DESCRIPTION;
    const image = article.media.find(item => item.role === "hero" && item.mediaType === "image")?.objectKey;
    return {
      status: 200,
      html: documentHtml(template, {
        title: `${article.title} — VOZ ATIVA`,
        description,
        path: `/noticias/${encodeURIComponent(article.slug)}`,
        type: "article",
        body: articleMarkup(article),
        image: image ? mediaPath(image) : BRAND_LOGO,
      }),
    };
  } catch {
    return unavailableResponse(template, pathname, "article");
  }
}
