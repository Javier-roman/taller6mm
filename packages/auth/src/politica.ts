// Política de contraseñas (docs/08): mínimo 12 caracteres, máximo 128 (cota anti-DoS del hash), y rechazo de las triviales.
// Devuelve los motivos en español para mostrarlos tal cual; lista vacía = válida. Nunca registra ni devuelve la contraseña.

export const LARGO_MINIMO = 12;
export const LARGO_MAXIMO = 128;

// Las más usadas en filtraciones públicas, ya reducidas a letras minúsculas y sin dígitos finales (ver `reducir`).
// Limitación conocida (revisión de seguridad M4, ASVS V6.2.4): aquí van las más comunes que SUPERAN los 12 caracteres, que son las que
// el mínimo de longitud no descarta ya; las miles de contraseñas comunes de menos de 12 caracteres las rechaza el propio mínimo.
// Ampliar a una lista pública de ≥ 3000 (filtrada a ≥ 12) con licencia clara queda anotado para T2, antes de abrir a más personal.
const COMUNES = new Set([
  'iloveyouiloveyou',
  'passwordpassword',
  'qwertyuiopasdfghjkl',
  'qwertyuiopasdf',
  'letmeinletmein',
  'welcometothejungle',
  'correctbatteryhorsestaple',
  'correcthorsebatterystaple',
  'thequickbrownfox',
  'contrasenacontrasena',
  'contrasenasegura',
  'micontrasena',
  'micontrasenasegura',
  'administrador',
  'administradoradmin',
  'adminadminadmin',
  'changemechangeme',
  'passwordpassword',
  'trustno1trustno1',
  'abcdefghijklmnop',
  'qazwsxedcrfv',
  'zaq12wsxcde3',
  'asdfasdfasdf',
  'qweasdzxcqweasdzxc',
  'password',
  'contrasena',
  'contrasenia',
  'passw0rd',
  'qwertyuiop',
  'qwerty',
  'asdfghjkl',
  'zxcvbnm',
  'letmein',
  'welcome',
  'iloveyou',
  'administrator',
  'admin',
  'adminadmin',
  'administrador',
  'changeme',
  'trustno',
  'dragon',
  'football',
  'baseball',
  'monkey',
  'master',
  'sunshine',
  'princess',
  'shadow',
  'superman',
  'batman',
  'abc',
  'abcdef',
  'abcdefghijkl',
  'secreto',
  'clave',
  'llave',
  'bienvenido',
  'bienvenida',
  'hola',
  'holamundo',
  'barcelona',
  'realmadrid',
  'madrid',
  'airsoft',
  'taller',
  'trastienda',
  'bancada',
  'login',
  'test',
  'testing',
  'usuario',
  'pruebas',
  'contrasenasegura',
  'passwordpassword',
]);
const SECUENCIAS = [
  'abcdefghijklmnopqrstuvwxyz',
  'zyxwvutsrqponmlkjihgfedcba',
  '01234567890123456789',
  '98765432109876543210',
  'qwertyuiopasdfghjklzxcvbnm',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  '1q2w3e4r5t6y7u8i9o0p',
];

/** Minúsculas, sin acentos y sin separadores ni símbolos; los dígitos y signos del final se quitan («Password123!» → «password»). */
function reducir(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/[0-9]+$/, '');
}

export function validarContrasena(contrasena: string, contexto: { email?: string } = {}): string[] {
  const motivos: string[] = [];
  const largo = [...contrasena].length;
  if (largo < LARGO_MINIMO) motivos.push(`Debe tener al menos ${LARGO_MINIMO} caracteres.`);
  if (largo > LARGO_MAXIMO) motivos.push(`No puede pasar de ${LARGO_MAXIMO} caracteres.`);
  const baja = contrasena.toLowerCase();
  const reducida = reducir(contrasena);
  if (COMUNES.has(reducida) || COMUNES.has(baja)) motivos.push('Es una contraseña demasiado común.');
  if (new Set(baja).size < 5) motivos.push('Repite demasiado los mismos caracteres.');
  const compacta = baja.replace(/[^a-z0-9]/g, '');
  if (compacta.length >= 8 && SECUENCIAS.some((s) => s.includes(compacta)))
    motivos.push('Es una secuencia de teclado o de letras.');
  if (/taller6mm/.test(baja)) motivos.push('No debe contener el nombre del proyecto.');
  const local = contexto.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 3 && baja.includes(local)) motivos.push('No debe contener tu correo.');
  return motivos;
}
