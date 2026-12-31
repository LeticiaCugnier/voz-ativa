import { useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowUpRight,
  ClipboardCheck,
  CalendarDays,
  ClipboardList,
  FileText,
  LogOut,
  Newspaper,
  Tags,
  Users,
  UserRound,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

export default function AdminShell({
  children,
  title,
  eyebrow,
  userName,
  canReview = false,
  canManageCatalog = false,
  onLogout,
}: {
  children: ReactNode;
  title: string;
  eyebrow: string;
  userName: string;
  canReview?: boolean;
  canManageCatalog?: boolean;
  onLogout: () => void;
}) {
  const [location, setLocation] = useLocation();
  const auth = useAuth();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const showReview = canReview || Boolean(access.data?.canReviewNews);
  const showCatalog = canManageCatalog || Boolean(access.data?.canManageNews);
  const isAdmin = Boolean(access.data?.isAdmin);
  const showOwnerTools = isAdmin;

  useEffect(() => {
    if (auth.user?.profileUpdateRequired && location !== "/admin/profile") {
      setLocation("/admin/profile");
    }
  }, [auth.user?.profileUpdateRequired, location, setLocation]);

  return (
    <div className="admin-frame">
      <aside className="admin-sidebar" aria-label="Navegação administrativa">
        <Link
          href="/admin"
          className="brand-lockup admin-brand"
          aria-label="VOZ ATIVA, Jornalismo local, voltar ao painel"
        >
          <img
            className="brand-logo-image"
            src="/vozativa-brand.webp"
            alt="VOZ ATIVA"
          />
          <span className="admin-brand-kicker">JORNALISMO LOCAL</span>
        </Link>
        <div className="sidebar-label">ESPAÇO DE TRABALHO</div>
        <nav className="admin-nav">
          {isAdmin && (
            <Link
              href="/admin"
              className={`admin-nav-link ${location === "/admin" ? "is-active" : ""}`}
            >
              <Newspaper size={18} aria-hidden="true" /> Painel
            </Link>
          )}
          <Link
            href="/admin/news"
            className={`admin-nav-link ${location.startsWith("/admin/news") ? "is-active" : ""}`}
          >
            <FileText size={18} aria-hidden="true" /> Posts
          </Link>
          <Link
            href="/admin/calendario"
            className={`admin-nav-link ${location.startsWith("/admin/calendario") ? "is-active" : ""}`}
          >
            <CalendarDays size={18} aria-hidden="true" /> Calendário
          </Link>
          <Link href="/admin/profile" className={`admin-nav-link ${location === "/admin/profile" ? "is-active" : ""}`}>
            <UserRound size={18} aria-hidden="true" /> Dados pessoais
          </Link>
          {showReview && (
            <Link
              href="/admin/review"
              className={`admin-nav-link ${location.startsWith("/admin/review") ? "is-active" : ""}`}
            >
              <ClipboardCheck size={18} aria-hidden="true" /> Revisão
            </Link>
          )}
          {showCatalog && (
            <Link
              href="/admin/catalog"
              className={`admin-nav-link ${location.startsWith("/admin/catalog") ? "is-active" : ""}`}
            >
              <Tags size={18} aria-hidden="true" /> Catálogo
            </Link>
          )}
          {showOwnerTools && (
            <>
              <Link
                href="/admin/access-requests"
                className={`admin-nav-link ${location.startsWith("/admin/access-requests") ? "is-active" : ""}`}
              >
                <ClipboardList size={18} aria-hidden="true" /> Pedidos de acesso
              </Link>
              <Link
                href="/admin/users"
                className={`admin-nav-link ${location.startsWith("/admin/users") ? "is-active" : ""}`}
              >
                <Users size={18} aria-hidden="true" /> Equipe e permissões
              </Link>
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          <a className="back-to-site" href="/">
            <span>Ver o portal público</span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
          <div className="sidebar-user">
            <span className="user-initial" aria-hidden="true">
              {userName.trim().charAt(0).toLocaleUpperCase("pt-BR") || "V"}
            </span>
            <span className="sidebar-user-copy">
              <b>{userName}</b>
              <small>Sessão autenticada</small>
            </span>
            <button
              className="icon-button"
              type="button"
              onClick={onLogout}
              aria-label="Sair da conta"
              title="Sair"
            >
              <LogOut size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <span className="admin-topbar-kicker">
            VOZ ATIVA <i aria-hidden="true">/</i> REDAÇÃO
          </span>
          <span className="live-indicator">
            <span aria-hidden="true" /> Ambiente privado
          </span>
        </header>
        <div className="admin-content">
          <div className="admin-page-heading">
            <p className="eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
