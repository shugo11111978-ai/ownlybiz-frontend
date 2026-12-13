'use strict';

const crypto = require('node:crypto');
const BACKEND = (process.env.OWNLYBIZ_API_URL || process.env.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');
function header(req,name) {
  return typeof req.headers?.[name]==='string' ? req.headers[name].trim() : '';
}

module.exports = async function expertPrivacyRegion(req,res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  const fallback=(status=200)=>res.status(status).json({opt_in_required:true});
  if (req.method!=='GET') { res.setHeader('Allow','GET'); return fallback(405); }
  const host=header(req,'host').toLowerCase();
  const origin='https://'+host;
  const caller=header(req,'origin'), fetchSite=header(req,'sec-fetch-site');
  if (!/^[a-z0-9.-]+$/.test(host) || (caller && caller!==origin) || (fetchSite && !['none','same-origin'].includes(fetchSite))) return fallback(403);
  const secret=process.env.TRACKING_GEO_SIGNING_SECRET || '';
  if (process.env.VERCEL!=='1' || Buffer.byteLength(secret)<32) return fallback();

  try {
    const keys=new URL(req.url || '/',origin).searchParams.getAll('expert');
    if(keys.length!==1 || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(keys[0])) return fallback();
    const slug=keys[0];
    const geo=header(req,'x-vercel-ip-country').toUpperCase();
    const region=header(req,'x-vercel-ip-country-region').toUpperCase().replace(/^US-/,'');
    const country=/^[A-Z]{2}$/.test(geo) ? geo : '';
    const state=country==='US' && /^[A-Z]{2}$/.test(region) ? region : '';
    const expires_at=Math.floor(Date.now()/1000)+60;
    const signature=crypto.createHmac('sha256',secret).update(JSON.stringify(['expert-region-v2',origin,slug,country,state,expires_at])).digest('base64url');
    const response=await fetch(BACKEND+'/api/analytics/expert-region',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({origin,slug,country,state,expires_at,signature}),
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500),
    });
    if(!response.ok) return fallback();
    const decision=await response.json();
    if(!['off','automatic'].includes(decision.effective_mode) || !/^[a-f0-9]{64}$/.test(decision.policy_revision) || typeof decision.opt_in_required!=='boolean') return fallback();
    const result={effective_mode:decision.effective_mode,policy_revision:decision.policy_revision,opt_in_required:decision.opt_in_required};
    if(result.effective_mode==='automatic' && !result.opt_in_required) {
      if(!Number.isSafeInteger(decision.expires_at) || decision.expires_at<=Date.now()/1000 ||
        !/^\d{10}\.[a-zA-Z0-9_-]{43}$/.test(decision.region_token) || decision.region_token.split('.')[0]!==String(decision.expires_at)) return fallback();
      result.region_token=decision.region_token;
      result.expires_at=decision.expires_at;
    }
    return res.status(200).json(result);
  } catch (_) { return fallback(); }
};
