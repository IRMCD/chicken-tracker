/*
 * The district's Firebase project. These values only name the project; they are not a password.
 * Who can read or change the data is decided by the security rules in Firestore.
 */
(function (root) {
  const config = {
    apiKey: 'AIzaSyBkSe3kvOsUnOf4ckW9ye1ZItjdoaLrF8E',
    authDomain: 'chicken-tracker-f5519.firebaseapp.com',
    projectId: 'chicken-tracker-f5519',
    storageBucket: 'chicken-tracker-f5519.firebasestorage.app',
    messagingSenderId: '545505628352',
    appId: '1:545505628352:web:b441c2a90f70c138e21d25',
  };
  if (typeof module === 'object' && module.exports) module.exports = config;
  else root.FIREBASE_CONFIG = config;
})(typeof self !== 'undefined' ? self : this);
