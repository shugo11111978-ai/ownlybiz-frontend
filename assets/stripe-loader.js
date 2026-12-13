// Shared lazy Stripe loader. No SDK request until obEnsureStripe is called.
  (function(){
    var stripeLoadPromise = null;
    window.obEnsureStripe = function(){
      if(typeof window.Stripe === 'function') return Promise.resolve(window.Stripe);
      if(stripeLoadPromise) return stripeLoadPromise;
      stripeLoadPromise = new Promise(function(resolve,reject){
        var script = document.getElementById('ob-stripe-js');
        function ready(){
          if(typeof window.Stripe === 'function') resolve(window.Stripe);
          else {
            if(script.parentNode) script.parentNode.removeChild(script);
            stripeLoadPromise = null;
            reject(new Error('Secure payment form failed to load. Please try again.'));
          }
        }
        function failed(){
          if(script.parentNode) script.parentNode.removeChild(script);
          stripeLoadPromise = null;
          reject(new Error('Secure payment form failed to load. Please check your connection and try again.'));
        }
        if(script){
          script.addEventListener('load',ready,{once:true});
          script.addEventListener('error',failed,{once:true});
          return;
        }
        script = document.createElement('script');
        script.id = 'ob-stripe-js';
        script.src = 'https://js.stripe.com/endive/stripe.js';
        script.async = true;
        script.addEventListener('load',ready,{once:true});
        script.addEventListener('error',failed,{once:true});
        document.head.appendChild(script);
      });
      return stripeLoadPromise;
    };
  })();
