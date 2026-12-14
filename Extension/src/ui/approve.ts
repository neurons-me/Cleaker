// The approval window: an extension page, drawn only from the canonical payload the extension will sign
// (approvals.ts). Nothing here comes from page-formatted text: the fields are parsed back from signedPayload itself.
// Approve sends the payload hash and nonce this window showed; the service worker signs only if they still match.
import { el, send } from './dom';

const root = document.getElementById('approve')!;
const requestId = decodeURIComponent(location.hash.slice(1));

async function main() {
  const r = await send<any>({ type: 'ui:approval', requestId });
  if (!r.ok) { root.replaceChildren(el('h1', {}, 'Request not found'), el('div', { class: 'mute' }, 'It expired, or was already decided.')); return; }
  const a = r.approval;
  const fields = JSON.parse(a.signedPayload); // exactly what will be signed
  const status = el('div', { class: 'status', id: 'approve-status' });
  const decided = a.status !== 'pending';

  const approveBtn = el('button', { id: 'approve-btn' }, 'Approve and sign');
  const rejectBtn = el('button', { id: 'reject-btn', class: 'ghost' }, 'Reject');
  if (decided) { approveBtn.setAttribute('disabled', ''); rejectBtn.setAttribute('disabled', ''); }
  approveBtn.addEventListener('click', async () => {
    approveBtn.setAttribute('disabled', '');
    const res = await send<any>({ type: 'ui:approve', requestId, payloadHash: a.payloadHash, nonce: a.nonce });
    status.textContent = res.ok ? 'Signed. The page gets the signature once.' : 'Not signed: ' + res.error;
    if (res.ok) setTimeout(() => window.close(), 700);
  });
  rejectBtn.addEventListener('click', async () => {
    await send({ type: 'ui:reject', requestId });
    status.textContent = 'Rejected.';
    setTimeout(() => window.close(), 400);
  });

  const left = Math.max(0, Math.round((a.expiresAt - Date.now()) / 1000));
  root.replaceChildren(
    el('h1', {}, 'A site asks you to sign a write'),
    el('section', {}, el('h2', {}, 'Requesting origin (from the browser)'), el('div', { class: 'origin', id: 'approve-origin' }, a.origin)),
    el('section', {}, el('h2', {}, 'Operation'),
      el('dl', {},
        el('dt', {}, 'operation'), el('dd', { class: 'mono', id: 'f-operation' }, String(fields.operation)),
        el('dt', {}, 'namespace'), el('dd', { class: 'mono', id: 'f-namespace' }, String(fields.namespace)),
        el('dt', {}, 'path'), el('dd', { class: 'mono', id: 'f-expression' }, String(fields.expression)),
        el('dt', {}, 'grant'), el('dd', { class: 'mono', id: 'f-grant' }, 'nodeGrants.' + String(fields.grantId)),
        el('dt', {}, 'chain head'), el('dd', { class: 'mono' }, String(fields.expectedHeadHash).slice(0, 24) + '…'),
      )),
    el('section', {}, el('h2', {}, 'Value'), el('pre', { id: 'f-value' }, JSON.stringify(fields.value, null, 2))),
    el('section', {}, el('details', {}, el('summary', { class: 'mute' }, 'Exact bytes signed · sha256 ' + a.payloadHash.slice(0, 16) + '…'), el('pre', { id: 'f-payload' }, a.signedPayload))),
    el('div', { class: 'mute' }, decided ? 'Status: ' + a.status : 'Expires in ' + left + ' s · single use'),
    el('div', { class: 'actions' }, rejectBtn, approveBtn),
    status,
  );
}
main();
