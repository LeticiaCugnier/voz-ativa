import { useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound, Mail } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

type Mode = "recover" | "reset" | "confirm-email";

export default function AdminAccountAction({ mode }: { mode: Mode }) {
  const [, setLocation] = useLocation();
  const token = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") ?? "";
  const attemptedConfirmation = useRef<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const recovery = trpc.auth.requestPasswordReset.useMutation({ onSuccess: result => { setNotice(result.message || "Se houver uma conta correspondente, você receberá instruções por e-mail."); setFormError(null); } });
  const validateToken = trpc.auth.validatePasswordResetToken.useQuery({ token }, { enabled: mode === "reset" && Boolean(token), retry: false });
  const resetPassword = trpc.auth.completePasswordReset.useMutation({ onSuccess: () => setLocation("/admin/login?recovered=1") });
  const confirmEmail = trpc.auth.confirmEmailChange.useMutation({ onSuccess: () => setLocation("/admin/login?email-changed=1") });

  useEffect(() => {
    if (token && mode !== "recover") {
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (mode === "confirm-email") {
      if (!token) setFormError("O link está incompleto ou inválido.");
      else if (attemptedConfirmation.current !== token) {
        attemptedConfirmation.current = token;
        confirmEmail.mutate({ token });
      }
    }
  // Token and mode are fixed for the lifetime of this action page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, token]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setFormError(null); setNotice(null);
    if (mode === "recover") { recovery.mutate({ email: email.trim() }); return; }
    if (password.length < 12) { setFormError("A senha deve ter pelo menos 12 caracteres."); return; }
    if (password !== confirmPassword) { setFormError("As senhas não coincidem."); return; }
    if (!token || !validateToken.data?.valid) { setFormError("Este link de redefinição é inválido ou expirou. Solicite um novo link."); return; }
    resetPassword.mutate({ token, password });
  }

  const busy = recovery.isPending || resetPassword.isPending || confirmEmail.isPending;
  const heading = mode === "recover" ? "Recupere o acesso." : mode === "reset" ? "Crie uma nova senha." : "Confirme seu e-mail.";
  return (
    <main className="login-page local-login-page account-action-page">
      <Link className="brand-lockup login-brand" href="/" aria-label="VOZ ATIVA, voltar ao portal"><img className="brand-logo-image" src="/vozativa-brand.webp" alt="VOZ ATIVA"/><span className="public-brand-kicker">JORNALISMO LOCAL</span></Link>
      <section className="login-card" aria-labelledby="account-action-title">
        <p className="eyebrow"><span className="red-dot" aria-hidden="true"/> ÁREA PRIVADA</p>
        <h1 id="account-action-title">{heading}</h1>
        <p className="login-copy">{mode === "recover" ? "Informe o e-mail associado à sua conta. Se houver uma conta correspondente, enviaremos instruções para redefinir sua senha." : mode === "reset" ? "Escolha uma senha forte com pelo menos 12 caracteres." : "Estamos verificando o link de confirmação enviado ao novo endereço de e-mail."}</p>
        {mode !== "confirm-email" && <form className="local-auth-form" onSubmit={submit}>
          {mode === "recover" ? <label className="local-auth-field"><span>E-mail da conta</span><span className="local-auth-input"><Mail size={17} aria-hidden="true"/><input type="email" autoComplete="email" required maxLength={320} value={email} onChange={e => setEmail(e.target.value)}/></span></label> : <>
            {validateToken.isLoading && <p className="local-auth-notice" role="status">Validando link de redefinição…</p>}
            {!token && <p className="form-error" role="alert">O link está incompleto. Solicite uma nova redefinição de senha.</p>}
            {validateToken.data && !validateToken.data.valid && <p className="form-error" role="alert">Este link é inválido ou expirou. Solicite um novo link.</p>}
            {validateToken.error && <p className="form-error" role="alert">Não foi possível validar o link. Solicite um novo link.</p>}
            <label className="local-auth-field"><span>Nova senha (mínimo 12 caracteres)</span><span className="local-auth-input"><KeyRound size={17} aria-hidden="true"/><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} disabled={!validateToken.data?.valid}/></span></label>
            <label className="local-auth-field"><span>Confirme a nova senha</span><span className="local-auth-input"><KeyRound size={17} aria-hidden="true"/><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} disabled={!validateToken.data?.valid}/></span></label>
          </>}
          {formError && <p className="form-error" role="alert">{formError}</p>}{recovery.error && <p className="form-error" role="alert">Não foi possível processar o pedido agora. Tente novamente mais tarde.</p>}{resetPassword.error && <p className="form-error" role="alert">Não foi possível atualizar a senha. Solicite um novo link e tente novamente.</p>}{notice && <p className="local-auth-notice" role="status">{notice}</p>}
          <Button type="submit" className="terra-button login-button" disabled={busy || (mode === "reset" && !validateToken.data?.valid)}>{busy ? "Aguarde…" : mode === "recover" ? "Enviar instruções" : "Salvar nova senha"}</Button>
        </form>}
        {mode === "confirm-email" && <div aria-live="polite">{confirmEmail.isPending && <p className="local-auth-notice" role="status">Confirmando endereço de e-mail…</p>}{confirmEmail.error && <p className="form-error" role="alert">Não foi possível confirmar este link. Ele pode ter expirado ou já ter sido utilizado.</p>}{!token && <p className="form-error" role="alert">O link está incompleto ou inválido.</p>}</div>}
        {mode === "confirm-email" && confirmEmail.error && <Button type="button" className="terra-button login-button" onClick={() => { confirmEmail.reset(); if (token) confirmEmail.mutate({ token }); }} disabled={busy}>Tentar novamente</Button>}
        <Link className="login-back" href="/admin/login">Voltar para entrar</Link>
      </section>
    </main>
  );
}
