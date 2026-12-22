import fr from '../../locales/fr.js';
import en from '../../locales/en.js';

var catalogs = { fr: fr, en: en };
var currentLang = 'fr';

export function initI18n(lang) {
  if (catalogs[lang]) {
    currentLang = lang;
  } else {
    currentLang = 'fr';
  }
  document.documentElement.lang = currentLang;
  return currentLang;
}

export function setLang(lang) {
  return initI18n(lang);
}

export function getLang() {
  return currentLang;
}

export function t(key, vars) {
  var dict = catalogs[currentLang] || catalogs.fr;
  var text = dict[key];

  if (text === undefined) {
    text = catalogs.fr[key];
  }
  if (text === undefined) {
    text = key;
  }

  if (vars) {
    var names = Object.keys(vars);
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      text = text.split('{' + name + '}').join(String(vars[name]));
    }
  }

  return text;
}
