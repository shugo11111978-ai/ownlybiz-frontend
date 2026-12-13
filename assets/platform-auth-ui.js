import './auth-security.js';
import './password-policy.js';
import './password-recovery.js';
import './auth-session.js';
import './auth-mfa.js';
import './platform-auth.js';
import {WORKSPACE_LOADING_HTML} from './workspace-loading.mjs';

function showWorkspace(){
  const dialog=document.createElement('dialog');
  if(typeof dialog.showModal!=='function')return null;
  dialog.id='ob-login-workspace';
  dialog.className='ob-workspace-loading';
  dialog.setAttribute('aria-label','Opening your workspace');
  dialog.innerHTML=WORKSPACE_LOADING_HTML;
  // Keep keyboard focus in the pending view until navigation commits.
  dialog.addEventListener('cancel',event=>event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
  return ()=>dialog.remove();
}

// The public router owns the form's lifetime. All authentication logic is shared
// with the full application; no dashboard code is imported here.
export function mountPlatformLogin(root, options = {}) {
  if (options.apiBase) window.OWNLYBIZ_API_URL = options.apiBase;
  const form = root.querySelector('#mkt-login-form');
  const forgot = root.querySelector('#mkt-forgot-password');
  if (!form) throw new Error('The sign-in form is unavailable.');
  // Direct sign-in has this stylesheet in the head. SPA navigation loads it on entry.
  if (!document.querySelector('link[rel="stylesheet"][href="/assets/workspace-loading.css"]')) {
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.href='/assets/workspace-loading.css';
    document.head.append(link);
  }
  window.OBPlatformAuth.cancel();
  window.OBPlatformAuth.resetForm(root);
  form.removeAttribute('onsubmit');
  const resume = new URLSearchParams(location.search).get('resume') === 'signup';
  const title = root.querySelector('#mkt-login-title');
  const subtitle = root.querySelector('#mkt-login-subtitle');
  if (title) title.textContent = resume ? 'Continue to checkout' : 'Welcome back';
  if (subtitle) subtitle.textContent = resume ? 'Sign in with the expert account you created. Your saved plan is ready to review.' : 'Sign in to your Ownlybiz dashboard';
  const submit = event => { event.preventDefault(); window.OBPlatformAuth.submit({handoff:true,showWorkspace}); };
  const recover = event => { event.preventDefault(); window.OBPasswordRecovery.open({platform:true,emailId:'mkt-login-email'}); };
  form.addEventListener('submit',submit);
  if (forgot) forgot.addEventListener('click',recover);
  window.OBPlatformAuth.showNotice();
  return () => {
    form.removeEventListener('submit',submit);
    if (forgot) forgot.removeEventListener('click',recover);
    window.OBPlatformAuth.cancel();
    const password = root.querySelector('#mkt-login-pass');
    if (password) password.value='';
  };
}
