import { useEffect, useRef } from 'react';
import { useAsync } from '../data';
import { unpackReply } from '../engine/share';
import { set, useStore } from '../store';
import { Blank } from '../ui/bits';

/** The caregiver opens a helper's answer, and it files itself. */
export function Yes({ route }: { route: string[] }) {
  const r = useAsync(() => unpackReply(route[1] ?? ''), [route[1]]), s = useStore(), a = r.data, h = s.households.find(q => q.id === a?.household), c = h?.contacts.find(q => q.id === a?.contact), done = useRef(false);
  useEffect(() => { if (!a || !h || !c || done.current) return; done.current = true; set(z => ({ ...z, activeId: h.id, households: z.households.map(q => q.id === h.id ? { ...q, contacts: q.contacts.map(p => p.id === c.id ? { ...p, yes: a.can.length ? { at: a.at, can: a.can, note: a.note } : undefined } : p) } : q) })); }, [a, h, c]);
  if (r.error) return <Blank title="This answer doesn’t open" body={r.error}><a className="btn" href="#/">Go to Tideover</a></Blank>;
  if (!a) return <Blank title="Opening their answer" />;
  const who = c?.name || a.name || 'Your helper';
  if (!c) return <Blank title={`${who} answered`} body={`They can: ${a.can.join(', ').toLowerCase() || 'not help this time'}. ${a.note ? `“${a.note}” ` : ''}We couldn’t match this to anyone in the plan on this device. Open it on the phone that sent the link.`}><a className="btn" href="#/people">See my people</a></Blank>;
  return <Blank title={a.can.length ? `${who} said yes.` : `${who} can’t help this time.`} body={<>{a.can.length ? <>{a.can.join('. ')}. </> : 'Ask someone else, so there is still a yes in the circle. '}{a.note && `“${a.note}”`}</>}><a className="btn" href="#/people">See your porch lights</a></Blank>;
}
