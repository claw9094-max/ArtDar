/* PREVIEW BUILD ONLY. This file is read by build.py when PREVIEW=1 and by nothing else, so a
   production bundle never contains the string below. The switch it flips is bound to the
   hostname: it is dead on the production host even if someone pastes the file into a console. */
(function(){
  var host = location.hostname;
  var onPreview = /\.artdar\.pages\.dev$/.test(host) && host !== 'artdar.pages.dev';
  if (!onPreview) return;
  window.__PREVIEW_BYPASS__ = true;
  var realSignIn = Session.signIn.bind(Session);
  Session.signIn = function(){
    if (!onPreview) return realSignIn();
    var self = this;
    self.state = 'signing'; self.refused = false; self.lastError = '';
    try { render(); } catch(e){}
    return fetch('/api/auth/preview', { method: 'POST' })
      .then(function(r){ return r.json(); })
      .then(function(j){
        if (!j || !j.sid) throw new Error('preview_signin_failed');
        self.setSid(j.sid);
        self.state = 'ready'; self.localOnly = false;
        try { save(true); } catch(e){}
        try { render(); } catch(e){}
        try { FirstPass.begin(); } catch(e){}
      })
      .catch(function(e){
        self.state = 'signedout'; self.refused = true;
        self.lastError = String((e && e.message) || e);
        try { render(); } catch(_){}
      });
  };
})();
