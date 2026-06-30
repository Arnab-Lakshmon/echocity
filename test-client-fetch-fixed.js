import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc } from "firebase/firestore";

const firebaseConfig = {
  projectId: "vernal-day-x2t1j",
  appId: "1:295545093080:web:872b78de8beba6a10790ad",
  apiKey: "AIzaSyDdiNsjphL1R5YD-EbmCrlf8ujT6vV7a0s",
  authDomain: "vernal-day-x2t1j.firebaseapp.com",
  storageBucket: "vernal-day-x2t1j.firebasestorage.app",
  messagingSenderId: "295545093080"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, "ai-studio-echocity-efb4d766-b1d2-4b5c-ae8a-0f0adfd0ca5b");

async function main() {
  const docRef = doc(db, "reports", "rep-388249");
  try {
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      console.log("CLIENT FETCH DOCUMENT FOUND:");
      console.log(JSON.stringify(docSnap.data(), null, 2));
    } else {
      console.log("CLIENT FETCH: DOCUMENT NOT FOUND!");
    }
  } catch (error) {
    console.error("Client fetch failed:", error);
  }
  process.exit(0);
}

main().catch(console.error);
