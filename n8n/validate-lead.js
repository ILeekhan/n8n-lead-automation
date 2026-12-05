// Nó "Validar e normalizar" do n8n (modo: Run Once for All Items).
// Espelha as regras da API: rejeita cedo o que a API também rejeitaria.
const DDD = new Set([11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,96,97,98,99]);
const ORIGENS = ['site', 'indicacao', 'webhook', 'evento'];
const clean = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const digits = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : '');

function cpfValido(cpf) {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (len) => { let s = 0; for (let i = 0; i < len; i++) s += Number(cpf[i]) * (len + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10]);
}

const results = [];
for (const item of $input.all()) {
  const body = item.json.body && typeof item.json.body === 'object' && !Array.isArray(item.json.body) ? item.json.body : {};
  const erros = {};

  // Honeypot anti-robô: campo invisível no formulário que pessoas não preenchem.
  if (body.website) {
    results.push({ json: { valido: false, robo: true, erros: { _: 'Requisição recusada.' } } });
    continue;
  }

  const nome = clean(body.nome, 120);
  if (nome.length < 2 || nome.length > 100 || !/^[\p{L}][\p{L}\p{M}' .-]*[\p{L}.]$/u.test(nome)) erros.nome = 'Nome inválido.';

  const email = clean(body.email, 300).toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/.test(email) || email.includes('..')) erros.email = 'E-mail inválido.';

  let telefone = digits(body.telefone);
  if ((telefone.length === 12 || telefone.length === 13) && telefone.startsWith('55')) telefone = telefone.slice(2);
  const numero = telefone.slice(2);
  if (![10, 11].includes(telefone.length) || !DDD.has(Number(telefone.slice(0, 2)))
      || (telefone.length === 11 && numero[0] !== '9') || (telefone.length === 10 && !/^[2-5]/.test(numero)) || /^(\d)\1+$/.test(numero)) {
    erros.telefone = 'Telefone inválido (DDD + número).';
  }

  const cpf = digits(body.cpf);
  if (cpf && !cpfValido(cpf)) erros.cpf = 'CPF inválido.';

  const origem = ORIGENS.includes(body.origem) ? body.origem : 'webhook';
  const consentimento = body.consentimento === true || body.consentimento === 'true' || body.consentimento === 'on';
  if (!consentimento) erros.consentimento = 'É necessário o consentimento LGPD.';

  const lead = {
    nome, email, telefone, origem, consentimento: true,
    cpf: cpf || undefined,
    empresa: clean(body.empresa, 120) || undefined,
    observacoes: clean(body.observacoes, 2000) || undefined,
  };
  results.push({ json: Object.keys(erros).length ? { valido: false, erros } : { valido: true, lead } });
}
return results;
