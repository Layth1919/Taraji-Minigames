import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithPopup,
  GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, signOut,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, get, set } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { auth, db, isVerified } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const USERNAME = /^[a-z0-9_]{3,20}$/;
let busy = false;   // pendant l'inscription, on attend avant de changer d'écran

const MESSAGES = {
  "auth/invalid-credential": "Wrong username/email or password.",
  "auth/wrong-password": "Wrong username/email or password.",
  "auth/user-not-found": "Wrong username/email or password.",
  "auth/email-already-in-use": "This email already has an account. Log in or use Google.",
  "auth/weak-password": "Password must be at least 6 characters.",
  "auth/invalid-email": "This email is not valid.",
  "auth/popup-closed-by-user": "Google sign-in was cancelled.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and retry.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes.",
  "auth/network-request-failed": "No connection.",
};

const say = (text) => { $("message").textContent = text; };
const fail = (e) => { console.error(e); say(MESSAGES[e.code] || e.message || "Something went wrong."); };

function show(view) {
  document.querySelectorAll("[data-view]").forEach((n) => { n.hidden = n.dataset.view !== view; });
}

function goNext() {
  const home = new URL("index.html", location.href);
  let target = home;
  try {
    const next = new URL(new URLSearchParams(location.search).get("next") || home, location.href);
    // jamais de redirection hors du site
    if (next.origin === location.origin && /^https?:$/.test(next.protocol) && !next.pathname.endsWith("login.html")) target = next;
  } catch (e) { /* next invalide : accueil */ }
  location.replace(target);
}

/** Décide quel écran afficher selon l'état du compte. */
async function route(user) {
  if (!user || user.isAnonymous) return show("login");
  if (!isVerified(user)) {
    $("verify-email").textContent = user.email;
    return show("verify");
  }
  try {
    if ((await get(ref(db, "users/" + user.uid + "/username"))).exists()) return goNext();
    show("username");
  } catch (e) { fail(e); }
}

function cleanUsername(value) {
  const name = value.trim();
  if (!USERNAME.test(name.toLowerCase())) throw new Error("Username: 3 to 20 letters, numbers or _.");
  return name;
}

async function isTaken(name) {
  return (await get(ref(db, "usernames/" + name.toLowerCase()))).exists();
}

async function claimUsername(user, name) {
  const entry = { uid: user.uid };
  // l'email sert seulement à se connecter avec username + mot de passe
  if (user.providerData.some((p) => p.providerId === "password")) entry.email = user.email;
  try {
    await set(ref(db, "usernames/" + name.toLowerCase()), entry);
  } catch (e) {
    if (await isTaken(name)) throw new Error("This username is taken.");
    throw e;
  }
  await set(ref(db, "users/" + user.uid + "/username"), name);
}

function onSubmit(id, action) {
  $(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.target.querySelector("button[type=submit]");
    button.disabled = true;
    say("");
    try { await action(event.target.elements); } catch (e) { fail(e); }
    button.disabled = false;
  });
}

onSubmit("login-form", async ({ login, password }) => {
  let email = login.value.trim();
  if (!email.includes("@")) {
    const key = email.toLowerCase();
    const entry = USERNAME.test(key) ? (await get(ref(db, "usernames/" + key))).val() : null;
    if (!entry || !entry.email) throw { code: "auth/invalid-credential" };
    email = entry.email;
  }
  await signInWithEmailAndPassword(auth, email, password.value);
});

onSubmit("signup-form", async ({ username, email, password }) => {
  const name = cleanUsername(username.value);
  if (await isTaken(name)) throw new Error("This username is taken.");
  busy = true;
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email.value.trim(), password.value);
    await claimUsername(user, name);
    await sendEmailVerification(user);
    say("Confirmation email sent. Check your inbox and spam folder.");
  } finally {
    busy = false;
    if (auth.currentUser) await route(auth.currentUser);
  }
});

onSubmit("username-form", async ({ username }) => {
  await claimUsername(auth.currentUser, cleanUsername(username.value));
  goNext();
});

$("google").addEventListener("click", async () => {
  say("");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  // Firebase rattache Google au compte existant qui a le même email
  try { await signInWithPopup(auth, provider); } catch (e) { fail(e); }
});

$("forgot").addEventListener("click", async () => {
  const email = $("login-form").elements.login.value.trim();
  if (!email.includes("@")) return say("Type your email in the first field, then click again.");
  try {
    await sendPasswordResetEmail(auth, email);
    say("If an account exists, a reset email is on its way.");
  } catch (e) { fail(e); }
});

$("verified").addEventListener("click", async () => {
  try {
    await auth.currentUser.reload();
    if (!auth.currentUser.emailVerified) return say("Not confirmed yet. Click the link in the email first.");
    await auth.currentUser.getIdToken(true);
    say("");
    await route(auth.currentUser);
  } catch (e) { fail(e); }
});

$("resend").addEventListener("click", async () => {
  try { await sendEmailVerification(auth.currentUser); say("Email sent again."); } catch (e) { fail(e); }
});

document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { say(""); show(b.dataset.show); }));
document.querySelectorAll("[data-logout]").forEach((b) => b.addEventListener("click", () => { say(""); signOut(auth); }));

onAuthStateChanged(auth, (user) => { if (!busy) route(user); });
