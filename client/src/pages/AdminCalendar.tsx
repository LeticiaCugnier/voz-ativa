import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Link } from "wouter";
import AdminShell from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

// Feriados e eventos recorrentes da região (Barra Bonita / Igaraçu do Tietê).
// Fontes conferidas em 2026-12-31: Prefeitura de Barra Bonita (19/03 São José,
// aniversário da cidade) e bases de feriados municipais de Igaraçu do Tietê
// (11/02 N. Sra. de Lourdes, 26/07 São Joaquim, 19/10 aniversário).
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}
function holidaysFor(year: number): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (date: Date, label: string) => {
    const key = dayKey(date);
    map.set(key, [...(map.get(key) ?? []), label]);
  };
  const fixed: [number, number, string][] = [
    [0, 1, "Ano Novo"], [3, 21, "Tiradentes"], [4, 1, "Dia do Trabalho"],
    [6, 9, "Revolução Constitucionalista (SP)"], [8, 7, "Independência"],
    [9, 12, "Nossa Senhora Aparecida"], [10, 2, "Finados"],
    [10, 15, "Proclamação da República"], [10, 20, "Consciência Negra"],
    [11, 25, "Natal"],
    [2, 19, "São José · Aniversário de Barra Bonita"],
    [1, 11, "N. Sra. de Lourdes · Igaraçu do Tietê"],
    [6, 26, "São Joaquim · Igaraçu do Tietê"],
    [9, 19, "Aniversário de Igaraçu do Tietê"],
  ];
  for (const [m, d, label] of fixed) add(new Date(year, m, d), label);
  const pascoa = easter(year);
  const shift = (days: number) => new Date(pascoa.getFullYear(), pascoa.getMonth(), pascoa.getDate() + days);
  add(shift(-48), "Carnaval (segunda)");
  add(shift(-47), "Carnaval (terça)");
  add(shift(-46), "Quarta-feira de Cinzas");
  add(shift(-2), "Sexta-feira Santa");
  add(pascoa, "Páscoa");
  add(shift(60), "Corpus Christi");
  return map;
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}
function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AdminCalendar() {
  const auth = useAuth();
  const utils = trpc.useUtils();
  const access = trpc.auth.access.useQuery(undefined, { enabled: Boolean(auth.user), retry: false });
  const canRead = Boolean(access.data?.canCreateNews || access.data?.canManageNews);
  const articles = trpc.editorial.list.useQuery(undefined, { enabled: canRead, retry: false });

  const today = new Date();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0));
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0)));
  const [imageUrl, setImageUrl] = useState("");
  const [notice, setNotice] = useState("");

  const create = trpc.editorial.calendarCreate.useMutation({
    onSuccess: async () => {
      setNotice("Postagem programada criada como rascunho. Abra em Posts para escrever e revisar.");
      setTitle(""); setImageUrl("");
      await utils.editorial.list.invalidate();
    },
  });

  const cancel = trpc.editorial.calendarCancel.useMutation({
    onSuccess: async () => {
      setNotice("Programação cancelada. A postagem continua como rascunho em Posts.");
      await utils.editorial.list.invalidate();
    },
  });

  const byDay = useMemo(() => {
    const map = new Map<string, { id: number; title: string; status: string; date: Date }[]>();
    for (const a of articles.data ?? []) {
      const raw = a.status === "published" ? a.publishedAt : a.scheduledAt;
      if (!raw) continue;
      if (!["published", "scheduled", "draft", "approved", "review"].includes(a.status)) continue;
      const date = new Date(raw);
      const list = map.get(dayKey(date)) ?? [];
      list.push({ id: a.id, title: a.title, status: a.status, date });
      map.set(dayKey(date), list);
    }
    return map;
  }, [articles.data]);

  const holidays = useMemo(() => holidaysFor(month.getFullYear()), [month]);
  const selectedHolidays = holidays.get(dayKey(selected)) ?? [];

  if (auth.loading || (auth.user && access.isLoading))
    return <div className="auth-state" role="status"><span className="spinner" aria-hidden="true" /> Verificando acesso editorial…</div>;
  if (!auth.user)
    return (
      <main className="login-page"><div className="login-card">
        <p className="eyebrow">ÁREA DA REDAÇÃO</p><h1>Entre na<br /><em>redação.</em></h1>
        <Button asChild className="terra-button login-button"><Link href="/admin/login">Entrar com e-mail e senha <ArrowRight size={17} aria-hidden="true" /></Link></Button>
        <Link className="login-back" href="/">Voltar ao portal público</Link>
      </div></main>
    );
  if (!canRead)
    return (
      <main className="login-page"><div className="login-card">
        <p className="eyebrow">ACESSO RESTRITO</p><h1>Permissão<br /><em>necessária.</em></h1>
        <Link className="login-back" href="/">Voltar ao portal público</Link>
      </div></main>
    );

  const firstWeekday = month.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(month);
  const selectedItems = [...(byDay.get(dayKey(selected)) ?? [])].sort((a, b) => a.date.getTime() - b.date.getTime());

  function pickDay(date: Date) {
    const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9, 0);
    setSelected(at); setWhen(toLocalInput(at)); setNotice("");
  }
  function submit(event: FormEvent) {
    event.preventDefault(); setNotice("");
    create.mutate({
      title: title.trim(),
      scheduledAt: new Date(when).toISOString(),
      imageUrl: imageUrl.trim() || null,
    });
  }

  return (
    <AdminShell title="Calendário" eyebrow="GESTÃO EDITORIAL"
      userName={auth.user.name || auth.user.email || "Equipe editorial"}
      canReview={Boolean(access.data?.canReviewNews)}
      onLogout={() => void auth.logout().then(() => window.location.assign("/"))}>
      <section className="panel-card calendar-card" aria-labelledby="calendar-title">
        <div className="calendar-head">
          <h2 id="calendar-title"><CalendarDays size={20} aria-hidden="true" /> {monthLabel}</h2>
          <div className="calendar-nav">
            <button type="button" aria-label="Mês anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => { setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); pickDay(today); }}>Hoje</button>
            <button type="button" aria-label="Próximo mês" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={18} /></button>
          </div>
        </div>
        <p className="calendar-legend">
          <span className="calendar-dot is-scheduled" /> Programada
          <span className="calendar-dot is-published" /> Publicada
          <span className="calendar-dot is-draft" /> Rascunho programado
          <span className="calendar-dot is-holiday" /> Feriado / evento da região
        </p>
        {articles.isError && <div className="inline-error" role="alert">Não foi possível carregar as postagens.</div>}
        <div className="calendar-grid" role="grid" aria-label={`Calendário de ${monthLabel}`}>
          {WEEKDAYS.map(d => <div key={d} className="calendar-weekday">{d}</div>)}
          {cells.map((date, i) => date === null
            ? <div key={`empty-${i}`} className="calendar-day is-empty" />
            : (
              <button key={dayKey(date)} type="button"
                className={`calendar-day${dayKey(date) === dayKey(selected) ? " is-selected" : ""}${dayKey(date) === dayKey(today) ? " is-today" : ""}`}
                onClick={() => pickDay(date)}
                aria-label={`${date.getDate()} de ${monthLabel}`}>
                <span className="calendar-day-number">{date.getDate()}</span>
                {(holidays.get(dayKey(date)) ?? []).map(label => (
                  <span key={label} className="calendar-item is-holiday">{label}</span>
                ))}
                {(byDay.get(dayKey(date)) ?? []).slice(0, 3).map(item => (
                  <span key={item.id} className={`calendar-item is-${item.status === "published" ? "published" : item.status === "scheduled" ? "scheduled" : "draft"}`}>
                    {item.title}
                  </span>
                ))}
                {(byDay.get(dayKey(date)) ?? []).length > 3 &&
                  <span className="calendar-more">+{(byDay.get(dayKey(date)) ?? []).length - 3}</span>}
              </button>
            ))}
        </div>
      </section>

      <section className="panel-card calendar-form-card" aria-labelledby="calendar-form-title">
        <h2 id="calendar-form-title">
          {new Intl.DateTimeFormat("pt-BR", { dateStyle: "full" }).format(selected)}
        </h2>
        {selectedHolidays.length > 0 && (
          <ul className="calendar-day-list">
            {selectedHolidays.map(label => (
              <li key={label}><span className="calendar-dot is-holiday" /><b>{label}</b><small>Feriado / evento recorrente da região</small></li>
            ))}
          </ul>
        )}
        {selectedItems.length > 0 && (
          <ul className="calendar-day-list">
            {selectedItems.map(item => (
              <li key={item.id}>
                <span className={`calendar-dot is-${item.status === "published" ? "published" : item.status === "scheduled" ? "scheduled" : "draft"}`} />
                <Link href={item.status === "draft" ? `/admin/news/${item.id}/edit` : `/admin/review/${item.id}`}>{item.title}</Link>
                <small>{new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" }).format(item.date)} · {item.status === "published" ? "Publicada" : item.status === "scheduled" ? "Programada" : "Rascunho programado"}</small>
                {item.status !== "published" && (
                  <button type="button" className="calendar-cancel" disabled={cancel.isPending}
                    onClick={() => { if (window.confirm(`Cancelar a programação de “${item.title}”?`)) cancel.mutate({ articleId: item.id }); }}>
                    Cancelar programação
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <form className="calendar-form" onSubmit={submit}>
          <label>Título da postagem
            <input required maxLength={220} value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Feira do bairro no sábado" />
          </label>
          <label>Data e hora programadas
            <input required type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} />
          </label>
          <label>Foto (URL da imagem, por enquanto)
            <input type="url" maxLength={512} value={imageUrl} onChange={e => setImageUrl(e.target.value)} placeholder="https://…" />
          </label>
          {imageUrl.trim() && <img className="calendar-preview" src={imageUrl.trim()} alt="Prévia da foto" />}
          {cancel.isError && <div className="inline-error" role="alert">{cancel.error.message || "Não foi possível cancelar."}</div>}
          {create.isError && <div className="inline-error" role="alert">{create.error.message || "Não foi possível criar a postagem."}</div>}
          {notice && <p className="account-notice" role="status">{notice}</p>}
          <Button type="submit" className="terra-button" disabled={create.isPending || !title.trim()}>
            <Plus size={16} aria-hidden="true" /> {create.isPending ? "Criando…" : "Cadastrar neste dia"}
          </Button>
          <p className="calendar-note">Cria um rascunho programado — não publica sozinho. Depois escreva, revise e aprove em Posts/Revisão.</p>
        </form>
      </section>
    </AdminShell>
  );
}
