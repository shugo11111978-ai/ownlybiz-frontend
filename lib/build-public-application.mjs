import {createHash} from 'node:crypto';
import {elementRange} from './build-expert-shell.mjs';
import {signupFragment} from './build-signup-shell.mjs';
const digest = value => createHash('sha256').update(value).digest('hex');
const element = (source, id) => { const r=elementRange(source,id);return source.slice(r.start,r.end); };

// One authored layout, one inert fragment per core route. This is build-time
// extraction, never a browser extraction/evaluation of downloaded application JS.
export function buildPublicApplication(source, documents) {
  const files=new Map(), templates={};
  const features=documents.get('data/features-public.html');
  const themeBootstrap=source.match(/<script id="ownlybiz-ui-theme-bootstrap">[\s\S]*?<\/script>/)?.[0];
  if(!themeBootstrap)throw new Error('Account theme bootstrap missing');
  let login=element(source,'mkt-page-login').replace('class="mkt-page"','class="mkt-page active"')
    .replace(/ onsubmit="event.preventDefault\(\);handleMarketingLogin\(\)"/,'');
  if (/\son[a-z]+\s*=/.test(login)) throw new Error('Login has unresolved inline handlers');
  documents.set('data/login-public.html', features.replace(element(features,'mkt-page-features'),login)
    .replace('data-ob-features-public="1"','data-ob-login-public="1"')
    .replace(/<title>[\s\S]*?<\/title>/,'<title>Sign in - Ownlybiz</title>'));
  documents.set('data/signup-public.html', features.replace(element(features,'mkt-page-features'),signupFragment(source))
    .replace('data-ob-features-public="1"','data-ob-signup-public="1"')
    .replace('body class="ownly-ready"','body class="ownly-ready ob-signup-route"')
    .replace(/<title>[\s\S]*?<\/title>/,'<title>Create your account - Ownlybiz</title>'));
  const styles=['marketing-demo','subscription-offer','international-payment-fees','signup-experience','public-application'];
  const scripts=['international-direct-payment-terms','payment-country-policy','subscription-offer'];
  for (const page of ['home','how','features','pricing','experts','contact','blog','legal','login','signup']) {
    const file=`data/${page}-public.html`;
    let html=documents.get(file);
    html=html.replace('<head>','<head>\n'+themeBootstrap);
    const content=element(html,'mkt-page-'+(page==='legal'?'home':page));
    templates[page]=content;
    html=html.replace(content,`<main id="ob-public-route" tabindex="-1"><!--OB_PUBLIC_ROUTE_START-->${content}<!--OB_PUBLIC_ROUTE_END--></main>`);
    html=html.replace(/<script\b[^>]*src="\/assets\/(?:home-public|marketing-public|marketing-demo)\.js"[^>]*><\/script>\s*/g,'');
    // Every core route has the same dependencies at the initial load. These are
    // public controllers/shared auth only; no dashboard bundle is imported.
    const pageStyles=page==='login'?[...styles,'workspace-loading']:styles;
    const resources=[...pageStyles.map(name=>`<link rel="stylesheet" href="/assets/${name}.css">`),
      ...scripts.map(name=>`<script defer src="/assets/${name}.js"></script>`),
      '<script type="module" src="/assets/public-router.mjs"></script>'];
    for (const resource of resources) html=html.replace(resource+'\n','').replace(resource,'');
    html=html.replace('</head>',resources.join('\n')+'\n</head>');
    html=html.replace('</head>','<!--OB_PUBLIC_APPLICATION_DATA-->\n</head>');
    files.set(file,html);
  }
  files.set('data/public-route-templates.json',JSON.stringify({version:1,templates})+'\n');
  files.set('data/public-application-build.json',JSON.stringify({version:1,sourceSha256:digest(source),routes:Object.keys(templates),templatesSha256:digest(files.get('data/public-route-templates.json'))},null,2)+'\n');
  return {files};
}
