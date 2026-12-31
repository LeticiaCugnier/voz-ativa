import { useState } from "react";
import { ArrowRight, Check, Clock3, ShieldCheck, X } from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

type AssignableRole = "admin" | "editor" | "reporter";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
  timeStyle: "short",
});

const statusLabels: Record<string, string> = {
  pending: "Pendente",
  approved: "Aprovado",
  rejected: "Rejeitado",
};

export default function AdminAccessRequests() {
  const auth = useAuth();
  const utils = trpc.useUtils();
  const [verified, setVerified] = useState<Record<number, boolean>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [notificationOutcome, setNotificationOutcome] = useState<string | null>(null);
  const [chosenRoles, setChosenRoles] = useState<
    Record<number, AssignableRole | "">
  >({});
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const canReviewRequests = Boolean(access.data?.isAdmin);
  const requests = trpc.admin.listAccessRequests.useQuery(undefined, {
    enabled: canReviewRequests,
    retry: false,
  });
  const roles = trpc.admin.listRoles.useQuery(undefined, {
    enabled: canReviewRequests,
    retry: false,
  });
  const emailReadiness = trpc.admin.emailNotificationReadiness.useQuery(
    undefined,
    { enabled: canReviewRequests, retry: false, staleTime: 5 * 60 * 1000 }
  );
  const decide = trpc.admin.decideAccessRequest.useMutation({
    onSuccess: async result => {
      setVerified({});
      setReasons({});
      setChosenRoles({});
      setNotificationOutcome(
        result.notification?.status === "accepted"
          ? "A aprovação foi registrada e a Brevo aceitou a notificação para processamento; isso não confirma a entrega ao destinatário."
          : result.notification?.status === "deferred"
            ? "A aprovação foi registrada. A notificação não foi enviada e ficou pendente porque a configuração Brevo ainda não passou na validação."
            : result.notification?.status === "failed"
              ? "A aprovação foi registrada, mas a notificação não foi enviada. Confira a configuração Brevo; o acesso continua liberado."
              : null
      );
      await Promise.all([
        utils.admin.listAccessRequests.invalidate(),
        utils.admin.listAudit.invalidate(),
      ]);
    },
  });

  const userName = auth.user?.name || auth.user?.email || "Equipe editorial";
  if (auth.loading || (auth.user && access.isLoading)) {
    return (
      <div className="auth-state" role="status">
        <span className="spinner" aria-hidden="true" /> Verificando acesso…
      </div>
    );
  }
  if (!auth.user) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ÁREA PRIVADA</p>
          <h1>Entre na redação.</h1>
          <p className="login-copy">
            Esta página é exclusiva para administradores.
          </p>
          <Button asChild className="terra-button login-button">
            <Link href="/admin/login">
              Entrar com e-mail e senha <ArrowRight size={17} />
            </Link>
          </Button>
        </div>
      </main>
    );
  }
  if (access.isError) {
    return (
      <div className="auth-state auth-error" role="alert">
        Não foi possível verificar suas permissões. Tente novamente mais tarde.
      </div>
    );
  }
  if (!canReviewRequests) {
    return (
      <main className="login-page">
        <section className="login-card permission-denied" role="alert">
          <ShieldCheck size={24} aria-hidden="true" />
          <p className="eyebrow">ACESSO RESTRITO</p>
          <h1>Somente administradores podem ver pedidos de acesso.</h1>
          <Link className="login-back" href="/admin/news">
            Voltar aos Posts
          </Link>
        </section>
      </main>
    );
  }

  const rows = requests.data ?? [];
  const pendingCount = rows.filter(row => row.status === "pending").length;
  return (
    <AdminShell
      title="Pedidos de acesso"
      eyebrow="GESTÃO DA EQUIPE"
      userName={userName}
      onLogout={() =>
        void auth.logout().then(() => window.location.assign("/"))
      }
    >
      <section className="dashboard-intro users-intro">
        <p>
          Antes de aprovar, confirme a posse do e-mail por um canal externo.
          Escolha explicitamente o papel adequado para cada pessoa.
        </p>
        <span className="permission-chip">
          <ShieldCheck size={15} aria-hidden="true" /> {pendingCount} PENDENTES
        </span>
      </section>

      <div
        className={emailReadiness.data?.ready ? "status-pill" : "inline-error"}
        role="status"
      >
        {emailReadiness.isLoading
          ? "Validando remetente, domínio e origem pública na Brevo…"
          : emailReadiness.isError
            ? "Não foi possível validar a Brevo. O envio permanece bloqueado."
            : emailReadiness.data?.ready
              ? "Origem pública, remetente e domínio foram validados. A notificação só será tentada após uma aprovação."
              : emailReadiness.data?.reason === "invalid_public_origin"
                ? "A origem pública HTTPS não está configurada corretamente. As notificações permanecem bloqueadas."
                : emailReadiness.data?.reason === "sender_not_active"
                  ? "O remetente ainda não está ativo na Brevo. As notificações permanecem bloqueadas."
                  : emailReadiness.data?.reason === "domain_not_verified"
                    ? "O domínio do remetente não está verificado e autenticado na Brevo. As notificações permanecem bloqueadas."
                    : emailReadiness.data?.reason === "provider_unavailable"
                      ? "A validação Brevo não respondeu. As notificações permanecem bloqueadas."
                      : "Faltam informações de remetente. As notificações permanecem bloqueadas."}
      </div>
      {notificationOutcome && (
        <div className="inline-error" role="status">
          {notificationOutcome}
        </div>
      )}
      {requests.isError && (
        <div className="inline-error" role="alert">
          Não foi possível carregar os pedidos de acesso.
        </div>
      )}
      {decide.error && (
        <div className="inline-error" role="alert">
          O pedido não foi alterado. Confira a verificação ou atualize a lista.
        </div>
      )}

      <section
        className="panel-card access-requests-card"
        aria-labelledby="access-requests-title"
      >
        <div className="panel-card-heading">
          <div>
            <p className="eyebrow">SOLICITAÇÕES REGISTRADAS</p>
            <h2 id="access-requests-title">Acesso à redação</h2>
          </div>
          <Clock3 size={20} aria-hidden="true" />
        </div>
        {requests.isLoading ? (
          <div className="inline-loading" role="status">
            <span className="spinner" aria-hidden="true" /> Carregando pedidos…
          </div>
        ) : rows.length === 0 ? (
          <p className="muted-copy">Não há pedidos de acesso registrados.</p>
        ) : (
          <div className="access-request-list">
            {rows.map(row => (
              <article className="access-request-row" key={row.id}>
                <div className="access-request-details">
                  <h3>{row.displayName || row.email}</h3>
                  {row.displayName && <p>{row.email}</p>}
                  <p>
                    Solicitado em{" "}
                    {dateFormatter.format(new Date(row.requestedAt))}
                  </p>
                  {row.reviewedAt && (
                    <p>
                      Analisado em{" "}
                      {dateFormatter.format(new Date(row.reviewedAt))}
                    </p>
                  )}
                </div>
                <span className={`access-request-status status-${row.status}`}>
                  {statusLabels[row.status] ?? row.status}
                </span>
                {row.status === "pending" && (
                  <div className="access-request-actions">
                    <label className="ownership-check">
                      <input
                        type="checkbox"
                        checked={Boolean(verified[row.id])}
                        onChange={event =>
                          setVerified(current => ({
                            ...current,
                            [row.id]: event.target.checked,
                          }))
                        }
                      />
                      <span>
                        Confirmei a posse deste e-mail por canal externo.
                      </span>
                    </label>
                    <label className="rejection-field">
                      <span>Papel para aprovação</span>
                      <select
                        aria-label={`Papel para ${row.displayName || row.email}`}
                        value={chosenRoles[row.id] ?? ""}
                        onChange={event =>
                          setChosenRoles(current => ({
                            ...current,
                            [row.id]: event.target.value as AssignableRole | "",
                          }))
                        }
                      >
                        <option value="">Selecione um papel…</option>
                        {(roles.data ?? [])
                          .filter(role =>
                            ["reporter", "editor", "admin"].includes(role.key)
                          )
                          .map(role => (
                            <option key={role.key} value={role.key}>
                              {role.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div className="access-request-buttons">
                      <Button
                        type="button"
                        className="terra-button"
                        disabled={
                          !verified[row.id] ||
                          !chosenRoles[row.id] ||
                          decide.isPending
                        }
                        onClick={() =>
                          decide.mutate({
                            requestId: row.id,
                            decision: "approve",
                            ownershipConfirmed: true,
                            roleKey: chosenRoles[row.id] as AssignableRole,
                          })
                        }
                      >
                        <Check size={15} aria-hidden="true" /> Aprovar
                      </Button>
                      <label className="rejection-field">
                        <span>Justificativa para rejeição</span>
                        <textarea
                          value={reasons[row.id] ?? ""}
                          maxLength={500}
                          onChange={event =>
                            setReasons(current => ({
                              ...current,
                              [row.id]: event.target.value,
                            }))
                          }
                        />
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={
                          (reasons[row.id]?.trim().length ?? 0) < 5 ||
                          decide.isPending
                        }
                        onClick={() =>
                          decide.mutate({
                            requestId: row.id,
                            decision: "reject",
                            ownershipConfirmed: false,
                            justification: reasons[row.id]?.trim(),
                          })
                        }
                      >
                        <X size={15} aria-hidden="true" /> Rejeitar
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        <div className="people-card-foot">
          <span>
            A aprovação não confirma que a pessoa recebeu um e-mail. Registre a
            verificação externa antes de liberar o acesso.
          </span>
          <Link href="/admin/users" className="panel-card-link">
            Equipe e permissões <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </AdminShell>
  );
}
