// auth-modal.js — Firebase email/password + Google authentication modal

function openAuthModal() {
  document.getElementById('auth-modal').style.display = 'flex';
  switchAuthTab('signin');
  // Clear any previous errors
  document.getElementById('auth-signin-error').textContent = '';
  document.getElementById('auth-signup-error').textContent = '';
  document.getElementById('auth-forgot-msg').textContent = '';
}

function closeAuthModal() {
  document.getElementById('auth-modal').style.display = 'none';
}

function switchAuthTab(tab) {
  const signinTab  = document.getElementById('auth-signin-tab');
  const signupTab  = document.getElementById('auth-signup-tab');
  const tabs       = document.querySelectorAll('.auth-tab');
  signinTab.style.display = tab === 'signin' ? '' : 'none';
  signupTab.style.display = tab === 'signup' ? '' : 'none';
  tabs.forEach((t, i) => t.classList.toggle('active', (i === 0) === (tab === 'signin')));
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  const show  = input.type === 'password';
  input.type  = show ? 'text' : 'password';
  btn.textContent = show ? 'Hide' : 'Show';
}

function updatePasswordStrength(val) {
  const el = document.getElementById('auth-pw-strength');
  if (!el) return;
  let label, cls;
  if (val.length === 0)      { el.textContent = ''; el.className = ''; return; }
  if (val.length < 8)        { label = 'Weak';   cls = 'pw-weak'; }
  else if (!/[0-9\W]/.test(val)) { label = 'Fair'; cls = 'pw-fair'; }
  else                       { label = 'Strong'; cls = 'pw-strong'; }
  el.textContent = label;
  el.className   = 'auth-pw-strength-bar ' + cls;
}

function _authErrorMessage(err) {
  switch (err.code) {
    case 'auth/email-already-in-use':  return 'An account with this email already exists';
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-credential':    return 'Incorrect email or password';
    case 'auth/weak-password':         return 'Password must be at least 6 characters';
    case 'auth/invalid-email':         return 'Please enter a valid email address';
    default:                           return err.message;
  }
}

async function _createUserDoc(user) {
  if (!_db) return;
  const ref = _db.collection('users').doc(user.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      displayName: user.displayName || user.email || 'User',
      email:       user.email || '',
      createdAt:   firebase.firestore.FieldValue.serverTimestamp(),
      preferences: {},
    });
  }
}

async function handleEmailSignIn() {
  const email    = document.getElementById('signin-email').value.trim();
  const password = document.getElementById('signin-password').value;
  const errEl    = document.getElementById('auth-signin-error');
  errEl.textContent = '';
  if (!email || !password) { errEl.textContent = 'Please enter email and password.'; return; }
  try {
    await firebase.auth().signInWithEmailAndPassword(email, password);
    closeAuthModal();
  } catch (err) {
    errEl.textContent = _authErrorMessage(err);
  }
}

async function handleEmailSignUp() {
  const name     = document.getElementById('signup-name').value.trim();
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const confirm  = document.getElementById('signup-confirm').value;
  const errEl    = document.getElementById('auth-signup-error');
  errEl.textContent = '';
  if (!email || !password) { errEl.textContent = 'Please fill in all fields.'; return; }
  if (password !== confirm) { errEl.textContent = 'Passwords do not match.'; return; }
  if (password.length < 6)  { errEl.textContent = 'Password must be at least 6 characters.'; return; }
  try {
    const cred = await firebase.auth().createUserWithEmailAndPassword(email, password);
    if (name) await cred.user.updateProfile({ displayName: name });
    await _createUserDoc({ uid: cred.user.uid, displayName: name || email, email });
    closeAuthModal();
  } catch (err) {
    errEl.textContent = _authErrorMessage(err);
  }
}

async function handleGoogleSignIn() {
  const errEl = document.getElementById('auth-signin-error') || document.getElementById('auth-signup-error');
  try {
    const result = await firebase.auth().signInWithPopup(_googleProvider);
    await _createUserDoc(result.user);
    closeAuthModal();
  } catch (err) {
    if (errEl) errEl.textContent = _authErrorMessage(err);
  }
}

async function handleForgotPassword() {
  const email  = document.getElementById('signin-email').value.trim();
  const msgEl  = document.getElementById('auth-forgot-msg');
  const errEl  = document.getElementById('auth-signin-error');
  msgEl.textContent = '';
  errEl.textContent = '';
  if (!email) { errEl.textContent = 'Enter your email above first.'; return; }
  try {
    await firebase.auth().sendPasswordResetEmail(email);
    msgEl.textContent = 'Reset email sent — check your inbox.';
  } catch (err) {
    errEl.textContent = _authErrorMessage(err);
  }
}
