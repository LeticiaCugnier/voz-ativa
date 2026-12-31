import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Mail, Save, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import AdminShell from "@/components/admin/AdminShell";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

export default function AdminProfile() {
  const auth = useAuth({ redirectOnUnauthenticated: true });
  const utils = trpc.useUtils();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [reporterSignature, setReporterSignature] = useState("");
  const [editorialSignature, setEditorialSignature] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.user) return;
    setName(auth.user.name ?? "");
    setPhone(auth.user.phone ?? "");
    setReporterSignature(auth.user.reporterSignature ?? "");
    setEditorialSignature(auth.user.editorialSignature ?? "");
  }, [auth.user]);

  const updateProfile = trpc.auth.updateProfile.useMutation({
    onSuccess: async () => {
      setFormError(null);
      setProfileNotice("Dados pessoais salvos com sucesso.");
      await utils.auth.me.invalidate();
    },
  });
  const requestEmail = trpc.auth.requestEmailChange.useMutation({
    onSuccess: () => {
      setEmailError(null);
      setEmailNotice("Pedido enviado. A alteração ficará pendente até você confirmar o link enviado ao novo endereço.");
      setNewEmail("");
      setCurrentPasswordForEmail("");
    },
  });
  const changePassword = trpc.auth.changeOwnPassword.useMutation({
    onSuccess: () => {
      setPasswordError(null);
      setPasswordNotice("Senha alterada com sucesso.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
  });

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileNotice(null);
    setFormError(null);
    if (auth.user?.profileUpdateRequired && (!name.trim() || !phone.trim())) {
      setFormError("Informe seu nome e telefone para concluir a atualização obrigatória.");
      return;
    }
    updateProfile.mutate({ name: name.trim(), phone: phone.trim(), reporterSignature: reporterSignature.trim(), editorialSignature: editorialSignature.trim() });
  }

  function submitEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailNotice(null);
    setEmailError(null);
    requestEmail.mutate({ newEmail: newEmail.trim(), currentPassword: currentPasswordForEmail });
  }

  function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordNotice(null);
    setPasswordError(null);
    if (newPassword.length < 12) {
      setPasswordError("A nova senha deve ter pelo menos 12 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("As senhas novas não coincidem.");
      return;
    }
    changePassword.mutate({ currentPassword, newPassword });
  }

  if (auth.loading) return <div className="auth-state" role="status"><span className="spinner" aria-hidden="true" />Carregando dados da conta…</div>;
  const profileBusy = updateProfile.isPending;
  const emailBusy = requestEmail.isPending;
  const passwordBusy = changePassword.isPending;

  const userName = auth.user?.name || auth.user?.email || "Equipe editorial";
  return (
    <AdminShell
      title="Dados pessoais"
      eyebrow="CONFIGURAÇÕES DA CONTA"
      userName={userName}
      onLogout={() => void auth.logout().then(() => window.location.assign("/"))}
    >
      <div className="account-page">
      {auth.user?.profileUpdateRequired && <p className="account-required-note" role="status">Complete seu nome e telefone para continuar usando a redação. Esses campos são obrigatórios.</p>}
      <section className="account-card" aria-labelledby="profile-data-title">
        <h2 id="profile-data-title"><UserRound size={20} aria-hidden="true" /> Dados pessoais</h2>
        <p className="account-description">Atualize as informações usadas na sua conta e nas matérias.</p>
        <form className="local-auth-form" onSubmit={saveProfile}>
          <label className="local-auth-field"><span>Nome{auth.user?.profileUpdateRequired ? " (obrigatório)" : ""}</span><span className="local-auth-input"><input aria-label="Nome" autoComplete="name" maxLength={160} required value={name} onChange={e => setName(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Telefone{auth.user?.profileUpdateRequired ? " (obrigatório)" : " (opcional)"}</span><span className="local-auth-input"><input aria-label="Telefone" type="tel" autoComplete="tel" maxLength={40} required={Boolean(auth.user?.profileUpdateRequired)} value={phone} onChange={e => setPhone(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Assinatura de repórter</span><span className="local-auth-input"><input aria-label="Assinatura de repórter" maxLength={160} value={reporterSignature} onChange={e => setReporterSignature(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Assinatura editorial</span><span className="local-auth-input"><input aria-label="Assinatura editorial" maxLength={160} value={editorialSignature} onChange={e => setEditorialSignature(e.target.value)} /></span></label>
          {formError && <p className="form-error" role="alert">{formError}</p>}{updateProfile.error && <p className="form-error" role="alert">{updateProfile.error.message}</p>}{profileNotice && <p className="account-notice" role="status">{profileNotice}</p>}
          <Button type="submit" className="terra-button" disabled={profileBusy}><Save size={17} aria-hidden="true" />{profileBusy ? "Salvando…" : "Salvar dados pessoais"}</Button>
        </form>
      </section>
      <section className="account-card" aria-labelledby="email-change-title">
        <h2 id="email-change-title"><Mail size={20} aria-hidden="true" /> Alterar e-mail</h2>
        <p className="account-description">E-mail atual: <strong>{auth.user?.email ?? "—"}</strong>. A mudança só será concluída após confirmação no novo endereço.</p>
        <form className="local-auth-form" onSubmit={submitEmailChange}>
          <label className="local-auth-field"><span>Novo e-mail</span><span className="local-auth-input"><input type="email" autoComplete="email" required maxLength={320} value={newEmail} onChange={e => setNewEmail(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Senha atual para confirmar</span><span className="local-auth-input"><input type="password" autoComplete="current-password" required maxLength={128} value={currentPasswordForEmail} onChange={e => setCurrentPasswordForEmail(e.target.value)} /></span></label>
          {emailError && <p className="form-error" role="alert">{emailError}</p>}{requestEmail.error && <p className="form-error" role="alert">{requestEmail.error.message}</p>}{emailNotice && <p className="account-notice" role="status">{emailNotice}</p>}
          <Button type="submit" className="terra-button" disabled={emailBusy}>{emailBusy ? "Enviando pedido…" : "Pedir alteração de e-mail"}</Button>
        </form>
      </section>
      <section className="account-card" aria-labelledby="password-change-title">
        <h2 id="password-change-title"><KeyRound size={20} aria-hidden="true" /> Alterar senha</h2>
        <form className="local-auth-form" onSubmit={submitPasswordChange}>
          <label className="local-auth-field"><span>Senha atual</span><span className="local-auth-input"><input type="password" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Nova senha (mínimo 12 caracteres)</span><span className="local-auth-input"><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={newPassword} onChange={e => setNewPassword(e.target.value)} /></span></label>
          <label className="local-auth-field"><span>Confirme a nova senha</span><span className="local-auth-input"><input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></span></label>
          {passwordError && <p className="form-error" role="alert">{passwordError}</p>}{changePassword.error && <p className="form-error" role="alert">{changePassword.error.message}</p>}{passwordNotice && <p className="account-notice" role="status">{passwordNotice}</p>}
          <Button type="submit" className="terra-button" disabled={passwordBusy}>{passwordBusy ? "Atualizando senha…" : "Atualizar senha"}</Button>
        </form>
      </section>
      </div>
    </AdminShell>
  );
}
