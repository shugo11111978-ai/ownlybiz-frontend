import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),presentation=require('../assets/subscription-offer.js');
// Reuse the public-offer contract shape; pricing is input, never recomputed here.
const offer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:4,currency:'usd',payout_scope:{business_countries:['US'],currency:'usd',card_countries:['US']},payment_fee_policy:{version:'ownly-payments-catalog-v1-r4',catalog_revision:4,currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30},plans:[['starter',39,351],['pro',99,891],['scale',159,1431]].map(([id,monthly_price,annual_price])=>({id,name:id[0].toUpperCase()+id.slice(1),description:'Software tools',monthly_price,annual_price,currency:'usd',offer_version:'subscription_v2',catalog_revision:4,features:['Website','Bookings'],quantities:{one_to_one_call_minutes:'unlimited',creation_ai_credits:id==='pro'?100:0},trial_quantities:{one_to_one_call_minutes:'unlimited',group_participant_minutes:id==='scale'?510:0,creation_ai_credits:0}})),comparison_rows:[{id:'one_to_one_call_minutes',label:'1:1 voice and video minutes per month',supports_unlimited:true,values:{starter:'unlimited',pro:'unlimited',scale:'unlimited'}},{label:'Creation credits',values:{starter:0,pro:100,scale:300}}]};
for(const cycle of ['monthly','annual']){
  const pricing=presentation.render(offer,'pricing',cycle);
  for(const id of ['starter','pro','scale'])assert.ok(pricing.includes('href="/signup?plan='+id+'&interval='+cycle+'&entry=pricing"'));
  assert.doesNotMatch(presentation.render(offer,'home',cycle),/entry=pricing/,'homepage CTAs keep their established entry');
  assert.doesNotMatch(presentation.render(offer,'choose',cycle),/entry=pricing/,'inline plan selection does not restart entry');
}
assert.match(presentation.render(offer,'pricing','annual'),/\$351/);assert.match(presentation.render(offer,'pricing','annual'),/\$891/);assert.match(presentation.render(offer,'pricing','annual'),/\$1,431/);
assert.doesNotMatch(presentation.render({...offer,signup_available:false},'pricing','annual'),/href="\/signup/,'closed signup remains closed');
console.log('PASS pricing CTA: all plans and cycles preserve selection, only pricing starts the short entry, annual catalog values unchanged, admission closure preserved.');
