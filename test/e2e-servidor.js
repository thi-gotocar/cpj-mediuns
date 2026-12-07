// Sobe o app com Postgres local, para testes no navegador.
import { prepararBanco, montarCasa, usarBancoLocal } from './apoio.js';
import { criarServidor } from '../scripts/servidor.js';

process.env.CODIGO_INSTALACAO ||= 'codigo-de-teste';
process.env.SENHA_ROOT ||= 'senha-root-de-teste';
prepararBanco();
montarCasa();
usarBancoLocal();
const srv = await criarServidor();
srv.listen(Number(process.env.PORT) || 4310, () => console.log('pronto'));
