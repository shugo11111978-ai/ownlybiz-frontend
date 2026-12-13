import {elementRange} from './build-expert-shell.mjs';

// The same authored signup header and controller host as the native document,
// without its dormant dashboard, editor, media or legacy signup panels.
export function signupFragment(source) {
  const range=elementRange(source,'view-2'),view=source.slice(range.start,range.end);
  const bars=[...view.matchAll(/<div class="signup-topbar">[\s\S]*?<\/a>\s*<\/div>/g)];
  if (bars.length!==1 || /\son[a-z]+\s*=/.test(bars[0][0])) throw new Error('Signup header extraction changed');
  return `<section id="mkt-page-signup" class="mkt-page active"><div id="view-2" class="view-panel active"><div class="signup-page ob-join-active">${bars[0][0]}<section id="ob-signup-experience" aria-label="Create your Ownlybiz account"><div class="ob-join-main"><h1>Create your account</h1><p role="status">Opening signup…</p><noscript>Please enable JavaScript to securely create your account.</noscript></div></section></div></div></section>`;
}
