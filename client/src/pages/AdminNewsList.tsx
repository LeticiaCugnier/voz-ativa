import { ArrowRight, FilePlus2, RefreshCw, Trash2 } from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

const statusLabels: Record<string, string> = {
  draft: "Rascunho",
  review: "Em revisão",
  approved: "Aprovado",
  scheduled: "Agendado",
  published: "Publicado",
  archived: "Arquivado",
};

function formatDate(value: Date | string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function AdminNewsList() {
  const auth = useAuth();
  const utils = trpc.useUtils();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const canReadPosts = Boolean(
    access.data?.canCreateNews || access.data?.canManageNews
  );
  const articles = trpc.editorial.list.useQuery(undefined, {
    enabled: canReadPosts,
    retry: false,
  });
  const canManage = Boolean(access.data?.canManageNews);
  const canReview = Boolean(access.data?.canReviewNews);
  const canDelete = Boolean(access.data?.canDeleteNews);
  const deleteMutation = trpc.editorial.deleteArticle.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.editorial.list.invalidate(), utils.editorial.publicList.invalidate(), articles.refetch()]);
    },
  });
  const archiveMutation = trpc.editorial.archivePublished.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.editorial.list.invalidate(), utils.editorial.publicList.invalidate(), articles.refetch()]);
    },
  });

  if (auth.loading || (auth.user && access.isLoading)) {
    return (
      <div className="auth-state" role="status">
        <span className="spinner" aria-hidden="true" />
        Verificando acesso editorial…
      </div>
    );
  }
  if (!auth.user) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ÁREA DA REDAÇÃO</p>
          <h1>
            Entre na
            <br />
            <em>redação.</em>
          </h1>
          <p className="login-copy">
            Entre com o e-mail e a senha da conta autorizada para gerenciar
            notícias.
          </p>
          <Button asChild className="terra-button login-button">
            <Link href="/admin/login">
              Entrar com e-mail e senha{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </Button>
          <Link className="login-back" href="/">
            Voltar ao portal público
          </Link>
        </div>
      </main>
    );
  }
  if (access.isError)
    return (
      <div className="auth-state auth-error" role="alert">
        Não foi possível verificar suas permissões editoriais. Tente novamente
        mais tarde.
      </div>
    );
  if (!canReadPosts) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ACESSO RESTRITO</p>
          <h1>
            Permissão
            <br />
            <em>necessária.</em>
          </h1>
          <p className="login-copy">
            Esta conta não tem permissão para criar ou gerenciar notícias.
          </p>
          <Link className="login-back" href="/">
            Voltar ao portal público
          </Link>
        </div>
      </main>
    );
  }

  const userName = auth.user.name || auth.user.email || "Equipe editorial";
  const rows = articles.data ?? [];
  return (
    <AdminShell
      title="Posts"
      eyebrow="GESTÃO EDITORIAL"
      userName={userName}
      canReview={canReview}
      onLogout={() =>
        void auth.logout().then(() => window.location.assign("/"))
      }
    >
      <section className="news-toolbar" aria-label="Ações de notícias">
        <div>
          <p className="eyebrow">REDAÇÃO VOZ ATIVA</p>
          <p className="news-toolbar-copy">
            Crie e organize notícias. Rascunhos ficam privados e não aparecem no
            portal público.
          </p>
        </div>
        <Button asChild className="terra-button news-create-button">
          <Link href="/admin/news/new">
            <FilePlus2 size={17} aria-hidden="true" /> Novo post
          </Link>
        </Button>
      </section>

      {articles.isError && (
        <div className="inline-error" role="alert">
          Não foi possível carregar os posts.{" "}
          <button
            className="news-retry-button"
            type="button"
            onClick={() => void articles.refetch()}
          >
            <RefreshCw size={14} aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      )}

      <section
        className="panel-card people-card news-card"
        aria-labelledby="news-list-title"
      >
        <div className="panel-card-heading">
          <div>
            <p className="eyebrow">CONTEÚDO EDITORIAL</p>
            <h2 id="news-list-title">Suas notícias</h2>
          </div>
          <span className="card-number">
            {articles.isLoading ? "…" : rows.length}
          </span>
        </div>
        {articles.isLoading ? (
          <div className="inline-loading">
            <span className="spinner" aria-hidden="true" /> Carregando notícias…
          </div>
        ) : articles.isError ? null : rows.length === 0 ? (
          <div className="news-empty-state">
            <span className="news-empty-mark" aria-hidden="true">
              01
            </span>
            <h3>Seu primeiro post começa aqui.</h3>
            <p>
              Escreva a notícia e salve como rascunho. Só conteúdos publicados
              com autorização aparecem para o público.
            </p>
            <Button asChild className="terra-button">
              <Link href="/admin/news/new">
                <FilePlus2 size={16} aria-hidden="true" /> Criar primeiro post
              </Link>
            </Button>
          </div>
        ) : (
          <div className="people-table-wrap">
            <table className="people-table news-table">
              <thead>
                <tr>
                  <th scope="col">Notícia</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Autoria pública</th>
                  <th scope="col">Atualizada</th>
                  <th scope="col">Ação</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(article => {
                  const editable =
                    article.status === "draft" &&
                    (canManage || article.createdByUserId === auth.user?.id);
                  const canReadHistory = canReview || canManage;
                  return (
                    <tr key={article.id}>
                      <td>
                        <span className="news-row-title">{article.title}</span>
                        <span className="news-row-slug">/{article.slug}</span>
                      </td>
                      <td>
                        <span
                          className={`news-status news-status-${article.status}`}
                        >
                          {statusLabels[article.status] ?? article.status}
                        </span>
                      </td>
                      <td className="news-byline-cell">
                        {article.bylineName || "Não definida"}
                      </td>
                      <td className="date-cell">
                        {formatDate(article.updatedAt)}
                      </td>
                      <td>
                        {editable ? (
                          <div className="news-row-actions">
                            <Link
                              className="news-edit-link"
                              href={`/admin/news/${article.id}/edit`}
                            >
                              Editar <ArrowRight size={14} aria-hidden="true" />
                            </Link>
                            {canReadHistory && (
                              <Link className="news-edit-link" href={`/admin/review/${article.id}`}>
                                Histórico
                              </Link>
                            )}
                          </div>
                        ) : canReadHistory ? (
                          <Link className="news-edit-link" href={`/admin/review/${article.id}`}>
                            {article.status === "review" ? "Acompanhar revisão" : "Histórico"} <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="news-readonly">Somente leitura</span>
                        )}
                        {canDelete && (
                          <Button type="button" variant="outline" className="delete-user-button" disabled={deleteMutation.isPending} onClick={() => {
                            if (window.confirm(`Excluir “${article.title}” de vez? Isso apaga o post, as mídias e a fila social dele, mesmo se já estiver publicado. Não dá pra desfazer.`)) {
                              deleteMutation.mutate({ articleId: article.id });
                            }
                          }}><Trash2 size={14} aria-hidden="true" /> Excluir</Button>
                        )}
                        {access.data?.isAdmin && article.status === "published" && (
                          <Button type="button" variant="outline" disabled={archiveMutation.isPending} onClick={() => {
                            if (window.confirm(`Retirar “${article.title}” do portal? O histórico editorial será preservado.`)) {
                              archiveMutation.mutate({ articleId: article.id, expectedVersion: article.version });
                            }
                          }}>Retirar do portal</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="people-card-foot">
          <span>
            {canManage
              ? "Você pode consultar os posts de toda a equipe."
              : "A lista mostra os rascunhos criados por você."}{" "}
            Limite: 100 mais recentes.
          </span>
          <Link href="/admin" className="panel-card-link">
            Voltar ao painel <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
      {deleteMutation.error && <div className="inline-error" role="alert">{deleteMutation.error.message || "Não foi possível excluir o post."}</div>}
      {archiveMutation.error && <div className="inline-error" role="alert">{archiveMutation.error.message || "Não foi possível retirar a matéria do portal."}</div>}
      <p className="privacy-note">
        Rascunhos e conteúdos não publicados permanecem no ambiente privado da
        redação.
      </p>
    </AdminShell>
  );
}
