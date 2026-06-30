import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

// Firebase Configuration from firebase-applet-config.json
const firebaseConfig = {
  projectId: "vernal-day-x2t1j",
  appId: "1:295545093080:web:872b78de8beba6a10790ad",
  apiKey: "AIzaSyDdiNsjphL1R5YD-EbmCrlf8ujT6vV7a0s",
  authDomain: "vernal-day-x2t1j.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-echocity-efb4d766-b1d2-4b5c-ae8a-0f0adfd0ca5b",
  storageBucket: "vernal-day-x2t1j.firebasestorage.app",
  messagingSenderId: "295545093080"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, 'ai-studio-echocity-efb4d766-b1d2-4b5c-ae8a-0f0adfd0ca5b');

