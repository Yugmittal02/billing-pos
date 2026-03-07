import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
    apiKey: "AIzaSyAdkvl96Gez51pZxEbbZ1HzuBrlikkSfFA",
    authDomain: "billingsystem-c0310.firebaseapp.com",
    projectId: "billingsystem-c0310",
    storageBucket: "billingsystem-c0310.firebasestorage.app",
    messagingSenderId: "694898475808",
    appId: "1:694898475808:web:bdb6a8296425be98b34d45",
    measurementId: "G-CPMTQDQB8E"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
