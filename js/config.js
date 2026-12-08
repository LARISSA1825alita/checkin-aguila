/* =========================================================
   config.js – Proyecto de Firebase
   La apiKey web no es secreta: solo identifica el proyecto. Los datos
   los protegen las reglas (database.rules.json).
   La llave "adminsdk" NUNCA va en la app ni en el repositorio.
   ========================================================= */
var NUBE = {
  url: 'https://rondines-57659-default-rtdb.firebaseio.com/',
  apiKey: 'AIzaSyA2lEtq7cZzDKjjWMKsjKHlZPt4PzFeya0',
  dominio: 'checkin.app', // EMP001 entra como emp001@checkin.app
  auth: 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword',
  renovar: 'https://securetoken.googleapis.com/v1/token'
};
