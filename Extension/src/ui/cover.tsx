// The side panel and the popup are the cover's QR.me and nothing else: the QRme of this.gui's dist (the GUI's own component,
// the props the cover's QRConnect gives it in a panel), the collapsed ".me" door, and under it the same Username / Secret
// entry with "Claim · Recover Account". Where the cover writes "<namespace> @ <surface>", this writes "<namespace> @ <the
// site in the active tab>". Pressing the QR opens the door; after sign-in the QR is the person's.
//
// Nothing technical is drawn here: no key, no grant, no config. Cleak / uncleak of the current site is one quiet line under
// the open door. The secret is typed here and sent to the service worker, which derives the identity, writes the grant and
// forgets it (src/identity.ts); this page keeps nothing of it.
import React from 'react';
import { createRoot } from 'react-dom/client';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { QRme, Theme } from 'this.gui';
import 'this.gui/style'; // the GUI's own icon font (the QR's pencil), from the dist, not from the network
import { parseConnection } from '../config';
import { originOf, patternFor } from '../origins';
import { send } from './dom';

type State = { ok: boolean; root: string; transport: string; identity: { handle: string; namespace: string } | null; sites: { origin: string; granted: boolean }[]; executorPublicKey: string };

// The cover's own measures (QRConnect: CARD_QR 144 at rest, QR_DIAMETER_DOOR 174 while the door is open).
const QR_REST = 144;
const QR_DOOR = 174;
const FORM_W = 233; // CARD_COLUMN

async function activeSite(): Promise<string | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return originOf(tab?.url);
  } catch { return null; }
}

function useCover() {
  const [state, setState] = React.useState<State | null>(null);
  const [site, setSite] = React.useState<string | null>(null);
  const refresh = React.useCallback(async () => {
    const [s, o] = await Promise.all([send<State>({ type: 'ui:state' }), activeSite()]);
    setState(s); setSite(o);
  }, []);
  React.useEffect(() => {
    refresh();
    const again = () => { refresh(); };
    chrome.tabs?.onActivated?.addListener(again);
    chrome.tabs?.onUpdated?.addListener(again);
    chrome.windows?.onFocusChanged?.addListener(again);
    chrome.storage.onChanged.addListener(again);
    return () => {
      chrome.tabs?.onActivated?.removeListener(again);
      chrome.tabs?.onUpdated?.removeListener(again);
      chrome.windows?.onFocusChanged?.removeListener(again);
      chrome.storage.onChanged.removeListener(again);
    };
  }, [refresh]);
  return { state, site, refresh };
}

const quiet = (enabled = true) => ({
  position: 'relative', background: 'transparent', border: 0, color: 'text.secondary', font: 'inherit',
  cursor: enabled ? 'pointer' : 'not-allowed', opacity: enabled ? 1 : 0.5,
  fontSize: '0.8125rem', textDecoration: 'underline', px: 0.25, minHeight: '1.5rem', whiteSpace: 'nowrap',
  '&::after': { content: '""', position: 'absolute', inset: '-10px -8px' },
} as const);

const ERRORS: Record<string, string> = {
  INVALID_CREDENTIAL_RESULT: 'Incorrect secret.', SECRET_REQUIRED: 'Type your secret.', INVALID_HANDLE: 'That is not a username.',
  BUSY: 'One moment…', PERMISSION_NEEDED: 'Allow the connection to continue.',
};
const friendly = (e: string) => ERRORS[e] || (/NAMESPACE_TAKEN|CLAIMED/i.test(e) ? 'That name is taken.' : /OWNER_WRITE_REFUSED/.test(e) ? 'The namespace refused it.' : /fetch|NETWORK|REQUEST_FAILED|TIMEOUT/i.test(e) ? "Couldn't reach the namespace." : /INVALID_CLAIM|SIGN|OPEN|NOT_FOUND|NO_IDENTITY/i.test(e) ? 'Incorrect username or secret.' : e);

function Cover() {
  const { state, site, refresh } = useCover();
  const [stage, setStage] = React.useState<0 | 1 | 2>(0);
  const [handle, setHandle] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState('');
  const [note, setNote] = React.useState('');
  const [action, setAction] = React.useState<null | 'cleak' | 'uncleak'>(null);
  const [siteSecret, setSiteSecret] = React.useState('');
  const [sitePending, setSitePending] = React.useState(false);
  const [anyway, setAnyway] = React.useState(false);
  React.useEffect(() => { setAction(null); setSiteSecret(''); setNote(''); setAnyway(false); }, [site]);
  const secretRef = React.useRef<HTMLInputElement | null>(null);
  const userRef = React.useRef<HTMLInputElement | null>(null);
  if (!state) return null;

  const host = site ? new URL(site).host : '';
  const { root, identity } = state;
  const signedIn = Boolean(identity);
  const open = stage > 0;
  const label = (identity ? identity.handle + '.' : '') + root + (host ? ' @ ' + host : '');
  const siteState = site ? state.sites.find((s) => s.origin === site) : undefined;
  const isCleaked = Boolean(siteState);
  const isGranted = Boolean(siteState?.granted);
  const defaultTransport = 'https://' + root;
  const editable = root + (state.transport !== defaultTransport ? ' @ ' + state.transport : '');

  const toggle = () => { if (open) setStage(0); else { setStage(signedIn ? 2 : 1); setError(''); requestAnimationFrame(() => userRef.current?.focus()); } };
  const next = () => { if (!handle.trim()) return; setStage(2); requestAnimationFrame(() => secretRef.current?.focus()); };

  async function enter(claim: boolean) {
    if (pending || !handle.trim() || !secret) return;
    setPending(true); setError('');
    const typed = secret; setSecret(''); // nothing of it stays in this page
    try {
      const need = [state!.transport + '/*'];
      if (!(await chrome.permissions.contains({ origins: need }))) {
        const granted = await chrome.permissions.request({ origins: need });
        if (!granted) { setError('Not allowed: nothing changed.'); return; }
      }
      const r = await send<{ ok: boolean; error?: string }>({ type: 'ui:signIn', handle: handle.trim(), secret: typed, claim });
      if (!r.ok) { setError(friendly(String(r.error))); return; }
      setHandle(''); setStage(0); await refresh();
    } catch (e) { setError(friendly(String((e as Error).message))); } finally { setPending(false); }
  }

  // Cleaking a site while signed in writes that site's own grant (apps.<site>, 30 days), signed with the claim key: the secret
  // is asked for again, through the same Secret entry, and used once. Signed out, the site is cleaked with no grant.
  function cleak(typed: string) {
    if (!site) return;
    // first statement after the click / Enter: the permission prompt needs the user gesture
    let pattern: string;
    try { pattern = patternFor(site); } catch { return; }
    setSitePending(true); setNote('');
    chrome.permissions.request({ origins: [pattern] }).then(async (granted: boolean) => {
      if (!granted) { setNote('Not allowed: nothing changed.'); return; }
      const r = await send<{ ok: boolean; error?: string }>({ type: 'ui:cleak', origin: site, secret: typed });
      if (!r.ok) { setNote(friendly(String(r.error))); return; }
      setAction(null); await refresh();
    }, (e: Error) => setNote(e.message)).finally(() => setSitePending(false));
  }
  async function uncleak(typed: string, force: boolean) {
    if (!site) return;
    setSitePending(true); setNote('');
    try {
      const r = await send<{ ok: boolean; error?: string }>({ type: 'ui:uncleak', origin: site, secret: typed, force });
      if (!r.ok) { setNote(friendly(String(r.error))); setAnyway(true); return; }
      setAction(null); setAnyway(false); await refresh();
    } finally { setSitePending(false); }
  }
  const submitSite = () => {
    const typed = siteSecret; setSiteSecret('');
    if (action === 'cleak') cleak(typed); else if (action === 'uncleak') uncleak(typed, false);
  };

  return (
    <Box data-cover="" sx={{ minHeight: '100vh', boxSizing: 'border-box', bgcolor: 'background.default', color: 'text.primary', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.25, px: 2, py: 3, pb: 'calc(24px + 12vh)' }}>
      <Box
        role="button" tabIndex={0} id="qr" data-cover-qr=""
        aria-label={open ? 'Shrink .me QR' : 'Expand .me QR'}
        onClick={toggle}
        onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
        sx={{ cursor: 'pointer', display: 'inline-flex', '&:focus': { outline: 'none' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 4, borderRadius: 1.5 } }}
      >
        <QRme
          value={signedIn ? 'cleaker-ext:executor?' + new URLSearchParams({ executor: state.executorPublicKey, ns: identity!.namespace }).toString() : 'me://' + root}
          diameter={open ? QR_DOOR : QR_REST}
          animateResize
          tuckPath={!open}
          hoverFlip={false}
          clickFlip={false}
          cursor="pointer"
          status={signedIn ? 'confirmed' : undefined}
          statusLabel={signedIn ? 'Connected' : undefined}
          perimeterLabel={label}
          perimeterRootLabel={root}
          editableRoot
          editableRootValue={editable}
          onEditableRootChange={(v: string) => {
            const c = parseConnection(v);
            if (!c) return 'Not a namespace.';
            send({ type: 'ui:connect', connection: v }).then(() => refresh());
            return undefined;
          }}
          data-gui-component="QR.me"
        />
      </Box>

      {open && (
        <Box component="form" noValidate data-cover-door="" sx={{ width: '100%', maxWidth: FORM_W, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}
          onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (signedIn) return; if (stage === 1) next(); else enter(false); }}
          onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); if (stage === 2 && !signedIn) { setStage(1); userRef.current?.focus(); } else setStage(0); } }}>
          {!signedIn && (
            <>
              <TextField size="small" fullWidth label=".me" placeholder="Type a username..." InputLabelProps={{ shrink: true }} value={handle} disabled={pending}
                inputRef={userRef} inputProps={{ 'aria-label': 'Username', id: 'username', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false }} onChange={(e) => setHandle(e.target.value)} />
              {stage === 2 && (
                <>
                  <TextField size="small" fullWidth label="Secret" type="password" value={secret} disabled={pending}
                    inputRef={secretRef} inputProps={{ 'aria-label': 'Secret', id: 'secret' }} onChange={(e) => setSecret(e.target.value)} />
                  {error && <Typography variant="body2" role="alert" id="error" sx={{ color: 'error.main', textAlign: 'center', fontSize: '0.8125rem', lineHeight: 1.4 }}>{error}</Typography>}
                  <Box component="button" type="submit" id="enter" disabled={pending || !handle.trim() || !secret}
                    sx={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 0.75, minHeight: 40, boxSizing: 'border-box', border: '1px solid', borderColor: 'primary.main', borderRadius: 1, background: 'transparent', color: 'primary.main', cursor: pending ? 'wait' : 'pointer', fontWeight: 600, '&:disabled': { opacity: pending ? 0.7 : 0.4, cursor: pending ? 'wait' : 'not-allowed' }, '&:hover:not(:disabled)': { bgcolor: 'action.hover' } }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{pending ? '…' : '.me'}</Typography>
                  </Box>
                </>
              )}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mt: 0.5 }}>
                <Box component="button" type="button" id="claim" sx={quiet(stage === 2 && !!handle.trim() && !!secret && !pending)}
                  onClick={() => { if (stage === 1) { next(); } else enter(true); }}>Claim</Box>
                <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.8125rem' }}>·</Typography>
                <Box component="button" type="button" id="recover" sx={quiet()} onClick={() => chrome.tabs.create({ url: state.transport + '/' })}>Recover Account</Box>
              </Box>
            </>
          )}
          {site && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, mt: 0.5, width: '100%' }}>
              {action ? (
                <>
                  <TextField size="small" fullWidth label="Secret" type="password" value={siteSecret} disabled={sitePending} autoFocus
                    inputProps={{ 'aria-label': 'Secret', id: 'site-secret' }} onChange={(e) => setSiteSecret(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (siteSecret) submitSite(); } else if (e.key === 'Escape') { e.stopPropagation(); setAction(null); setSiteSecret(''); setNote(''); setAnyway(false); } }} />
                  <Box component="button" type="button" id="site-go" disabled={sitePending || !siteSecret} onClick={submitSite}
                    sx={{ width: '100%', minHeight: 36, boxSizing: 'border-box', border: '1px solid', borderColor: 'primary.main', borderRadius: 1, background: 'transparent', color: 'primary.main', cursor: 'pointer', fontWeight: 600, '&:disabled': { opacity: 0.4, cursor: 'not-allowed' } }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{sitePending ? '…' : (action === 'cleak' ? (isCleaked ? 'Grant ' : 'Cleak ') : 'Uncleak ') + host}</Typography>
                  </Box>
                  <Box component="button" type="button" id="site-cancel" sx={quiet()} onClick={() => { setAction(null); setSiteSecret(''); setNote(''); setAnyway(false); }}>Cancel</Box>
                  {anyway && <Box component="button" type="button" id="uncleak-anyway" sx={quiet()} onClick={() => uncleak('', true)}>Uncleak here only</Box>}
                </>
              ) : (
                <>
                  {(!isCleaked || (signedIn && !isGranted)) && (
                    <Box component="button" type="button" id="cleak" sx={quiet()} onClick={() => { if (signedIn) { setAction('cleak'); setNote(''); } else cleak(''); }}>{(isCleaked ? 'Grant ' : 'Cleak ') + host}</Box>
                  )}
                  {isCleaked && (
                    <Box component="button" type="button" id="uncleak" sx={quiet()} onClick={() => { if (signedIn && isGranted) { setAction('uncleak'); setNote(''); } else uncleak('', true); }}>Uncleak {host}</Box>
                  )}
                </>
              )}
            </Box>
          )}
          {note && <Typography variant="body2" id="note" sx={{ color: 'text.secondary', fontSize: '0.8125rem', textAlign: 'center' }}>{note}</Typography>}
          {signedIn && (
            <Box component="button" type="button" id="signout" sx={quiet()} onClick={async () => { await send({ type: 'ui:signOut' }); setStage(0); await refresh(); }}>Sign out</Box>
          )}
        </Box>
      )}
    </Box>
  );
}

const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
createRoot(document.getElementById('app')!).render(
  <Theme initialMode={dark ? 'dark' : 'light'}><Cover /></Theme>,
);
