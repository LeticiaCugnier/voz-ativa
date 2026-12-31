import { useEffect } from "react";
import {
  ArrowRight,
  Clock3,
  FileText,
  KeyRound,
  Megaphone,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

function LoadingScreen() {
  return (
    <div className="auth-state" role="status">
      <span className="spinner" aria-hidden="true" />
      Verificando acesso à redação…
    </div>
  );
}

export default function AdminDashboard() {
  const auth = useAuth();
  const [, setLocation] = useLocation();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const isAdmin = Boolean(access.data?.isAdmin);
  const overview = trpc.admin.overview.useQuery(undefined, {
    enabled: isAdmin,
    retry: false,
  });
  useEffect(() => {
    if (access.data?.canAccessAdmin && !isAdmin) setLocation("/admin/news");
  }, [access.data?.canAccessAdmin, isAdmin, setLocation]);

  if (auth.loading || (auth.user && access.isLoading)) return <LoadingScreen />;

  if (!auth.user) {
    return (
      <main className="login-page">
        <Link className="brand-lockup login-brand" href="/">
          <img
            className="brand-logo-image"
            src="/vozativa-brand.webp"
            alt="VOZ ATIVA — jornalismo local"
          />
          <span className="public-brand-kicker">JORNALISMO LOCAL</span>
        </Link>
        <div className="login-card">
          <p className="eyebrow">
            <span className="red-dot" aria-hidden="true" /> ÁREA PRIVADA
          </p>
          <h1>
            Entre na
            <br />
            <em>redação.</em>
          </h1>
          <p className="login-copy">
            Acesso reservado à equipe autorizada do VOZ ATIVA. Entre com e-mail
            e senha; novos pedidos só liberam acesso após aprovação.
          </p>
          <Button asChild className="terra-button login-button">
            <Link href="/admin/login">
              Entrar com e-mail e senha{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </Button>
          <Link className="login-back" href="/admin/login?mode=request">
            Solicitar acesso
          </Link>
          <a className="login-back" href="/">
            Voltar ao portal público
          </a>
        </div>
        <p className="login-footnote">
          Solicitar acesso não cria uma conta administrativa. <span>·</span>{" "}
          Aprovação e função são controladas separadamente.
        </p>
      </main>
    );
  }

  if (access.isError) {
    return (
      <div className="auth-state auth-error" role="alert">
        Não foi possível verificar suas permissões. Atualize a página ou tente
        novamente.
      </div>
    );
  }

  if (!access.data?.canAccessAdmin) {
    return (
      <main className="login-page">
        <Link
          className="brand-lockup login-brand"
          href="/"
          aria-label="VOZ ATIVA, voltar ao portal"
        >
          <img
            className="brand-logo-image"
            src="/vozativa-brand.webp"
            alt="VOZ ATIVA"
          />
          <span className="public-brand-kicker">JORNALISMO LOCAL</span>
        </Link>
        <div className="login-card">
          <p className="eyebrow">ACESSO RESTRITO</p>
          <h1>
            Esta conta ainda
            <br />
            <em>não tem acesso.</em>
          </h1>
          <p className="login-copy">
            Seu login foi validado, mas a administração ainda não concedeu
            permissão para entrar no painel.
          </p>
          <Button
            variant="outline"
            className="outline-button"
            onClick={() =>
              void auth.logout().then(() => window.location.assign("/"))
            }
          >
            Sair e voltar ao portal
          </Button>
          <a className="login-back" href="/">
            Ir para o portal público
          </a>
        </div>
      </main>
    );
  }

  if (!isAdmin) return <LoadingScreen />;
  if (overview.isLoading) return <LoadingScreen />;
  if (overview.isError || !overview.data) {
    return (
      <div className="auth-state auth-error" role="alert">
        O painel não conseguiu carregar os dados.{" "}
        <button type="button" onClick={() => void overview.refetch()}>
          Tentar novamente
        </button>
      </div>
    );
  }

  const data = overview.data;
  return (
    <AdminShell
      title="A redação está no ar."
      eyebrow="BOM DIA, EQUIPE"
      userName={data.signedInAs}
      canReview={access.data.canReviewNews}
      onLogout={() =>
        void auth.logout().then(() => window.location.assign("/"))
      }
    >
      <section className="dashboard-intro">
        <p>
          Este é o ponto de partida da sua operação editorial. O acesso é
          verificado no servidor a cada solicitação.
        </p>
        <span className="permission-chip">
          <ShieldCheck size={15} aria-hidden="true" />{" "}
          {data.canPublish
            ? "PERMISSÃO PARA PUBLICAR"
            : "ACESSO SEM PUBLICAÇÃO"}
        </span>
      </section>

      <section className="stats-grid" aria-label="Resumo do painel">
        <article className="stat-card stat-card-featured">
          <span className="stat-icon">
            <Users size={19} aria-hidden="true" />
          </span>
          <span className="stat-label">CONTAS CONHECIDAS</span>
          <strong>{data.userCount}</strong>
          <span className="stat-hint">identidades autenticadas</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <KeyRound size={19} aria-hidden="true" />
          </span>
          <span className="stat-label">FUNÇÕES DE ACESSO</span>
          <strong>{data.roleCount}</strong>
          <span className="stat-hint">papéis editoriais</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Megaphone size={19} aria-hidden="true" />
          </span>
          <span className="stat-label">PUBLICAÇÃO</span>
          <strong className="stat-word">
            {data.canPublish ? "Liberada" : "Não liberada"}
          </strong>
          <span className="stat-hint">permissão verificada no backend</span>
        </article>
      </section>

      <section className="admin-lower-grid">
        <article className="panel-card access-card">
          <div className="panel-card-heading">
            <div>
              <p className="eyebrow">CMS DE NOTÍCIAS</p>
              <h2>Conteúdo da redação</h2>
            </div>
            <FileText size={19} aria-hidden="true" />
          </div>
          <p>
            Crie notícias, salve rascunhos privados e acompanhe o conteúdo
            editorial. Somente publicações autorizadas poderão aparecer no
            portal.
          </p>
          <Link href="/admin/news" className="panel-card-link">
            Abrir Posts <ArrowRight size={16} aria-hidden="true" />
          </Link>
          {access.data.canReviewNews && (
            <Link href="/admin/review" className="panel-card-link">
              Abrir fila de revisão <ArrowRight size={16} aria-hidden="true" />
            </Link>
          )}
          <span className="status-pill">
            <span /> Rascunhos privados
          </span>
        </article>
        <article className="panel-card audit-card">
          <div className="panel-card-heading">
            <div>
              <p className="eyebrow">REGISTROS RECENTES</p>
              <h2>Trilha de acesso</h2>
            </div>
            <Clock3 size={19} aria-hidden="true" />
          </div>
          {data.recentAudit.length === 0 ? (
            <p className="muted-copy">
              As alterações de acesso ficarão registradas aqui.
            </p>
          ) : (
            <ul className="audit-list">
              {data.recentAudit.map(entry => (
                <li key={entry.id}>
                  <span className="audit-bullet" aria-hidden="true" />
                  <span className="audit-copy">
                    <b>{entry.action.replaceAll("_", " ")}</b>
                    <small>
                      {entry.actorName || "Sistema"} ·{" "}
                      {new Intl.DateTimeFormat("pt-BR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(entry.createdAt))}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/users" className="panel-card-link">
            Gerenciar pessoas e acessos{" "}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </article>
      </section>
    </AdminShell>
  );
}
