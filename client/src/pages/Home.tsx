import { useEffect } from "react";
import { ArrowDown, ArrowUpRight, Megaphone } from "lucide-react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { setPublicMetadata } from "@/lib/publicMetadata";

const BRAND_LOGO = "/vozativa-brand.webp";

function formatDate(value: Date | string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

export default function Home() {
  const feed = trpc.editorial.publicList.useQuery(undefined, {
    retry: false,
    staleTime: 30_000,
  });
  const categoriesFeed = trpc.editorial.publicCategories.useQuery(undefined, {
    retry: false,
    staleTime: 30_000,
  });
  const tagsFeed = trpc.editorial.publicTags.useQuery(undefined, {
    retry: false,
    staleTime: 30_000,
  });
  const articles = feed.data ?? [];
  const publicCategories = categoriesFeed.data ?? [];
  const publicTags = tagsFeed.data ?? [];

  useEffect(() => {
    setPublicMetadata({
      title: "VOZ ATIVA — Jornalismo local",
      description: "Notícia daqui, feita com quem vive aqui. Jornalismo local que amplifica as vozes da comunidade.",
      path: "/",
      type: "website",
      image: BRAND_LOGO,
    });
  }, []);

  return (
    <div className="public-site">
      <div className="ticker-bar" aria-label="Identidade do portal">
        <span>JORNALISMO DE BAIRRO</span>
        <span className="ticker-wave" aria-hidden="true">)))</span>
        <span>A CIDADE FALA. A GENTE ESCUTA.</span>
        <span className="ticker-wave" aria-hidden="true">)))</span>
        <span>NOTÍCIA DAQUI, FEITA COM QUEM VIVE AQUI.</span>
      </div>

      <header className="public-header">
        <a className="brand-lockup public-brand" href="#topo" aria-label="Voz Ativa — início">
          <img className="brand-logo-image" src={BRAND_LOGO} alt="" />
          <span className="public-brand-kicker">JORNALISMO LOCAL</span>
        </a>
        <nav className="public-nav" aria-label="Navegação principal">
          <a href="#noticias">Notícias</a>
          <a href="#identidade">Nossa voz</a>
        </nav>
        <Link href="/admin" className="public-admin-link">Painel da redação <ArrowUpRight size={16} aria-hidden="true" /></Link>
      </header>

      <main id="topo">
        <section className="hero-section" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><span className="red-dot" aria-hidden="true" /> JORNALISMO FEITO PERTO</p>
            <h1 id="hero-title">O que acontece <em>por aqui,</em> importa.</h1>
            <p className="hero-description">A vida da cidade contada por quem vive nela. Um espaço aberto para as histórias, as perguntas e as vozes da nossa comunidade.</p>
            <a className="text-link" href="#noticias">Explore as notícias <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
          <figure className="hero-art">
            <img src={BRAND_LOGO} alt="Logo VOZ ATIVA com lettering azul, megafone laranja, ondas sonoras, ponte e rio." />
            <figcaption><span>VOZ ATIVA</span><span>AMPLIFICANDO O QUE É DAQUI</span></figcaption>
          </figure>
        </section>

        {(publicCategories.length > 0 || publicTags.length > 0) && (
          <nav className="taxonomy-strip" aria-label="Explorar notícias por assunto">
            <span>Explore por assunto</span>
            {publicCategories.map(category => <Link key={`category-${category.id}`} href={`/categorias/${encodeURIComponent(category.slug)}`}>{category.name}</Link>)}
            {publicTags.map(tag => <Link key={`tag-${tag.id}`} href={`/tags/${encodeURIComponent(tag.slug)}`}>#{tag.name}</Link>)}
          </nav>
        )}

        <section className="news-empty-section" id="noticias" aria-labelledby="news-title">
          <div className="section-rule"><span>01</span><span>AGORA DA CIDADE</span><span className="section-rule-line" /></div>
          {feed.isLoading ? (
            <div className="inline-loading" role="status"><span className="spinner" aria-hidden="true" /> Buscando notícias publicadas…</div>
          ) : feed.isError ? (
            <div className="news-empty-state" role="alert">
              <h2 id="news-title">Não foi possível carregar as notícias.</h2>
              <p>O portal não exibe conteúdo sem confirmar a publicação. Tente novamente em instantes.</p>
              <button className="news-retry-button" type="button" onClick={() => void feed.refetch()}>Tentar novamente</button>
            </div>
          ) : articles.length === 0 ? (
            <div className="news-empty-grid">
              <div>
                <p className="eyebrow">NOTÍCIAS PUBLICADAS</p>
                <h2 id="news-title">A conversa<br />está começando.</h2>
              </div>
              <div className="empty-note">
                <span className="empty-wave" aria-hidden="true">)))</span>
                <p>Ainda estamos preparando a primeira edição. Quando uma matéria for revisada e publicada pela redação, ela aparece aqui — sem rascunhos, sem atalhos.</p>
                <span className="empty-note-foot">CONTEÚDO PUBLICADO, SEMPRE.</span>
              </div>
            </div>
          ) : (
            <>
              <div className="public-news-heading">
                <div><p className="eyebrow">NOTÍCIAS PUBLICADAS</p><h2 id="news-title">As vozes que movem <em>a cidade.</em></h2></div>
                <p>Histórias, decisões e acontecimentos locais — publicados depois de revisão editorial.</p>
              </div>
              <div className="public-news-grid">
                {articles.map(article => (
                  <article className="public-news-card" key={article.id}>
                    <p className="public-news-meta">{article.categoryName && article.categorySlug ? <><Link href={`/categorias/${encodeURIComponent(article.categorySlug)}`}>{article.categoryName}</Link>{" · "}</> : "Notícia local · "}{formatDate(article.publishedAt)}</p>
                    <h3><Link href={`/noticias/${encodeURIComponent(article.slug)}`}>{article.title}</Link></h3>
                    <p>{article.summary || article.subtitle || "Acompanhe esta notícia da comunidade no portal VOZ ATIVA."}</p>
                    <span className="public-news-byline">{article.bylineName || "Redação VOZ ATIVA"}</span>
                    <Link className="public-news-read" href={`/noticias/${encodeURIComponent(article.slug)}`}>Ler mais <span aria-hidden="true">→</span></Link>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="identity-strip" id="identidade">
          <span className="identity-mark" aria-hidden="true"><Megaphone /></span>
          <p>Porque uma cidade que se escuta <strong>se entende melhor.</strong></p>
          <span className="identity-stamp">DAQUI<br />PRA TODO MUNDO</span>
        </section>
      </main>

      <footer className="public-footer">
        <a className="footer-brand" href="#topo" aria-label="Voz Ativa — voltar ao início">
          <img className="footer-brand-image" src={BRAND_LOGO} alt="" />
        </a>
        <p>Notícia daqui, feita com quem vive aqui.</p>
        <Link href="/admin" className="footer-admin-link">Acesso da redação <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </footer>
    </div>
  );
}
