import { useState } from "react";
import { ArrowLeft, Check, Clock3, RefreshCw, Send, X } from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

type Props = { articleId: number };

function formatDate(value: Date | string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

function localDateTimeValue(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const statusLabels: Record<string, string> = {
  draft: "Rascunho",
  review: "Em revisão",
  approved: "Aprovado",
  scheduled: "Agendado",
  published: "Publicado",
  archived: "Arquivado",
};

const eventLabels: Record<string, string> = {
  "news.draft_created": "Rascunho criado",
  "news.draft_saved": "Rascunho atualizado",
  "news.submitted_for_review": "Enviado para revisão",
  "news.review_commented": "Comentário editorial registrado",
  "news.approved": "Matéria aprovada",
  "news.rejected": "Matéria devolvida ao autor",
  "news.published": "Matéria publicada",
  "news.scheduled": "Publicação agendada",
  "news.schedule_cancelled": "Agendamento cancelado",
  "news.scheduled_published": "Publicada pelo agendador",
  "news.schedule_version_mismatch": "Agendamento interrompido por divergência de versão",
  "news.ai_review_completed": "Revisão assistida concluída",
};

export default function AdminReviewEditor({ articleId }: Props) {
  const auth = useAuth();
  const [comment, setComment] = useState("");
  const [justification, setJustification] = useState("");
  const [aiResult, setAiResult] = useState<{ version: number; suggestions: { title: string; subtitle: string; summary: string; body: string; changes: string[]; factualUncertainties: string[] } } | null>(null);
  const [scheduledLocal, setScheduledLocal] = useState(() => localDateTimeValue(new Date(Date.now() + 60 * 60_000)));
  const utils = trpc.useUtils();
  const access = trpc.auth.access.useQuery(undefined, { enabled: Boolean(auth.user), retry: false });
  const canReview = Boolean(access.data?.canReviewNews);
  const canManage = Boolean(access.data?.canManageNews);
  const canReadPotentially = canReview || canManage;
  const detail = trpc.editorial.reviewDetail.useQuery(
    { articleId },
    { enabled: Boolean(auth.user && canReadPotentially), retry: false }
  );
  const article = detail.data?.article;
  const canPublish = Boolean(access.data?.canPublish);
  const worker = trpc.editorial.publicationWorkerStatus.useQuery(undefined, {
    enabled: Boolean(auth.user && canPublish && (article?.status === "approved" || article?.status === "scheduled")),
    retry: false,
  });

  async function refresh() {
    await Promise.all([
      utils.editorial.reviewDetail.invalidate({ articleId }),
      utils.editorial.reviewQueue.invalidate(),
      utils.editorial.list.invalidate(),
      utils.editorial.publicList.invalidate(),
    ]);
  }

  const addCommentMutation = trpc.editorial.addReviewComment.useMutation({
    onSuccess: async () => { setComment(""); await refresh(); },
  });
  const decideMutation = trpc.editorial.decideReview.useMutation({ onSuccess: refresh });
  const publishMutation = trpc.editorial.publishApproved.useMutation({ onSuccess: refresh });
  const scheduleMutation = trpc.editorial.scheduleApproved.useMutation({ onSuccess: refresh });
  const cancelMutation = trpc.editorial.cancelSchedule.useMutation({ onSuccess: refresh });
  const aiMutation = trpc.editorial.reviewWithAi.useMutation({ onSuccess: (result, variables) => setAiResult({ version: variables.expectedVersion ?? -1, suggestions: result.suggestions }) });
  const applySuggestionMutation = trpc.editorial.applyReviewSuggestion.useMutation({ onSuccess: async () => { setAiResult(null); await refresh(); } });

  if (auth.loading || (auth.user && access.isLoading)) return <div className="auth-state" role="status"><span className="spinner" aria-hidden="true"/> Verificando acesso editorial…</div>;
  if (!auth.user) return <main className="login-page"><div className="login-card"><p className="eyebrow">ÁREA DA REDAÇÃO</p><h1>Entre na<br/><em>redação.</em></h1><p className="login-copy">Entre para avaliar uma matéria ou acompanhar os comentários da sua notícia.</p><Button asChild className="terra-button login-button"><Link href="/admin/login">Entrar com e-mail e senha</Link></Button><Link className="login-back" href="/">Voltar ao portal público</Link></div></main>;
  if (access.isError) return <div className="auth-state auth-error" role="alert">Não foi possível verificar suas permissões.</div>;
  if (!canReadPotentially) return <main className="login-page"><div className="login-card"><p className="eyebrow">ACESSO RESTRITO</p><h1>Permissão<br/><em>necessária.</em></h1><p className="login-copy">A aba Revisão e o histórico editorial exigem as permissões <code>news.review</code> ou <code>news.manage</code>.</p><Link className="login-back" href="/admin">Voltar ao painel</Link></div></main>;

  const userName = auth.user.name || auth.user.email || "Equipe editorial";
  const detailError = detail.error?.data?.code;
  const pageError = detail.isError
    ? detailError === "NOT_FOUND" || detailError === "FORBIDDEN"
      ? "Esta matéria não existe ou não pertence à sua área de acesso."
      : "Não foi possível abrir a matéria. Se o erro indicar tabela ausente, solicite a aplicação da migration 0006."
    : "";
  const notes = detail.data?.notes ?? [];
  const revisions = detail.data?.revisions ?? [];
  const events = detail.data?.events ?? [];
  const busy = addCommentMutation.isPending || decideMutation.isPending || publishMutation.isPending || scheduleMutation.isPending || cancelMutation.isPending || aiMutation.isPending || applySuggestionMutation.isPending;
  const aiResultIsCurrent = Boolean(article && aiResult && aiResult.version === article.version && article.status === "review");

  function requestAiReview() {
    if (!article || article.status !== "review" || !canReview) return;
    setAiResult(null);
    aiMutation.mutate({ articleId, expectedVersion: article.version, title: article.title, subtitle: article.subtitle ?? "", summary: article.summary ?? "", body: article.body });
  }

  function applySuggestion(field: "title" | "subtitle" | "summary" | "body") {
    if (!article || !aiResultIsCurrent || !aiResult || !canReview) return;
    applySuggestionMutation.mutate({ articleId, expectedVersion: article.version, field, value: aiResult.suggestions[field] });
  }

  function submitComment() {
    if (!comment.trim() || comment.trim().length < 5 || !canReview) return;
    addCommentMutation.mutate({ articleId, body: comment.trim() });
  }

  function rejectArticle() {
    if (!article || justification.trim().length < 5 || !canReview) return;
    decideMutation.mutate({ articleId, expectedVersion: article.version, decision: "reject", justification: justification.trim() });
  }

  function scheduleArticle() {
    if (!article || !canPublish) return;
    const date = new Date(scheduledLocal);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return;
    scheduleMutation.mutate({ articleId, expectedVersion: article.version, scheduledAt: date.toISOString() });
  }

  return (
    <AdminShell
      title="Avaliar matéria"
      eyebrow="REVISÃO EDITORIAL"
      userName={userName}
      canReview={canReview}
      onLogout={() => void auth.logout().then(() => window.location.assign("/"))}
    >
      <div className="news-editor-topline"><Link className="news-back-link" href={canReview ? "/admin/review" : "/admin/news"}><ArrowLeft size={16} aria-hidden="true"/> {canReview ? "Voltar à fila" : "Voltar aos posts"}</Link>{article && <span className={`news-status news-status-${article.status}`}>{statusLabels[article.status] ?? article.status}</span>}</div>
      {detail.isLoading && <div className="inline-loading" role="status"><span className="spinner" aria-hidden="true"/> Carregando matéria…</div>}
      {detail.isError && <section className="permission-denied" role="alert"><h2>Matéria indisponível</h2><p>{pageError}</p><button type="button" className="news-retry-button" onClick={() => void detail.refetch()}><RefreshCw size={14} aria-hidden="true"/> Tentar novamente</button></section>}

      {detail.data && article && <div className="review-layout">
        <article className="panel-card review-article-card">
          <div className="panel-card-heading"><div><p className="eyebrow">VERSÃO {article.version}</p><h2>{article.title}</h2></div><span className={`news-status news-status-${article.status}`}>{statusLabels[article.status] ?? article.status}</span></div>
          {article.subtitle && <p className="review-subtitle">{article.subtitle}</p>}
          {article.summary && <p className="review-summary">{article.summary}</p>}
          <div className="review-byline"><strong>{article.bylineName || "Autoria não definida"}</strong>{article.bylineTitle && <span>{article.bylineTitle}</span>}<span>Enviada {formatDate(article.submittedAt)}</span></div>
          <div className="review-body">{article.body.split(/\r?\n\s*\r?\n/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          {detail.data.references.length > 0 && <section className="review-sources"><h3>Fontes associadas</h3><ul>{detail.data.references.map(reference => <li key={reference.id}><a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.title}</a>{reference.organization ? ` — ${reference.organization}` : ""}{reference.referenceNote && <p>{reference.referenceNote}</p>}</li>)}</ul></section>}
          {article.status === "published" && <p className="review-public-link"><Link href={`/noticias/${encodeURIComponent(article.slug)}`} target="_blank">Abrir matéria publicada no portal ↗</Link> · {formatDate(article.publishedAt)}</p>}
        </article>

        <aside className="review-side-column" aria-label="Ações e histórico editorial">
          {canReview && article.status === "review" && <section className="panel-card review-action-card"><div className="panel-card-heading"><div><p className="eyebrow">DECISÃO EDITORIAL</p><h2>Avaliar envio</h2></div><Check size={20} aria-hidden="true"/></div><Button type="button" variant="outline" className="review-outline-button" disabled={busy} onClick={requestAiReview}>Revisar com IA · versão {article.version}</Button>{aiMutation.error && <p className="inline-error" role="alert">{aiMutation.error.message}</p>}{aiResult && <div aria-live="polite"><h3>Sugestões da versão {aiResult.version}{!aiResultIsCurrent ? " — obsoletas" : ""}</h3>{(["title", "subtitle", "summary", "body"] as const).map(field => { const current = article[field] ?? ""; const suggested = aiResult.suggestions[field]; return <div key={field} className="news-field"><strong>{({ title: "Título", subtitle: "Subtítulo", summary: "Resumo", body: "Texto" } as const)[field]}</strong><small>Atual: {current || "(vazio)"}</small><small>Sugestão: {suggested || "(vazio)"}</small><Button type="button" variant="outline" disabled={!aiResultIsCurrent || busy || current === suggested} onClick={() => applySuggestion(field)}>Aplicar sugestão de {({ title: "título", subtitle: "subtítulo", summary: "resumo", body: "texto" } as const)[field]}</Button></div>; })}<h4>Alterações sugeridas</h4><ul>{aiResult.suggestions.changes.map((item, index) => <li key={index}>{item}</li>)}</ul><h4>Incertezas factuais — conferir nas fontes</h4>{aiResult.suggestions.factualUncertainties.length ? <ul>{aiResult.suggestions.factualUncertainties.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>Nenhuma sinalizada.</p>}</div>}<label className="news-field"><span>Comentário para a redação</span><textarea rows={4} maxLength={4000} value={comment} onChange={event => setComment(event.target.value)} placeholder="Indique ajustes ou pontos que precisam de checagem…"/><small>O comentário será ligado à versão {article.version}.</small></label><Button type="button" variant="outline" className="review-outline-button" disabled={busy || comment.trim().length < 5} onClick={submitComment}><Send size={15} aria-hidden="true"/> Salvar comentário</Button><label className="news-field"><span>Justificativa para rejeição <b aria-hidden="true">*</b></span><textarea rows={4} maxLength={4000} value={justification} onChange={event => setJustification(event.target.value)} placeholder="Explique o que precisa mudar antes de uma nova avaliação."/><small>Mínimo de 5 caracteres. A justificativa ficará no histórico do autor.</small></label><div className="review-decision-actions"><Button type="button" className="terra-button" disabled={busy} onClick={() => decideMutation.mutate({ articleId, expectedVersion: article.version, decision: "approve" })}><Check size={15} aria-hidden="true"/> Aprovar</Button><Button type="button" variant="outline" className="review-reject-button" disabled={busy || justification.trim().length < 5} onClick={rejectArticle}><X size={15} aria-hidden="true"/> Rejeitar e devolver</Button></div><p className="muted-copy">A aprovação não publica a matéria. Publicar ou agendar exige também <code>content.publish</code>.</p></section>}

          {canPublish && article.status === "approved" && <section className="panel-card review-action-card"><div className="panel-card-heading"><div><p className="eyebrow">PUBLICAÇÃO AUTORIZADA</p><h2>Conteúdo aprovado</h2></div><Check size={20} aria-hidden="true"/></div><p className="muted-copy">Publicar agora ou programar depende da permissão verificada no servidor.</p><Button type="button" className="terra-button review-full-button" disabled={busy} onClick={() => publishMutation.mutate({ articleId, expectedVersion: article.version })}><Send size={15} aria-hidden="true"/> Publicar agora</Button><label className="news-field"><span>Agendar para (horário local)</span><input type="datetime-local" value={scheduledLocal} min={localDateTimeValue(new Date(Date.now() + 60_000))} onChange={event => setScheduledLocal(event.target.value)}/></label><Button type="button" variant="outline" className="review-outline-button review-full-button" disabled={busy || new Date(scheduledLocal).getTime() <= Date.now()} onClick={scheduleArticle}><Clock3 size={15} aria-hidden="true"/> Agendar publicação</Button>{worker.isError ? <p className="inline-error">Estado do worker indisponível. Se a migration 0006 não foi aplicada, o agendamento ainda não estará disponível.</p> : <p className="muted-copy">Worker: {worker.data?.active ? "ativo" : "inativo"}. {worker.data?.active ? "Publicará matérias vencidas a cada minuto." : "A ativação ocorre no primeiro agendamento em produção."}</p>}</section>}

          {canPublish && article.status === "scheduled" && <section className="panel-card review-action-card"><div className="panel-card-heading"><div><p className="eyebrow">PUBLICAÇÃO PROGRAMADA</p><h2>Agendamento</h2></div><Clock3 size={20} aria-hidden="true"/></div><p>Data: <strong>{formatDate(article.scheduledAt)}</strong></p><p className="muted-copy">Worker: {worker.data?.active ? "ativo" : worker.isError ? "status indisponível" : "inativo"}</p><Button type="button" variant="outline" className="review-reject-button review-full-button" disabled={busy} onClick={() => cancelMutation.mutate({ articleId })}><X size={15} aria-hidden="true"/> Cancelar agendamento</Button></section>}

          {canReview && article.status === "review" && <section className="panel-card review-action-card"><p className="eyebrow">PRÉ-VISUALIZAÇÃO</p><h2>Matéria antes de publicar</h2><p className="muted-copy">A versão em revisão permanece privada e não é acessível no portal público.</p></section>}

          <section className="panel-card review-history-card">
            <div className="panel-card-heading">
              <div><p className="eyebrow">TRILHA DE ALTERAÇÕES</p><h2>Histórico editorial</h2></div>
              <span className="card-number">{events.length}</span>
            </div>
            <h3 className="review-history-subtitle">Comentários e justificativas</h3>
            {notes.length === 0 ? <p className="muted-copy">Ainda não há comentários editoriais.</p> : (
              <ol className="review-note-list">{notes.map(note => (
                <li key={note.id}>
                  <div><strong>{note.kind === "rejection" ? "Justificativa de rejeição" : "Comentário editorial"}</strong><span>v{note.revisionNumber} · {note.actorName || "Redação"} · {formatDate(note.createdAt)}</span></div>
                  <p>{note.body}</p>
                </li>
              ))}</ol>
            )}
            <h3 className="review-history-subtitle">Decisões e ações</h3>
            {events.length === 0 ? <p className="muted-copy">Ainda não há ações registradas.</p> : (
              <ol className="review-event-list">{events.map(event => (
                <li key={event.id}>
                  <strong>{eventLabels[event.action] ?? event.action.replace(/^news\./, "").replaceAll("_", " ")}</strong>
                  <span>{event.actorName || "Sistema"} · {formatDate(event.createdAt)}</span>
                </li>
              ))}</ol>
            )}
            <h3 className="review-history-subtitle">Snapshots de conteúdo</h3>
            {revisions.length === 0 ? <p className="muted-copy">Nenhum snapshot disponível.</p> : (
              <ol className="review-revision-list">{revisions.map(revision => (
                <li key={revision.id}>
                  <strong>v{revision.revisionNumber}</strong>
                  <span>{revision.action.replaceAll("_", " ")} · {revision.actorName || "Sistema"} · {formatDate(revision.createdAt)}</span>
                  {revision.changeSummary && <small>{revision.changeSummary}</small>}
                </li>
              ))}</ol>
            )}
          </section>
        </aside>

        {[addCommentMutation.error, decideMutation.error, publishMutation.error, scheduleMutation.error, cancelMutation.error].filter(Boolean).map((error, index) => <div className="inline-error review-error" role="alert" key={index}>{error?.message || "A ação não foi concluída; o conteúdo não foi alterado."}</div>)}
      </div>}
    </AdminShell>
  );
}
