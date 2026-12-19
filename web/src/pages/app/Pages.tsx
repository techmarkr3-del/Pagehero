import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Info, MessageSquarePlus } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, ErrorNote, Field, Modal, PageHeader, Spinner, StatusBadge } from '../../components/ui';
import { ago, fmt } from '../../lib/format';

const errors: Record<string, string> = { state: 'The Facebook sign-in expired or was tampered with. Please try again.', cancelled: 'Facebook connection was cancelled.', exchange: 'Facebook did not return any Pages. Check you granted access and try again.', forbidden: 'You do not have permission to connect Pages.' };

export function PagesScreen() {
  const { data, loading, reload } = useApi<any[]>('/api/pages');
  const { can } = useAuth();
  const [sp] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<any>(null);
  const connect = async () => {
    setBusy(true);
    try { const r = await api.get('/api/pages/connect'); window.location.href = r.url; } catch (e: any) { alert(e.message); setBusy(false); }
  };
  const disconnect = async (p: any) => {
    if (!confirm(`Disconnect ${p.name}? Its stored token is deleted. Conversations are kept.`)) return;
    await api.del(`/api/pages/${p.id}`); reload();
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Facebook Pages" subtitle="Connect the Pages whose Messenger conversations you want to manage."
        actions={can('connect_pages') && <Button onClick={connect} loading={busy} className="bg-[#1877F2] hover:bg-[#166fe5]">Connect with Facebook</Button>} />
      {sp.get('connected') && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Connected {sp.get('connected')} Page(s). New Messenger conversations will appear in your inbox.</p>}
      {sp.get('error') && <div className="mb-4"><ErrorNote error={errors[sp.get('error')!] ?? 'Could not connect Facebook.'} /></div>}
      {sp.get('welcome') && !data?.length && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">Welcome to Page Hero! Start by connecting your first Facebook Page.</p>}
      <Card pad={false}>
        {loading ? <Spinner /> : !data?.length ? (
          <Empty icon={<Building2 className="h-5 w-5" />} title="No Pages connected" body="Sign in with Facebook and pick the Pages to manage. You can add more at any time." />
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Avatar name={p.name} src={p.picture_url} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name} <StatusBadge status={p.status} /></p>
                  <p className="muted text-xs">{p.category ?? 'Page'} · {fmt(p.lead_count)} {p.lead_count === 1 ? 'lead' : 'leads'} · connected {ago(p.token_created_at)}{p.link && <> · <a href={p.link} target="_blank" rel="noreferrer" className="text-brand-600">View on Facebook</a></>}</p>
                </div>
                {p.status === 'active' && p.can_simulate && <Button variant="ghost" size="sm" onClick={() => setSim(p)} title="Simulator only"><MessageSquarePlus className="h-4 w-4" />Simulate message</Button>}
                {can('connect_pages') && (p.status === 'active' ? <Button variant="secondary" size="sm" onClick={() => disconnect(p)}>Disconnect</Button> : <Button size="sm" onClick={connect}>Reconnect</Button>)}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="muted mt-4 flex gap-2 text-xs"><Info className="h-4 w-4 shrink-0" />Page connections use a long-lived token that usually keeps working, but Facebook can invalidate it if you change your password, remove the app, or Meta takes action on the Page. If that happens, the Page shows as revoked. Reconnect it here.</p>
      <SimulateModal page={sim} onClose={() => setSim(null)} />
    </div>
  );
}

function SimulateModal({ page, onClose }: { page: any; onClose: () => void }) {
  const [name, setName] = useState('Jordan Rivera');
  const [text, setText] = useState('Hi! Can you confirm my booking for Saturday?');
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
        {ok && <p className="text-sm text-emerald-600">Delivered. Check the Inbox.</p>}
        <div className="flex justify-end"><Button onClick={send}>Send</Button></div>
      </div>
    </Modal>
  );
}
