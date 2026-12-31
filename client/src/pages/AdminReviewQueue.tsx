import { ArrowRight, ClipboardCheck, RefreshCw } from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

function formatDate(value: Date | string | null) {
  if (!value) return "Aguardando envio";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

export default function AdminReviewQueue() {
  const auth = useAuth();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const canReview = Boolean(access.data?.canReviewNews);
  const queue = trpc.editorial.reviewQueue.useQuery(undefined, {
    enabled: Boolean(auth.user && canReview),
    retry: false,
  });

  if (auth.loading || (auth.user && access.isLoading)) {
    return <div className="auth-state" role="status"><span className="spinner" aria-hidden="true" /> Verificando acesso editorial…</div>;
  }
  if (!auth.user) {
    return <main className="login-page"><div className="login-card"><p className="eyebrow">ÁREA DA REDAÇÃO</p><h1>Entre na<br/><em>redação.</em></h1><p className="login-copy">A fila de revisão é privada e exige uma conta autorizada.</p><Button asChild className="terra-button login-button"><Link href="/admin/login">Entrar com e-mail e senha</Link></Button><Link className="login-back" href="/">Voltar ao portal público</Link></div></main>;
  }
  if (access.isError) return <div className="auth-state auth-error" role="alert">Não foi possível verificar suas permissões.</div>;
  if (!canReview) return <main className="login-page"><div className="login-card"><p className="eyebrow">ACESSO RESTRITO</p><h1>Permissão<br/><em>necessária.</em></h1><p className="login-copy">A fila e as decisões editoriais exigem a permissão <code>news.review</code>, validada no servidor.</p><Link className="login-back" href="/admin">Voltar ao painel</Link></div></main>;

  const userName = auth.user.name || auth.user.email || "Equipe editorial";
  const rows = queue.data ?? [];
  return (
    <AdminShell
      title="Fila de revisão"
      eyebrow="AVALIAÇÃO EDITORIAL"
      userName={userName}
      canReview
      onLogout={() => void auth.logout().then(() => window.location.assign("/"))}
    >
      <section className="review-intro">
        <div><p className="eyebrow">ANTES DE IR AO AR</p><p>Leia o texto, deixe comentários ligados à versão avaliada e registre a decisão editorial.</p></div>
        <span className="permission-chip"><ClipboardCheck size={15} aria-hidden="true" /> {queue.isLoading ? "…" : rows.length} NA FILA</span>
      </section>

      {queue.isError && <div className="inline-error" role="alert"><strong>Não foi possível carregar a fila.</strong><p>Verifique se a migration 0006 foi aplicada e se a função da sua conta inclui <code>news.review</code>.</p><button type="button" className="news-retry-button" onClick={() => void queue.refetch()}><RefreshCw size={14} aria-hidden="true"/> Tentar novamente</button></div>}

      <section className="panel-card review-queue-card" aria-labelledby="review-queue-title">
        <div className="panel-card-heading"><div><p className="eyebrow">MATÉRIAS ENVIADAS</p><h2 id="review-queue-title">Aguardando avaliação</h2></div><span className="card-number">{queue.isLoading ? "…" : rows.length}</span></div>
        {queue.isLoading ? <div className="inline-loading" role="status"><span className="spinner" aria-hidden="true"/> Carregando a fila…</div> : queue.isError ? null : rows.length === 0 ? (
          <div className="news-empty-state"><span className="news-empty-mark" aria-hidden="true">✓</span><h3>Fila em dia.</h3><p>Quando um rascunho for enviado para revisão, ele aparecerá aqui.</p><Link className="panel-card-link" href="/admin/news">Abrir Posts <ArrowRight size={16} aria-hidden="true"/></Link></div>
        ) : (
          <div className="people-table-wrap"><table className="people-table review-table"><thead><tr><th scope="col">Matéria</th><th scope="col">Autoria pública</th><th scope="col">Enviada</th><th scope="col">Versão</th><th scope="col">Ação</th></tr></thead><tbody>{rows.map(article => <tr key={article.id}><td><span className="news-row-title">{article.title}</span><span className="news-row-slug">/{article.slug}</span></td><td className="news-byline-cell">{article.bylineName || article.creatorName || "Redação VOZ ATIVA"}</td><td className="date-cell">{formatDate(article.submittedAt)}</td><td><span className="news-status news-status-review">v{article.version}</span></td><td><Link className="news-edit-link" href={`/admin/review/${article.id}`}>Avaliar <ArrowRight size={14} aria-hidden="true"/></Link></td></tr>)}</tbody></table></div>
        )}
        <div className="people-card-foot"><span>Exibindo até 100 matérias enviadas mais antigas primeiro.</span><Link href="/admin" className="panel-card-link">Voltar ao painel <ArrowRight size={16} aria-hidden="true"/></Link></div>
      </section>
    </AdminShell>
  );
}
