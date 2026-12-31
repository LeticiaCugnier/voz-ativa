import { useEffect } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { setPublicMetadata } from "@/lib/publicMetadata";

export default function PublicTaxonomy({
  kind,
  slug,
}: {
  kind: "category" | "tag";
  slug: string;
}) {
  const isCategory = kind === "category";
  const categoryQuery = trpc.editorial.publicCategoryBySlug.useQuery(
    { slug },
    { enabled: isCategory, retry: false, staleTime: 30_000 },
  );
  const tagQuery = trpc.editorial.publicTagBySlug.useQuery(
    { slug },
    { enabled: !isCategory, retry: false, staleTime: 30_000 },
  );
  const isLoading = isCategory ? categoryQuery.isLoading : tagQuery.isLoading;
  const isError = isCategory ? categoryQuery.isError : tagQuery.isError;
  const isSuccess = isCategory ? categoryQuery.isSuccess : tagQuery.isSuccess;
  const data = isCategory ? categoryQuery.data : tagQuery.data;
  const pathPrefix = isCategory ? "/categorias" : "/tags";

  useEffect(() => {
    if (isSuccess && !data) window.location.replace("/404");
  }, [data, isSuccess]);

  useEffect(() => {
    if (!data) return;
    const categoryDescription = isCategory ? categoryQuery.data?.description ?? "" : "";
    const description = categoryDescription || `Notícias publicadas sobre ${data.name}, no jornalismo local da VOZ ATIVA.`;
    setPublicMetadata({
      title: `${data.name} — ${isCategory ? "Categoria" : "Tag"} | VOZ ATIVA`,
      description,
      path: `${pathPrefix}/${encodeURIComponent(data.slug)}`,
      type: "website",
      image: "/vozativa-brand.webp",
    });
  }, [data, pathPrefix]);

  if (isLoading) {
    return <main className="public-article-state" role="status"><span className="spinner" aria-hidden="true" /> Carregando notícias…</main>;
  }
  if (isError) {
    return <main className="public-article-state" role="alert"><h1>Assunto indisponível</h1><p>Não foi possível confirmar notícias publicadas para este endereço.</p><Link href="/">Voltar ao portal</Link></main>;
  }
  if (!data) return null;

  return (
    <div className="public-site">
      <div className="ticker-bar" aria-label="Identidade do portal"><span>JORNALISMO DE BAIRRO</span><span className="ticker-wave" aria-hidden="true">)))</span><span>A CIDADE FALA. A GENTE ESCUTA.</span><span className="ticker-wave" aria-hidden="true">)))</span><span>NOTÍCIA DAQUI, FEITA COM QUEM VIVE AQUI.</span></div>
      <header className="public-header">
        <Link className="brand-lockup public-brand" href="/" aria-label="Voz Ativa — início"><img className="brand-logo-image" src="/vozativa-brand.webp" alt="" /><span className="public-brand-kicker">JORNALISMO LOCAL</span></Link>
        <nav className="public-nav" aria-label="Navegação principal"><Link href="/">Início</Link><Link href="/#noticias">Notícias</Link></nav>
        <Link href="/admin" className="public-admin-link">Painel da redação <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </header>
      <main className="public-taxonomy-wrap">
        <nav className="public-breadcrumb" aria-label="Você está aqui"><Link href="/">Início</Link><span aria-hidden="true">/</span><span>{isCategory ? "Categoria" : "Tag"}</span></nav>
        <section className="public-taxonomy" aria-labelledby="taxonomy-title">
          <p className="eyebrow">{isCategory ? "CATEGORIA" : "ASSUNTO"}</p>
          <h1 id="taxonomy-title">{data.name}</h1>
          {isCategory && categoryQuery.data?.description && <p className="public-taxonomy-description">{categoryQuery.data.description}</p>}
          <p className="public-taxonomy-count">{data.articles.length} {data.articles.length === 1 ? "notícia publicada" : "notícias publicadas"}</p>
          <div className="public-news-grid">
            {data.articles.map(article => (
              <article className="public-news-card" key={article.id}>
                <p className="public-news-meta">
                  {article.categoryName && article.categorySlug
                    ? <Link href={`/categorias/${encodeURIComponent(article.categorySlug)}`}>{article.categoryName}</Link>
                    : "Notícia local"}
                  {" · "}{article.publishedAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" }).format(new Date(article.publishedAt)) : ""}
                </p>
                <h2><Link href={`/noticias/${encodeURIComponent(article.slug)}`}>{article.title}</Link></h2>
                <p>{article.summary || article.subtitle || "Acompanhe esta notícia da comunidade no portal VOZ ATIVA."}</p>
                <span className="public-news-byline">{article.bylineName || "Redação VOZ ATIVA"}</span>
                <Link className="public-news-read" href={`/noticias/${encodeURIComponent(article.slug)}`}>Ler notícia <span aria-hidden="true">→</span></Link>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="public-footer"><Link className="footer-brand" href="/" aria-label="Voz Ativa — voltar ao início"><img className="footer-brand-image" src="/vozativa-brand.webp" alt="" /></Link><p>Notícia daqui, feita com quem vive aqui.</p><Link href="/admin" className="footer-admin-link">Acesso da redação <ArrowUpRight size={15} aria-hidden="true" /></Link></footer>
    </div>
  );
}
