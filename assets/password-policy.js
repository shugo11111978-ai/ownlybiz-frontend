(function(root){
  'use strict';
  // New-password rules only. Existing credentials remain valid for sign-in.
  function error(value){
    if(typeof value !== 'string' || Array.from(value).length < 15) return 'Use at least 15 characters. Try a unique passphrase of several words.';
    if(new TextEncoder().encode(value).length > 72) return 'This password is too long; use a shorter passphrase.';
    return '';
  }
  root.OBPasswordPolicy = Object.freeze({error:error,hint:'Use at least 15 characters. Try a unique passphrase of several words. Common or compromised passwords are not accepted.'});
})(window);
