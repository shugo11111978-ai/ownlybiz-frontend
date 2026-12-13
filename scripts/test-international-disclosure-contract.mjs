import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),frontend=require('../assets/payment-country-policy.js'),admin=require('../assets/admin-country-policy.js');
const backend=createRequire(new URL('../../backend-expert-subdomains-20260927/package.json',import.meta.url));
const service=backend('./lib/countryAdmissionService.js'),catalogPolicy=backend('./lib/commercialCatalogPolicy.js');
const initial=catalogPolicy.withInternationalDefaults(catalogPolicy.initial('test'));
const catalog=catalogPolicy.preview(initial,{expected_revision:0,changes:{international_direct_payment_fee:{basis_points:123,fixed_cents:11}}}).proposed;
const env={IS_STAGING:'true',INTERNATIONAL_DIRECT_PAYMENTS_ENABLED:'true'};
let checks=0;function check(value){assert(value);checks++;}
// Real backend pure projections, no service reads or provider calls. Values
// are intentionally synthetic; this does not approve or publish any rate.
for(const code of ['BE','CA','DE','NZ','GB','JP']){
 const value=service.feeDisclosure(code,catalog,undefined,{env});check(frontend.valid(value,code));check(value.charging_enabled);check(frontend.text(value,code).includes('1.23% + $0.11 USD'));check(!frontend.text(value,code).includes('4.5%'));check(frontend.expertText({country_policy:{code},fee_disclosure:value}).includes('not final expert proceeds'));
 const legacy=service.feeDisclosure(code,catalog,undefined,{env,directEligible:false});check(frontend.valid(legacy,code));check(!legacy.charging_enabled);check(!frontend.text(legacy,code).includes('1.23%'));check(frontend.text(legacy,code).includes('Existing payment arrangements are unchanged'));
 const configured=service.feeDisclosure(code,catalog,undefined,{env:{IS_STAGING:'true'}});check(frontend.valid(configured,code));check(!configured.charging_enabled);check(frontend.text(configured,code).includes('payment collection is not enabled'));
 const blocked=service.feeDisclosure(code,catalog,undefined,{env,countryEnabled:false});check(frontend.valid(blocked,code));check(!blocked.charging_enabled);
 const unpublished=service.feeDisclosure(code,initial,undefined,{env});check(frontend.valid(unpublished,code));check(!unpublished.charging_enabled);check(!frontend.text(unpublished,code).includes('1.23%'));
 const production=service.feeDisclosure(code,{...catalog,mode:'live'},undefined,{env:{IS_STAGING:'false',INTERNATIONAL_DIRECT_PAYMENTS_ENABLED:'true'}});check(frontend.valid(production,code));check(production.status==='unavailable');
}
const us=service.feeDisclosure('US',catalog,undefined,{env});check(frontend.valid(us,'US'));check(frontend.text(us,'US').includes('4.5% + $0.30'));check(!us.international_direct_disclosure);
const zero=catalogPolicy.preview(initial,{expected_revision:0,changes:{international_direct_payment_fee:{basis_points:0,fixed_cents:0}}}).proposed;check(frontend.text(service.feeDisclosure('CA',zero,undefined,{env}),'CA').includes('0% + $0.00 USD'));
const document={mode:'test',revision:4,countries:['US','BE','CA','DE','NZ','GB'].map(code=>({code,requested_enabled:true,stripe_confirmed:true}))};
const policy=service.createService({env,repository:{get:async()=>document},getCatalog:async()=>catalog,invalidate(){}});
const model=await policy.publicPolicy();check(admin.valid(model));check(model.catalog_revision===catalog.revision);check(model.international_charging_enabled);check(model.supported_countries.length===6);
const legacy=await policy.forExpert('CA',null);check(frontend.valid(legacy.fee_disclosure,'CA'));check(!legacy.fee_disclosure.charging_enabled);
const direct=await policy.forExpert('CA',null,{directEligible:true});check(frontend.valid(direct.fee_disclosure,'CA'));check(direct.fee_disclosure.charging_enabled);
console.log(JSON.stringify({status:'PASS',checks,scope:'Real backend country-disclosure projection and frontend presentation/admin validation',providerCalls:0,dbCalls:0}));
