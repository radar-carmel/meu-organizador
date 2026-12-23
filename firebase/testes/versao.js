// Põe a mesma versão em todos os endereços da página, para o navegador nunca misturar arquivo velho com novo.
// Rodar antes de publicar: npm run versao
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ler = f => readFileSync(new URL(`../../faltas/${f}`, import.meta.url), 'utf8');
const ARQUIVOS = ['index.html', 'app.js', 'logica.js', 'config.js', 'estilo.css'];
export const esperada = () => createHash('sha256').update(ARQUIVOS.map(f => ler(f).replace(/\?v=\w+/g, '')).join('\0')).digest('hex').slice(0, 10);
export const usadas = () => ['index.html', 'app.js'].flatMap(f => [...ler(f).matchAll(/\?v=(\w+)/g)].map(m => m[1]));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const v = esperada();
  for (const f of ['index.html', 'app.js']) writeFileSync(new URL(`../../faltas/${f}`, import.meta.url), ler(f).replace(/\?v=\w+/g, `?v=${v}`));
  console.log('versão', v);
}
