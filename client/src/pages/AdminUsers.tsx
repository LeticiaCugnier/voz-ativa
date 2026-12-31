import { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock3,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { DELETABLE_ACCOUNT_EMAIL } from "@shared/const";
import { getApprovedRequestsAwaitingFirstLogin } from "@shared/adminUsersModel";

type AssignableRole = "admin" | "editor" | "reporter";
const ASSIGNABLE_ROLE_KEYS = new Set<AssignableRole>([
  "admin",
  "editor",
  "reporter",
]);

export default function AdminUsers() {
  const auth = useAuth();
  const [chosenRoles, setChosenRoles] = useState<
    Record<number, AssignableRole | "">
  >({});
  const utils = trpc.useUtils();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const rolesQuery = trpc.admin.listRoles.useQuery(undefined, {
    enabled: Boolean(access.data?.isAdmin),
    retry: false,
  });
  const usersQuery = trpc.admin.listUsers.useQuery(undefined, {
    enabled: Boolean(access.data?.isAdmin),
    retry: false,
  });
  const requestsQuery = trpc.admin.listAccessRequests.useQuery(undefined, {
    enabled: Boolean(access.data?.isAdmin),
    retry: false,
  });
  const assignRole = trpc.admin.assignRole.useMutation({
    onSuccess: async () => {
      setChosenRoles({});
      await Promise.all([
        utils.admin.listUsers.invalidate(),
        utils.admin.overview.invalidate(),
        utils.admin.listAudit.invalidate(),
      ]);
    },
  });
  const revokeRole = trpc.admin.revokeRole.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.admin.listUsers.invalidate(),
        utils.admin.overview.invalidate(),
        utils.admin.listAudit.invalidate(),
      ]);
    },
  });
  const deleteUser = trpc.admin.deleteUser.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.admin.listUsers.invalidate(),
        utils.admin.overview.invalidate(),
        utils.admin.listAudit.invalidate(),
      ]);
    },
  });

  const userName = auth.user?.name || auth.user?.email || "Equipe editorial";
  const isAdmin = Boolean(access.data?.isAdmin);
  const canManage = isAdmin;
  const isBusy =
    assignRole.isPending || revokeRole.isPending || deleteUser.isPending;
  const availableRoleKeys = useMemo<AssignableRole[]>(
    () =>
      [...new Set((rolesQuery.data ?? []).map(role => role.key))].filter(
        (key): key is AssignableRole =>
          ASSIGNABLE_ROLE_KEYS.has(key as AssignableRole)
      ),
    [rolesQuery.data]
  );

  if (auth.loading || (auth.user && access.isLoading)) {
    return (
      <div className="auth-state" role="status">
        <span className="spinner" aria-hidden="true" />
        Verificando acesso…
      </div>
    );
  }
  if (!auth.user) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ÁREA PRIVADA</p>
          <h1>
            Entre na
            <br />
            <em>redação.</em>
          </h1>
          <p className="login-copy">
            Entre com o e-mail e a senha da conta autorizada.
          </p>
          <Button asChild className="terra-button login-button">
            <Link href="/admin/login">
              Entrar com e-mail e senha <ArrowRight size={17} />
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
        Não foi possível verificar suas permissões. Tente novamente mais tarde.
      </div>
    );
  if (!access.data?.canAccessAdmin) {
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
            Esta conta não tem acesso ao painel de gestão.
          </p>
          <Link className="login-back" href="/">
            Voltar ao portal público
          </Link>
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <AdminShell
        title="Equipe e permissões"
        eyebrow="GESTÃO DA EQUIPE"
        userName={userName}
        onLogout={() =>
          void auth.logout().then(() => window.location.assign("/"))
        }
      >
        <section className="permission-denied">
          <ShieldCheck size={24} aria-hidden="true" />
          <h2>Ação exclusiva do proprietário</h2>
          <p>
            Somente administradores podem consultar usuários, administrar
            funções ou excluir contas.
          </p>
        </section>
      </AdminShell>
    );
  }

  if (usersQuery.isError && usersQuery.error.data?.code === "FORBIDDEN") {
    return (
      <AdminShell
        title="Equipe e permissões"
        eyebrow="GESTÃO DA EQUIPE"
        userName={userName}
        canReview={Boolean(access.data?.canReviewNews)}
        onLogout={() => void auth.logout()}
      >
        <section className="permission-denied">
          <ShieldCheck size={24} aria-hidden="true" />
          <h2>Acesso de gestão não concedido</h2>
          <p>
            Seu papel permite entrar no painel, mas não consultar a lista de
            usuários. A função precisa da permissão <code>users.manage</code>.
          </p>
        </section>
      </AdminShell>
    );
  }

  const users = usersQuery.data ?? [];
  const approvedRequestsAwaitingLogin = getApprovedRequestsAwaitingFirstLogin(
    requestsQuery.data ?? []
  );
  return (
    <AdminShell
      title="Equipe e permissões"
      eyebrow="GESTÃO DA EQUIPE"
      userName={userName}
      canReview={Boolean(access.data?.canReviewNews)}
      onLogout={() =>
        void auth.logout().then(() => window.location.assign("/"))
      }
    >
      <section className="dashboard-intro users-intro">
        <p>
          Funções editoriais determinam o que cada pessoa pode fazer. Toda
          concessão ou revogação é verificada no servidor e registrada na
          auditoria.
        </p>
        <span className="permission-chip">
          <ShieldCheck size={15} aria-hidden="true" /> {users.length} CONTAS
        </span>
      </section>

      {assignRole.error && (
        <div className="inline-error" role="alert">
          Não foi possível conceder a função. Verifique o usuário e tente
          novamente.
        </div>
      )}
      {revokeRole.error && (
        <div className="inline-error" role="alert">
          Não foi possível remover a função. A conta proprietária e o próprio
          perfil são protegidos contra rebaixamento.
        </div>
      )}
      {deleteUser.error && (
        <div className="inline-error" role="alert">
          Não foi possível excluir a conta. A conta proprietária e o próprio
          perfil são protegidos contra exclusão.
        </div>
      )}

      <section
        className="panel-card people-card"
        aria-labelledby="people-title"
      >
        <div className="panel-card-heading">
          <div>
            <p className="eyebrow">CONTAS COM LOGIN</p>
            <h2 id="people-title">Equipe e permissões</h2>
          </div>
          <Users size={20} aria-hidden="true" />
        </div>
        {usersQuery.isLoading ? (
          <div className="inline-loading">
            <span className="spinner" aria-hidden="true" /> Carregando usuários…
          </div>
        ) : users.length === 0 ? (
          <p className="muted-copy">
            Nenhum usuário autenticado foi encontrado.
          </p>
        ) : (
          <div className="people-table-wrap">
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Funções</th>
                  <th scope="col">Último acesso</th>
                  {canManage && <th scope="col">Gerenciar</th>}
                </tr>
              </thead>
              <tbody>
                {users.map(user => {
                  const roles = Array.from(
                    new Map(user.roles.map(role => [role.key, role])).values()
                  );
                  const roleKeys = roles.map(role => role.key);
                  const selectableRoles = availableRoleKeys.filter(
                    key =>
                      !roleKeys.includes(key) &&
                      !user.isOwnerAccount &&
                      user.id !== auth.user?.id
                  );
                  const selectedRole = chosenRoles[user.id] ?? "";
                  return (
                    <tr key={user.id}>
                      <td>
                        <span className="person-name">
                          {user.name || "Conta sem nome"}
                        </span>
                        <span className="person-email">
                          {user.email || "E-mail indisponível"}
                        </span>
                        {user.isOwnerAccount && (
                          <span className="legacy-admin-label">
                            PROPRIETÁRIO
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="role-chips">
                          {roles.length === 0 ? (
                            <span className="role-chip role-chip-muted">
                              Sem função
                            </span>
                          ) : (
                            roles.map(role => (
                              <span className="role-chip" key={role.key}>
                                {role.name}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="date-cell">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "medium",
                        }).format(new Date(user.lastSignedIn))}
                      </td>
                      {canManage && (
                        <td>
                          <div className="role-actions">
                            <select
                              aria-label={`Selecionar função para ${user.name || user.email || "usuário"}`}
                              value={selectedRole}
                              onChange={event =>
                                setChosenRoles(current => ({
                                  ...current,
                                  [user.id]: event.target.value as
                                    | AssignableRole
                                    | "",
                                }))
                              }
                              disabled={isBusy || selectableRoles.length === 0}
                            >
                              <option value="">Conceder função…</option>
                              {selectableRoles.map(key => (
                                <option key={key} value={key}>
                                  {rolesQuery.data?.find(
                                    role => role.key === key
                                  )?.name ?? key}
                                </option>
                              ))}
                            </select>
                            <Button
                              size="sm"
                              className="small-terra-button"
                              disabled={!selectedRole || isBusy}
                              onClick={() =>
                                assignRole.mutate({
                                  userId: user.id,
                                  roleKey: selectedRole as AssignableRole,
                                })
                              }
                              aria-label="Conceder função"
                            >
                              <UserPlus size={15} aria-hidden="true" />
                            </Button>
                            {roles
                              .filter(
                                role =>
                                  !user.isOwnerAccount &&
                                  user.id !== auth.user?.id
                              )
                              .map(role => (
                                <button
                                  type="button"
                                  className="remove-role-button"
                                  key={role.key}
                                  disabled={
                                    isBusy ||
                                    user.isOwnerAccount ||
                                    user.id === auth.user?.id
                                  }
                                  onClick={() =>
                                    revokeRole.mutate({
                                      userId: user.id,
                                      roleKey: role.key as AssignableRole,
                                    })
                                  }
                                  aria-label={`Remover função ${role.name} de ${user.name || "usuário"}`}
                                >
                                  Remover {role.name}
                                </button>
                              ))}
                            {user.email?.trim().toLowerCase() ===
                              DELETABLE_ACCOUNT_EMAIL &&
                              !user.isOwnerAccount &&
                              user.id !== auth.user?.id && (
                                <button
                                  type="button"
                                  className="delete-user-button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    const label =
                                      user.email ||
                                      user.name ||
                                      `conta ${user.id}`;
                                    const confirmed = window.confirm(
                                      `Excluir definitivamente ${label}? O acesso, as sessões e o cadastro serão removidos. Matérias e auditoria serão preservadas, mas os vínculos de autoria desta conta ficarão sem autor associado. Esta ação não pode ser desfeita.`
                                    );
                                    if (confirmed) {
                                      deleteUser.mutate({ userId: user.id });
                                    }
                                  }}
                                  aria-label={`Excluir conta ${user.name || user.email || user.id}`}
                                >
                                  <Trash2 size={14} aria-hidden="true" />{" "}
                                  Excluir
                                </button>
                              )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="people-card-foot">
          <span>
            Solicitar acesso não concede função administrativa; aprovação e
            permissões são independentes.
          </span>
          <Link href="/admin" className="panel-card-link">
            Voltar ao painel <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
      <section
        className="panel-card people-card"
        aria-labelledby="first-login-title"
      >
        <div className="panel-card-heading">
          <div>
            <p className="eyebrow">ACESSO APROVADO</p>
            <h2 id="first-login-title">Aguardando primeiro login</h2>
          </div>
          <span className="permission-chip">
            <Clock3 size={15} aria-hidden="true" />{" "}
            {approvedRequestsAwaitingLogin.length} AGUARDANDO
          </span>
        </div>
        <p className="muted-copy">
          Essas pessoas já foram aprovadas, mas ainda não entraram na redação.
          Após o primeiro login, aparecem na tabela de contas com login.
        </p>
        {requestsQuery.isLoading ? (
          <div className="inline-loading">
            <span className="spinner" aria-hidden="true" /> Carregando
            aprovações…
          </div>
        ) : requestsQuery.isError ? (
          <div className="inline-error" role="alert">
            Não foi possível carregar as aprovações. Tente atualizar a página.
          </div>
        ) : approvedRequestsAwaitingLogin.length === 0 ? (
          <p className="muted-copy">
            Não há aprovações aguardando primeiro login.
          </p>
        ) : (
          <div className="people-table-wrap">
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Situação</th>
                  <th scope="col">Função aprovada</th>
                  <th scope="col">Data da aprovação</th>
                </tr>
              </thead>
              <tbody>
                {approvedRequestsAwaitingLogin.map(request => (
                  <tr key={`approved-request-${request.id}`}>
                    <td>
                      <span className="person-name">
                        {request.displayName || "Nome não informado"}
                      </span>
                      <span className="person-email">{request.email}</span>
                    </td>
                    <td>
                      <span className="role-chip role-chip-muted">
                        Aprovado · aguardando primeiro login
                      </span>
                    </td>
                    <td>
                      {request.grantedRoleName || "Função não identificada"}
                    </td>
                    <td className="date-cell">
                      {new Intl.DateTimeFormat("pt-BR", {
                        dateStyle: "medium",
                      }).format(
                        new Date(request.reviewedAt ?? request.requestedAt)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="privacy-note">
        Dados de conta visíveis somente a pessoas com permissão de gestão de
        usuários.
      </p>
    </AdminShell>
  );
}
