# Modelo de print a 390 px: instala como root, cria uma pessoa da corrente, entra como ela e tira o print da Geral.
# Rode com `node test/e2e-servidor.js` no ar e PGHOST/PGUSER exportados.
import asyncio, json, subprocess
from playwright.async_api import async_playwright

URL = 'http://127.0.0.1:4310/'
REPO = subprocess.check_output(['git', 'rev-parse', '--show-toplevel']).decode().strip()
API = '''async ([m, u, b, t]) => { const r = await fetch('/api' + u, { method: m, headers: { 'content-type': 'application/json',
  authorization: 'Bearer ' + (t || localStorage.getItem('sortmediuns:token')) }, body: b ? JSON.stringify(b) : undefined }); return [r.status, await r.text()]; }'''
token = lambda nome: subprocess.check_output(['node', 'test/e2e-token.mjs', nome], cwd=REPO).decode().strip()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.connect_over_cdp('http://localhost:29229')
        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.fill('#i-codigo', 'codigo-de-teste'); await pg.fill('#i-nome', 'Root'); await pg.fill('#i-email', 'root@exemplo.com')
        await pg.fill('#i-senha', 'senha-forte-1'); await pg.fill('#i-senha2', 'senha-forte-1'); await pg.click('#i-btn')
        await pg.wait_for_timeout(2500)
        print('pessoa', (await pg.evaluate(API, ['POST', '/pessoas', {'nome': 'Carla Dias', 'funcao': 'medium'}, None]))[0])
        await ctx.close()

        ctx = await b.new_context(viewport={'width': 390, 'height': 844})
        await ctx.add_init_script(f"localStorage.setItem('sortmediuns:token', {json.dumps(token('Carla Dias'))})")
        pg = await ctx.new_page()
        erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        await pg.screenshot(path='/tmp/print-geral.png', full_page=True)
        print('largura', await pg.evaluate('document.documentElement.scrollWidth'), 'erros', erros)
        await ctx.close()

asyncio.run(main())
