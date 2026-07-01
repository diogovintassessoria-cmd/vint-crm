import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyAb4O_bGCRl08KPFxhsv53cjnotCpyrOeI",
  authDomain: "vint-pagamentos.firebaseapp.com",
  projectId: "vint-pagamentos",
  storageBucket: "vint-pagamentos.firebasestorage.app",
  messagingSenderId: "552607169011",
  appId: "1:552607169011:web:e9c1a2c4bf6eae1006fa86",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const storage = getStorage(app);
