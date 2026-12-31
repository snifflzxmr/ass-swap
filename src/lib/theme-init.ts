// Blocking script for the root document. It runs before paint and applies the
// same rules as next-themes: cookie and localStorage key `theme`, class `dark`,
// `plasma`, `tor`, `monero`, `cannabis`, or `psilocybin` on <html>, and
// `color-scheme`. The forest (dark) theme is the default. A saved `light` or
// `system` choice is rewritten to `dark`, and the OS color scheme is ignored.
// The cookie wins over localStorage so a choice made on www follows the visitor
// onto pay, track, and the other section hosts. A missing choice on
// a .onion host or in Tor Browser still starts on Tor and stores that choice so
// next-themes does not replace it. The widget embed paints forest a moment
// later (src/app/widget/theme.ts) and must not read or write the site theme
// key or cookie: a same-origin iframe shares both with the parent page.
//
// Tor detection matches src/lib/tor-context.ts: onion hostname, a Tor Browser
// token, or Firefox with no WebRTC. No canvas, font, or screen probe.
//
// Inline on purpose, so it can run before paint. The root layout puts the
// per-request CSP nonce on this tag. The script body itself stays free of
// that word so a saved theme still applies with no extra lookup.

export const themeInitScript = `(function(){try{
function known(v){return v==='dark'||v==='plasma'||v==='tor'||v==='monero'||v==='cannabis'||v==='psilocybin'}
function readCookie(){
var m=('; '+document.cookie).match(/; theme=([^;]*)/);
if(!m)return null;
try{return decodeURIComponent(m[1])}catch(e){return m[1]}
}
function writeCookie(v){
var host=(location.hostname||'').replace(/\\.$/,'').toLowerCase();
var domain=(host==='leprechaunswap.io'||host.slice(-18)==='.leprechaunswap.io')?'; Domain=.leprechaunswap.io':'';
var secure=location.protocol==='https:'?'; Secure':'';
document.cookie='theme='+encodeURIComponent(v)+'; Path=/; Max-Age=31536000; SameSite=Lax'+domain+secure;
}
var widget=(location.pathname||'').indexOf('/widget')===0||(location.pathname||'').indexOf('/embed')===0;
if(widget){
var we=document.documentElement;
we.classList.remove('light','dark','plasma','tor','monero','cannabis','psilocybin');
we.classList.add('dark');
we.style.colorScheme='dark';
return;
}
var saved=readCookie();
if(saved==='light'||saved==='system')saved='dark';
if(!known(saved)){
saved=null;
try{saved=localStorage.getItem('theme')}catch(e){}
if(saved==='light'||saved==='system'){saved='dark';try{localStorage.setItem('theme','dark')}catch(e){}}
}
var knownSaved=known(saved);
var host=(location.hostname||'').replace(/\\.$/,'').toLowerCase();
var ua=navigator.userAgent||'';
var w=window;
var firefox=ua.indexOf('Firefox/')!==-1&&ua.indexOf('Seamonkey')===-1;
var noRtc=!w.RTCPeerConnection&&!w.webkitRTCPeerConnection&&!w.mozRTCPeerConnection;
var tor=host.endsWith('.onion')||ua.indexOf('TorBrowser')!==-1||ua.indexOf('Tor Browser')!==-1||(firefox&&noRtc);
var m;
if(knownSaved)m=saved;
else if(tor){m='tor';try{localStorage.setItem('theme','tor')}catch(e){}}
else m='dark';
if(known(m)){
try{localStorage.setItem('theme',m)}catch(e){}
try{writeCookie(m)}catch(e){}
}
var e=document.documentElement;
e.classList.remove('light','dark','plasma','tor','monero','cannabis','psilocybin');
e.classList.add(m);
e.style.colorScheme='dark'
}catch(e){}})();`
