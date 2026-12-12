#!/bin/sh
# public/index.html 이나 server.js 에 새 Tailwind 클래스를 쓰면 이 스크립트를 다시 돌려야 화면에 반영돼요.
# 프로젝트 패키지에 추가하지 않고 npx 로 한 번만 받아서 씁니다(버전 고정).
set -e
cd "$(dirname "$0")/.."
npx -y tailwindcss@3.4.17 -c tailwind.config.cjs -i tools/app.src.css -o public/app.css --minify
HASH=$(node -e "process.stdout.write(require('crypto').createHash('sha1').update(require('fs').readFileSync('public/app.css')).digest('hex').slice(0,10))")
node -e "
const fs=require('fs');
for (const f of ['public/index.html','server.js']) {
  const s=fs.readFileSync(f,'utf8'); const n=s.replace(/\/app\.css\?v=[0-9a-f]+/g,'/app.css?v=$HASH');
  if (n!==s) fs.writeFileSync(f,n);
}"
echo "public/app.css 다시 만듦 (v=$HASH)"
