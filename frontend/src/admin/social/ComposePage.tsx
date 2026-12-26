/** One post: written once for every chosen account, then sent now, at a chosen time, or kept as a draft. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { socialLabel } from "../../components/Icons";
import { ApiError, api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { AiAssist } from "../ai";
import { Pill } from "../biz/components";
import { tr, uiLang, uiLocale } from "../i18n";
import { MediaPicker, MediaThumb, jpegCopy } from "../media";
import { Button, Card, Empty, Field, Icon, IconButton, Input, Loading, PageHeader, Spinner, Textarea, errorMessage, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { useAutosave } from "./autosave";
import { ClientSwitch, clientName, useClient } from "./clients";
import { AltText, Emojis, Hashtags, More, TextTabs } from "./Tools";
import { AccountPicture, NO_OPTIONS, NetworkIcon, PostStatusPill, dateOf, failureText, isVideo, problemOf, problemText, textFor, whenText, type Account, type ClientId, type Media, type Network, type Options, type Overview, type SocialPost, type Target } from "./shared";

type Draft = { client_id: ClientId; title: string; body: string; media: Media[]; options: Options; accounts: number[]; later: boolean; at: string };

const local = (ms: number) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
/** Tomorrow at 10: a time to start from. */
const tomorrow = () => local(new Date().setHours(34, 0, 0, 0));
const draftOf = (p: SocialPost | null, client: ClientId = null): Draft => ({
  client_id: p ? p.client_id : client,
  title: p?.title ?? "", body: p?.body ?? "", media: p?.media ?? [], options: p?.options ?? NO_OPTIONS, accounts: (p?.targets ?? []).flatMap((t) => t.account_id ?? []),
  later: p?.status === "scheduled", at: p?.scheduled_at && p.scheduled_at > Date.now() ? local(p.scheduled_at) : tomorrow(),
});

export default function ComposePage() {
  const { id = "new" } = useParams();
  const fb = useFeedback();
  const { data } = useLoad<Overview>("admin/social");
  const location = useLocation();
  const copy = (location.state as { copy?: SocialPost } | null)?.copy ?? null;
  const [post, setPost] = useState<SocialPost | null>(null);
  const [missing, setMissing] = useState(false);
  const read = useCallback(() => api<{ item: SocialPost }>(`admin/social/posts/${id}`).then((r) => setPost(r.item)), [id]);
  useEffect(() => {
    setPost(null);
    setMissing(false);
    if (id === "new") return;
    read().catch((e) => (e instanceof ApiError && e.status === 404 ? setMissing(true) : fb.error(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, id]);
  const leaving = post?.status === "publishing";
  useEffect(() => {
    if (!leaving) return;
    const t = window.setInterval(() => void read().catch(() => {}), 4000);
    return () => window.clearInterval(t);
  }, [leaving, read]);

  if (missing) return <Empty icon="share" title="Cette publication n’existe plus" />;
  if (!data || (id !== "new" && !post)) return <Loading />;
  if (post && ["publishing", "done", "partial"].includes(post.status)) return <Sent post={post} data={data} onChange={setPost} />;
  return <Editor key={post ? `${post.id}-${post.status}` : `new-${location.key}`} data={data} post={post} copy={copy} onSaved={setPost} />;
}

/* ============================================================== writing */

function Editor({ data, post, copy, onSaved }: { data: Overview; post: SocialPost | null; copy: SocialPost | null; onSaved: (p: SocialPost) => void }) {
  const fb = useFeedback();
  const navigate = useNavigate();
  const [client, setClient] = useClient(data.clients);
  const [d, setD] = useState(() => (post || !copy ? draftOf(post, client) : { ...draftOf(copy), later: false, at: tomorrow() }));
  const [tab, setTab] = useState<Network | null>(null);
  const [emojis, setEmojis] = useState(false);
  const [alt, setAlt] = useState<number | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const where = useRef<HTMLDivElement>(null);
  const [first] = useState(() => JSON.stringify(d));
  const [busy, setBusy] = useState<"" | "draft" | "send">("");
  const [picker, setPicker] = useState(false);
  const [preparing, setPreparing] = useState(0);
  const sent = useRef(false);
  // A scheduled or failed post stays as it is until the person confirms; everything else is kept while writing.
  const keeps = !post || post.status === "draft";
  const draft = useAutosave({ client_id: d.client_id, title: d.title, body: d.body, media: d.media, options: d.options, accounts: d.accounts }, post?.id ?? null, keeps);
  useUnsavedWarning(JSON.stringify(d) !== first && !sent.current && (!keeps || !!draft.error));
  const set = (v: Partial<Draft>) => setD((o) => ({ ...o, ...v }));
  const setOptions = (v: Partial<Options>) => setD((o) => ({ ...o, options: { ...o.options, ...v } }));

  const accounts = data.accounts.filter((a) => a.client_id === d.client_id);
  const chosen = accounts.filter((a) => d.accounts.includes(a.id));
  const problems = chosen.map((a) => ({ a, code: a.status === "ok" ? problemOf(a.network, data.rules[a.network], d) : "reconnect" })).filter((x) => x.code);
  const networks = [...new Set(chosen.map((a) => a.network))];
  const own = tab && networks.includes(tab) ? tab : null; // the network whose own text is being written
  const text = own ? (d.options.texts[own] ?? d.body) : d.body;
  const setText = (v: string) => (own ? setOptions({ texts: { ...d.options.texts, [own]: v } }) : set({ body: v }));
  const common = () => {
    const texts = { ...d.options.texts };
    delete texts[own!];
    setOptions({ texts });
  };
  // The strictest of the networks that get this text, hashtags included.
  const counted = (own ? [own] : networks.filter((n) => d.options.texts[n] === undefined && !d.options.stories.includes(n))).sort((x, y) => data.rules[x].text - data.rules[y].text)[0];
  const limit = counted ? data.rules[counted].text : 0;
  const length = counted ? [...textFor(counted, data.rules[counted], d)].length : 0;
  const insert = (e: string) => {
    const at = area.current?.selectionStart ?? text.length;
    setText(text.slice(0, at) + e + text.slice(area.current?.selectionEnd ?? at));
    requestAnimationFrame(() => area.current?.setSelectionRange(at + e.length, at + e.length));
  };
  const wantsTitle = chosen.some((a) => data.rules[a.network].title) || !!d.title;

  /** The networks want JPEG. */
  const jpeg = async (path: string): Promise<Media | null> => {
    setPreparing((n) => n + 1);
    try {
      const m = await jpegCopy(path);
      return { path: m.path, mime: "image/jpeg", width: m.width, height: m.height };
    } catch (e) {
      fb.error(e);
      return null;
    } finally {
      setPreparing((n) => n - 1);
    }
  };
  const add = async (paths: string[]) => {
    for (const path of paths) {
      const m = /\.mp4$/i.test(path) ? { path, mime: "video/mp4", width: 0, height: 0 } : await jpeg(path);
      if (m) setD((o) => ({ ...o, media: [...o.media, m] }));
    }
  };
  const move = (i: number, by: number) => {
    const media = [...d.media];
    [media[i], media[i + by]] = [media[i + by], media[i]];
    set({ media });
  };

  const send = async (how: "draft" | "send") => {
    if (how === "send" && !d.later && !(await fb.confirm({ title: "Publier maintenant ?", text: `${clientName(data.clients, d.client_id)} : ${chosen.map((a) => `${a.name} (${socialLabel(a.network)})`).join(", ")}`, confirmLabel: "Publier" }))) return;
    setBusy(how);
    try {
      const when = how === "draft" ? "draft" : d.later ? new Date(d.at).getTime() : "now";
      const id = await draft.stop();
      const { item } = await api<{ item: SocialPost }>(id ? `admin/social/posts/${id}` : "admin/social/posts", { method: id ? "PUT" : "POST", json: { client_id: d.client_id, title: d.title, body: d.body, media: d.media, options: d.options, accounts: d.accounts, when } });
      sent.current = true;
      fb.success(how === "draft" ? "Brouillon enregistré" : d.later ? tr("Programmée pour {date}", { date: whenText(when as number) }) : "Publication en cours d’envoi");
      if (how === "send" && !d.later) {
        onSaved(item);
        if (!post) navigate(`/admin/social/${item.id}`, { replace: true });
      } else navigate("/admin/social", { replace: true });
    } catch (e) {
      draft.resume();
      fb.error(e);
      setBusy("");
    }
  };
  const remove = async () => {
    if (!draft.id || !(await fb.confirm({ title: "Supprimer cette publication ?", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/social/posts/${await draft.stop()}`, { method: "DELETE" });
      sent.current = true;
      navigate("/admin/social", { replace: true });
    } catch (e) {
      draft.resume();
      fb.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title={post ? "Modifier la publication" : "Nouvelle publication"}
        back="/admin/social"
        actions={
          draft.id && (
            <>
              {post && <PostStatusPill post={post} />}
              {post && <DuplicateButton post={post} />}
              <IconButton icon="trash" label="Supprimer" onClick={() => void remove()} className="hover:text-brand" />
            </>
          )
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <div className="min-w-0 space-y-6">
          {post?.status === "failed" && <TargetList targets={post.targets} />}
          <div ref={where}>
            <Card title="Où publier ?">
              <ClientSwitch
                clients={data.clients}
                value={d.client_id}
                onChange={(id) => {
                  setClient(id);
                  set({ client_id: id, accounts: [] }); // the accounts belong to one client
                }}
                className="mb-4"
              />
              {!accounts.length ? (
                <p className="text-sm text-fg/55">{tr(data.connect ? "Aucun compte connecté. Connectez-les dans l’onglet Comptes ; ce brouillon peut déjà être enregistré." : "Aucun compte connecté. Demandez au directeur marketing ou à un administrateur.")}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {accounts.map((a) => {
                    const on = d.accounts.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set({ accounts: on ? d.accounts.filter((x) => x !== a.id) : [...d.accounts, a.id] })}
                        className={cn("flex min-w-0 max-w-full items-center gap-3 rounded-xl border py-2 pe-4 ps-2.5 text-start transition-colors", on ? "border-brand bg-brand/10" : "border-fg/10 hover:border-brand/40")}
                      >
                        <AccountPicture account={a} size={34} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium"><bdi>{a.name}</bdi></span>
                          <span className="block text-xs text-fg/50">{socialLabel(a.network)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <Card title="Contenu">
            <div className="space-y-5">
              {wantsTitle && (
                <Field label="Titre" hint="Pour YouTube. Facebook et LinkedIn l’affichent aussi sur une vidéo." htmlFor="sp-title">
                  <Input id="sp-title" value={d.title} maxLength={100} dir="auto" onChange={(e) => set({ title: e.target.value })} />
                </Field>
              )}
              <Field
                label="Texte"
                htmlFor="sp-body"
                action={<AiAssist field="social_post" label={tr("Texte")} lang={uiLang()} value={text} resource="social" multiline onApply={setText} context={() => ({ title: d.title, networks: own ?? networks.join(", ") })} />}
              >
                <TextTabs networks={networks} options={d.options} value={own} onChange={setTab} />
                <Textarea ref={area} id="sp-body" rows={8} value={text} dir="auto" onChange={(e) => setText(e.target.value)} placeholder={tr("Votre texte, vos liens…")} />
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <button type="button" aria-expanded={emojis} onClick={() => setEmojis((v) => !v)} className="rounded-lg py-1 font-medium text-fg/60 hover:text-brand">
                    😀 {tr("Emojis")}
                  </button>
                  {own && d.options.texts[own] !== undefined && (
                    <button type="button" onClick={common} className="py-1 font-medium text-brand hover:text-brand-600">
                      {tr("Reprendre le texte commun")}
                    </button>
                  )}
                  {counted && (
                    <span className={cn("ms-auto tabular-nums", length > limit ? "font-semibold text-brand-600" : "text-fg/45")}>
                      {length.toLocaleString(uiLocale())} / {limit.toLocaleString(uiLocale())}
                    </span>
                  )}
                </div>
                {emojis && <Emojis onPick={insert} />}
              </Field>
              <Hashtags data={data} networks={networks} value={d.options.hashtags} onChange={(hashtags) => setOptions({ hashtags })} context={() => ({ title: d.title, text: d.body, networks: networks.join(", ") })} />
              <Field label="Photos et vidéo">
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                  {d.media.map((m, i) => (
                    <div key={`${m.path}-${i}`} className="relative overflow-hidden rounded-xl border border-fg/10">
                      <MediaThumb path={m.path} mime={m.mime} className="aspect-square w-full" />
                      {!isVideo(m) && (
                        <button type="button" onClick={() => setAlt(i)} className="absolute start-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-ink/70 px-2 py-1 text-[11px] font-semibold text-white hover:bg-ink">
                          {m.alt && <Icon name="check" className="h-3 w-3" />} {tr("Décrire")}
                        </button>
                      )}
                      <div className="flex items-center justify-between">
                        <IconButton icon="back" label="Avancer" onClick={() => move(i, -1)} disabled={i === 0} className="rtl:rotate-180" />
                        <IconButton icon="trash" label="Retirer" onClick={() => set({ media: d.media.filter((_, k) => k !== i) })} className="hover:text-brand" />
                        <IconButton icon="back" label="Reculer" onClick={() => move(i, 1)} disabled={i === d.media.length - 1} className="rotate-180 rtl:rotate-0" />
                      </div>
                    </div>
                  ))}
                  {preparing > 0 && (
                    <div className="grid aspect-square place-items-center rounded-xl border border-fg/10">
                      <Spinner />
                    </div>
                  )}
                  <button type="button" onClick={() => setPicker(true)} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-fg/15 p-2 text-center text-xs text-fg/50 hover:border-brand hover:text-brand">
                    <Icon name="plus" className="h-5 w-5" /> {tr("Ajouter")}
                  </button>
                </div>
              </Field>
            </div>
          </Card>

          <More zernio={chosen.some((a) => a.network === "facebook" && !a.direct)} networks={networks} rules={data.rules} media={d.media} options={d.options} onChange={setOptions} jpeg={jpeg} />

          <Card title="Quand ?">
            <div className="flex flex-wrap items-center gap-3">
              {([false, true] as const).map((later) => (
                <label key={String(later)} className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input type="radio" name="sp-when" checked={d.later === later} onChange={() => set({ later })} className="h-4 w-4 accent-brand" />
                  {tr(later ? "Programmer" : "Maintenant")}
                </label>
              ))}
              {d.later && <Input type="datetime-local" aria-label={tr("Date et heure")} value={d.at} min={local(Date.now())} onChange={(e) => set({ at: e.target.value })} className="w-full sm:w-60" />}
            </div>
          </Card>

          {problems.length > 0 && (
            <ul className="space-y-2 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-sm">
              {problems.map(({ a, code }) => (
                <li key={a.id} className="flex items-start gap-2.5">
                  <NetworkIcon network={a.network} className="h-5 w-5" />
                  <span>{problemText(code, data.rules[a.network])}</span>
                </li>
              ))}
            </ul>
          )}
          {accounts.length > 0 && !chosen.length && (
            <button type="button" onClick={() => where.current?.scrollIntoView({ behavior: "smooth", block: "center" })} className="flex w-full items-center gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-start text-sm">
              <Icon name="alert" className="h-5 w-5 shrink-0" />
              {tr("Pour publier, choisissez au moins un compte dans « Où publier ? ».")}
            </button>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {keeps && (draft.error || draft.savedAt) && (
              <p role="status" className={cn("me-auto flex items-center gap-1.5 text-xs", draft.error ? "font-medium text-brand-600" : "text-fg/55")}>
                <Icon name={draft.error ? "alert" : "check"} className="h-4 w-4 shrink-0" />
                {draft.error ? tr("Brouillon non enregistré : {error}", { error: errorMessage(draft.error) }) : tr("Brouillon enregistré à {time}", { time: new Date(draft.savedAt!).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" }) })}
              </p>
            )}
            <Button loading={busy === "draft"} disabled={!!busy || preparing > 0} onClick={() => void send("draft")}>
              {tr("Enregistrer le brouillon")}
            </Button>
            <Button variant="primary" icon={d.later ? "clock" : "share"} loading={busy === "send"} disabled={!!busy || preparing > 0 || !chosen.length || problems.length > 0 || (d.later && !d.at)} onClick={() => void send("send")}>
              {tr(d.later ? "Programmer" : "Publier")}
            </Button>
          </div>
        </div>
        <Preview account={chosen.find((a) => a.network === own) ?? chosen[0]} rules={data.rules} written={d} />
      </div>
      <AltText
        key={alt ?? "none"}
        media={alt === null ? null : (d.media[alt] ?? null)}
        onClose={() => setAlt(null)}
        onSave={(v) => {
          set({ media: d.media.map((m, i) => (i === alt ? { ...m, alt: v } : m)) });
          setAlt(null);
        }}
      />
      <MediaPicker open={picker} onClose={() => setPicker(false)} kind="visual" multiple onPick={(p) => void add(p)} />
    </>
  );
}

/** Roughly what people will see; each network has its own layout. */
function Preview({ account, rules, written }: { account?: Account; rules: Overview["rules"]; written: Pick<Draft, "title" | "body" | "media" | "options"> }) {
  const { title, media, options } = written;
  const n = account?.network ?? "facebook";
  const story = options.stories.includes(n) && rules[n].story;
  const body = story ? "" : textFor(n, rules[n], written);
  return (
    <Card title="Aperçu" padded={false} className="xl:sticky xl:top-24">
      <div className="flex items-center gap-3 px-4 py-3">
        {account ? <AccountPicture account={account} size={36} /> : <span className="h-9 w-9 rounded-full bg-fg/[0.08]" />}
        <p className="truncate text-sm font-semibold">{account?.name ?? "PSIPROD"}</p>
      </div>
      {media.length > 0 && (
        <div className="relative">
          <MediaThumb path={media[0].path} mime={media[0].mime} className={cn("w-full", isVideo(media[0]) ? "aspect-video" : "max-h-[460px]")} />
          {media.length > 1 && <span className="absolute end-3 top-3 rounded-full bg-ink/70 px-2 py-0.5 text-xs font-semibold text-white">1 / {media.length}</span>}
        </div>
      )}
      <div className="px-4 py-3 text-sm" dir="auto">
        {title && rules[n].title && <p className="font-semibold">{title}</p>}
        <p className="whitespace-pre-wrap break-words">{body || <span className="text-fg/35">{tr(story ? "Story : la photo ou la vidéo seule." : "Votre texte s’affichera ici.")}</span>}</p>
        {options.comment && rules[n].comment && !story && (
          <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-fg/[0.05] px-3 py-2 text-xs">
            <span className="block font-semibold">{tr("Premier commentaire")}</span>
            {options.comment}
          </p>
        )}
      </div>
    </Card>
  );
}

/* ============================================================== sent */

const TARGET: Record<Target["status"], { label: string; tone: "neutral" | "amber" | "green" | "red" }> = {
  waiting: { label: "En attente", tone: "neutral" },
  working: { label: "Le réseau prépare la vidéo", tone: "amber" },
  published: { label: "Publiée", tone: "green" },
  inbox: { label: "À finir dans TikTok", tone: "amber" },
  failed: { label: "Échec", tone: "red" },
};

function TargetList({ targets, text }: { targets: Target[]; text?: string }) {
  const fb = useFeedback();
  return (
    <Card title="Par compte" padded={false}>
      <ul>
        {targets.map((t) => (
          <li key={t.id} className="flex items-start gap-3 border-b border-fg/[0.05] px-5 py-3.5 last:border-b-0">
            <NetworkIcon network={t.network} className="h-8 w-8" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span className="truncate"><bdi>{t.name}</bdi></span>
                <Pill tone={TARGET[t.status].tone}>{TARGET[t.status].label}</Pill>
              </p>
              {t.status === "inbox" && <p className="mt-1 text-xs text-fg/55">{tr("Sur le téléphone, ouvrez TikTok avec ce compte : Boîte de réception > Notifications système. La notification mène à la vidéo ; vérifiez-la, puis publiez-la. TikTok ne laisse pas PSIPROD le faire à votre place.")}</p>}
              {t.status === "inbox" && text && (
                <button type="button" onClick={() => void navigator.clipboard.writeText(text).then(() => fb.success("Texte copié"), fb.error)} className="mt-1.5 text-xs font-medium text-brand hover:text-brand-600">
                  {tr("Copier le texte pour TikTok")}
                </button>
              )}
              {t.error && (
                <p className="mt-1 break-words text-xs text-brand-600" dir="auto">
                  {failureText(t.error)}
                </p>
              )}
            </div>
            {t.permalink && (
              <a href={t.permalink} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-600">
                {tr("Voir")} <Icon name="external" className="h-4 w-4" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A new post that starts from this one. */
function DuplicateButton({ post }: { post: SocialPost }) {
  const navigate = useNavigate();
  return <IconButton icon="copy" label="Dupliquer" onClick={() => navigate("/admin/social/new", { state: { copy: post } })} />;
}

function Sent({ post, data, onChange }: { post: SocialPost; data: Overview; onChange: (p: SocialPost) => void }) {
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const retry = async () => {
    setBusy(true);
    try {
      onChange((await api<{ item: SocialPost }>(`admin/social/posts/${post.id}/retry`, { method: "POST", json: {} })).item);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const again = post.status === "partial" && post.targets.some((t) => t.status === "failed" && t.error !== "unsure");
  return (
    <>
      <PageHeader title="Publication" description={[data.clients.length > 0 && clientName(data.clients, post.client_id), dateOf(post) && whenText(dateOf(post)!), post.author_name].filter(Boolean).join(" · ")} back="/admin/social" actions={<><PostStatusPill post={post} /><DuplicateButton post={post} /></>} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <div className="min-w-0 space-y-4">
          <TargetList targets={post.targets} text={textFor("tiktok", data.rules.tiktok, post)} />
          {again && (
            <Button icon="refresh" loading={busy} onClick={() => void retry()}>
              {tr("Réessayer les échecs")}
            </Button>
          )}
        </div>
        <Preview account={data.accounts.find((a) => a.id === post.targets[0]?.account_id)} rules={data.rules} written={post} />
      </div>
    </>
  );
}
