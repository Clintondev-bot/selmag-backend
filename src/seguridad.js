// Seguridad de SELMAG: contraseñas y sesiones.
// Solo usa el módulo "crypto" que trae Node.js (sin librerías externas):
//   - Contraseñas: scrypt con sal aleatoria  ->  "scrypt$<sal>$<hash>"
//   - Sesión: token firmado con HMAC-SHA256 (mismo principio que un JWT)
const crypto = require('crypto');

const SECRETO = process.env.JWT_SECRET || 'selmag-desarrollo-cambiar';
const DURACION_HORAS = 8;

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.warn('AVISO: JWT_SECRET no está definido; se usa un secreto de desarrollo.');
}

function cifrarPassword(password) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, sal, 64).toString('hex');
  return `scrypt$${sal}$${hash}`;
}

function verificarPassword(password, guardado) {
  if (!guardado || !guardado.startsWith('scrypt$')) return false;
  const [, sal, hash] = guardado.split('$');
  const calculado = crypto.scryptSync(password, sal, 64);
  const esperado = Buffer.from(hash, 'hex');
  return esperado.length === calculado.length && crypto.timingSafeEqual(esperado, calculado);
}

const base64url = (texto) => Buffer.from(texto).toString('base64url');
const firmar = (datos) => crypto.createHmac('sha256', SECRETO).update(datos).digest('base64url');

function crearToken(usuario) {
  const contenido = base64url(JSON.stringify({
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    rol: usuario.rol,
    exp: Date.now() + DURACION_HORAS * 3600 * 1000,
  }));
  return `${contenido}.${firmar(contenido)}`;
}

function leerToken(token) {
  if (!token || !token.includes('.')) return null;
  const [contenido, firma] = token.split('.');
  const esperada = firmar(contenido);
  if (firma.length !== esperada.length ||
      !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
  try {
    const datos = JSON.parse(Buffer.from(contenido, 'base64url').toString());
    return datos.exp > Date.now() ? datos : null;
  } catch {
    return null;
  }
}

// Middleware: exige un usuario con sesión iniciada
function requiereSesion(req, res, next) {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  const usuario = tipo === 'Bearer' ? leerToken(token) : null;
  if (!usuario) return res.status(401).json({ error: 'Debes iniciar sesión' });
  req.usuario = usuario;
  next();
}

// Middleware: exige rol ADMIN (usar después de requiereSesion)
function requiereAdmin(req, res, next) {
  if (req.usuario.rol !== 'ADMIN') return res.status(403).json({ error: 'Solo para administradores' });
  next();
}

module.exports = { cifrarPassword, verificarPassword, crearToken, leerToken, requiereSesion, requiereAdmin };
