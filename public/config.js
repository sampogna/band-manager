// 1) Cole aqui o firebaseConfig do seu app web
//    (Console do Firebase > Configurações do projeto > Seus apps > App da Web).
//    Esses valores não são segredo: quem protege os dados são as regras em firestore.rules.
export const firebaseConfig = {
  apiKey: "COLE_AQUI",
  authDomain: "SEU-PROJETO.firebaseapp.com",
  projectId: "SEU-PROJETO",
  storageBucket: "SEU-PROJETO.appspot.com",
  messagingSenderId: "000000000000",
  appId: "COLE_AQUI"
};

// 2) E-mail Google de cada integrante, em minúsculas.
//    Mantenha esta lista igual à função band() em firestore.rules.
//    A ordem aqui é a ordem das colunas no app.
export const MEMBERS = {
  "Alexandre": "email-do-alexandre@gmail.com",
  "Rafa": "email-do-rafa@gmail.com",
  "Arthuro": "email-do-arthuro@gmail.com",
  "Luiz": "email-do-luiz@gmail.com"
};
