/** One post: written once for every chosen account, then sent now, at a chosen time, or kept as a draft. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { socialLabel } from "../../components/Icons";
import { ApiError, api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { AiAssist } from "../ai";
import { Pill } from "../biz/components";
import { tr, uiLang, uiLocale } from "../i18n";
import { MediaPicker, MediaThumb, jpegCopy } from "../media";
import { Button, Card, Empty, Field, Icon, IconButton, Input, Loading, PageHeader, Spinner, Textarea, useFeedback, useLoad, useUnsavedWarning } from "../ui";
import { AccountPicture, NetworkIcon, PostStatusPill, dateOf, failureText, isVideo, problemOf, problemText, whenText, type Account, type Media, type Overview, type SocialPost, type Target } from "./shared";

type Draft = { title: string; body: string; media: Media[]; accounts: number[]; later: boolean; at: string };

const local = (ms: number) => {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
/** Tomorrow at 10: a time to start from. */
const tomorrow = () => local(new Date().setHours(34, 0, 0, 0));
const draftOf = (p: SocialPost | null): Draft => ({
  title: p?.title ?? "", body: p?.body ?? "", media: p?.media ?? [], accounts: (p?.targets ?? []).flatMap((t) => t.account_id ?? []),
  later: p?.status === "scheduled", at: p?.scheduled_at && p.scheduled_at > Date.now() ? local(p.scheduled_at) : tomorrow(),
});

export default function ComposePage() {
  const { id = "new" } = useParams();
  const fb = useFeedback();
  const { data } = useLoad<Overview>("admin/social");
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
  if (post && ["publishing", "done", "partial"].includes(post.status)) return <Sent post={post} accounts={data.accounts} onChange={setPost} />;
  return <Editor key={post ? `${post.id}-${post.status}` : "new"} data={data} post={post} onSaved={setPost} />;
}

/* ============================================================== writing */

function Editor({ data, post, onSaved }: { data: Overview; post: SocialPost | null; onSaved: (p: SocialPost) => void }) {
  const fb = useFeedback();
  const navigate = useNavigate();
  const [d, setD] = useState(() => draftOf(post));
  const [first] = useState(() => JSON.stringify(d));
  const [busy, setBusy] = useState<"" | "draft" | "send">("");
  const [picker, setPicker] = useState(false);
  const [preparing, setPreparing] = useState(0);
  const sent = useRef(false);
  useUnsavedWarning(JSON.stringify(d) !== first && !sent.current);
  const set = (v: Partial<Draft>) => setD((o) => ({ ...o, ...v }));

  const chosen = data.accounts.filter((a) => d.accounts.includes(a.id));
  const problems = chosen.map((a) => ({ a, code: a.status === "ok" ? problemOf(data.rules[a.network], d) : "reconnect" })).filter((x) => x.code);
  const limit = Math.min(...chosen.map((a) => data.rules[a.network].text), 60000);
  const length = [...d.body].length;
  const wantsTitle = chosen.some((a) => data.rules[a.network].title) || !!d.title;

  const add = async (paths: string[]) => {
    for (const path of paths) {
      if (/\.mp4$/i.test(path)) {
        setD((o) => ({ ...o, media: [...o.media, { path, mime: "video/mp4", width: 0, height: 0 }] }));
        continue;
      }
      setPreparing((n) => n + 1);
      try {
        const m = await jpegCopy(path);
        setD((o) => ({ ...o, media: [...o.media, { path: m.path, mime: "image/jpeg", width: m.width, height: m.height }] }));
      } catch (e) {
        fb.error(e);
      } finally {
        setPreparing((n) => n - 1);
      }
    }
  };
  const move = (i: number, by: number) => {
    const media = [...d.media];
    [media[i], media[i + by]] = [media[i + by], media[i]];
    set({ media });
  };

  const send = async (how: "draft" | "send") => {
    if (how === "send" && !d.later && !(await fb.confirm({ title: "Publier maintenant ?", text: chosen.map((a) => `${a.name} (${socialLabel(a.network)})`).join(", "), confirmLabel: "Publier" }))) return;
    setBusy(how);
    try {
      const when = how === "draft" ? "draft" : d.later ? new Date(d.at).getTime() : "now";
      const { item } = await api<{ item: SocialPost }>(post ? `admin/social/posts/${post.id}` : "admin/social/posts", { method: post ? "PUT" : "POST", json: { title: d.title, body: d.body, media: d.media, accounts: d.accounts, when } });
      sent.current = true;
      fb.success(how === "draft" ? "Brouillon enregistré" : d.later ? tr("Programmée pour {date}", { date: whenText(when as number) }) : "Publication en cours d’envoi");
      if (how === "send" && !d.later) {
        onSaved(item);
        if (!post) navigate(`/admin/social/${item.id}`, { replace: true });
      } else navigate("/admin/social", { replace: true });
    } catch (e) {
      fb.error(e);
      setBusy("");
    }
  };
  const remove = async () => {
    if (!post || !(await fb.confirm({ title: "Supprimer cette publication ?", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await api(`admin/social/posts/${post.id}`, { method: "DELETE" });
      sent.current = true;
      navigate("/admin/social", { replace: true });
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <>
      <PageHeader
        title={post ? "Modifier la publication" : "Nouvelle publication"}
        back="/admin/social"
        actions={
          post && (
            <>
              <PostStatusPill post={post} />
              <IconButton icon="trash" label="Supprimer" onClick={() => void remove()} className="hover:text-brand" />
            </>
          )
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <div className="min-w-0 space-y-6">
          {post?.status === "failed" && <TargetList targets={post.targets} />}
          <Card title="Où publier ?">
            {!data.accounts.length ? (
              <p className="text-sm text-fg/55">{tr(data.connect ? "Aucun compte connecté. Connectez-les dans l’onglet Comptes ; ce brouillon peut déjà être enregistré." : "Aucun compte connecté. Demandez au directeur marketing ou à un administrateur.")}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.accounts.map((a) => {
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
                action={<AiAssist field="social_post" label={tr("Texte")} lang={uiLang()} value={d.body} resource="social" multiline onApply={(body) => set({ body })} context={() => ({ title: d.title, networks: chosen.map((a) => a.network).join(", ") })} />}
              >
                <Textarea id="sp-body" rows={8} value={d.body} dir="auto" onChange={(e) => set({ body: e.target.value })} placeholder={tr("Texte, hashtags, liens…")} />
                {chosen.length > 0 && (
                  <p className={cn("mt-1 text-end text-xs tabular-nums", length > limit ? "font-semibold text-brand-600" : "text-fg/45")}>
                    {length.toLocaleString(uiLocale())} / {limit.toLocaleString(uiLocale())}
                  </p>
                )}
              </Field>
              <Field label="Photos et vidéo">
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                  {d.media.map((m, i) => (
                    <div key={`${m.path}-${i}`} className="relative overflow-hidden rounded-xl border border-fg/10">
                      <MediaThumb path={m.path} mime={m.mime} className="aspect-square w-full" />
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
          <div className="flex flex-wrap justify-end gap-2">
            <Button loading={busy === "draft"} disabled={!!busy || preparing > 0} onClick={() => void send("draft")}>
              {tr("Enregistrer le brouillon")}
            </Button>
            <Button variant="primary" icon={d.later ? "clock" : "share"} loading={busy === "send"} disabled={!!busy || preparing > 0 || !chosen.length || problems.length > 0 || (d.later && !d.at)} onClick={() => void send("send")}>
              {tr(d.later ? "Programmer" : "Publier")}
            </Button>
          </div>
        </div>
        <Preview account={chosen[0]} title={d.title} body={d.body} media={d.media} />
      </div>
      <MediaPicker open={picker} onClose={() => setPicker(false)} kind="visual" multiple onPick={(p) => void add(p)} />
    </>
  );
}

/** Roughly what people will see; each network has its own layout. */
function Preview({ account, title, body, media }: { account?: Account; title: string; body: string; media: Media[] }) {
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
        {title && <p className="font-semibold">{title}</p>}
        <p className="whitespace-pre-wrap break-words">{body || <span className="text-fg/35">{tr("Votre texte s’affichera ici.")}</span>}</p>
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

function TargetList({ targets }: { targets: Target[] }) {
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
              {t.status === "inbox" && <p className="mt-1 text-xs text-fg/55">{tr("Ouvrez l’application TikTok : la notification mène au brouillon. Vérifiez-le, puis publiez-le.")}</p>}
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

function Sent({ post, accounts, onChange }: { post: SocialPost; accounts: Account[]; onChange: (p: SocialPost) => void }) {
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
      <PageHeader title="Publication" description={[dateOf(post) && whenText(dateOf(post)!), post.author_name].filter(Boolean).join(" · ")} back="/admin/social" actions={<PostStatusPill post={post} />} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <div className="min-w-0 space-y-4">
          <TargetList targets={post.targets} />
          {again && (
            <Button icon="refresh" loading={busy} onClick={() => void retry()}>
              {tr("Réessayer les échecs")}
            </Button>
          )}
        </div>
        <Preview account={accounts.find((a) => a.id === post.targets[0]?.account_id)} title={post.title} body={post.body} media={post.media} />
      </div>
    </>
  );
}
