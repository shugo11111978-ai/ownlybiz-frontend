import * as signupPolicyModule from './signup-route-policy.js';
const signupPolicy=signupPolicyModule.default || globalThis.OB_SIGNUP_ROUTE_POLICY;
export const ROUTE_MEDIA='application/vnd.ownlybiz.public-route+json';
const campaign=/^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/;
export const normalizePath=path=>path.replace(/\/+$/,'')||'/';
export function eligiblePublicUrl(href,currentHref,paths) {
  try {
    const current=new URL(currentHref),url=new URL(href,current);
    if (!['http:','https:'].includes(url.protocol) || url.origin!==current.origin || url.username || url.password) return null;
    if (normalizePath(url.pathname)==='/signup') {
      if (!signupPolicy.eligible(url.searchParams)) return null;
    } else if ([...url.searchParams.keys()].some(key=>!campaign.test(key))) return null;
    if (!paths.has(normalizePath(url.pathname))) return null;
    return url;
  } catch (_) {return null;}
}
export function ordinaryLinkClick(event,link) {
  return event.button===0 && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
    !link.hasAttribute('download') && (!link.getAttribute('target') || link.getAttribute('target').toLowerCase()==='_self') &&
    !link.hasAttribute('ping') && !link.hasAttribute('data-native-navigation');
}
export function validRoute(route,path) {
  return !!route && route.path===path && ['home','how','features','pricing','experts','contact','blog','legal','login','signup'].includes(route.page) &&
    ['content','title','description','canonical','robots','image','type','twitterCard'].every(key=>typeof route[key]==='string') &&
    route.canonical.startsWith('https://ownlybiz.com/') && route.content.length<500000 &&
    !/<script\b|\son[a-z]+\s*=|\b(?:href|src)\s*=\s*["']?\s*javascript:/i.test(route.content);
}
