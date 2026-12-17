/** Lecture/écriture de fichiers locaux (jamais fetch). */
export function readTextFile(file) {
  if (!file) return Promise.reject(new Error('Aucun fichier'));
  if (typeof file.text === 'function') return file.text();
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result || '')); };
    reader.onerror = function () { reject(reader.error); };
    reader.readAsText(file);
  });
}

export function download(name, text, mime) {
  var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}
