#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
grep -q '^name = "duospark-sala-prueba"$' wrangler.toml
grep -q '^database_name = "duospark-sala-prueba"$' wrangler.toml
if grep -q 'REEMPLAZAR_ID' wrangler.toml; then exit 1; fi
node pruebas.mjs
node --check worker.mjs
KEYS="$HOME/DuoSpark/notificaciones/vapid-keys.json"
test -f "$KEYS"
LIVE="$(curl -fsS -H 'Origin: https://blueclouds-lab.github.io' 'https://duospark-push.ra-dr.workers.dev/public-key')"
node -e 'const fs=require("node:fs"),a=JSON.parse(fs.readFileSync(process.argv[1])),b=JSON.parse(process.argv[2]);if(!a.privateKey||a.publicKey!==b.key)throw Error("Las claves no coinciden. No se ha desplegado nada.");console.log("OK: VAPID coincide con DuoSpark")' "$KEYS" "$LIVE"
npx wrangler deploy --dry-run
echo "Se actualizará únicamente duospark-sala-prueba y su base D1 ya creada. No se cambia el Worker de avisos original ni GitHub Pages."
printf "¿Publicar el servidor de prueba? (s/N): "
read -r respuesta
if [[ "$respuesta" != "s" && "$respuesta" != "S" ]]; then echo "Cancelado, nada desplegado."; exit 0; fi
npx wrangler d1 execute duospark-sala-prueba --remote --file=schema.sql --yes
npx wrangler deploy --name duospark-sala-prueba --keep-vars
umask 077
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
npx wrangler secret list --name duospark-sala-prueba --format json > "$TMP/names.json"
node - "$KEYS" "$TMP/names.json" "$TMP/keys.json" <<'JS'
const fs=require('node:fs'),crypto=require('node:crypto');
const k=JSON.parse(fs.readFileSync(process.argv[2])), names=JSON.parse(fs.readFileSync(process.argv[3]));
if(!Array.isArray(names))throw Error('No se pudo verificar el secreto existente.');
const data={VAPID_PUBLIC_KEY:k.publicKey,VAPID_PRIVATE_KEY:k.privateKey,VAPID_SUBJECT:'https://blueclouds-lab.github.io/DuoSpark/'};
if(!names.some(v=>v.name==='ROOM_SECRET'))data.ROOM_SECRET=crypto.randomBytes(32).toString('hex');
fs.writeFileSync(process.argv[4],JSON.stringify(data),{mode:0o600});
JS
npx wrangler secret bulk "$TMP/keys.json" --name duospark-sala-prueba
curl -fsS https://duospark-sala-prueba.ra-dr.workers.dev/ | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("configured") is True and d.get("version")=="sala-02"; print("OK: Servicio independiente configurado.")'
echo 'La portada no se ha modificado. El HTML de prueba está en la carpeta web.'
open ../web
