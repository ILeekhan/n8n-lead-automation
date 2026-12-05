import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScore, isValidCpf, maskCpf, validateCpf, validateEmail, validateLead, validateName, validatePassword,
  validatePhone, validatePhoto, cleanText, ValidationError, STATUS_TRANSITIONS,
} from '../src/validators.js';
import { csvCell, hashPassword, verifyPassword, safeEqual, RateLimiter } from '../src/security.js';
import { makeCpf, PNG_1PX } from './helpers.js';

test('CPF: dígitos verificadores', () => {
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('52998224725'), true);
  assert.equal(isValidCpf('52998224724'), false);
  assert.equal(isValidCpf('111.111.111-11'), false);
  assert.equal(isValidCpf('123'), false);
  for (let i = 0; i < 50; i++) assert.equal(isValidCpf(makeCpf(123456000 + i)), true);
  assert.equal(validateCpf('529.982.247-25abc').error, 'CPF inválido.');
  assert.equal(validateCpf('', { required: false }).value, null);
  assert.equal(maskCpf('52998224725'), '***.982.247-**');
});

test('E-mail: aceita válidos e rejeita inválidos', () => {
  assert.equal(validateEmail('  Ana.Silva@Empresa.COM.br ').value, 'ana.silva@empresa.com.br');
  for (const bad of ['', 'ana', 'ana@', '@x.com', 'a..b@x.com', 'a@x', 'a@-x.com', 'a@x.c0m', `${'a'.repeat(65)}@x.com`, 'a b@x.com', '<script>@x.com']) {
    assert.ok(validateEmail(bad).error, `deveria rejeitar ${bad}`);
  }
});

test('Telefone: DDD e formato brasileiro', () => {
  assert.equal(validatePhone('(11) 98765-4321').value, '11987654321');
  assert.equal(validatePhone('+55 21 3456-7890').value, '2134567890');
  assert.ok(validatePhone('(20) 98765-4321').error, 'DDD 20 não existe');
  assert.ok(validatePhone('11 88765-4321').error, 'celular sem 9');
  assert.ok(validatePhone('11 99999-9999').error, 'repetido');
  assert.ok(validatePhone('abc').error);
});

test('Nome: caracteres e sobrenome', () => {
  assert.equal(validateName('  José   d\'Ávila  ').value, "José d'Ávila");
  assert.ok(validateName('<script>alert(1)</script>').error);
  assert.ok(validateName('Ana', { requireSurname: true }).error);
  assert.equal(validateName('Ana Lima', { requireSurname: true }).value, 'Ana Lima');
  assert.equal(cleanText('a\u0000b\u202Ec'), 'abc');
});

test('Senha: política forte', () => {
  assert.ok(validatePassword('curta1!A').error);
  assert.ok(validatePassword('semnumeros!AA').error);
  assert.ok(validatePassword('SEMMINUSCULA1!').error);
  assert.ok(validatePassword('SemSimbolo123').error);
  assert.ok(validatePassword('Aaaaaaa1!xyz').error, 'repetição');
  assert.ok(validatePassword('Mariana#2026x', { nome: 'Mariana Souza' }).error, 'contém nome');
  assert.ok(validatePassword('Joaozinho#2026', { email: 'joaozinho@x.com' }).error, 'contém e-mail');
  assert.equal(validatePassword('Horizonte#2026x').value, 'Horizonte#2026x');
});

test('Foto: valida assinatura e remove metadados', () => {
  const ok = validatePhoto(PNG_1PX, 2 * 1024 * 1024);
  assert.equal(ok.value.mime, 'image/png');
  // PNG com chunk tEXt deve ter o chunk removido
  const raw = Buffer.from(PNG_1PX.split(',')[1], 'base64');
  const text = Buffer.from('GPS secreto');
  const chunk = Buffer.alloc(12 + text.length);
  chunk.writeUInt32BE(text.length, 0); chunk.write('tEXt', 4, 'latin1'); text.copy(chunk, 8);
  const withMeta = Buffer.concat([raw.subarray(0, 33), chunk, raw.subarray(33)]);
  const cleaned = validatePhoto(`data:image/png;base64,${withMeta.toString('base64')}`, 2e6).value.data;
  assert.equal(cleaned.includes(text), false);
  // MIME mentiroso
  assert.ok(validatePhoto(`data:image/png;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`, 2e6).error);
  assert.ok(validatePhoto('data:image/svg+xml;base64,PHN2Zz4=', 2e6).error);
  assert.ok(validatePhoto(PNG_1PX, 10).error, 'tamanho');
  // JPEG com EXIF
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9]);
  const j = validatePhoto(`data:image/jpeg;base64,${jpeg.toString('base64')}`, 2e6).value.data;
  assert.equal(j.includes(Buffer.from('Exif')), false);
});

test('Lead: consentimento LGPD e origem', () => {
  assert.throws(() => validateLead({ nome: 'Ana', email: 'a@b.com', telefone: '11987654321' }), ValidationError);
  assert.throws(() => validateLead({ nome: 'Ana', email: 'a@b.com', telefone: '11987654321', consentimento: true, origem: 'hack' }), ValidationError);
  const l = validateLead({ nome: 'Ana', email: 'A@B.com', telefone: '11987654321', consentimento: true });
  assert.equal(l.email, 'a@b.com');
  assert.equal(l.origem, 'manual');
  assert.throws(() => validateLead([]), ValidationError);
});

test('Score e máquina de estados', () => {
  assert.equal(computeScore({ email: 'a@gmail.com', telefone: '1134567890', origem: 'manual' }), 20);
  assert.equal(computeScore({ email: 'a@corp.com', telefone: '11987654321', cpf: '1', empresa: 'X', origem: 'indicacao' }), 100);
  assert.deepEqual(STATUS_TRANSITIONS.convertido, []);
  assert.ok(STATUS_TRANSITIONS.perdido.includes('novo'));
});

test('Segurança: hash de senha, comparação e CSV', async () => {
  const h = await hashPassword('Horizonte#2026x');
  assert.match(h, /^scrypt\$/);
  assert.equal(await verifyPassword('Horizonte#2026x', h), true);
  assert.equal(await verifyPassword('errada', h), false);
  assert.notEqual(await hashPassword('Horizonte#2026x'), h, 'salt aleatório');
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual(undefined, 'abc'), false);
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('+5511'), "'+5511");
  assert.equal(csvCell('a;b'), '"a;b"');
  const rl = new RateLimiter({ windowMs: 1000, max: 2 });
  assert.equal(rl.hit('k').allowed, true);
  assert.equal(rl.hit('k').allowed, true);
  assert.equal(rl.hit('k').allowed, false);
  rl.stop();
});
