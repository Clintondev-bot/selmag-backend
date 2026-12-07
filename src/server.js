// SELMAG - Punto de entrada de la API: abre el puerto 3000
const app = require('./app');

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SELMAG API escuchando en el puerto ${PORT}`));
