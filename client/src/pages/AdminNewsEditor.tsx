import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Save, Send, Sparkles, Trash2 } from "lucide-react";
import { Link, useLocation } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

type Props = { articleId?: number };
type FormData = {
  title: string;
  slug: string;
  subtitle: string;
  summary: string;
  body: string;
  bylineName: string;
  bylineTitle: string;
  categoryId: number | null;
  tagIds: number[];
  sourceReferences: { sourceId: number; referenceNote: string }[];
};
const blankForm: FormData = {
  title: "",
  slug: "",
  subtitle: "",
  summary: "",
  body: "",
  bylineName: "",
  bylineTitle: "",
  categoryId: null,
  tagIds: [],
  sourceReferences: [],
};

function makeSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 190);
}

export default function AdminNewsEditor({ articleId }: Props) {
  const auth = useAuth();
  const [, setLocation] = useLocation();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const allowed = Boolean(
    access.data?.canCreateNews || access.data?.canManageNews
  );
  const canReview = Boolean(access.data?.canReviewNews);
  const draft = trpc.editorial.getDraft.useQuery(
    { id: articleId ?? 0 },
    { enabled: Boolean(articleId && allowed), retry: false }
  );
  const catalog = trpc.editorial.catalogForEditor.useQuery(undefined, {
    enabled: Boolean(auth.user && allowed),
    retry: false,
    staleTime: 60_000,
  });
  const utils = trpc.useUtils();
  const [form, setForm] = useState<FormData>(blankForm);
  const [slugTouched, setSlugTouched] = useState(Boolean(articleId));
  const [aiSourceForm, setAiSourceForm] = useState<FormData | null>(null);
  const aiReview = trpc.editorial.reviewWithAi.useMutation();
  const mediaList = trpc.editorial.listMedia.useQuery({articleId: articleId ?? 0},{enabled:Boolean(articleId&&allowed),retry:false});
  const socialList = trpc.editorial.listSocial.useQuery({articleId: articleId ?? 0},{enabled:Boolean(articleId&&allowed),retry:false});
  const uploadMedia = trpc.editorial.uploadMedia.useMutation({onSuccess:async()=>{await mediaList.refetch();}});
  const queueSocial = trpc.editorial.queueSocial.useMutation({onSuccess:async()=>{await socialList.refetch();}});
  const [caption,setCaption]=useState(""); const [fb,setFb]=useState(true); const [ig,setIg]=useState(true);
  async function onFile(e:React.ChangeEvent<HTMLInputElement>){const f=e.target.files?.[0]; if(!f||!articleId)return;
    const buf=await f.arrayBuffer(); let bin=""; const bytes=new Uint8Array(buf);
    for(let i=0;i<bytes.length;i+=32768) bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
    uploadMedia.mutate({articleId,fileName:f.name,mimeType:f.type,dataBase64:btoa(bin)}); e.target.value="";}
  const canDelete = Boolean(access.data?.canDeleteNews);
  const deleteMutation = trpc.editorial.deleteArticle.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.editorial.list.invalidate(), utils.editorial.publicList.invalidate()]);
      setLocation("/admin/news");
    },
  });
  const submitForReview = trpc.editorial.submitForReview.useMutation({
    onSuccess: async () => {
      await utils.editorial.list.invalidate();
      if (articleId) setLocation(`/admin/review/${articleId}`);
    },
  });
  const saving = trpc.editorial.saveDraft.useMutation({
    onSuccess: async result => {
      await utils.editorial.list.invalidate();
      await utils.editorial.getDraft.invalidate({ id: result.id });
      setLocation(`/admin/news/${result.id}/edit`);
    },
  });

  useEffect(() => {
    if (!draft.data) return;
    setForm({
      title: draft.data.title,
      slug: draft.data.slug,
      subtitle: draft.data.subtitle ?? "",
      summary: draft.data.summary ?? "",
      body: draft.data.body,
      bylineName: draft.data.bylineName ?? "",
      bylineTitle: draft.data.bylineTitle ?? "",
      categoryId: draft.data.categoryId ?? null,
      tagIds: draft.data.tagIds,
      sourceReferences: draft.data.sourceReferences.map(reference => ({
        sourceId: reference.sourceId,
        referenceNote: reference.referenceNote ?? "",
      })),
    });
    setSlugTouched(true);
  }, [draft.data?.id]);

  useEffect(() => {
    const user = auth.user;
    if (articleId || !user) return;
    setForm(current => ({
      ...current,
      bylineName: current.bylineName || user.reporterSignature || "",
      bylineTitle: current.bylineTitle || user.editorialSignature || "",
    }));
  }, [articleId, auth.user?.id, auth.user?.reporterSignature, auth.user?.editorialSignature]);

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
            Entre com o e-mail e a senha da conta autorizada para criar
            notícias.
          </p>
          <Button asChild className="terra-button login-button">
            <Link href="/admin/login">Entrar com e-mail e senha</Link>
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
        Não foi possível verificar suas permissões editoriais.
      </div>
    );
  if (!allowed)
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
            Sua conta não tem permissão para criar ou gerenciar notícias.
          </p>
          <Link className="login-back" href="/">
            Voltar ao portal público
          </Link>
        </div>
      </main>
    );

  const userName = auth.user.name || auth.user.email || "Equipe editorial";
  const canSave = Boolean(
    form.title.trim() &&
      form.slug.trim() &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)
  );
  const savedFormMatches = Boolean(
    articleId &&
      draft.data &&
      form.title === draft.data.title &&
      form.slug === draft.data.slug &&
      form.subtitle === (draft.data.subtitle ?? "") &&
      form.summary === (draft.data.summary ?? "") &&
      form.body === draft.data.body &&
      form.bylineName === (draft.data.bylineName ?? "") &&
      form.bylineTitle === (draft.data.bylineTitle ?? "") &&
      form.categoryId === (draft.data.categoryId ?? null) &&
      JSON.stringify(form.tagIds) === JSON.stringify(draft.data.tagIds) &&
      JSON.stringify(form.sourceReferences) === JSON.stringify(draft.data.sourceReferences.map(reference => ({
        sourceId: reference.sourceId,
        referenceNote: reference.referenceNote ?? "",
      })))
  );
  const aiSuggestionsAreCurrent = Boolean(
    aiSourceForm && JSON.stringify(aiSourceForm) === JSON.stringify(form)
  );
  const articleTitle = articleId ? "Editar rascunho" : "Novo post";

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  function toggleTag(tagId: number, checked: boolean) {
    setForm(current => ({
      ...current,
      tagIds: checked
        ? [...new Set([...current.tagIds, tagId])].sort((a, b) => a - b)
        : current.tagIds.filter(id => id !== tagId),
    }));
  }

  function toggleSource(sourceId: number, checked: boolean) {
    setForm(current => ({
      ...current,
      sourceReferences: checked
        ? [...current.sourceReferences, { sourceId, referenceNote: "" }]
        : current.sourceReferences.filter(reference => reference.sourceId !== sourceId),
    }));
  }

  function updateSourceNote(sourceId: number, referenceNote: string) {
    setForm(current => ({
      ...current,
      sourceReferences: current.sourceReferences.map(reference =>
        reference.sourceId === sourceId ? { ...reference, referenceNote } : reference,
      ),
    }));
  }

  function reviewWithAi() {
    if (!form.title.trim() || !form.body.trim() || aiReview.isPending) return;
    setAiSourceForm({ ...form });
    aiReview.mutate({
      ...(articleId && draft.data
        ? { articleId, expectedVersion: draft.data.version }
        : {}),
      title: form.title,
      subtitle: form.subtitle,
      summary: form.summary,
      body: form.body,
    });
  }

  function applyAiSuggestion(key: "title" | "subtitle" | "summary" | "body") {
    const value = aiReview.data?.suggestions[key];
    if (value === undefined || !aiSuggestionsAreCurrent) return;
    const nextForm = { ...form, [key]: value };
    setForm(nextForm);
    setAiSourceForm(nextForm);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving.isPending) return;
    saving.mutate({
      ...(articleId
        ? { id: articleId, expectedVersion: draft.data?.version }
        : {}),
      title: form.title,
      slug: form.slug,
      subtitle: form.subtitle,
      summary: form.summary,
      body: form.body,
      bylineName: form.bylineName,
      bylineTitle: form.bylineTitle,
      categoryId: form.categoryId,
      tagIds: form.tagIds,
      sourceReferences: form.sourceReferences.map(reference => ({
        sourceId: reference.sourceId,
        referenceNote: reference.referenceNote.trim() || null,
      })),
    });
  }

  return (
    <AdminShell
      title={articleTitle}
      eyebrow="GESTÃO EDITORIAL"
      userName={userName}
      canReview={canReview}
      onLogout={() =>
        void auth.logout().then(() => window.location.assign("/"))
      }
    >
      <div className="news-editor-topline">
        <Link className="news-back-link" href="/admin/news">
          <ArrowLeft size={16} aria-hidden="true" /> Voltar aos posts
        </Link>
        <span className="news-status news-status-draft">
          Rascunho · privado
        </span>
      </div>
      {articleId && draft.isLoading && (
        <div className="inline-loading">
          <span className="spinner" aria-hidden="true" /> Carregando rascunho…
        </div>
      )}
      {articleId && draft.isError && (
        <section className="permission-denied" role="alert">
          <h2>Rascunho indisponível</h2>
          <p>
            O conteúdo não existe, não pertence à sua área de acesso ou não está
            mais em estado de rascunho.
          </p>
          <Link className="panel-card-link" href="/admin/news">
            Voltar à lista de posts <ArrowLeft size={15} aria-hidden="true" />
          </Link>
        </section>
      )}
      {(!articleId || Boolean(draft.data)) && (
        <form className="news-editor-form" onSubmit={submit}>
          <section
            className="panel-card news-form-section news-form-content"
            aria-labelledby="news-content-heading"
          >
            <div className="panel-card-heading">
              <div>
                <p className="eyebrow">CONTEÚDO</p>
                <h2 id="news-content-heading">A notícia</h2>
              </div>
              <span className="news-form-index">01</span>
            </div>
            <label className="news-field">
              <span>
                Título <b aria-hidden="true">*</b>
              </span>
              <input
                required
                maxLength={220}
                value={form.title}
                onChange={event => {
                  const title = event.target.value;
                  update("title", title);
                  if (!slugTouched) update("slug", makeSlug(title));
                }}
                placeholder="O que aconteceu na cidade?"
              />
            </label>
            <label className="news-field">
              <span>
                Endereço da notícia <b aria-hidden="true">*</b>
              </span>
              <div className="news-slug-input">
                <span aria-hidden="true">/</span>
                <input
                  required
                  maxLength={190}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={form.slug}
                  onChange={event => {
                    setSlugTouched(true);
                    update("slug", event.target.value);
                  }}
                  placeholder="noticia-em-poucas-palavras"
                />
              </div>
              <small>
                Use letras sem acento, números e hífens. Este identificador deve
                ser único.
              </small>
            </label>
            <label className="news-field">
              <span>Subtítulo</span>
              <input
                maxLength={300}
                value={form.subtitle}
                onChange={event => update("subtitle", event.target.value)}
                placeholder="Uma linha para contextualizar a manchete"
              />
            </label>
            <label className="news-field">
              <span>Resumo</span>
              <textarea
                rows={3}
                maxLength={500}
                value={form.summary}
                onChange={event => update("summary", event.target.value)}
                placeholder="Resumo para chamadas e listagens"
              />
              <small>{form.summary.length}/500 caracteres</small>
            </label>
            <label className="news-field">
              <span>Texto da notícia</span>
              <textarea
                rows={12}
                maxLength={15_000}
                value={form.body}
                onChange={event => update("body", event.target.value)}
                placeholder="Escreva o conteúdo. As quebras de linha serão preservadas."
              />
              <small>
                {form.body.length.toLocaleString("pt-BR")}/15.000 caracteres ·
                texto simples
              </small>
            </label>
            <div className="ai-review-trigger">
              <Button
                type="button"
                variant="outline"
                className="review-outline-button"
                disabled={!form.title.trim() || !form.body.trim() || aiReview.isPending || Boolean(articleId && !draft.data)}
                onClick={reviewWithAi}
              >
                <Sparkles size={16} aria-hidden="true" />
                {aiReview.isPending ? "Analisando texto…" : "Revisar com IA"}
              </Button>
              <p className="muted-copy">A IA sugere ajustes de português, clareza e estrutura. Ela não altera nem salva o rascunho; confira fatos e fontes.</p>
            </div>
          </section>

          <div className="news-editor-ai-column">
            {aiReview.error && (
              <div className="inline-error" role="alert">
                {aiReview.error.message || "A revisão assistida não foi concluída. O texto original foi mantido."}
            </div>
          )}
          {aiReview.data && (
            <section className="panel-card ai-suggestions" aria-labelledby="ai-suggestions-title" aria-live="polite">
              <div className="panel-card-heading">
                <div><p className="eyebrow">SUGESTÕES PARA AVALIAÇÃO HUMANA</p><h2 id="ai-suggestions-title">Revisão assistida · {aiReview.data.model}</h2></div>
                <Sparkles size={19} aria-hidden="true" />
              </div>
              <p className="muted-copy">Nada foi alterado ou salvo automaticamente. Aplique apenas os trechos que você escolher e salve depois.</p>
              {!aiSuggestionsAreCurrent && <p className="ai-stale-note" role="status">O texto mudou depois desta análise. Gere novas sugestões antes de aplicá-las.</p>}
              {aiReview.data.suggestions.changes.length > 0 && <div className="ai-change-list"><h3>Melhorias sugeridas</h3><ul>{aiReview.data.suggestions.changes.map((change, index) => <li key={index}>{change}</li>)}</ul></div>}
              {aiReview.data.suggestions.factualUncertainties.length > 0 && <div className="ai-uncertainty" role="note"><strong>Confira estes pontos antes de publicar</strong><ul>{aiReview.data.suggestions.factualUncertainties.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
              <div className="ai-suggestion-list">{([
                ["title", "Título"],
                ["subtitle", "Subtítulo"],
                ["summary", "Resumo"],
                ["body", "Texto da notícia"],
              ] as const).map(([key, label]) => <article className="ai-suggestion-item" key={key}><div><h3>{label} · atual</h3><p>{form[key] || "(vazio)"}</p></div><div><h3>{label} · sugestão</h3><p>{aiReview.data.suggestions[key] || "(vazio)"}</p><Button type="button" variant="outline" className="review-outline-button" disabled={!aiSuggestionsAreCurrent || aiReview.data.suggestions[key] === form[key]} onClick={() => applyAiSuggestion(key)}>Aplicar à edição</Button></div></article>)}</div>
            </section>
          )}
          </div>

          <section
            className="panel-card news-form-section news-form-organization"
            aria-labelledby="news-taxonomy-heading"
          >
            <div className="panel-card-heading">
              <div>
                <p className="eyebrow">ORGANIZAÇÃO E APURAÇÃO</p>
                <h2 id="news-taxonomy-heading">Categoria, tags e fontes</h2>
              </div>
              <span className="news-form-index">02</span>
            </div>
            {catalog.isLoading && <p className="muted-copy" role="status">Carregando opções do catálogo…</p>}
            {catalog.isError && <p className="inline-error" role="alert">Não foi possível carregar o catálogo. Confira suas permissões e tente atualizar a página.</p>}
            <label className="news-field">
              <span>Categoria</span>
              <select
                value={form.categoryId ?? ""}
                onChange={event => update("categoryId", event.target.value ? Number(event.target.value) : null)}
              >
                <option value="">Sem categoria</option>
                {(catalog.data?.categories ?? []).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <fieldset className="news-relation-fieldset">
              <legend>Tags</legend>
              {catalog.data?.tags.length ? catalog.data.tags.map(tag => (
                <label className="news-relation-option" key={tag.id}>
                  <input type="checkbox" checked={form.tagIds.includes(tag.id)} onChange={event => toggleTag(tag.id, event.target.checked)} />
                  <span>{tag.name}</span>
                </label>
              )) : <p className="muted-copy">Ainda não há tags cadastradas.</p>}
            </fieldset>
            <fieldset className="news-relation-fieldset">
              <legend>Fontes e referências</legend>
              {catalog.data?.sources.length ? catalog.data.sources.map(source => {
                const selected = form.sourceReferences.find(reference => reference.sourceId === source.id);
                return (
                  <div className="news-source-option" key={source.id}>
                    <label className="news-relation-option">
                      <input type="checkbox" checked={Boolean(selected)} onChange={event => toggleSource(source.id, event.target.checked)} />
                      <span>{source.title}{source.organization ? ` — ${source.organization}` : ""}</span>
                    </label>
                    {selected && <label className="news-field news-source-note">Nota da referência<input maxLength={500} value={selected.referenceNote} onChange={event => updateSourceNote(source.id, event.target.value)} placeholder="Contexto específico desta notícia" /></label>}
                  </div>
                );
              }) : <p className="muted-copy">Ainda não há fontes cadastradas.</p>}
            </fieldset>
            <p className="muted-copy">Categorias, tags e fontes são consultadas no catálogo da redação; as relações só entram no rascunho quando você salva.</p>
          </section>

          <section
            className="panel-card news-form-section news-form-byline"
            aria-labelledby="news-byline-heading"
          >
            <div className="panel-card-heading">
              <div>
                <p className="eyebrow">CRÉDITO EDITORIAL</p>
                <h2 id="news-byline-heading">Autoria pública</h2>
              </div>
              <span className="news-form-index">03</span>
            </div>
            <p className="muted-copy">
              O nome público pode ser um pseudônimo. A autoria será registrada
              no conteúdo quando ele avançar no fluxo editorial.
            </p>
            <label className="news-field">
              <span>Nome ou pseudônimo</span>
              <input
                maxLength={160}
                value={form.bylineName}
                onChange={event => update("bylineName", event.target.value)}
                placeholder={userName}
              />
            </label>
            <label className="news-field">
              <span>Cargo ou título público</span>
              <input
                maxLength={160}
                value={form.bylineTitle}
                onChange={event => update("bylineTitle", event.target.value)}
                placeholder="Ex.: Repórter comunitária"
              />
            </label>
            <div className="news-private-note">
              <span aria-hidden="true">!</span>
              <p>
                Este formulário salva somente como rascunho. O conteúdo não
                aparece no portal público nesta etapa.
              </p>
            </div>
          </section>

          
          {articleId && <section className="news-form-card"><h2>Foto, vídeo e áudio da reportagem</h2>
            <p>Imagem até 10 MB, vídeo até 50 MB, áudio até 25 MB.</p>
            <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" onChange={onFile} />
            {uploadMedia.isPending && <p>Enviando…</p>}
            {uploadMedia.error && <div className="inline-error">{uploadMedia.error.message}</div>}
            <ul>{mediaList.data?.map(m=><li key={m.id}>{m.mediaType}: <a href={m.url} target="_blank" rel="noreferrer">{m.fileName||m.url}</a></li>)}</ul>
            <h2>Facebook e Instagram</h2>
            <p>Deixa foto/vídeo + texto prontos na fila. Nada é enviado até conectar as contas.</p>
            <label><input type="checkbox" checked={fb} onChange={e=>setFb(e.target.checked)}/> Facebook</label>{" "}
            <label><input type="checkbox" checked={ig} onChange={e=>setIg(e.target.checked)}/> Instagram</label>
            <textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Texto do post (vazio usa título + resumo)" maxLength={2200} style={{width:"100%",minHeight:80}}/>
            <Button type="button" disabled={queueSocial.isPending||(!fb&&!ig)} onClick={()=>queueSocial.mutate({articleId,platforms:[...(fb?["facebook" as const]:[]),...(ig?["instagram" as const]:[])],caption})}>Deixar pronto na fila</Button>
            {queueSocial.error && <div className="inline-error">{queueSocial.error.message}</div>}
            <ul>{socialList.data?.map(x=><li key={x.id}>{x.platform} · {x.status==="pending"?"pendente":x.status}{x.scheduledAt?` · ${new Date(x.scheduledAt).toLocaleString("pt-BR")}`:""}</li>)}</ul>
          </section>}

          {saving.error && (
            <div className="inline-error" role="alert">
              {saving.error.message ||
                "Não foi possível salvar. Revise os campos e tente novamente."}
            </div>
          )}
          <div className="news-form-actions">
            <Link className="news-cancel-link" href="/admin/news">
              Cancelar
            </Link>
            <Button
              type="submit"
              className="terra-button news-save-button"
              disabled={
                !canSave ||
                saving.isPending ||
                Boolean(articleId && !draft.data)
              }
            >
              <Save size={16} aria-hidden="true" />
              {saving.isPending ? "Salvando…" : "Salvar rascunho"}
            </Button>
            {articleId && draft.data && (
              <Button
                type="button"
                variant="outline"
                className="review-outline-button news-submit-review-button"
                disabled={!savedFormMatches || saving.isPending || submitForReview.isPending}
                onClick={() => submitForReview.mutate({ articleId, expectedVersion: draft.data.version })}
              >
                <Send size={15} aria-hidden="true" />
                {submitForReview.isPending ? "Enviando…" : "Enviar para revisão"}
              </Button>
            )}
          </div>
          {articleId && canDelete && (
            <Button type="button" variant="outline" className="delete-user-button" disabled={deleteMutation.isPending} onClick={() => {
              if (window.confirm(`Excluir “${form.title || "este post"}” de vez? Isso apaga o post, as mídias e a fila social dele. Não dá pra desfazer.`)) {
                deleteMutation.mutate({ articleId });
              }
            }}><Trash2 size={14} aria-hidden="true" /> {deleteMutation.isPending ? "Excluindo…" : "Excluir post"}</Button>
          )}
          {deleteMutation.error && <div className="inline-error" role="alert">{deleteMutation.error.message || "Não foi possível excluir o post."}</div>}
          {submitForReview.error && <div className="inline-error" role="alert">{submitForReview.error.message || "Não foi possível enviar para revisão."}</div>}
          {articleId && draft.data && !savedFormMatches && <p className="muted-copy review-save-hint">Salve as alterações antes de enviar esta versão para revisão.</p>}
        </form>
      )}
    </AdminShell>
  );
}
