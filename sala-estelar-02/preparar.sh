#!/bin/bash
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/DuoSpark/sala-estelar-02"
ORIG="$HOME/DuoSpark/sala-estelar/worker/wrangler.toml"
if [[ ! -f "$ORIG" ]]; then echo "No se encontró la configuración original. Nada modificado."; exit 1; fi
if [[ -e "$DEST" ]]; then echo "Ya existe $DEST. No se sobrescribe."; exit 1; fi
mkdir -p "$DEST/worker" "$DEST/web"
cp "$SRC"/worker/{worker.mjs,schema.sql,pruebas.mjs,wrangler.toml,package.json,publicar.sh} "$DEST/worker/"
cp "$SRC/web/sala-estelar-prueba.html" "$DEST/web/"
cp "$SRC/LEEME.md" "$DEST/"
python3 - "$ORIG" "$DEST/worker/wrangler.toml" <<'PY'
import re,sys,pathlib
old=pathlib.Path(sys.argv[1]).read_text()
assert re.search(r'database_name\s*=\s*"duospark-sala-prueba"',old)
m=re.search(r'database_id\s*=\s*"([a-f0-9-]{36})"',old)
assert m, "No se encontró el identificador de la base original"
p=pathlib.Path(sys.argv[2])
p.write_text(p.read_text().replace('REEMPLAZAR_ID',m.group(1)))
PY
cd "$DEST/worker"
npm install --no-audit --no-fund
node --check worker.mjs
node pruebas.mjs
python3 - "$DEST/web/sala-estelar-prueba.html" <<'PY'
import pathlib,sys
s=pathlib.Path(sys.argv[1]).read_text()
pathlib.Path('cliente-comprobar.mjs').write_text(s.split('<script type="module">',1)[1].split('</script>',1)[0])
PY
node --check cliente-comprobar.mjs
rm cliente-comprobar.mjs
npx wrangler deploy --dry-run
echo "OK: Candidato preparado. Sin despliegue y sin cambios en DuoSpark."
