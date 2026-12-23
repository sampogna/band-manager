// O firebaseConfig não fica no repositório: o deploy gera public/firebase-config.js
// a partir do secret FIREBASE_WEB_CONFIG. Para rodar localmente, copie
// public/firebase-config.example.js para public/firebase-config.js e preencha.
// (Esses valores não protegem nada: quem protege os dados são as regras em firestore.rules.)
export { firebaseConfig } from "./firebase-config.js";

// E-mail Google de cada integrante, em minúsculas.
// Mantenha esta lista igual à função band() em firestore.rules.
// A ordem aqui é a ordem das colunas no app.
export const MEMBERS = {
  "Alexandre": "email-do-alexandre@gmail.com",
  "Rafa": "email-do-rafa@gmail.com",
  "Arthuro": "email-do-arthuro@gmail.com",
  "Luiz": "email-do-luiz@gmail.com"
};
