import { initializeApp } from "firebase/app";
import { 
  getFirestore, 
  collection, 
  addDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  orderBy, 
  onSnapshot 
} from "firebase/firestore";

// We can read directly from our generated applet config
const firebaseConfig = {
  apiKey: "AIzaSyCdNBpyTlrvM1k2FfMs0Q6iduBYioEfYeE",
  authDomain: "crucial-geode-1xhgq.firebaseapp.com",
  projectId: "crucial-geode-1xhgq",
  storageBucket: "crucial-geode-1xhgq.firebasestorage.app",
  messagingSenderId: "923615313379",
  appId: "1:923615313379:web:232335d95998ed15adf4d6"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Collection Reference
export const tradesCollection = collection(db, "trades");

export {
  collection,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  onSnapshot
};
