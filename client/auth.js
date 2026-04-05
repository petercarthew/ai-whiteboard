// auth.js — Firebase Auth wrapper (replaces Google Identity Services)
// Legacy Auth.* interface preserved for compatibility.

const Auth = (() => {
  function init({ onSignIn, onSignOut }) {
    // Auth state is managed by onAuthStateChanged in init.js.
    // This stub exists so existing callsites don't break.
  }
  function signIn()   { openAuthModal(); }
  function signOut()  { firebase.auth().signOut(); }
  function signedIn() {
    const u = firebase.auth().currentUser;
    return !!(u && !u.isAnonymous);
  }
  function user()     { return firebase.auth().currentUser; }
  function token()    { return null; } // tokens obtained asynchronously via getIdToken()
  return { init, signIn, signOut, signedIn, user, token };
})();
