import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

// même config que les fichiers firebase.js des jeux (Firebase renvoie alors la même app)
const app = initializeApp({
  apiKey: "AIzaSyDzr6kJXaiK5bVynrHxgsb8NCszvzm8hBM",
  authDomain: "bingo-tn.firebaseapp.com",
  databaseURL: "https://bingo-tn-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "bingo-tn",
  storageBucket: "bingo-tn.firebasestorage.app",
  messagingSenderId: "475648910930",
  appId: "1:475648910930:web:7c4af0e33aea71733ba18b",
});

export const auth = getAuth(app);
export const db = getDatabase(app);

/** Compte complet : pas anonyme, et email confirmé (ou Google). */
export const isVerified = (user) =>
  !!user && !user.isAnonymous &&
  (user.emailVerified || user.providerData.some((p) => p.providerId === "google.com"));
