/** What helps to write a post: hashtags and their saved groups, emojis, a text per network, and what each network offers more. */
import { useEffect, useMemo, useState } from "react";
import { socialLabel } from "../../components/Icons";
import { api } from "../../lib/api";
import { cn } from "../../lib/utils";
import { AiAssist } from "../ai";
import { tr, uiLang } from "../i18n";
import { MediaPicker, MediaThumb } from "../media";
import { Button, Card, Field, Icon, IconButton, Input, Modal, Select, Textarea, useFeedback } from "../ui";
import { NetworkIcon, hashtagsIn, isVideo, type HashtagGroup, type Media, type Network, type Options, type Overview, type Rule } from "./shared";

const chip = "inline-flex min-w-0 max-w-full items-center gap-1 rounded-full px-3 py-1.5 text-sm transition-colors";

/* ============================================================== hashtags */

export function Hashtags({ data, networks, value, onChange, context }: { data: Overview; networks: Network[]; value: string[]; onChange: (v: string[]) => void; context: () => Record<string, unknown> }) {
  const fb = useFeedback();
  const [typed, setTyped] = useState("");
  const [groups, setGroups] = useState<HashtagGroup[]>(data.groups);
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const has = (t: string) => value.some((x) => x.toLowerCase() === t.toLowerCase());
  const add = (list: string[]) => {
    const out = [...value];
    for (const t of list) if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
    onChange(out.slice(0, 30));
  };
  const enter = (text: string) => {
    add(hashtagsIn(text));
    setTyped("");
  };
  /** The team's own hashtags, the most used first. */
  const often = useMemo(() => {
    const n = new Map<string, { t: string; n: number }>();
    for (const p of data.posts) for (const t of p.options.hashtags) n.set(t.toLowerCase(), { t, n: (n.get(t.toLowerCase())?.n ?? 0) + 1 });
    return [...n.values()].sort((a, b) => b.n - a.n).map((x) => x.t);
  }, [data.posts]);
  const more = often.filter((t) => !has(t)).slice(0, 10);
  const short = networks.filter((n) => data.rules[n].tags < value.length);

  const save = async () => {
    setSaving(true);
    try {
      setGroups((await api<{ groups: HashtagGroup[] }>("admin/social/groups", { method: "POST", json: { name, hashtags: value } })).groups);
      setName(null);
      fb.success("Groupe enregistré");
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (g: HashtagGroup) => {
    if (!(await fb.confirm({ title: tr("Supprimer le groupe {name} ?", { name: g.name }), confirmLabel: "Supprimer", danger: true }))) return;
    try {
      setGroups((await api<{ groups: HashtagGroup[] }>(`admin/social/groups/${g.id}`, { method: "DELETE" })).groups);
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <Field
      label="Hashtags"
      htmlFor="sp-tags"
      action={<AiAssist field="hashtags" label="Hashtags" lang={uiLang()} value={value.map((t) => `#${t}`).join(" ")} resource="social" onApply={(t) => add(hashtagsIn(t))} context={context} />}
    >
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-fg/10 bg-surface p-2 focus-within:border-brand">
        {value.map((t) => (
          <span key={t} className={cn(chip, "bg-brand/10 pe-1 font-medium text-brand-600")}>
            <bdi className="truncate">#{t}</bdi>
            <button type="button" aria-label={tr("Retirer {name}", { name: `#${t}` })} onClick={() => onChange(value.filter((x) => x !== t))} className="grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-brand/15">
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input
          id="sp-tags"
          value={typed}
          dir="auto"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="done"
          placeholder={value.length ? "" : tr("Écrivez un hashtag, puis espace")}
          onChange={(e) => (/[\s,،]/.test(e.target.value) ? enter(e.target.value) : setTyped(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              enter(typed);
            } else if (e.key === "Backspace" && !typed && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => typed && enter(typed)}
          className="h-9 min-w-32 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-fg/35 sm:text-sm"
        />
      </div>
      {short.length > 0 && (
        <p className="mt-1.5 text-xs text-fg/55">{short.map((n) => tr("{network} : les {n} premiers seulement.", { network: socialLabel(n), n: data.rules[n].tags })).join(" ")}</p>
      )}
      {(groups.length > 0 || value.length > 1) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="w-full text-xs text-fg/50">{tr("Groupes")}</span>
          {groups.map((g) => (
            <span key={g.id} className={cn(chip, "border border-fg/10 py-0.5 pe-1 ps-1")}>
              <button type="button" onClick={() => add(g.hashtags)} title={g.hashtags.map((t) => `#${t}`).join(" ")} className="flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 hover:text-brand">
                <bdi className="truncate font-medium">{g.name}</bdi> <span className="text-xs text-fg/45">{g.hashtags.length}</span>
              </button>
              <button type="button" aria-label={tr("Supprimer {name}", { name: g.name })} onClick={() => void remove(g)} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-fg/40 hover:bg-fg/[0.06] hover:text-brand">
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          {value.length > 1 && (
            <button type="button" onClick={() => setName("")} className={cn(chip, "border border-dashed border-fg/20 text-fg/60 hover:border-brand hover:text-brand")}>
              <Icon name="plus" className="h-3.5 w-3.5" /> {tr("Enregistrer ces hashtags")}
            </button>
          )}
        </div>
      )}
      {more.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="w-full text-xs text-fg/50">{tr("Les plus utilisés")}</span>
          {more.map((t) => (
            <button key={t} type="button" onClick={() => add([t])} className={cn(chip, "bg-fg/[0.05] text-fg/70 hover:bg-brand/10 hover:text-brand")}>
              <bdi className="truncate">#{t}</bdi>
            </button>
          ))}
        </div>
      )}
      <Modal
        open={name !== null}
        onClose={() => setName(null)}
        title={tr("Enregistrer ces hashtags")}
        size="sm"
        center
        footer={
          <Button variant="primary" loading={saving} disabled={!name?.trim()} onClick={() => void save()}>
            {tr("Enregistrer")}
          </Button>
        }
      >
        <Field label="Nom du groupe" hint="Un groupe du même nom est remplacé." htmlFor="sp-group">
          <Input id="sp-group" value={name ?? ""} maxLength={60} dir="auto" placeholder={tr("Mariages, Marrakech…")} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Modal>
    </Field>
  );
}

/* ============================================================== text */

const EMOJIS = "😀 😍 🤩 😎 🥳 😂 🙏 👏 👍 👌 💪 🤝 👉 👇 ✨ 🔥 ⭐ 💡 ❤️ 🧡 💙 💯 🎉 🎁 🎬 🎥 📸 🎤 🎧 🎨 🖥️ 📱 🚀 📈 📅 ⏰ 📍 📞 💬 📩 🔗 ✅ ❌ ⚡ 🌍 🇲🇦 🌴 ☀️".split(" ");

export function Emojis({ onPick }: { onPick: (e: string) => void }) {
  return (
    <div className="mt-2 grid grid-cols-8 gap-0.5 rounded-xl border border-fg/10 p-2 sm:grid-cols-12">
      {EMOJIS.map((e) => (
        <button key={e} type="button" onClick={() => onPick(e)} className="grid h-9 place-items-center rounded-lg text-xl hover:bg-fg/[0.06]">
          {e}
        </button>
      ))}
    </div>
  );
}

/** The same text everywhere, or another one for a network. */
export function TextTabs({ networks, options, value, onChange }: { networks: Network[]; options: Options; value: Network | null; onChange: (n: Network | null) => void }) {
  if (networks.length < 2) return null;
  const tab = (on: boolean) => cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors", on ? "border-brand bg-brand/10 text-brand-600" : "border-fg/10 text-fg/60 hover:border-brand/40");
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={tab(!value)}>
        {tr("Texte commun")}
      </button>
      {networks.map((n) => (
        <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)} className={tab(value === n)}>
          <NetworkIcon network={n} className="h-4 w-4" /> {socialLabel(n)}
          {options.texts[n] !== undefined && <span className="h-1.5 w-1.5 rounded-full bg-brand" title={tr("Texte adapté")} />}
        </button>
      ))}
    </div>
  );
}

/* ============================================================== more, by network */

export function More({ networks, rules, zernio, media, options, onChange, jpeg }: { networks: Network[]; rules: Record<Network, Rule>; zernio: boolean; media: Media[]; options: Options; onChange: (o: Partial<Options>) => void; jpeg: (path: string) => Promise<Media | null> }) {
  const [picker, setPicker] = useState(false);
  const [names, setNames] = useState(() => options.collaborators.join(", "));
  const stories = networks.filter((n) => rules[n].story);
  const isStory = (n: Network) => options.stories.includes(n);
  const comments = networks.filter((n) => rules[n].comment && !isStory(n));
  const video = media.some(isVideo);
  const covers = networks.filter((n) => (n === "instagram" && media.length === 1 && !isStory(n)) || n === "youtube" || n === "linkedin" || (n === "facebook" && zernio && !isStory(n)));
  const instagram = networks.includes("instagram") && !isStory("instagram");
  const youtube = networks.includes("youtube");
  const showCover = video && covers.length > 0;
  if (!stories.length && !comments.length && !showCover && !youtube) return null;
  const label = (list: Network[]) => list.map(socialLabel).join(", ");
  return (
    <Card title="Options">
      <div className="space-y-5">
        {stories.map((n) => (
          <div key={n} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex min-w-28 items-center gap-2 text-sm font-medium">
              <NetworkIcon network={n} className="h-5 w-5" /> {socialLabel(n)}
            </span>
            {[false, true].map((story) => (
              <label key={String(story)} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name={`sp-kind-${n}`} checked={isStory(n) === story} onChange={() => onChange({ stories: story ? [...options.stories, n] : options.stories.filter((x) => x !== n) })} className="h-4 w-4 accent-brand" />
                {tr(story ? "En story" : "Publication")}
              </label>
            ))}
          </div>
        ))}
        {options.stories.some((n) => stories.includes(n)) && <p className="text-xs text-fg/55">{tr("Une story part sans texte ni hashtags et reste 24 heures. Le format 9:16 remplit l’écran.")}</p>}
        {comments.length > 0 && (
          <Field label="Premier commentaire" hint={tr("Ajouté sous la publication : un lien, par exemple. {networks}.", { networks: label(comments) })} htmlFor="sp-comment">
            <Textarea id="sp-comment" rows={2} value={options.comment} maxLength={2000} dir="auto" onChange={(e) => onChange({ comment: e.target.value })} />
          </Field>
        )}
        {instagram && (
          <Field label="Collaborateurs Instagram" hint="3 noms au plus. Chacun accepte dans Instagram, puis la publication s’affiche aussi chez lui." htmlFor="sp-collab">
            <Input
              id="sp-collab"
              value={names}
              dir="ltr"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="@client, @lieu"
              onChange={(e) => {
                setNames(e.target.value);
                onChange({ collaborators: e.target.value.split(/[\s,]+/).map((x) => x.replace(/[^\w.]/g, "")).filter(Boolean).slice(0, 3) });
              }}
            />
          </Field>
        )}
        {showCover && (
          <Field label="Couverture de la vidéo" hint={`${label(covers)}.`}>
            <div className="flex items-center gap-3">
              {options.cover && <MediaThumb path={options.cover.path} mime={options.cover.mime} className="h-20 w-20 rounded-xl" />}
              <Button size="sm" icon="media" onClick={() => setPicker(true)}>
                {tr(options.cover ? "Changer" : "Choisir une photo")}
              </Button>
              {options.cover && <IconButton icon="trash" label="Retirer" onClick={() => onChange({ cover: null })} className="hover:text-brand" />}
            </div>
          </Field>
        )}
        {youtube && <YoutubeKind video={media.find(isVideo)} />}
        {youtube && video && (
          <Field label="Visibilité sur YouTube" htmlFor="sp-visibility">
            <Select id="sp-visibility" value={options.visibility} onChange={(e) => onChange({ visibility: e.target.value as Options["visibility"] })} className="sm:w-60">
              <option value="public">{tr("Publique")}</option>
              <option value="unlisted">{tr("Non répertoriée (avec le lien)")}</option>
              <option value="private">{tr("Privée")}</option>
            </Select>
          </Field>
        )}
      </div>
      <MediaPicker open={picker} onClose={() => setPicker(false)} kind="image" onPick={(p) => void jpeg(p[0]).then((cover) => cover && onChange({ cover }))} />
    </Card>
  );
}

/** YouTube has no stories any more. It decides by itself between a Short and an ordinary video, from the shape and the length. */
function YoutubeKind({ video }: { video?: Media }) {
  const [short, setShort] = useState<boolean | null>(null);
  const path = video?.path;
  useEffect(() => {
    setShort(null);
    if (!path) return;
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => v.videoWidth && setShort(v.videoHeight >= v.videoWidth && v.duration <= 180);
    v.src = path;
    return () => {
      v.onloadedmetadata = null;
      v.removeAttribute("src");
    };
  }, [path]);
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <NetworkIcon network="youtube" className="h-5 w-5" />
      <div>
        {short !== null && <p className="font-medium">{tr(short ? "Cette vidéo sortira en Short." : "Cette vidéo sortira en vidéo classique, pas en Short.")}</p>}
        {!video && <p className="font-medium">{tr("Sans vidéo, c’est un post de la Communauté.")}</p>}
        <p className="text-xs leading-relaxed text-fg/55">{tr(!video ? "YouTube ne laisse pas encore les applications y publier : après « Publier », PSIPROD vous donne le texte, les photos et le lien de YouTube pour finir." : "YouTube a supprimé les stories : les Shorts les remplacent. Une vidéo verticale ou carrée de 3 minutes au plus devient un Short toute seule.")}</p>
      </div>
    </div>
  );
}

/** What a picture shows, read aloud to blind people. */
export function AltText({ media, onSave, onClose }: { media: Media | null; onSave: (alt: string) => void; onClose: () => void }) {
  const [alt, setAlt] = useState(media?.alt ?? "");
  return (
    <Modal
      open={!!media}
      onClose={onClose}
      title={tr("Décrire la photo")}
      size="sm"
      center
      footer={
        <Button variant="primary" onClick={() => onSave(alt.trim())}>
          {tr("Enregistrer")}
        </Button>
      }
    >
      {media && <MediaThumb path={media.path} mime={media.mime} className="mb-4 max-h-52 w-full rounded-xl" />}
      <Field label="Ce que montre la photo" hint="Lu aux personnes malvoyantes sur Facebook, Instagram et LinkedIn." htmlFor="sp-alt">
        <Textarea id="sp-alt" rows={3} value={alt} maxLength={1000} dir="auto" onChange={(e) => setAlt(e.target.value)} />
      </Field>
    </Modal>
  );
}
