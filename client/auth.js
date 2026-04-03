// auth.js — Google OAuth via Google Identity Services (GIS)
// Requires: GOOGLE_CLIENT_ID from config.js, GIS script loaded before use.

const Auth = (() => {
  let _token  = null;
  let _user   = null;
  let _client = null;

  // Call once on window load. Callbacks fire on sign-in / sign-out.
  function init({ onSignIn, onSignOut }) {
    if (STORAGE_PROVIDER === 'none') return;

    if (typeof google === 'undefined' || !google.accounts?.oauth2) {
      console.error('[Auth] Google Identity Services not loaded.');
      return;
    }

    _client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: [
        'https://www.googleapis.com/auth/drive.appdata',
        'https://www.googleapis.com/auth/userinfo.profile',
      ].join(' '),
      callback: async (resp) => {
        if (resp.error) {
          console.error('[Auth] Token error:', resp.error);
          return;
        }
        _token = resp.access_token;
        try {
          const r = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: 'Bearer ' + _token },
          });
          _user = await r.json();
        } catch (_) {
          _user = { name: 'User' };
        }
        onSignIn(_user);
      },
    });
  }

  function signIn() {
    _client?.requestAccessToken();
  }

  function signOut() {
    if (_token) google.accounts.oauth2.revoke(_token, () => {});
    _token = null;
    _user  = null;
  }

  function token()    { return _token; }
  function user()     { return _user; }
  function signedIn() { return !!_token; }

  return { init, signIn, signOut, token, user, signedIn };
})();
