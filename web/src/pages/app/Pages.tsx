import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Info, MessageSquarePlus } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge, confirmDialog, toast } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

const errors: Record<string, string> = { state: 'The Facebook sign-in expired before it finished. Connect again.', cancelled: 'You cancelled the Facebook connection. Nothing was changed.', exchange: 'Facebook did not return any Pages. Connect again and allow access to at least one Page.', forbidden: 'Your account can’t connect Pages. Ask your workspace admin.' };

export function PagesScreen() {
  const { data, loading, reload } = useApi<any[]>('/api/pages');
  const { can } = useAuth();
  const [sp] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<any>(null);
  const connect = async () => {
    setBusy(true);
    try { const r = await api.get('/api/pages/connect'); window.location.href = r.url; } catch (e: any) { toast(e.message, 'error'); setBusy(false); }
  };
  const disconnect = async (p: any) => {
    if (!(await confirmDialog({ title: `Disconnect ${p.name}?`, body: 'Page Hero deletes the stored Facebook token and stops receiving new messages for this Page. Its conversations and leads stay here.', confirm: 'Disconnect', danger: true }))) return;
    try { await api.del(`/api/pages/${p.id}`); toast(`${p.name} disconnected`); reload(); } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Facebook Pages" subtitle="Connect the Pages whose Messenger conversations you want to manage."
        actions={can('connect_pages') && <Button onClick={connect} loading={busy} className="bg-[#1877F2] hover:bg-[#166fe5]">Connect with Facebook</Button>} />
      {sp.get('connected') && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Connected {sp.get('connected')} {sp.get('connected') === '1' ? 'Page' : 'Pages'}. New Messenger conversations appear in your Inbox.</p>}
      {sp.get('error') && <div className="mb-4"><ErrorNote error={errors[sp.get('error')!] ?? 'Could not connect Facebook.'} /></div>}
      {sp.get('welcome') && !data?.length && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">Connect your first Facebook Page to start. Its Messenger conversations appear in your Inbox.</p>}
      <Card pad={false}>
        {loading ? <Spinner /> : !data?.length ? (
          <Empty icon={<Building2 className="h-5 w-5" />} title="No Pages connected" body="Sign in with Facebook and pick the Pages to manage. You can add more at any time." />
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-stone-50/60 dark:hover:bg-stone-800/30">
                <Avatar name={p.name} src={p.picture_url} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name} <StatusBadge status={p.status} /></p>
                  <p className="muted text-xs">{p.category ?? 'Page'} · {fmt(p.lead_count)} {p.lead_count === 1 ? 'lead' : 'leads'} · connected {ago(p.token_created_at)}{p.link && <> · <a href={p.link} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">View on Facebook</a></>}</p>
                </div>
                {p.status === 'active' && p.can_simulate && <Button variant="ghost" size="sm" onClick={() => setSim(p)} title="Simulator only"><MessageSquarePlus className="h-4 w-4" />Simulate message</Button>}
                {can('connect_pages') && (p.status === 'active' ? <Button variant="secondary" size="sm" onClick={() => disconnect(p)}>Disconnect</Button> : <Button size="sm" onClick={connect}>Reconnect</Button>)}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="muted mt-4 flex gap-2 text-xs"><Info className="h-4 w-4 shrink-0" />A Page connection keeps working for a long time. Facebook can end it if you change your password, remove the app, or Meta takes action on the Page. The Page then shows as revoked, and you can reconnect it here.</p>
      <SimulateModal page={sim} onClose={() => setSim(null)} />
    </div>
  );
}

function SimulateModal({ page, onClose }: { page: any; onClose: () => void }) {
  const [name, setName] = useState('Jordan Rivera');
  const [text, setText] = useState('Hi, can you confirm my booking for Saturday?');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  if (!page) return null;
  const send = async () => {
    setErr(null);
    try { await api.post(`/api/pages/${page.id}/simulate-inbound`, { name, text }); setOk(true); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open onClose={() => { setOk(false); onClose(); }} title={`Simulate an inbound message to ${page.name}`}>
      <p className="muted mb-4 text-sm">Available while the Meta simulator is on. Sends a message through the real webhook pipeline so you can see the inbox update live.</p>
      <div className="space-y-3">
        <Field label="Customer name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Message"><textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <ErrorNote error={err} />
        {ok && <p className="fade-in text-sm text-brand-700 dark:text-brand-200">Delivered. Open the Inbox to see it</p>}
        <div className="flex justify-end"><Button onClick={send}>Send</Button></div>
      </div>
    </Modal>
  );
}
