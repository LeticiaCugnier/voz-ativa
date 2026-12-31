import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Share2 } from "lucide-react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { setPublicMetadata } from "@/lib/publicMetadata";

const BRAND_LOGO = "/vozativa-brand.webp";

function formatDate(value: Date | string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

function publicMediaUrl(objectKey: string) {
  if (/^https?:\/\//i.test(objectKey) || objectKey.startsWith("/uploads/")) return objectKey;
  const clean = objectKey.replace(/^\/+/, "").replace(/^manus-storage\//, "");
  return `/manus-storage/${clean.split("/").map(encodeURIComponent).join("/")}`;
}

export default function PublicArticle({ slug }: { slug: string }) {
  const [shareMessage, setShareMessage] = useState("");
  const articleQuery = trpc.editorial.publicArticleBySlug.useQuery(
    { slug },
    { retry: false, staleTime: 30_000 }
  );
  const article = articleQuery.data;

  useEffect(() => {
    if (articleQuery.isSuccess && !article) {
      window.location.replace("/404");
    }
  }, [article, articleQuery.isSuccess]);

  useEffect(() => {
    if (!article) return;
    setPublicMetadata({
      title: `${article.title} — VOZ ATIVA`,
      description: article.summary || article.subtitle || article.body.slice(0, 160) || "Notícia daqui, feita com quem vive aqui. Jornalismo local que amplifica as vozes da comunidade.",
      path: `/noticias/${encodeURIComponent(article.slug)}`,
      type: "article",
      image: article.media.find(item => item.role === "hero" && item.mediaType === "image")
        ? publicMediaUrl(article.media.find(item => item.role === "hero" && item.mediaType === "image")!.objectKey)
        : BRAND_LOGO,
    });
  }, [article]);

  async function shareArticle() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: article?.title || "VOZ ATIVA", url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareMessage("Link copiado.");
      } else {
        setShareMessage("Copie o endereço desta página para compartilhar.");
      }
    } catch {
      setShareMessage("Não foi possível compartilhar agora.");
    }
  }

  if (articleQuery.isLoading) {
    return <main className="public-article-state" role="status"><span className="spinner" aria-hidden="true" /> Carregando notícia…</main>;
  }
  if (articleQuery.isError) {
    return <main className="public-article-state" role="alert"><h1>Notícia indisponível</h1><p>Não foi possível confirmar uma publicação para este endereço.</p><Link href="/">Voltar ao portal</Link></main>;
  }
  if (!article) return null;

  const paragraphs = article.body.split(/\r?\n\s*\r?\n/).map(part => part.trim()).filter(Boolean);
  const heroMedia = article.media.find(item => item.role === "hero");
  const otherMedia = article.media.filter(item => item.id !== heroMedia?.id);

  function renderMedia(item: NonNullable<typeof article>["media"][number]) {
    const src = publicMediaUrl(item.objectKey);
    if (item.mediaType === "image") {
      return <figure className="public-article-media" key={item.id}><img src={src} alt={item.altText || "Imagem da notícia"} loading="lazy" />{item.caption && <figcaption>{item.caption}</figcaption>}</figure>;
    }
    if (item.mediaType === "video") {
      return <figure className="public-article-media" key={item.id}><video controls preload="metadata" aria-label={item.altText || "Vídeo da notícia"}><source src={src} type={item.mimeType} /></video>{item.caption && <figcaption>{item.caption}</figcaption>}</figure>;
    }
    if (item.mediaType === "audio") {
      return <figure className="public-article-media" key={item.id}><audio controls preload="metadata"><source src={src} type={item.mimeType} /></audio>{item.caption && <figcaption>{item.caption}</figcaption>}</figure>;
    }
    return null;
  }

  return (
    <div className="public-site">
      <div className="ticker-bar" aria-label="Identidade do portal"><span>JORNALISMO DE BAIRRO</span><span className="ticker-wave" aria-hidden="true">)))</span><span>A CIDADE FALA. A GENTE ESCUTA.</span><span className="ticker-wave" aria-hidden="true">)))</span><span>NOTÍCIA DAQUI, FEITA COM QUEM VIVE AQUI.</span></div>
      <header className="public-header">
        <Link className="brand-lockup public-brand" href="/" aria-label="Voz Ativa — início"><img className="brand-logo-image" src={BRAND_LOGO} alt="" /><span className="public-brand-kicker">JORNALISMO LOCAL</span></Link>
        <nav className="public-nav" aria-label="Navegação principal"><Link href="/">Início</Link><Link href="/#noticias">Notícias</Link></nav>
        <Link href="/admin" className="public-admin-link">Painel da redação</Link>
      </header>
      <main className="public-article-wrap">
        <nav className="public-breadcrumb" aria-label="Você está aqui"><Link href="/">Início</Link><span aria-hidden="true">/</span><span>Notícia</span></nav>
        <article className="public-article">
          <p className="public-article-kicker">{article.categoryName && article.categorySlug ? <Link href={`/categorias/${encodeURIComponent(article.categorySlug)}`}>{article.categoryName}</Link> : article.categoryName || "JORNALISMO LOCAL"}</p>
          <h1>{article.title}</h1>
          {article.subtitle && <p className="public-article-subtitle">{article.subtitle}</p>}
          {article.summary && <p className="public-article-summary">{article.summary}</p>}
          <div className="public-article-byline"><strong>{article.bylineName || "Redação VOZ ATIVA"}</strong>{article.bylineTitle && <span>{article.bylineTitle}</span>}<time dateTime={article.publishedAt ? new Date(article.publishedAt).toISOString() : undefined}>{formatDate(article.publishedAt)}</time></div>
          {article.tags.length > 0 && <nav className="public-article-tags" aria-label="Tags da notícia">{article.tags.map(tag => <Link key={tag.id} href={`/tags/${encodeURIComponent(tag.slug)}`}>#{tag.name}</Link>)}</nav>}
          {heroMedia && renderMedia(heroMedia)}
          <div className="public-article-body">{paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          {otherMedia.map(renderMedia)}
          {article.references.length > 0 && <section className="public-article-sources" id="fontes"><h2>Fontes e referências</h2><ol>{article.references.map(reference => <li key={reference.id}><a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.title}</a>{reference.organization ? ` — ${reference.organization}` : ""}{reference.referenceNote && <p>{reference.referenceNote}</p>}</li>)}</ol></section>}
          <div className="public-article-actions"><Link href="/" className="public-back-link"><ArrowLeft size={15} aria-hidden="true" /> Voltar às notícias</Link><button type="button" onClick={() => void shareArticle()}><Share2 size={15} aria-hidden="true" /> Compartilhar notícia</button></div>
          {shareMessage && <p className="public-share-message" role="status">{shareMessage}</p>}
        </article>
      </main>
      <footer className="public-footer"><Link className="footer-brand" href="/" aria-label="Voz Ativa — voltar ao início"><img className="footer-brand-image" src={BRAND_LOGO} alt="" /></Link><p>Notícia daqui, feita com quem vive aqui.</p><Link href="/admin" className="footer-admin-link">Acesso da redação <ArrowUpRight size={15} aria-hidden="true" /></Link></footer>
    </div>
  );
}
