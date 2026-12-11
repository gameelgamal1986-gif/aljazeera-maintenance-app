import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import {
  initializeFirestore,
  persistentLocalCache
} from "firebase/firestore";

// إعدادات مشروع Firebase الحالي لشركة الجزيرة.
const firebaseConfig = {
  apiKey: "AIzaSyBPNkMCqJ1iuDwJXpvCXpM60_xmW-PcaKw",
  authDomain: "aljazeera-maintenance.firebaseapp.com",
  projectId: "aljazeera-maintenance",
  storageBucket: "aljazeera-maintenance.firebasestorage.app",
  messagingSenderId: "632421407368",
  appId: "1:632421407368:web:53da009c84c09abde91d3d",
  measurementId: "G-B5SXD1FSWB"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const adminUserCreationApp = initializeApp(firebaseConfig, "AljazeeraAdminUserCreation");
export const adminUserCreationAuth = getAuth(adminUserCreationApp);

// Firestore persistent cache enables offline reads and queued writes on this device.
export const storage = getStorage(app);

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({})
});
