// Blocking script for the root document. It runs before paint and applies the
// same rules as next-themes: cookie and localStorage key theme, and the
// plasma, tor, monero, cannabis, or psilocybin class on html. Monero is the
// default everywhere, including onion hosts and Tor Browser. A saved dark,
// light or system choice is rewritten to monero, and the OS color scheme is
// ignored. The cookie wins over localStorage so a choice made on www follows
// the visitor onto pay, track, and the other section hosts. Other saved themes
// are kept. The widget embed always paints Monero and must not read or write
// the site theme key or cookie: a same-origin iframe shares both with the
// parent page.
//
// Inline on purpose, so it can run before paint. The root layout puts the
// per-request CSP nonce on this tag. The script body itself stays free of
// that word so a saved theme still applies with no extra lookup.

export const themeInitScript = `(function(){try{
function known(v){return v==='plasma'||v==='tor'||v==='monero'||v==='cannabis'||v==='psilocybin'}
function readCookie(){
var m=('; '+document.cookie).match(/; theme=([^;]*)/);
if(!m)return null;
try{return decodeURIComponent(m[1])}catch(e){return m[1]}
}
function writeCookie(v){
var host=(location.hostname||'').replace(/\\.$/,'').toLowerCase();
var domain=(host==='ass-swap.io'||host.slice(-12)==='.ass-swap.io')?'; Domain=.ass-swap.io':'';
var secure=location.protocol==='https:'?'; Secure':'';
document.cookie='theme='+encodeURIComponent(v)+'; Path=/; Max-Age=31536000; SameSite=Lax'+domain+secure;
}
var widget=(location.pathname||'').indexOf('/widget')===0||(location.pathname||'').indexOf('/embed')===0;
if(widget){
var we=document.documentElement;
try{localStorage.setItem('widget-theme','monero')}catch(e){}
we.classList.remove('light','dark','plasma','tor','monero','cannabis','psilocybin');
we.classList.add('monero');
we.style.colorScheme='dark';
return;
}
var saved=readCookie();
if(saved==='dark'||saved==='light'||saved==='system')saved='monero';
if(!known(saved)){
saved=null;
try{saved=localStorage.getItem('theme')}catch(e){}
if(saved==='dark'||saved==='light'||saved==='system'){saved='monero';try{localStorage.setItem('theme','monero')}catch(e){}}
}
var knownSaved=known(saved);
var m=knownSaved?saved:'monero';
if(known(m)){
try{localStorage.setItem('theme',m)}catch(e){}
try{writeCookie(m)}catch(e){}
}
var e=document.documentElement;
e.classList.remove('light','dark','plasma','tor','monero','cannabis','psilocybin');
e.classList.add(m);
e.style.colorScheme='dark'
}catch(e){}})();`
