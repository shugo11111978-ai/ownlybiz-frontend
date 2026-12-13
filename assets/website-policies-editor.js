(function(root){
  'use strict';
  var keys=['terms','refunds','privacy'],host=null,fields={},ack=null,ackRow=null,onChange=function(){},baseline={},confirmationRequested=false;
  var token='expert_policy_responsibility_v1';
  function fieldText(value){return String(value || '').replace(/\r\n?/g,'\n').trim();}
  function make(tag,text,className){var node=document.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node;}
  function read(){
    if(!host)return null;
    var result={};
    keys.forEach(function(key){
      var current=fieldText(fields[key].value);
      result[key]=current===fieldText(baseline[key])?baseline[key]:current;
    });
    return result;
  }
  function requiresAck(){
    var next=read();
    return !!next && keys.some(function(key){return !!fieldText(next[key]);}) &&
      (confirmationRequested || keys.some(function(key){return next[key]!==baseline[key];}));
  }
  function update(){if(!host)return;keys.forEach(function(key){fields[key]._state.textContent=fields[key].value.trim()?'With your additions':'Ownlybiz default';});ackRow.hidden=!requiresAck();}
  function mount(element,changed){
    if(!element)return;if(host===element){if(typeof changed==='function')onChange=changed;return;}
    host=element;onChange=typeof changed==='function'?changed:function(){};fields={};host.replaceChildren();host.classList.add('ob-website-policies');
    host.append(make('h3','Website policies'),make('p','Use the Ownlybiz defaults, or add details about your business. Standard platform, payment and refund terms stay in place.'));
    [['terms','Client terms','Additional details about your services.'],['refunds','Refunds and cancellations','Additional cancellation instructions or a more generous policy.'],['privacy','Privacy notice','Explain how your business uses client information.']].forEach(function(spec){
      var row=make('section',null,'ob-wp-field'),label=make('label',spec[1]),state=make('span','Ownlybiz default','ob-wp-state'),input=make('textarea'),help=make('p',spec[2]+' Leave blank to use the standard policy.'),reset=make('button','Use Ownlybiz default','ob-wp-reset');
      input.id='ob-wp-'+spec[0];input.maxLength=5000;input.rows=4;input.placeholder='Optional details from your business';label.htmlFor=input.id;help.id=input.id+'-help';input.setAttribute('aria-describedby',help.id);input._state=state;fields[spec[0]]=input;
      function edited(){ack.checked=false;update();onChange();}
      input.addEventListener('input',edited);reset.type='button';reset.addEventListener('click',function(){input.value='';edited();input.focus();});row.append(label,state,help,input,reset);host.append(row);
    });
    ackRow=make('label',null,'ob-wp-ack');ack=make('input');ack.type='checkbox';ack.id='ob-wp-responsibility';ackRow.append(ack,document.createTextNode('I have reviewed my additions and am responsible for keeping them accurate and appropriate for my business. They do not override applicable rights or the standard platform and payment terms.'));ack.addEventListener('change',onChange);host.append(ackRow);fill(baseline);
  }
  function setSaved(value){
    baseline={};
    keys.forEach(function(key){baseline[key]=String(value && value[key] || '');});
    confirmationRequested=false;
    update();
  }
  function fill(value){setSaved(value);if(!host)return;keys.forEach(function(key){fields[key].value=baseline[key];});ack.checked=false;update();}
  function requestConfirmation(){confirmationRequested=true;ack.checked=false;update();}
  function validate(){
    var next=read();
    var tooLong=next && keys.find(function(key){return next[key]!==baseline[key] && next[key].length>5000;});
    if(tooLong){fields[tooLong].focus();return 'Shorten your edited policy note to 5,000 characters before saving.';}
    if(requiresAck()&&!ack.checked){ackRow.hidden=false;ack.focus();return 'Confirm responsibility for your policy additions before saving.';}
    return '';
  }
  function acknowledgement(){return requiresAck()&&ack.checked?token:undefined;}
  root.OBWebsitePoliciesEditor={mount:mount,fill:fill,setSaved:setSaved,read:read,validate:validate,acknowledgement:acknowledgement,requestConfirmation:requestConfirmation};
})(window);
