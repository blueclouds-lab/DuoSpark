# DuoSpark · Candidato de Sala Estelar 02

Pruebas independientes. La rama principal no se cambia y el servidor de avisos existente no se sustituye.

## Preparación
Ejecuta `bash preparar.sh` en la carpeta del candidato. Copia a una nueva carpeta `~/DuoSpark/sala-estelar-02`, recupera el identificador de la base de pruebas ya creada desde la configuración local, instala dependencias, analiza la sintaxis, ejecuta las pruebas con SQLite en memoria (sin enviar avisos reales), y compila con Wrangler en modo dry-run. Si falla, no despliega.

## Despliegue de pruebas (opcional, después de superar la preparación)
Ejecuta `bash ~/DuoSpark/sala-estelar-02/worker/publicar.sh`. Verifica que las claves VAPID locales coincidan con el servicio de avisos existente, solicita autorización en Terminal y aplica únicamente el esquema aditivo a la base de pruebas de Sala Estelar. Usa los secretos locales sin mostrarlos y conserva el secreto de sala existente si lo hay. No modifica Firebase, la base de dispositivos, el Worker original ni GitHub Pages.

Publicar el HTML candidato en GitHub Pages es un paso separado. No editar la portada ni el service worker durante las pruebas iniciales. El cliente aprovecha el service worker de avisos existente.

## Comportamiento y límites del candidato
- No necesita cuenta de Firebase. Cualquiera que conozca la clave puede entrar; la clave debe ser no vacía, mejor una frase difícil de adivinar.
- La identidad aleatoria del navegador conserva permisos de edición y creador. No hay recuperación de esos permisos si se borra esa identidad. La clave y la sesión no se guardan en localStorage. La sesión caduca en una hora; se bloquea al ocultarse o salir.
- La sala permanente conserva los mensajes; la temporal los elimina al acceder y en una tarea horaria (no los muestra después de 24 horas). El creador puede vaciar la sala; cada miembro edita o borra sus propios mensajes.
- Los textos se almacenan en D1, sin cifrado de extremo a extremo. Utiliza únicamente datos ficticios en esta fase.
- La activación voluntaria usa un código de ocho cifras enviado por el service worker existente, válido cinco minutos, con cinco intentos. El contenido de un aviso de mensaje es exclusivamente una de seis frases de juego, sin apodos, datos de sala o mensaje. No se envía al actor remitente.
- Hasta diez dispositivos por sala; un registro por identidad de navegador y sala. Los avisos se renuevan al entrar y caducan tras 90 días sin acceso.
- El botón de desactivación elimina la suscripción de esta sala del servidor, sin cancelar los demás avisos existentes de DuoSpark. Se puede desactivar los avisos de todas las salas del mismo navegador desde la pantalla bloqueada.
- Los avisos se envían en segundo plano después de guardar un mensaje. La entrega depende del navegador, del sistema y del servicio push; no se garantiza la entrega o presentación de cada aviso (el service worker actual agrupa con una etiqueta común). No hay reintentos de entrega ni recibos de lectura en esta versión.
- El servidor tiene límites de frecuencia de entrada, actividad, envío y alta de avisos; no eliminan la necesidad de una clave difícil de adivinar. La limitación de frecuencia de Cloudflare no es un sistema global infalible.

## Comprobaciones pendientes en dispositivos
1. Crear una sala con una clave de prueba, entrar desde otra identidad; una clave incorrecta no accede.
2. Enviar, editar, borrar y vaciar; comprobar que una tercera sala no ve la conversación.
3. Activar avisos del destinatario y verificar el código. Bloquear la sala y emitir un mensaje de prueba desde otro dispositivo.
4. Recibir una frase neutra al bloquear el iPhone; comprobar que el remitente no recibe su propio aviso y que al tocarlo abre la portada original.
5. Desactivar los avisos de sala, confirmar que no llegan nuevos avisos y que los avisos normales de DuoSpark siguen funcionando.
