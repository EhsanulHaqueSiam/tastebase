// The dashboard's Folders tab: hearts first, then the user's folders, each with its libraries and who can see it.
import { FolderPlus, Globe, Heart, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { haptic } from "../../lib/haptics.ts";
import { createFolder, toggleSaved, updateFolder, useAccount } from "../../lib/saved.ts";
import { kindMeta } from "../../lib/kinds.ts";
import { FolderControls } from "../FolderControls.tsx";
import { btn, field, input, Panel, Row, Rows, Undo, type LibNames } from "./ui.tsx";

const HEARTS = "hearts";
const kindOf = (libs: LibNames, id: string) => libs[id] && kindMeta[libs[id].kind].label;

export default function Folders({ libs }: { libs: LibNames }) {
  const a = useAccount();
  const [open, setOpen] = useState(HEARTS);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const f = a.folders.find((x) => x.id === open);
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || busy) return;
    setBusy(true);
    const id = await createFolder(draft);
    if (id) setDraft(""), setOpen(id), haptic("success");
    setBusy(false);
  };
  const add = f ? a.saved.filter((id) => !f.libs.includes(id) && libs[id]) : [];
  return (
    <Panel title="Folders" lead="A hearted library wins a close call in your agent's picks. A folder is private until you share its link.">
      <div className="grid gap-5 md:grid-cols-[220px_1fr]">
        <div>
          <form onSubmit={create} className="flex gap-1.5">
            <label className={`${field} flex-1`}>
              <FolderPlus size={14} className="shrink-0 text-fg3" aria-hidden />
              <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} placeholder="New folder" aria-label="New folder name" autoComplete="off" className={input} />
            </label>
            {draft.trim() && <button type="submit" disabled={busy} className={btn}>Create</button>}
          </form>
          <ul className="mt-2 grid gap-0.5">
            <li>
              <button type="button" aria-pressed={!f} onClick={() => (haptic("selection"), setOpen(HEARTS))} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] max-sm:min-h-11 ${!f ? "bg-s2 text-fg shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-fg2 hover:bg-s2 hover:text-fg"}`}>
                <Heart size={13} className="shrink-0 text-pink" aria-hidden />
                <span className="min-w-0 flex-1 truncate">Hearts</span>
                <span className="font-mono text-[11px] text-fg3 tabular-nums">{a.saved.length}</span>
              </button>
            </li>
            {a.folders.map((x) => (
              <li key={x.id}>
                <button type="button" aria-pressed={x.id === f?.id} onClick={() => (haptic("selection"), setOpen(x.id))} className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] max-sm:min-h-11 ${x.id === f?.id ? "bg-s2 text-fg shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-fg2 hover:bg-s2 hover:text-fg"}`}>
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  {x.public && <Globe size={12} className="shrink-0 text-fg3" aria-label="Shared" />}
                  <span className="font-mono text-[11px] text-fg3 tabular-nums">{x.libs.length}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {f ? (
          <div className="min-w-0">
            <FolderControls folder={f} title={<h3 className="min-w-0 truncate text-[15px] font-semibold"><a href={`/f/${f.id}`} className="hover:underline">{f.name}</a></h3>} onDeleted={() => setOpen(HEARTS)} />
            <div className="mt-3">
              <Rows empty="Empty for now. Add from your hearts below, or use the folder button on any library.">
                {f.libs.map((id) => (
                  <Row key={id} thumb={libs[id] ? id : undefined} title={libs[id]?.name ?? id} sub={kindOf(libs, id)} href={`/browse/${id}`}>
                    <Undo onClick={() => updateFolder(f.id, { remove: id })}>Remove</Undo>
                  </Row>
                ))}
              </Rows>
            </div>
            {add.length > 0 && (
              <>
                <h4 className="mt-5 text-[12.5px] font-medium text-fg3">Add from your hearts</h4>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {add.slice(0, 24).map((id) => (
                    <button key={id} type="button" onClick={() => (haptic("selection"), updateFolder(f.id, { add: id }))} className={`${btn} gap-1 font-medium`}>
                      <Plus size={13} aria-hidden /> {libs[id]!.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="min-w-0">
            <Rows empty="Nothing hearted yet. Use the heart on any library.">
              {a.saved.map((id) => (
                <Row key={id} thumb={id} title={libs[id]?.name ?? id} sub={kindOf(libs, id)} href={`/browse/${id}`}>
                  <Undo onClick={() => toggleSaved(id)}>Remove</Undo>
                </Row>
              ))}
            </Rows>
          </div>
        )}
      </div>
    </Panel>
  );
}

