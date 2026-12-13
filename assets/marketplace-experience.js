(function(root){
  'use strict';
  function node(tag,text,cls){var value=document.createElement(tag);if(text!=null)value.textContent=text;if(cls)value.className=cls;return value;}
  function button(text,action){var value=node('button',text,'ob-mp-btn secondary');value.type='button';value.addEventListener('click',action);return value;}
  function mountSetup(host,api,isCurrent,navigate){
    var version=(Number(host.dataset.setupVersion)||0)+1;host.dataset.setupVersion=String(version);
    function current(){return host.isConnected&&isCurrent()&&Number(host.dataset.setupVersion)===version;}
    host.replaceChildren(node('h2','Your marketplace setup'),node('p','Checking your saved setup…'));
    api('/marketplace-experience/setup').then(function(data){
      if(!current())return;
      var status=node('p',data.completed+' of '+data.total+' steps complete · '+(data.mode==='live'?'Live payments':'Test payments'),'ob-mp-setup-progress');status.setAttribute('role','status');
      host.replaceChildren(node('h2','Your marketplace setup'),node('p','Continue where you left off. Existing website and payment setup count automatically. This checklist never changes settings or sends money.'),status);
      var list=node('ol',null,'ob-mp-setup-list');
      data.steps.forEach(function(step){var item=node('li',null,step.complete?'is-complete':'');item.append(node('strong',(step.complete?'Complete · ':'')+step.label),node('p',step.detail));item.append(button(step.complete?'Review':'Continue',function(){if(current())navigate(step.action);}));list.append(item);});
      host.append(list,button('Refresh setup',function(){mountSetup(host,api,isCurrent,navigate);}));
    }).catch(function(error){if(current())host.replaceChildren(node('h2','Your marketplace setup'),node('p',error.message||'Setup information is unavailable. Please retry.','ob-mp-experience-error'),button('Try again',function(){mountSetup(host,api,isCurrent,navigate);}));});
  }
  function mountReviews(host,api,expertId,readerId){
    var key=expertId+':'+readerId;if(host.dataset.reviewKey===key)return;host.dataset.reviewKey=key;
    function current(){return host.isConnected&&host.dataset.reviewKey===key;}
    host.replaceChildren(node('h3','Verified reader reviews'),node('p','Loading feedback for this reader…'));
    api('/marketplace-experience/readers/'+encodeURIComponent(readerId)+'/reviews?expert_id='+encodeURIComponent(expertId)).then(function(data){
      if(!current())return;host.replaceChildren(node('h3','Verified reviews for '+data.reader_name),node('p',data.review_count?data.rating.toFixed(1)+' out of 5 · '+data.review_count+' verified session reviews':'No published verified session reviews yet.'));
      if(!data.reviews.length)return;
      var label=node('label','Filter these recent reviews '),filter=node('select');[['','All ratings'],['5','5 stars'],['4','4 stars'],['3','3 stars'],['2','2 stars'],['1','1 star']].forEach(function(pair){var option=node('option',pair[1]);option.value=pair[0];filter.append(option);});label.append(filter);host.append(label,node('p','Showing up to 20 recent published reviews from completed sessions with this reader.'));
      var list=node('div',null,'ob-mp-review-list');host.append(list);
      function render(){list.replaceChildren();var reviews=data.reviews.filter(function(review){return !filter.value||Number(review.rating)===Number(filter.value);});if(!reviews.length)list.append(node('p','No recent reviews match this rating.'));reviews.forEach(function(review){var card=node('article',null,'ob-mp-review');card.append(node('strong',review.rating+' / 5 · '+review.reviewer_name),node('p','Session with '+review.reader_name),node('p',review.comment||'Rating without a written comment.'));if(review.expert_reply)card.append(node('strong','Business reply'),node('p',review.expert_reply));list.append(card);});}filter.addEventListener('change',render);render();
    }).catch(function(error){if(!current())return;host.replaceChildren(node('h3','Verified reader reviews'),node('p',error.message||'Reviews are unavailable.','ob-mp-experience-error'),button('Try again',function(){delete host.dataset.reviewKey;mountReviews(host,api,expertId,readerId);}));});
  }
  root.OB_MARKETPLACE_EXPERIENCE={mountSetup:mountSetup,mountReviews:mountReviews};
  if(root.obMountReaderReviews)root.obMountReaderReviews();
})(window);
