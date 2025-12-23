import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
    apiKey: "AIzaSyD7FwQZspQNYZmNlQv8oNglccBXHmduW5w",
    authDomain: "sistema-do-salao.firebaseapp.com",
    projectId: "sistema-do-salao",
    storageBucket: "sistema-do-salao.firebasestorage.app",
    messagingSenderId: "395887083088",
    appId: "1:395887083088:web:3a41fd836cc59a976ddb55"
};

// Initialize Firebase only if it hasn't been initialized already
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
export const appId = typeof window !== 'undefined' && window?.ENV_APP_ID
  ? window.ENV_APP_ID
  : (process.env.NEXT_PUBLIC_APP_ID || 'default-app-id');
