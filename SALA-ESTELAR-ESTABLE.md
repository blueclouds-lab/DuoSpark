# DuoSpark — Sala Estelar 02, respaldo estable
Fecha de verificación: 17 de diciembre de 2026.

Esta rama es una instantánea del sitio principal confirmado, más los archivos del candidato del servidor. No es una nueva publicación ni el respaldo de los datos de las conversaciones.

## Referencias
- Portada y pantalla verificadas: commit 533282899c12c7beee8cf53a1ecca2143aa3dc9d.
- Código del servidor y pruebas: commit 26fdfcc76b4d72b39c5b1ced7458f7045f2d01ed de pruebas-sala-estelar-02.
- Página: sala-estelar-02-prueba.html; la dirección anterior de la estrella redirige a la nueva.
- Servicio independiente: duospark-sala-prueba.ra-dr.workers.dev.
- Service worker de avisos original: duospark-push-sw.js (sin modificar).
- El identificador de la base D1 se conserva en la configuración local del Mac, no en esta rama.

## Comprobaciones
Las pruebas automáticas ejecutadas en el Mac superaron: acceso por palabra clave, aislamiento de salas, edición y borrado, caducidad, verificación de dispositivo, aviso neutro sin remitente ni contenido, destinatario de la misma sala, reintentos y desactivación. Wrangler compiló y se publicó el servidor independiente con las tablas y secretos configurados. Se confirmó en la vida real que el chat funciona entre Mac e iPhone, la estrella original abre la sala, el código de activación llega, y el iPhone recibe la notificación neutra de un mensaje nuevo.

## Contenido y límites
- Guarda código, páginas, recursos de portada, esquema de D1 y pruebas automáticas.
- No incluye conversaciones, palabras clave, sesiones, suscripciones, identificadores privados de dispositivo, secretos de Cloudflare o claves privadas VAPID.
- El archivo wrangler.toml del candidato utiliza un marcador para el identificador de D1; la configuración efectiva y el package-lock se encuentran en el Mac.
- No hay cifrado de extremo a extremo. Utilizar claves de sala difíciles de adivinar.
- El iPhone y sus ajustes de notificaciones pueden agrupar, retrasar o silenciar avisos. El entorno no garantiza cada entrega.
- Los permisos de creador están vinculados a una identidad de navegador; borrar sus datos puede hacer perder ese permiso.
- No restaurar la base, rotar secretos ni volver a desplegar por el hecho de crear este respaldo. Si fuese necesaria una restauración, revisar el esquema y los secretos vigentes y verificar localmente antes de tocar los servicios.

El servidor de avisos normal y los datos de Firebase se mantienen separados; no se modificaron para crear este respaldo.
