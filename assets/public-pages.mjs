import './support-submission.js';
import {campaignLink} from './marketing-campaign-links.mjs';
import {mountDemo} from './public-demo.mjs';
import * as betaModule from './marketplace-beta-interest.js';
const marketplaceBetaInterest = betaModule.default || globalThis.OBMarketplaceBetaInterest;
import {mountPlatformLogin} from './platform-auth-ui.js';
import {mountPublicSignup} from './public-signup.mjs';

function inertOffer(html) {
  return html.replace(/ onclick="obSetPublicOfferInterval\('(monthly|annual)'\)"/g,' data-ob-offer-interval="$1"')
    .replace(/ onclick="obLoadPublicOffer\(\)\.catch\(function\(\)\{\}\)"/g,' data-ob-offer-retry');
}
export function mountPublicPage(root, route, {navigate,url=new URL(location.href)}={}) {
  const owned=new AbortController(), signal=owned.signal;
  const byId=id=>root.querySelector('#'+id);
  const listen=(node,event,listener)=>node && node.addEventListener(event,listener,{signal});
  const cleanups=[];
  const ui=window.OB_SUBSCRIPTION_OFFER, offer=window.__OB_PUBLIC_OFFER__;
  if (route.path===marketplaceBetaInterest.path) cleanups.push(marketplaceBetaInterest.mount(root, window.OWNLYBIZ_API_URL));
  if (route.page==='login') cleanups.push(mountPlatformLogin(root,{apiBase:window.OWNLYBIZ_API_URL}));
  if (route.page==='signup') cleanups.push(mountPublicSignup(root,{url}));
  if (route.page==='home') {
    cleanups.push(mountDemo(root));
    const form=byId('ob-home-trial-form');
    const available=!!ui && ui.valid(offer) && !ui.unavailable(offer) && offer.signup_available===true;
    const applying=offer && offer.signup_requires_approval===true;
    const button=form.querySelector('button');
    button.textContent=applying?'Apply to join':'Start Free Trial';button.disabled=!available;
    form.querySelector('.ob-home-trial-note').textContent=!available?'Current signup availability could not be confirmed. Review the pricing page before continuing.':applying?'Apply first. After approval, choose and activate your plan. No card needed to apply.':ui.trialDescription(offer)+' Payment fees apply.';
    listen(form,'submit',event=>{
      event.preventDefault();if (!available) return;
      const input=byId('ob-home-trial-email');if (!input.reportValidity()) return;
      const entry={email:input.value.trim(),marketing:byId('ob-home-marketing').checked};
      try { sessionStorage.setItem('ob_signup_entry_v1',JSON.stringify(entry)); } catch (_) {}
      const target=new URL(campaignLink('/signup',location.href),location.origin);
      if (navigate) navigate(target);else location.assign(target.pathname+target.search);
    });
  }
  listen(root,'click',event=>{
    const interval=event.target.closest('[data-ob-offer-interval]');
    if (interval && ['home','pricing'].includes(route.page) && ui) {
      const target=route.page==='home'?byId('ob-marketing-home-offer'):byId('mkt-page-pricing');
      const rendered=inertOffer(ui.render(offer,route.page,interval.dataset.obOfferInterval==='annual'?'annual':'monthly'));
      target.innerHTML=route.page==='home'?'<div class="section-inner">'+rendered+'</div>':rendered;
      document.dispatchEvent(new Event('ob:marketing-links-ready'));
      target.querySelector('[data-ob-offer-interval][aria-pressed="true"]')?.focus({preventScroll:true});
    }
    if (event.target.closest('[data-ob-offer-retry]')) location.reload();
    if (event.target.closest('[data-ob-cookie-preferences]') && typeof window.obOpenConsentManager==='function') {
      event.preventDefault();window.obOpenConsentManager();
    }
  });
  if (route.page==='contact') {
    const button=byId('mkt-contact-btn'),statusNode=byId('mkt-contact-status');
    const disclosure=byId('mkt-support-ai-disclosure');
    cleanups.push(window.OBSupportSubmission.mountDisclosure(disclosure));
    const value=id=>byId('mkt-contact-'+id).value.trim();
    function status(message,ok) {
      if (signal.aborted) return;
      statusNode.textContent=message;statusNode.style.display='block';statusNode.style.color=ok?'#166534':'#b91c1c';
      button.disabled=false;button.textContent='Send Message →';
    }
    listen(button,'click',async()=>{
      if (button.disabled) return;
      const payload={name:value('name'),email:value('email'),subject:value('subject'),message:value('message')};
      Object.assign(payload,window.OBSupportSubmission.preference(disclosure));
      if (!payload.name || !payload.email || !payload.message) return status('Please add your name, email, and message.',false);
      button.disabled=true;button.textContent='Sending...';
      try {
        const data=await window.OBSupportSubmission.send('contact',payload,async headers=>{
          const response=await fetch(String(window.OWNLYBIZ_API_URL).replace(/\/+$/,'')+'/api/marketing/contact',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
          const reply=await response.json();if (!response.ok) throw new Error(reply.error||'Failed to send');return reply;
        });
        if (signal.aborted) return;
        status(data.message||'Message sent. We will get back to you soon.',true);
        for (const field of ['name','email','subject','message']) byId('mkt-contact-'+field).value='';
      } catch (error) { if (!signal.aborted) status(error.message||'Network error',false); }
    });
  }
  return ()=>{owned.abort();for (const cleanup of cleanups.reverse()) if (typeof cleanup==='function') cleanup();};
}
