import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Info, MessageSquarePlus } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Avatar, Button, Card, Empty, ErrorNote, Field, Loading, Modal, ModalFooter, Notice, PageHeader, Presence, Spinner, StatusBadge } from '../../components/ui';
import { ask, tell } from '../../components/ask';
import { ago, fmt } from '../../lib/format';

const errors: Record<string, string> = { state: 'The Facebook sign-in expired or was tampered with. Please try again.', cancelled: 'Facebook connection was cancelled.', exchange: 'Facebook did not return any Pages. Check you granted access and try again.', forbidden: 'You do not have permission to connect Pages.' };

export function PagesScreen() {
  const { data, error, loading, reload } = useApi<any[]>('/api/pages');
  const { can } = useAuth();
  const [sp] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<any>(null);
  const connect = async () => {
    setBusy(true);
    try { const r = await api.get('/api/pages/connect'); window.location.href = r.url; } catch (e: any) { tell(e.message); setBusy(false); }
  };
  const disconnect = async (p: any) => {
    if (!(await ask({ title: `Disconnect ${p.name}?`, body: 'Its stored token is deleted. Conversations are kept.', action: 'Disconnect', danger: true }))) return;
    try { await api.del(`/api/pages/${p.id}`); reload(); } catch (e: any) { tell(e.message); }
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Facebook Pages" subtitle="Your connected Facebook Pages."
        actions={can('connect_pages') && <Button onClick={connect} loading={busy} variant="facebook">Connect with Facebook</Button>} />
      {sp.get('connected') && <Notice tone="green" className="mb-4">Connected {sp.get('connected')} Page(s). New Messenger conversations will appear in your inbox.</Notice>}
      {sp.get('error') && <div className="mb-4"><ErrorNote error={errors[sp.get('error')!] ?? 'Could not connect Facebook.'} /></div>}
      {sp.get('welcome') && !data?.length && <Notice tone="teal" className="mb-4">Welcome to Page Hero! Start by connecting your first Facebook Page.</Notice>}
      <Card pad={false}>
        {error && !data ? <Loading error={error} retry={reload} /> : loading && !data ? <Spinner /> : !data?.length ? (
          <Empty icon={<Building2 className="h-5 w-5" />} title="No Pages connected" body="Sign in with Facebook and pick your Pages." />
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800">
            {data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Avatar name={p.name} src={p.picture_url} size={44} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{p.name}<StatusBadge status={p.status} /></p>
                  <p className="muted text-xs">{p.category ?? 'Page'} · {fmt(p.lead_count)} {p.lead_count === 1 ? 'lead' : 'leads'} · connected {ago(p.token_created_at)}{p.link && <> · <a href={p.link} target="_blank" rel="noreferrer" className="link text-xs">View on Facebook</a></>}</p>
                </div>
                {p.status === 'active' && p.can_simulate && <Button variant="ghost" size="sm" onClick={() => setSim(p)} title="Simulator only"><MessageSquarePlus className="h-4 w-4" />Simulate message</Button>}
                {can('connect_pages') && (p.status === 'active' ? <Button variant="secondary" size="sm" onClick={() => disconnect(p)}>Disconnect</Button> : <Button size="sm" variant="facebook" onClick={connect}>Reconnect</Button>)}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="muted mt-4 flex gap-2 text-xs"><Info className="h-4 w-4 shrink-0" />Page connections use a long-lived token that usually keeps working, but Facebook can invalidate it if you change your password, remove the app, or Meta takes action on the Page. If that happens, the Page shows as revoked. Reconnect it here.</p>
      <Presence>{sim && <SimulateModal page={sim} onClose={() => setSim(null)} />}</Presence>
    </div>
  );
}

function SimulateModal({ page, onClose }: { page: any; onClose: () => void }) {
  const [name, setName] = useState('Jordan Rivera');
  const [text, setText] = useState('Hi! Can you confirm my booking for Saturday?');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const send = async () => {
    setErr(null);
    try { await api.post(`/api/pages/${page.id}/simulate-inbound`, { name, text }); setOk(true); } catch (e: any) { setErr(e.message); }
  };
  return (
    <Modal open onClose={onClose} title={`Simulate an inbound message to ${page.name}`}>
      <p className="muted mb-4 text-sm">Test mode only. Sends a fake message to your chats.</p>
      <div className="space-y-3">
        <Field label="Customer name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Message"><textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <ErrorNote error={err} />
        {ok && <Notice tone="green">Delivered. Check your chats.</Notice>}
      </div>
      <ModalFooter><Button variant="ghost" onClick={onClose}>{ok ? 'Close' : 'Cancel'}</Button><Button onClick={send}>Send</Button></ModalFooter>
    </Modal>
  );
}
