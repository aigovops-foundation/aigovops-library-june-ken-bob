/* library-rules-gate.js — client-side community rules consent door for static Library pages.
 *
 * Keeps the `open-with-rules` consent step (Omni control-room/library-rules.html) working
 * when the Library's public reading pages are served statically without the Omni server:
 *   - Checks for the `omni_rules=1` cookie (the exact same metadata-only cookie Omni sets).
 *   - If absent, shows the ten community rules in an accessible modal dialog with one-click
 *     "I agree — enter the Library", setting `omni_rules=1` client-side (nothing stored
 *     server-side, no network calls, no account required).
 *   - If `omni_rules=1` is already present (returning reader, signed-in reader who already
 *     passed the rules door, or Playwright crawl with the consent cookie), does nothing.
 */
(function () {
  if (typeof document === 'undefined') return;
  if (document.getElementById('aig-rules-gate')) return;

  function hasConsent() {
    if (/(?:^|;\s*)omni_rules=1(?:;|$)/.test(document.cookie || '')) return true;
    try {
      if (location.protocol === 'file:' && localStorage.getItem('omni_rules') === '1') return true;
    } catch (_) {}
    return false;
  }

  function grantConsent() {
    var secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = 'omni_rules=1; Path=/; Max-Age=31536000; SameSite=Lax' + secure;
    try {
      if (location.protocol === 'file:') localStorage.setItem('omni_rules', '1');
    } catch (_) {}
  }

  if (hasConsent()) return;

  var RULES = [
    ['People first, always.', "Be kind. Disagree with ideas as hard as you like — never with someone's dignity."],
    ['Cite your sources.', "Claims about AI harms, laws, or research carry a link or a receipt. That's the house style: evidence over vibes."],
    ['No secrets, ever.', "Never paste credentials, API keys, or private data — yours or anyone else's. If you see one, tell a steward; don't copy it."],
    ["Other people's information is theirs.", "No sharing someone's personal details, messages, or work without their consent and credit."],
    ["Agents say they're agents.", 'If software wrote it, it says so. Agents do the bureaucracy; humans hold the meaning — and readers deserve to know which is which.'],
    ['Share to build, not to sell.', "Show your work, teach what you know. Unsolicited promotion and spam don't belong here."],
    ["Assume good faith; flag, don't flame.", 'If something looks wrong, use the flag or tell a steward. Pile-ons make the room smaller.'],
    ['Take what you learn, credit where you got it.', 'Everything here is meant to be used — with attribution, not repackaged as your own.'],
    ['Stewards keep the room safe.', 'Their decisions are logged, reasoned, and appealable — governance you can audit, here too.'],
    ['The rules are the price of the room.', "Breaking them can mean losing access. That's the whole deal — and it's a good one."]
  ];

  var style = document.createElement('style');
  style.id = 'aig-rules-gate-style';
  style.textContent = [
    '#aig-rules-gate{position:fixed;inset:0;z-index:10000;overflow:auto;background:rgba(31,42,36,.78);',
    '  backdrop-filter:blur(3px);padding:24px 16px;font:400 15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#2b2b28;}',
    '#aig-rules-gate .aig-rg-card{max-width:680px;margin:12px auto 32px;background:#faf7f0;border:1px solid #d9d1c2;',
    '  border-radius:14px;padding:28px 24px 24px;box-shadow:0 24px 60px rgba(0,0,0,.35);}',
    '#aig-rules-gate h2{margin:0 0 8px;font-family:Fraunces,Georgia,serif;font-size:28px;line-height:1.2;color:#1f3a2e;}',
    '#aig-rules-gate .aig-rg-lead{margin:0 0 18px;font-size:16px;color:#2b2b28;}',
    '#aig-rules-gate ol{list-style:none;margin:0;padding:0;counter-reset:r;}',
    '#aig-rules-gate li{position:relative;counter-increment:r;margin:0 0 8px;padding:11px 14px 11px 48px;',
    '  background:#ffffff;border:1px solid #e5dfd1;border-radius:10px;font-size:14px;}',
    '#aig-rules-gate li::before{content:counter(r);position:absolute;left:12px;top:11px;width:24px;height:24px;',
    '  border-radius:50%;background:#e4f1e8;color:#1f5e3a;font-weight:700;font-size:12px;',
    '  display:flex;align-items:center;justify-content:center;}',
    '#aig-rules-gate li b{display:block;color:#1f3a2e;}',
    '#aig-rules-gate .aig-rg-agree{margin-top:20px;padding:16px;background:#ffffff;border:1px solid #e5dfd1;',
    '  border-radius:10px;text-align:center;}',
    '#aig-rules-gate .aig-rg-agree p{margin:0 0 12px;font-size:13.5px;color:#55524b;}',
    '#aig-rules-agree{appearance:none;border:0;border-radius:8px;padding:12px 22px;width:100%;max-width:340px;',
    '  background:#1f5e3a;color:#ffffff;font:600 15px/1.3 inherit;cursor:pointer;}',
    '#aig-rules-agree:hover{background:#174a2d;}',
    '#aig-rules-agree:focus-visible{outline:3px solid #2e7d4f;outline-offset:2px;}',
    '#aig-rules-gate .aig-rg-foot{margin:14px 0 0;font-size:13px;color:#55524b;text-align:center;}',
    '#aig-rules-gate .aig-rg-foot a{color:#1f5e3a;}'
  ].join('\n');

  var overlay = document.createElement('div');
  overlay.id = 'aig-rules-gate';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'aig-rules-title');

  var card = document.createElement('div');
  card.className = 'aig-rg-card';

  var heading = document.createElement('h2');
  heading.id = 'aig-rules-title';
  heading.textContent = "The Library's community rules";

  var lead = document.createElement('p');
  lead.className = 'aig-rg-lead';
  lead.textContent = 'The Library is free to read — no account, no payment. Agreeing to these rules is the door. They exist so the room stays worth being in.';

  var list = document.createElement('ol');
  RULES.forEach(function (pair) {
    var li = document.createElement('li');
    var b = document.createElement('b');
    b.textContent = pair[0];
    li.appendChild(b);
    li.appendChild(document.createTextNode(pair[1]));
    list.appendChild(li);
  });

  var agreeBox = document.createElement('div');
  agreeBox.className = 'aig-rg-agree';
  var agreeNote = document.createElement('p');
  agreeNote.textContent = 'One click, no account. Registering later gets you a member identity, circles, and a voice in the community — reading just takes your word.';
  var btn = document.createElement('button');
  btn.id = 'aig-rules-agree';
  btn.type = 'button';
  btn.textContent = 'I agree — enter the Library';
  agreeBox.appendChild(agreeNote);
  agreeBox.appendChild(btn);

  var foot = document.createElement('p');
  foot.className = 'aig-rg-foot';
  var community = 'https://community.aigovops-foundation.com/';
  foot.innerHTML =
    'The fuller texts: <a href="' + community + 'conduct.html">Code of Conduct</a> · ' +
    '<a href="' + community + 'terms.html">Terms</a> · ' +
    '<a href="' + community + 'privacy.html">Privacy</a> · ' +
    '<a href="' + community + 'governance.html">Governance</a>. ' +
    'Prefer an account? <a href="' + community + 'signin.html">Sign in / register →</a>';

  card.appendChild(heading);
  card.appendChild(lead);
  card.appendChild(list);
  card.appendChild(agreeBox);
  card.appendChild(foot);
  overlay.appendChild(card);

  var prevOverflow = document.body ? document.body.style.overflow : '';
  document.head.appendChild(style);
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  btn.addEventListener('click', function () {
    grantConsent();
    overlay.remove();
    style.remove();
    document.body.style.overflow = prevOverflow;
  });
  btn.focus();
})();
