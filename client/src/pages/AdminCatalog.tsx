import { useState, type FormEvent } from "react";
import { ArrowLeft, Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

function makeSlug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 190);
}

const emptyCategory = { name: "", slug: "", description: "" };
const emptyTag = { name: "", slug: "" };
const emptySource = { title: "", organization: "", url: "", publishedAt: "", notes: "" };

export default function AdminCatalog() {
  const auth = useAuth();
  const access = trpc.auth.access.useQuery(undefined, {
    enabled: Boolean(auth.user),
    retry: false,
  });
  const canManage = Boolean(access.data?.canManageNews);
  const catalog = trpc.editorial.managedCatalog.useQuery(undefined, {
    enabled: Boolean(auth.user && canManage),
    retry: false,
  });
  const utils = trpc.useUtils();
  const [categoryForm, setCategoryForm] = useState(emptyCategory);
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [categorySlugTouched, setCategorySlugTouched] = useState(false);
  const [tagForm, setTagForm] = useState(emptyTag);
  const [tagId, setTagId] = useState<number | undefined>();
  const [tagSlugTouched, setTagSlugTouched] = useState(false);
  const [sourceForm, setSourceForm] = useState(emptySource);
  const [sourceId, setSourceId] = useState<number | undefined>();

  async function refreshCatalog() {
    await Promise.all([
      utils.editorial.managedCatalog.invalidate(),
      utils.editorial.catalogForEditor.invalidate(),
    ]);
  }

  const categorySave = trpc.editorial.saveCategory.useMutation({
    onSuccess: async () => {
      setCategoryForm(emptyCategory);
      setCategoryId(undefined);
      setCategorySlugTouched(false);
      toast.success("Categoria salva.");
      await refreshCatalog();
    },
  });
  const categoryDelete = trpc.editorial.deleteCategory.useMutation({
    onSuccess: async () => {
      toast.success("Categoria removida.");
      await refreshCatalog();
    },
  });
  const tagSave = trpc.editorial.saveTag.useMutation({
    onSuccess: async () => {
      setTagForm(emptyTag);
      setTagId(undefined);
      setTagSlugTouched(false);
      toast.success("Tag salva.");
      await refreshCatalog();
    },
  });
  const tagDelete = trpc.editorial.deleteTag.useMutation({
    onSuccess: async () => {
      toast.success("Tag removida.");
      await refreshCatalog();
    },
  });
  const sourceSave = trpc.editorial.saveSource.useMutation({
    onSuccess: async () => {
      setSourceForm(emptySource);
      setSourceId(undefined);
      toast.success("Fonte salva.");
      await refreshCatalog();
    },
  });
  const sourceDelete = trpc.editorial.deleteSource.useMutation({
    onSuccess: async () => {
      toast.success("Fonte removida.");
      await refreshCatalog();
    },
  });

  if (auth.loading || (auth.user && access.isLoading)) {
    return <div className="auth-state" role="status"><span className="spinner" aria-hidden="true" /> Verificando acesso ao catálogo…</div>;
  }
  if (!auth.user) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ÁREA DA REDAÇÃO</p>
          <h1>Entre na<br /><em>redação.</em></h1>
          <p className="login-copy">Entre com a conta autorizada para administrar o catálogo editorial.</p>
          <Button asChild className="terra-button login-button"><Link href="/admin/login">Entrar com e-mail e senha</Link></Button>
          <Link className="login-back" href="/">Voltar ao portal público</Link>
        </div>
      </main>
    );
  }
  if (access.isError) {
    return <div className="auth-state auth-error" role="alert">Não foi possível verificar suas permissões editoriais.</div>;
  }
  if (!canManage) {
    return (
      <main className="login-page">
        <div className="login-card">
          <p className="eyebrow">ACESSO RESTRITO</p>
          <h1>Permissão<br /><em>necessária.</em></h1>
          <p className="login-copy">A gestão de categorias, tags e fontes exige a permissão `news.manage`.</p>
          <Link className="login-back" href="/admin">Voltar ao painel</Link>
        </div>
      </main>
    );
  }

  const userName = auth.user.name || auth.user.email || "Equipe editorial";
  const saveError = categorySave.error?.message || tagSave.error?.message || sourceSave.error?.message;
  const deleteError = categoryDelete.error?.message || tagDelete.error?.message || sourceDelete.error?.message;

  function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    categorySave.mutate({
      ...(categoryId ? { id: categoryId } : {}),
      name: categoryForm.name,
      slug: categoryForm.slug,
      description: categoryForm.description || null,
    });
  }

  function submitTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    tagSave.mutate({
      ...(tagId ? { id: tagId } : {}),
      name: tagForm.name,
      slug: tagForm.slug,
    });
  }

  function submitSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sourceSave.mutate({
      ...(sourceId ? { id: sourceId } : {}),
      title: sourceForm.title,
      organization: sourceForm.organization || null,
      url: sourceForm.url,
      publishedAt: sourceForm.publishedAt
        ? new Date(`${sourceForm.publishedAt}T12:00:00.000Z`).toISOString()
        : null,
      notes: sourceForm.notes || null,
    });
  }

  function removeRecord(kind: "categoria" | "tag" | "fonte", id: number, label: string) {
    if (!window.confirm(`Remover ${kind} “${label}”? Só é possível remover itens que não estejam vinculados a notícias.`)) return;
    if (kind === "categoria") categoryDelete.mutate({ id });
    if (kind === "tag") tagDelete.mutate({ id });
    if (kind === "fonte") sourceDelete.mutate({ id });
  }

  return (
    <AdminShell
      title="Catálogo editorial"
      eyebrow="ORGANIZAÇÃO DO PORTAL"
      userName={userName}
      canReview={Boolean(access.data?.canReviewNews)}
      canManageCatalog={canManage}
      onLogout={() => void auth.logout().then(() => window.location.assign("/"))}
    >
      <div className="catalog-topline">
        <Link className="news-back-link" href="/admin"><ArrowLeft size={16} aria-hidden="true" /> Voltar ao painel</Link>
        <p>Cadastre assuntos e referências para reutilizar no fluxo de notícias. Alterações são registradas na auditoria.</p>
      </div>
      {catalog.isLoading && <div className="inline-loading" role="status"><span className="spinner" aria-hidden="true" /> Carregando catálogo…</div>}
      {catalog.isError && <div className="catalog-alert" role="alert">Não foi possível carregar o catálogo. Atualize a página e tente novamente.</div>}
      {saveError && <div className="catalog-alert" role="alert">{saveError}</div>}
      {deleteError && <div className="catalog-alert" role="alert">{deleteError}</div>}
      {catalog.data && (
        <div className="catalog-grid">
          <section className="catalog-card" aria-labelledby="catalog-categories-title">
            <div className="catalog-card-heading"><div><p className="eyebrow">TAXONOMIA</p><h2 id="catalog-categories-title">Categorias</h2></div><span>{catalog.data.categories.length}</span></div>
            <p className="catalog-form-guidance">Categorias são editorias ou assuntos amplos — por exemplo: Política, Saúde, Educação, Esportes e Cultura.</p>
            <form className="catalog-form" onSubmit={submitCategory}>
              <label className="catalog-field">Nome<input required maxLength={120} value={categoryForm.name} onChange={event => setCategoryForm(current => ({ ...current, name: event.target.value, ...(categorySlugTouched ? {} : { slug: makeSlug(event.target.value) }) }))} /></label>
              <label className="catalog-field">Slug público<input required maxLength={190} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={categoryForm.slug} onChange={event => { setCategorySlugTouched(true); setCategoryForm(current => ({ ...current, slug: event.target.value })); }} /></label>
              <label className="catalog-field">Descrição<textarea maxLength={10000} rows={3} value={categoryForm.description} onChange={event => setCategoryForm(current => ({ ...current, description: event.target.value }))} /></label>
              <div className="catalog-form-actions"><Button className="terra-button" type="submit" disabled={categorySave.isPending}><Check size={16} aria-hidden="true" /> {categoryId ? "Salvar categoria" : "Criar categoria"}</Button>{categoryId && <Button className="catalog-cancel" type="button" onClick={() => { setCategoryForm(emptyCategory); setCategoryId(undefined); setCategorySlugTouched(false); }}><RotateCcw size={15} aria-hidden="true" /> Cancelar</Button>}</div>
            </form>
            <ul className="catalog-list">{catalog.data.categories.map(item => <li className="catalog-row" key={item.id}><div><strong>{item.name}</strong><small>/{item.slug}</small>{item.description && <p>{item.description}</p>}</div><div className="catalog-row-actions"><button type="button" aria-label={`Editar categoria ${item.name}`} onClick={() => { setCategoryForm({ name: item.name, slug: item.slug, description: item.description ?? "" }); setCategoryId(item.id); setCategorySlugTouched(true); }}><Pencil size={16} /></button><button type="button" aria-label={`Remover categoria ${item.name}`} onClick={() => removeRecord("categoria", item.id, item.name)}><Trash2 size={16} /></button></div></li>)}</ul>
            {catalog.data.categories.length === 0 && <p className="catalog-empty">Ainda não há categorias.</p>}
          </section>

          <section className="catalog-card" aria-labelledby="catalog-tags-title">
            <div className="catalog-card-heading"><div><p className="eyebrow">DESCRITORES</p><h2 id="catalog-tags-title">Tags</h2></div><span>{catalog.data.tags.length}</span></div>
            <p className="catalog-form-guidance">Tags são palavras-chave específicas para facilitar a busca e a organização das notícias.</p>
            <form className="catalog-form" onSubmit={submitTag}>
              <label className="catalog-field">Nome<input required maxLength={100} value={tagForm.name} onChange={event => setTagForm(current => ({ ...current, name: event.target.value, ...(tagSlugTouched ? {} : { slug: makeSlug(event.target.value) }) }))} /></label>
              <label className="catalog-field">Slug público<input required maxLength={190} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={tagForm.slug} onChange={event => { setTagSlugTouched(true); setTagForm(current => ({ ...current, slug: event.target.value })); }} /></label>
              <div className="catalog-form-actions"><Button className="terra-button" type="submit" disabled={tagSave.isPending}><Check size={16} aria-hidden="true" /> {tagId ? "Salvar tag" : "Criar tag"}</Button>{tagId && <Button className="catalog-cancel" type="button" onClick={() => { setTagForm(emptyTag); setTagId(undefined); setTagSlugTouched(false); }}><RotateCcw size={15} aria-hidden="true" /> Cancelar</Button>}</div>
            </form>
            <ul className="catalog-list">{catalog.data.tags.map(item => <li className="catalog-row" key={item.id}><div><strong>{item.name}</strong><small>/{item.slug}</small></div><div className="catalog-row-actions"><button type="button" aria-label={`Editar tag ${item.name}`} onClick={() => { setTagForm({ name: item.name, slug: item.slug }); setTagId(item.id); setTagSlugTouched(true); }}><Pencil size={16} /></button><button type="button" aria-label={`Remover tag ${item.name}`} onClick={() => removeRecord("tag", item.id, item.name)}><Trash2 size={16} /></button></div></li>)}</ul>
            {catalog.data.tags.length === 0 && <p className="catalog-empty">Ainda não há tags.</p>}
          </section>

          <section className="catalog-card catalog-card-wide" aria-labelledby="catalog-sources-title">
            <div className="catalog-card-heading"><div><p className="eyebrow">REFERÊNCIAS JORNALÍSTICAS</p><h2 id="catalog-sources-title">Fontes</h2></div><span>{catalog.data.sources.length}</span></div>
            <p className="catalog-form-guidance">Fontes podem ser pessoas, instituições, órgãos públicos, documentos e outros canais usados na apuração.</p>
            <form className="catalog-form catalog-source-form" onSubmit={submitSource}>
              <label className="catalog-field">Título da fonte<input required maxLength={240} value={sourceForm.title} onChange={event => setSourceForm(current => ({ ...current, title: event.target.value }))} /></label>
              <label className="catalog-field">Organização<input maxLength={200} value={sourceForm.organization} onChange={event => setSourceForm(current => ({ ...current, organization: event.target.value }))} /></label>
              <label className="catalog-field">URL HTTP/HTTPS<input required type="url" maxLength={2048} value={sourceForm.url} onChange={event => setSourceForm(current => ({ ...current, url: event.target.value }))} /></label>
              <label className="catalog-field">Data de publicação<input type="date" value={sourceForm.publishedAt} onChange={event => setSourceForm(current => ({ ...current, publishedAt: event.target.value }))} /></label>
              <label className="catalog-field catalog-field-wide">Observações internas<textarea rows={3} maxLength={20000} value={sourceForm.notes} onChange={event => setSourceForm(current => ({ ...current, notes: event.target.value }))} /></label>
              <div className="catalog-form-actions"><Button className="terra-button" type="submit" disabled={sourceSave.isPending}><Check size={16} aria-hidden="true" /> {sourceId ? "Salvar fonte" : "Criar fonte"}</Button>{sourceId && <Button className="catalog-cancel" type="button" onClick={() => { setSourceForm(emptySource); setSourceId(undefined); }}><RotateCcw size={15} aria-hidden="true" /> Cancelar</Button>}</div>
            </form>
            <ul className="catalog-list">{catalog.data.sources.map(item => <li className="catalog-row catalog-source-row" key={item.id}><div><strong>{item.title}</strong>{item.organization && <span>{item.organization}</span>}<a href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a>{item.notes && <p>{item.notes}</p>}</div><div className="catalog-row-actions"><button type="button" aria-label={`Editar fonte ${item.title}`} onClick={() => { setSourceForm({ title: item.title, organization: item.organization ?? "", url: item.url, publishedAt: item.publishedAt ? new Date(item.publishedAt).toISOString().slice(0, 10) : "", notes: item.notes ?? "" }); setSourceId(item.id); }}><Pencil size={16} /></button><button type="button" aria-label={`Remover fonte ${item.title}`} onClick={() => removeRecord("fonte", item.id, item.title)}><Trash2 size={16} /></button></div></li>)}</ul>
            {catalog.data.sources.length === 0 && <p className="catalog-empty">Ainda não há fontes cadastradas.</p>}
          </section>
        </div>
      )}
    </AdminShell>
  );
}
