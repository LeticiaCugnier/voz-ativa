import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, Mail, UserRoundPlus } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

type Mode = "login" | "request";

export default function AdminLogin() {
  const auth = useAuth();
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const [mode, setMode] = useState<Mode>(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("mode") === "request"
      ? "request"
      : "login"
  );
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const query = new URLSearchParams(window.location.search);
    if (query.get("recovered") === "1") {
      return "Senha atualizada. Entre com a nova senha e complete seus dados pessoais.";
    }
    if (query.get("email-changed") === "1") {
      return "E-mail confirmado. Entre usando o novo endereço e sua senha atual.";
    }
    return null;
  });

  const login = trpc.auth.login.useMutation({
    onSuccess: async result => {
      setFormError(null);
      if (result.status === "pending") {
        setNotice(
          "Sua solicitação ainda está pendente de aprovação. Você poderá entrar depois que a administração autorizar o acesso."
        );
        return;
      }
      await utils.auth.me.invalidate();
      const user = await utils.auth.me.fetch();
      setLocation(user?.profileUpdateRequired ? "/admin/profile" : "/admin");
    },
  });
  const requestAccess = trpc.auth.requestAccess.useMutation({
    onSuccess: result => {
      setNotice(result.message);
      setFormError(null);
      setPassword("");
      setConfirmPassword("");
    },
  });

  useEffect(() => {
    if (!auth.loading && auth.user) {
      setLocation(
        auth.user.profileUpdateRequired ? "/admin/profile" : "/admin"
      );
    }
  }, [auth.loading, auth.user, setLocation]);

  const busy = login.isPending || requestAccess.isPending;
  const mutationError = mode === "login" ? login.error : requestAccess.error;
  const errorMessage =
    formError ??
    (mutationError?.data?.code === "TOO_MANY_REQUESTS"
      ? "Muitas tentativas. Aguarde alguns minutos e tente novamente."
      : mutationError
        ? mode === "login"
          ? "E-mail ou senha inválidos. Se ainda não solicitou acesso, faça uma solicitação."
          : mutationError.message
        : null);

  function changeMode(next: Mode) {
    setMode(next);
    setFormError(null);
    setNotice(null);
    login.reset();
    requestAccess.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setNotice(null);

    if (mode === "login") {
      login.mutate({ email, password });
      return;
    }
    if (password !== confirmPassword) {
      setFormError("As senhas não coincidem.");
      return;
    }
    requestAccess.mutate({ displayName: displayName.trim(), email, password });
  }

  if (auth.loading) {
    return (
      <div className="auth-state" role="status">
        <span className="spinner" aria-hidden="true" />
        Verificando sessão…
      </div>
    );
  }

  return (
    <main className="login-page local-login-page">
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
      <section className="login-card" aria-labelledby="auth-title">
        <p className="eyebrow">
          <span className="red-dot" aria-hidden="true" /> ÁREA PRIVADA
        </p>
        <h1 id="auth-title">
          {mode === "login" ? (
            <>
              Entre na
              <br />
              <em>redação.</em>
            </>
          ) : (
            <>
              Peça acesso à<br />
              <em>redação.</em>
            </>
          )}
        </h1>
        <p className="login-copy">
          {mode === "login"
            ? "Use o e-mail e a senha da sua conta autorizada."
            : "O pedido ficará pendente até a administração aprovar o acesso no banco de dados."}
        </p>

        <form className="local-auth-form" onSubmit={submit}>
          {mode === "request" && (
            <label className="local-auth-field">
              <span>Nome</span>
              <span className="local-auth-input">
                <UserRoundPlus size={17} aria-hidden="true" />
                <input
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={160}
                  value={displayName}
                  onChange={event => setDisplayName(event.target.value)}
                />
              </span>
            </label>
          )}
          <label className="local-auth-field">
            <span>E-mail</span>
            <span className="local-auth-input">
              <Mail size={17} aria-hidden="true" />
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={320}
                value={email}
                onChange={event => setEmail(event.target.value)}
              />
            </span>
          </label>
          <label className="local-auth-field">
            <span>Senha</span>
            <span className="local-auth-input">
              <KeyRound size={17} aria-hidden="true" />
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "request" ? 12 : 1}
                maxLength={128}
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
            </span>
          </label>
          {mode === "request" && (
            <>
              <label className="local-auth-field">
                <span>Repita a senha</span>
                <span className="local-auth-input">
                  <KeyRound size={17} aria-hidden="true" />
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={event => setConfirmPassword(event.target.value)}
                  />
                </span>
              </label>
              <p className="local-auth-hint">
                Mínimo de 12 caracteres, com letras, números e símbolo. Não use
                uma senha que já utiliza em outro serviço.
              </p>
            </>
          )}

          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}
          {notice && (
            <p className="local-auth-notice" role="status">
              {notice}
            </p>
          )}
          <Button
            type="submit"
            className="terra-button login-button"
            disabled={busy}
          >
            {busy
              ? "Aguarde…"
              : mode === "login"
                ? "Entrar"
                : "Solicitar acesso"}
            {mode === "login" ? (
              <ArrowRight size={17} aria-hidden="true" />
            ) : (
              <UserRoundPlus size={17} aria-hidden="true" />
            )}
          </Button>
        </form>

        <button
          className="local-auth-switch"
          type="button"
          onClick={() => changeMode(mode === "login" ? "request" : "login")}
        >
          {mode === "login"
            ? "Ainda não tem acesso? Solicitar acesso"
            : "Já tem acesso aprovado? Voltar ao login"}
        </button>
        {mode === "login" && (
          <Link className="login-back" href="/admin/account/recover">
            Esqueceu a senha? Recuperar acesso
          </Link>
        )}
        <Link className="login-back" href="/">
          Voltar ao portal público
        </Link>
      </section>
      <p className="login-footnote">
        Sem cadastro público de administradores. <span>·</span> A solicitação
        não concede função nem permissão.
      </p>
    </main>
  );
}
