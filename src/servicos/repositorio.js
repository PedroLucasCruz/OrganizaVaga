import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { auth, db, firebaseConfigurado, googleProvider } from './firebase.js';
import antes2026 from '../dados/antes2026.json';
import depois2026 from '../dados/depois2026.json';
import { GRUPOS_PADRAO } from '../motor/garagem.js';
import { descreverPassoHumano } from '../motor/formatar.js';
import { criarMapaVazio, extrairGeometriaDoMapa } from '../motor/mapa.js';

export const NOME_CONDOMINIO_PADRAO = 'Condomínio Máximo Butantã';
const CHAVE_LOCAL = 'organizavaga_local_v1';
const CHAVE_SESSAO_LOCAL = 'organizavaga_sessao_v1';
const CHAVE_ADMIN_AUTH_LOCAL = 'organizavaga_admin_auth_v1';
const CHAVE_TENTATIVAS_LOCAL = 'organizavaga_admin_tries_v1';

async function derivarHashLocal(senha, saltHex) {
  const enc = new TextEncoder();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return Array.from(new Uint8Array(bits))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback apenas para teste em IP HTTP local (em produção Firebase usa HTTPS + Firebase Auth)
  let h1 = 0xdeadbeef ^ saltHex.length;
  let h2 = 0x41c6ce57 ^ senha.length;
  const s = `${saltHex}:${senha}`;
  for (let r = 0; r < 4000; r++) {
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function gerarSaltHex() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function adminLocalTemSenha() {
  try {
    const raw = localStorage.getItem(CHAVE_ADMIN_AUTH_LOCAL);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.hash && parsed?.salt && parsed?.email);
  } catch {
    return false;
  }
}

export async function definirSenhaAdminLocal({ email, senha }) {
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo || !emailLimpo.includes('@')) {
    throw new Error('Informe um e-mail válido para o administrador.');
  }
  if (!senha || senha.length < 8) {
    throw new Error('A senha do administrador precisa ter pelo menos 8 caracteres.');
  }
  const local = lerLocal();
  const adminsAtuais = (local.admins || []).map((x) => x.toLowerCase());
  if (!adminsAtuais.includes(emailLimpo)) {
    local.admins = [...adminsAtuais, emailLimpo];
    salvarLocal(local);
  }
  const salt = gerarSaltHex();
  const hash = await derivarHashLocal(senha, salt);
  localStorage.setItem(CHAVE_ADMIN_AUTH_LOCAL, JSON.stringify({ email: emailLimpo, salt, hash }));
  localStorage.removeItem(CHAVE_TENTATIVAS_LOCAL);
  const sessao = {
    uid: `local-admin-${emailLimpo}`,
    email: emailLimpo,
    nome: 'Administrador',
    modoLocal: true,
    adminAutenticado: true,
  };
  localStorage.setItem(CHAVE_SESSAO_LOCAL, JSON.stringify(sessao));
  ouvintesLocal.forEach((fn) => fn());
  return sessao;
}

export async function entrarAdminComSenha({ email, senha }) {
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo || !emailLimpo.includes('@')) {
    throw new Error('Informe o e-mail do administrador.');
  }
  if (!senha) {
    throw new Error('Digite a senha do administrador.');
  }

  if (firebaseConfigurado) {
    const cred = await signInWithEmailAndPassword(auth, emailLimpo, senha);
    const ehAdm = await verificarAdmin(cred.user.email);
    if (!ehAdm) {
      await signOut(auth);
      throw new Error('Esta conta não tem permissão de administrador em config/admins.');
    }
    return {
      uid: cred.user.uid,
      email: (cred.user.email || '').toLowerCase(),
      nome: cred.user.displayName || cred.user.email,
      modoLocal: false,
      adminAutenticado: true,
    };
  }

  // Rate limiting local contra força bruta (máx. 5 tentativas, bloqueio de 60s)
  let tries = { count: 0, until: 0 };
  try {
    tries = JSON.parse(localStorage.getItem(CHAVE_TENTATIVAS_LOCAL) || '{"count":0,"until":0}');
  } catch {
    tries = { count: 0, until: 0 };
  }
  if (tries.until && Date.now() < tries.until) {
    const seg = Math.ceil((tries.until - Date.now()) / 1000);
    throw new Error(`Muitas tentativas incorretas. Aguarde ${seg} segundos para tentar novamente.`);
  }

  const savedRaw = localStorage.getItem(CHAVE_ADMIN_AUTH_LOCAL);
  if (!savedRaw) {
    throw new Error('Defina primeiro a senha do administrador.');
  }
  const saved = JSON.parse(savedRaw);
  const hashInformado = await derivarHashLocal(senha, saved.salt);

  if (saved.email !== emailLimpo || hashInformado !== saved.hash) {
    tries.count = (tries.count || 0) + 1;
    if (tries.count >= 5) {
      tries.until = Date.now() + 60_000;
      tries.count = 0;
    }
    localStorage.setItem(CHAVE_TENTATIVAS_LOCAL, JSON.stringify(tries));
    throw new Error('E-mail ou senha de administrador incorretos.');
  }

  localStorage.removeItem(CHAVE_TENTATIVAS_LOCAL);
  const sessao = {
    uid: `local-admin-${emailLimpo}`,
    email: emailLimpo,
    nome: 'Administrador',
    modoLocal: true,
    adminAutenticado: true,
  };
  localStorage.setItem(CHAVE_SESSAO_LOCAL, JSON.stringify(sessao));
  ouvintesLocal.forEach((fn) => fn());
  return sessao;
}

export function mascararEmail(email) {
  if (!email || !email.includes('@')) return '***';
  const [user, domain] = email.split('@');
  const visivel = user.slice(0, Math.min(2, user.length));
  return `${visivel}***@${domain}`;
}

function criarBancoLocalInicial() {
  const situacoes = {};
  for (const apto of Object.keys(antes2026)) {
    const ja = antes2026[apto] === depois2026[apto];
    situacoes[apto] = {
      apto,
      vagaPartida: antes2026[apto],
      vagaAtual: antes2026[apto],
      vagaDestino: depois2026[apto],
      estado: ja ? 'concluido' : 'sem_resposta',
      janelas: [],
      carroForaJanelas: [],
      horaChegada: '',
      dataVolta: '',
      podeContatar: false,
      vagasAmigas: [],
      placa: '',
    };
  }

  return {
    nomeCondominio: NOME_CONDOMINIO_PADRAO,
    admins: [],
    unidades: {}, // apto -> { email, nome, telefone, vinculadoEm }
    ciclos: {
      '2026': {
        ano: '2026',
        status: 'em_execucao',
        criadoEm: new Date().toISOString(),
        linkPlanilha: '',
        ruaMax: 0,
        cargaDescarga: false,
        grupos: GRUPOS_PADRAO,
        mapa: criarMapaVazio(),
        vagasMeta: {},
        situacoes,
        mutiroes: [],
      },
    },
    solicitacoesTroca: [],
    historico: [
      {
        id: 'h-init',
        ciclo: '2026',
        criadoEm: new Date().toISOString(),
        apto: 'SISTEMA',
        email: 'sistema',
        acao: 'ciclo_inicializado',
        antes: null,
        depois: '210 unidades carregadas (sorteio 10/12/2026)',
      },
    ],
    outbox: [],
  };
}

function lerLocal() {
  try {
    const raw = localStorage.getItem(CHAVE_LOCAL);
    if (!raw) {
      const init = criarBancoLocalInicial();
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw);
  } catch {
    return criarBancoLocalInicial();
  }
}

function salvarLocal(dados) {
  localStorage.setItem(CHAVE_LOCAL, JSON.stringify(dados));
}

function registrarHistoricoLocal(dados, item) {
  dados.historico.unshift({
    id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    criadoEm: new Date().toISOString(),
    ...item,
  });
}

// ---------- Autenticação ----------

const ouvintesLocal = new Set();

export function observarSessao(callback) {
  if (firebaseConfigurado) {
    return onAuthStateChanged(auth, (user) => {
      if (!user) return callback(null);
      callback({
        uid: user.uid,
        email: (user.email || '').toLowerCase(),
        nome: user.displayName || user.email,
        foto: user.photoURL || '',
        modoLocal: false,
      });
    });
  }
  const emitir = () => {
    try {
      const raw = localStorage.getItem(CHAVE_SESSAO_LOCAL);
      callback(raw ? JSON.parse(raw) : null);
    } catch {
      callback(null);
    }
  };
  ouvintesLocal.add(emitir);
  emitir();
  return () => ouvintesLocal.delete(emitir);
}

export async function entrarComGoogle() {
  if (!firebaseConfigurado) {
    throw new Error('Firebase não configurado. Use o acesso de teste local ou configure .env.local.');
  }
  const cred = await signInWithPopup(auth, googleProvider);
  return {
    uid: cred.user.uid,
    email: (cred.user.email || '').toLowerCase(),
    nome: cred.user.displayName || cred.user.email,
    modoLocal: false,
  };
}

export async function entrarModoLocal({ email, nome }) {
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo || !emailLimpo.includes('@')) {
    throw new Error('Informe um e-mail válido para testar.');
  }
  // Bloqueia entrada de e-mail de administrador pelo fluxo de morador sem senha
  const local = lerLocal();
  const admins = (local.admins || []).map((x) => x.toLowerCase());
  if (admins.includes(emailLimpo)) {
    throw new Error('Este e-mail é de administrador. Use o acesso "Administrador / Síndico" com senha.');
  }
  const sessao = {
    uid: `local-${emailLimpo}`,
    email: emailLimpo,
    nome: (nome || emailLimpo.split('@')[0]).trim(),
    modoLocal: true,
    adminAutenticado: false,
  };
  localStorage.setItem(CHAVE_SESSAO_LOCAL, JSON.stringify(sessao));
  ouvintesLocal.forEach((fn) => fn());
  return sessao;
}

export async function sair() {
  if (firebaseConfigurado) {
    await signOut(auth);
  } else {
    localStorage.removeItem(CHAVE_SESSAO_LOCAL);
    ouvintesLocal.forEach((fn) => fn());
  }
}

// ---------- Consultas ----------

export async function carregarConfigGeral() {
  if (!firebaseConfigurado) {
    const local = lerLocal();
    return {
      nomeCondominio: local.nomeCondominio || NOME_CONDOMINIO_PADRAO,
    };
  }
  try {
    const snap = await getDoc(doc(db, 'config', 'geral'));
    if (snap.exists() && snap.data().nomeCondominio) {
      return { nomeCondominio: String(snap.data().nomeCondominio).trim() };
    }
  } catch {
    // fallback para padrão
  }
  return { nomeCondominio: NOME_CONDOMINIO_PADRAO };
}

export async function salvarNomeCondominio({ nomeCondominio, adminEmail, ano = '2026' }) {
  const limpo = String(nomeCondominio || '').trim().slice(0, 80);
  if (!limpo) throw new Error('Informe o nome do condomínio.');

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const prev = local.nomeCondominio || NOME_CONDOMINIO_PADRAO;
    local.nomeCondominio = limpo;
    registrarHistoricoLocal(local, {
      ciclo: String(ano),
      apto: 'ADMIN',
      email: adminEmail,
      acao: 'alterou_nome_condominio',
      antes: prev,
      depois: limpo,
    });
    salvarLocal(local);
    return { ok: true, nomeCondominio: limpo };
  }

  const ref = doc(db, 'config', 'geral');
  const prevSnap = await getDoc(ref);
  const prev = prevSnap.exists() ? prevSnap.data().nomeCondominio : NOME_CONDOMINIO_PADRAO;
  await setDoc(ref, { nomeCondominio: limpo, atualizadoEm: new Date().toISOString() }, { merge: true });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'alterou_nome_condominio',
    antes: prev,
    depois: limpo,
  });
  return { ok: true, nomeCondominio: limpo };
}

export async function carregarStatusSincronizacao() {
  if (!firebaseConfigurado) {
    return {
      status: 'local',
      ultimaSyncEm: null,
      planilhaNome: '',
      planilhaUrl: '',
      unidadesSincronizadas: 0,
    };
  }
  try {
    const snap = await getDoc(doc(db, 'config', 'sincronizacao'));
    if (!snap.exists()) {
      return { status: 'desconectado', ultimaSyncEm: null, planilhaNome: '', planilhaUrl: '', unidadesSincronizadas: 0 };
    }
    const d = snap.data();
    return {
      status: d.status || 'conectado',
      ultimaSyncEm: d.ultimaSyncEm || null,
      planilhaNome: d.planilhaNome || '',
      planilhaUrl: d.planilhaUrl || '',
      unidadesSincronizadas: Number(d.unidadesSincronizadas || 0),
      historicoSincronizado: Number(d.historicoSincronizado || 0),
      emailsEnviados: Number(d.emailsEnviados || 0),
    };
  } catch {
    return { status: 'desconectado', ultimaSyncEm: null, planilhaNome: '', planilhaUrl: '', unidadesSincronizadas: 0 };
  }
}

export async function verificarAdmin(email) {
  const e = String(email || '').toLowerCase();
  if (!e) return false;
  if (!firebaseConfigurado) {
    const local = lerLocal();
    return (local.admins || []).map((x) => x.toLowerCase()).includes(e);
  }
  try {
    const snap = await getDoc(doc(db, 'config', 'admins'));
    if (!snap.exists()) return false;
    const emails = snap.data().emails || [];
    return emails.map((x) => String(x).toLowerCase()).includes(e);
  } catch {
    return false;
  }
}

export async function listarCiclos() {
  if (!firebaseConfigurado) {
    const local = lerLocal();
    return Object.values(local.ciclos)
      .map((c) => ({ ano: c.ano, status: c.status, criadoEm: c.criadoEm }))
      .sort((a, b) => String(b.ano).localeCompare(String(a.ano)));
  }
  const snaps = await getDocs(collection(db, 'ciclos'));
  const lista = snaps.docs.map((d) => ({ ano: d.id, ...d.data() }));
  if (lista.length === 0) {
    return [{ ano: '2026', status: 'rascunho', criadoEm: new Date().toISOString() }];
  }
  return lista.sort((a, b) => String(b.ano).localeCompare(String(a.ano)));
}

export async function carregarEstadoCiclo(ano = '2026') {
  if (!firebaseConfigurado) {
    const local = lerLocal();
    const ciclo = local.ciclos[ano] || Object.values(local.ciclos)[0];
    return {
      ciclo: {
        ano: ciclo.ano,
        status: ciclo.status,
        linkPlanilha: ciclo.linkPlanilha || '',
        planilhaConfigurada: Object.keys(ciclo.situacoes || {}).length > 0,
        ruaMax: ciclo.ruaMax ?? 0,
        cargaDescarga: Boolean(ciclo.cargaDescarga),
        grupos: ciclo.grupos || GRUPOS_PADRAO,
        mapa: ciclo.mapa || criarMapaVazio(),
        vagasMeta: ciclo.vagasMeta || {},
      },
      unidades: local.unidades || {},
      situacoes: ciclo.situacoes || {},
      mutiroes: ciclo.mutiroes || [],
      solicitacoesTroca: (local.solicitacoesTroca || []).filter((s) => String(s.ciclo) === String(ciclo.ano)),
      historico: (local.historico || []).filter((h) => !h.ciclo || h.ciclo === ciclo.ano).slice(0, 200),
      outbox: (local.outbox || []).filter((o) => o.ciclo === ciclo.ano),
    };
  }

  const cicloRef = doc(db, 'ciclos', String(ano));
  const cicloSnap = await getDoc(cicloRef);
  const cicloData = cicloSnap.exists()
    ? { ano: String(ano), ...cicloSnap.data() }
    : { ano: String(ano), status: 'rascunho', ruaMax: 0, cargaDescarga: false, grupos: GRUPOS_PADRAO };

  const [unSnaps, sitSnaps, mutSnaps, histSnaps, solSnaps] = await Promise.all([
    getDocs(collection(db, 'unidades')),
    getDocs(collection(db, 'ciclos', String(ano), 'situacao')),
    getDocs(query(collection(db, 'mutiroes'), where('ciclo', '==', String(ano)))),
    getDocs(query(collection(db, 'historico'), where('ciclo', '==', String(ano)), orderBy('criadoEm', 'desc'))).catch(
      () => ({ docs: [] })
    ),
    getDocs(query(collection(db, 'solicitacoesTroca'), where('ciclo', '==', String(ano)))).catch(() => ({ docs: [] })),
  ]);

  const unidades = {};
  unSnaps.docs.forEach((d) => {
    unidades[d.id] = d.data();
  });

  const situacoes = {};
  sitSnaps.docs.forEach((d) => {
    situacoes[d.id] = { apto: d.id, ...d.data() };
  });

  const mutiroes = mutSnaps.docs.map((d) => ({ id: d.id, ...d.data() }));
  const historico = histSnaps.docs.map((d) => ({ id: d.id, ...d.data() }));
  const solicitacoesTroca = solSnaps.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));

  const gruposDoBanco = Array.isArray(cicloData.gruposObj)
    ? cicloData.gruposObj.map((x) => x.vagas).filter(Array.isArray)
    : Array.isArray(cicloData.grupos)
      ? cicloData.grupos
      : GRUPOS_PADRAO;

  return {
    ciclo: {
      ...cicloData,
      planilhaConfigurada: Boolean(cicloData.planilhaConfigurada) || Object.keys(situacoes).length > 0,
      grupos: gruposDoBanco,
      mapa: cicloData.mapa || criarMapaVazio(),
      vagasMeta: cicloData.vagasMeta || {},
    },
    unidades,
    situacoes,
    mutiroes,
    solicitacoesTroca,
    historico,
    outbox: [],
  };
}

// ---------- Ações do Morador ----------

export async function acharAptoDoEmail(email, unidades) {
  const e = String(email || '').toLowerCase();
  for (const [apto, info] of Object.entries(unidades || {})) {
    if ((info.email || '').toLowerCase() === e) return apto;
  }
  return null;
}

/**
 * Vincula apartamento ao e-mail do morador (transação: vale o primeiro a vincular).
 * Também permite informar vagas amigas logo no primeiro login.
 */
export async function vincularApartamento({
  ano = '2026',
  apto,
  email,
  nome,
  vagasAmigas = [],
  porteCarro = 'medio',
  placa = '',
}) {
  const aptoLimpo = String(apto || '').trim();
  const emailLimpo = String(email || '').trim().toLowerCase();
  const amigasLimpas = (vagasAmigas || []).map((x) => String(x).trim().toUpperCase()).filter(Boolean);
  const porteLimpo = ['pequeno', 'medio', 'grande'].includes(porteCarro) ? porteCarro : 'medio';
  const placaLimpa = String(placa || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);

  if (!aptoLimpo) return { ok: false, erro: 'Digite o número do seu apartamento.' };

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const ciclo = local.ciclos[ano];
    if (!ciclo?.situacoes?.[aptoLimpo]) {
      return { ok: false, erro: `Apartamento ${aptoLimpo} não foi encontrado na lista do condomínio.` };
    }
    const existente = local.unidades[aptoLimpo];
    if (existente?.email && existente.email.toLowerCase() !== emailLimpo) {
      return {
        ok: false,
        erro: `O Apto ${aptoLimpo} já está vinculado ao e-mail ${mascararEmail(existente.email)}. Se houve engano, peça ao síndico para liberar.`,
      };
    }
    // Verifica se o e-mail já está vinculado a outro apto
    const outroApto = Object.entries(local.unidades).find(
      ([k, v]) => k !== aptoLimpo && (v.email || '').toLowerCase() === emailLimpo
    );
    if (outroApto) {
      return {
        ok: false,
        erro: `Seu e-mail já está vinculado ao Apto ${outroApto[0]}.`,
      };
    }

    local.unidades[aptoLimpo] = {
      ...(existente || {}),
      email: emailLimpo,
      nome: nome || emailLimpo,
      vinculadoEm: new Date().toISOString(),
    };
    if (amigasLimpas.length) {
      ciclo.situacoes[aptoLimpo].vagasAmigas = amigasLimpas;
    }
    ciclo.situacoes[aptoLimpo].porteCarro = porteLimpo;
    if (placaLimpa) ciclo.situacoes[aptoLimpo].placa = placaLimpa;
    registrarHistoricoLocal(local, {
      ciclo: ano,
      apto: aptoLimpo,
      email: emailLimpo,
      acao: 'vinculo_apartamento',
      antes: existente?.email || null,
      depois: `Vinculado${amigasLimpas.length ? ` | Vagas amigas: ${amigasLimpas.join(', ')}` : ''}`,
    });
    salvarLocal(local);
    return { ok: true, apto: aptoLimpo };
  }

  // Modo Firestore: 1) verifica se o e-mail já vinculou outro apto;
  // 2) transação atômica em unidades/{apto} ("vale o primeiro a vincular");
  // 3) só depois atualiza porteCarro/vagasAmigas em situacao/{apto} (quando ownsApto já é true!).
  try {
    const jaTemOutro = await getDocs(query(collection(db, 'unidades'), where('email', '==', emailLimpo)));
    const outroDoc = jaTemOutro.docs.find((d) => d.id !== aptoLimpo);
    if (outroDoc) {
      throw new Error(`Seu e-mail já está vinculado ao Apto ${outroDoc.id}.`);
    }

    await runTransaction(db, async (tx) => {
      const sitRef = doc(db, 'ciclos', String(ano), 'situacao', aptoLimpo);
      const sitSnap = await tx.get(sitRef);
      if (!sitSnap.exists()) {
        throw new Error(`Apartamento ${aptoLimpo} não encontrado neste ciclo.`);
      }
      const unRef = doc(db, 'unidades', aptoLimpo);
      const unSnap = await tx.get(unRef);
      if (unSnap.exists() && unSnap.data().email && unSnap.data().email.toLowerCase() !== emailLimpo) {
        throw new Error(
          `O Apto ${aptoLimpo} já está vinculado a ${mascararEmail(unSnap.data().email)}. Peça ao síndico para desfazer o vínculo se houve erro.`
        );
      }
      tx.set(
        unRef,
        {
          email: emailLimpo,
          nome: nome || emailLimpo,
          vinculadoEm: serverTimestamp(),
        },
        { merge: true }
      );
    });

    // Agora que unidades/{apto} já foi gravado, ownsApto(apto) passa nas regras do Firestore
    const updateSit = { porteCarro: porteLimpo, atualizadoEm: new Date().toISOString() };
    if (amigasLimpas.length) updateSit.vagasAmigas = amigasLimpas;
    if (placaLimpa) updateSit.placa = placaLimpa;
    await updateDoc(doc(db, 'ciclos', String(ano), 'situacao', aptoLimpo), updateSit);

    await addDoc(collection(db, 'historico'), {
      ciclo: String(ano),
      criadoEm: new Date().toISOString(),
      apto: aptoLimpo,
      email: emailLimpo,
      acao: 'vinculo_apartamento',
      antes: null,
      depois: `Vinculado${amigasLimpas.length ? ` | Vagas amigas: ${amigasLimpas.join(', ')}` : ''}`,
    });

    return { ok: true, apto: aptoLimpo };
  } catch (err) {
    return { ok: false, erro: err.message || 'Não foi possível vincular o apartamento.' };
  }
}

export async function salvarDisponibilidade({ ano = '2026', apto, email, dados }) {
  const aptoLimpo = String(apto);
  const payload = {
    estado: dados.estado,
    janelas: Array.isArray(dados.janelas) ? dados.janelas : [],
    carroForaJanelas: Array.isArray(dados.carroForaJanelas) ? dados.carroForaJanelas : [],
    horaChegada: String(dados.horaChegada || '').slice(0, 20),
    dataVolta: String(dados.dataVolta || '').slice(0, 20),
    podeContatar: Boolean(dados.podeContatar),
    vagasAmigas: Array.isArray(dados.vagasAmigas)
      ? dados.vagasAmigas.map((x) => String(x).trim().toUpperCase()).filter(Boolean)
      : [],
    porteCarro: ['pequeno', 'medio', 'grande'].includes(dados.porteCarro) ? dados.porteCarro : 'medio',
    placa: String(dados.placa || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10),
    atualizadoEm: new Date().toISOString(),
  };

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const sit = local.ciclos[ano]?.situacoes?.[aptoLimpo];
    if (!sit) throw new Error('Apartamento não encontrado.');
    const anterior = {
      estado: sit.estado,
      janelas: sit.janelas,
      carroForaJanelas: sit.carroForaJanelas,
      dataVolta: sit.dataVolta,
      vagasAmigas: sit.vagasAmigas,
    };
    Object.assign(sit, payload);
    registrarHistoricoLocal(local, {
      ciclo: ano,
      apto: aptoLimpo,
      email,
      acao: 'atualizou_disponibilidade',
      antes: JSON.stringify(anterior),
      depois: JSON.stringify({
        estado: payload.estado,
        janelas: payload.janelas,
        carroForaJanelas: payload.carroForaJanelas,
        dataVolta: payload.dataVolta,
        vagasAmigas: payload.vagasAmigas,
      }),
    });
    salvarLocal(local);
    return { ok: true };
  }

  const ref = doc(db, 'ciclos', String(ano), 'situacao', aptoLimpo);
  const prev = await getDoc(ref);
  const prevEstado = prev.exists() ? prev.data().estado : null;
  await setDoc(ref, payload, { merge: true });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email,
    acao: 'atualizou_disponibilidade',
    antes: prevEstado,
    depois: `${payload.estado}${payload.vagasAmigas.length ? ` | amigas: ${payload.vagasAmigas.join(',')}` : ''}`,
  });
  return { ok: true };
}

export async function marcarConcluido({ ano = '2026', apto, email, concluido }) {
  const aptoLimpo = String(apto);

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const sit = local.ciclos[ano]?.situacoes?.[aptoLimpo];
    if (!sit) throw new Error('Apartamento não encontrado.');
    const antesDesc = `${sit.estado} (vaga ${sit.vagaAtual})`;
    if (concluido) {
      sit.estadoAnterior = sit.estado;
      sit.estado = 'concluido';
      sit.vagaAtual = sit.vagaDestino;
    } else {
      sit.estado = sit.estadoAnterior && sit.estadoAnterior !== 'concluido' ? sit.estadoAnterior : 'em_casa';
      sit.vagaAtual = sit.vagaPartida;
    }
    registrarHistoricoLocal(local, {
      ciclo: ano,
      apto: aptoLimpo,
      email,
      acao: concluido ? 'marcou_troca_concluida' : 'desfez_troca_concluida',
      antes: antesDesc,
      depois: `${sit.estado} (vaga ${sit.vagaAtual})`,
    });
    salvarLocal(local);
    return { ok: true };
  }

  const ref = doc(db, 'ciclos', String(ano), 'situacao', aptoLimpo);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Apartamento não encontrado.');
  const sit = snap.data();
  const novoEstado = concluido ? 'concluido' : 'em_casa';
  const novaVagaAtual = concluido ? sit.vagaDestino : sit.vagaPartida;

  await updateDoc(ref, {
    estado: novoEstado,
    vagaAtual: novaVagaAtual,
    atualizadoEm: new Date().toISOString(),
  });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email,
    acao: concluido ? 'marcou_troca_concluida' : 'desfez_troca_concluida',
    antes: `${sit.estado} (vaga ${sit.vagaAtual})`,
    depois: `${novoEstado} (vaga ${novaVagaAtual})`,
  });
  return { ok: true };
}

export async function confirmarMutirao({ ano = '2026', mutiraoId, apto, email, resposta }) {
  const aptoLimpo = String(apto);
  if (!firebaseConfigurado) {
    const local = lerLocal();
    const mut = (local.ciclos[ano]?.mutiroes || []).find((m) => m.id === mutiraoId);
    if (!mut) throw new Error('Mutirão não encontrado.');
    mut.confirmacoes = mut.confirmacoes || {};
    const prev = mut.confirmacoes[aptoLimpo] || 'pendente';
    mut.confirmacoes[aptoLimpo] = resposta;
    registrarHistoricoLocal(local, {
      ciclo: ano,
      apto: aptoLimpo,
      email,
      acao: 'confirmacao_mutirao',
      antes: `${mutiraoId}: ${prev}`,
      depois: `${mutiraoId}: ${resposta}`,
    });
    salvarLocal(local);
    return { ok: true };
  }

  const ref = doc(db, 'mutiroes', mutiraoId);
  await updateDoc(ref, { [`confirmacoes.${aptoLimpo}`]: resposta });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email,
    acao: 'confirmacao_mutirao',
    antes: mutiraoId,
    depois: resposta,
  });
  return { ok: true };
}

// ---------- Ações do Administrador / Síndico ----------

export async function atualizarVagasAmigasAdmin({ ano = '2026', apto, vagasAmigas = [], adminEmail }) {
  const aptoLimpo = String(apto);
  const listaLimpa = (Array.isArray(vagasAmigas) ? vagasAmigas : String(vagasAmigas || '').split(/[;,|]/))
    .map((x) => String(x).trim().toUpperCase())
    .filter(Boolean);

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const sit = local.ciclos[String(ano)]?.situacoes?.[aptoLimpo];
    if (!sit) throw new Error(`Apartamento ${aptoLimpo} não encontrado.`);
    const prev = (sit.vagasAmigas || []).join(', ') || 'nenhuma';
    sit.vagasAmigas = listaLimpa;
    sit.atualizadoEm = new Date().toISOString();
    registrarHistoricoLocal(local, {
      ciclo: String(ano),
      apto: aptoLimpo,
      email: adminEmail,
      acao: 'admin_editou_vaga_amiga',
      antes: prev,
      depois: listaLimpa.join(', ') || 'nenhuma',
    });
    salvarLocal(local);
    return { ok: true, vagasAmigas: listaLimpa };
  }

  const ref = doc(db, 'ciclos', String(ano), 'situacao', aptoLimpo);
  const snap = await getDoc(ref);
  const prev = snap.exists() ? (snap.data().vagasAmigas || []).join(', ') || 'nenhuma' : 'nenhuma';
  await setDoc(ref, { vagasAmigas: listaLimpa, atualizadoEm: new Date().toISOString() }, { merge: true });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email: adminEmail,
    acao: 'admin_editou_vaga_amiga',
    antes: prev,
    depois: listaLimpa.join(', ') || 'nenhuma',
  });
  return { ok: true, vagasAmigas: listaLimpa };
}

export async function desfazerVinculo({ ano = '2026', apto, adminEmail }) {
  const aptoLimpo = String(apto);
  if (!firebaseConfigurado) {
    const local = lerLocal();
    const prev = local.unidades[aptoLimpo]?.email || null;
    if (local.unidades[aptoLimpo]) {
      local.unidades[aptoLimpo].email = '';
      local.unidades[aptoLimpo].nome = '';
    }
    registrarHistoricoLocal(local, {
      ciclo: ano,
      apto: aptoLimpo,
      email: adminEmail,
      acao: 'admin_desfez_vinculo',
      antes: prev,
      depois: null,
    });
    salvarLocal(local);
    return { ok: true };
  }

  const ref = doc(db, 'unidades', aptoLimpo);
  const snap = await getDoc(ref);
  const prev = snap.exists() ? snap.data().email : null;
  await setDoc(ref, { email: '', nome: '' }, { merge: true });
  await addDoc(collection(db, 'historico'), {
    ciclo: String(ano),
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email: adminEmail,
    acao: 'admin_desfez_vinculo',
    antes: prev,
    depois: null,
  });
  return { ok: true };
}

export async function criarOuImportarCiclo({
  ano,
  antes,
  depois,
  telefones = {},
  concluidas = [],
  vagasAmigas = {},
  placas = {},
  linkPlanilha = '',
  nomeCondominio = '',
  adminEmail,
}) {
  const anoStr = String(ano).trim();
  const nomeLimpo = String(nomeCondominio || '').trim().slice(0, 80);
  const conclSet = new Set(concluidas.map(String));
  const situacoes = {};

  for (const apto of Object.keys(antes)) {
    const ja = antes[apto] === depois[apto] || conclSet.has(apto);
    situacoes[apto] = {
      apto,
      vagaPartida: antes[apto],
      vagaAtual: ja ? depois[apto] : antes[apto],
      vagaDestino: depois[apto],
      estado: ja ? 'concluido' : 'sem_resposta',
      janelas: [],
      carroForaJanelas: [],
      horaChegada: '',
      dataVolta: '',
      podeContatar: false,
      vagasAmigas: vagasAmigas[apto] || [],
      placa: placas[apto] || '',
    };
  }

  if (!firebaseConfigurado) {
    const local = lerLocal();
    if (nomeLimpo) local.nomeCondominio = nomeLimpo;
    for (const [apto, tel] of Object.entries(telefones)) {
      local.unidades[apto] = { ...(local.unidades[apto] || {}), telefone: tel };
    }
    local.ciclos[anoStr] = {
      ano: anoStr,
      status: 'em_execucao',
      criadoEm: new Date().toISOString(),
      linkPlanilha,
      ruaMax: 0,
      cargaDescarga: false,
      grupos: GRUPOS_PADRAO,
      situacoes,
      mutiroes: [],
    };
    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: 'ADMIN',
      email: adminEmail,
      acao: 'importou_ciclo',
      antes: null,
      depois: `${Object.keys(antes).length} unidades importadas para o ciclo ${anoStr}${nomeLimpo ? ` (${nomeLimpo})` : ''}`,
    });
    salvarLocal(local);
    return { ok: true };
  }

  if (nomeLimpo) {
    await setDoc(doc(db, 'config', 'geral'), { nomeCondominio: nomeLimpo, atualizadoEm: new Date().toISOString() }, { merge: true });
  }

  await setDoc(
    doc(db, 'ciclos', anoStr),
    {
      ano: anoStr,
      status: 'em_execucao',
      planilhaConfigurada: true,
      criadoEm: new Date().toISOString(),
      linkPlanilha,
      ruaMax: 0,
      cargaDescarga: false,
    },
    { merge: true }
  );

  // Grava em lotes de até 200 unidades (200 * 2 = 400 ops, seguro abaixo do limite de 500 do Firestore)
  const entradas = Object.entries(situacoes);
  for (let i = 0; i < entradas.length; i += 200) {
    const batch = writeBatch(db);
    for (const [apto, sit] of entradas.slice(i, i + 200)) {
      batch.set(doc(db, 'ciclos', anoStr, 'situacao', apto), sit, { merge: true });
      if (telefones[apto]) {
        batch.set(doc(db, 'unidades', apto), { telefone: telefones[apto] }, { merge: true });
      }
    }
    await batch.commit();
  }

  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'importou_ciclo',
    antes: null,
    depois: `${Object.keys(antes).length} unidades importadas para o ciclo ${anoStr}`,
  });
  return { ok: true };
}

export async function publicarMutiroes({
  ano,
  mutiroes,
  enviarEmails = true,
  unidades = {},
  nomeCondominio = NOME_CONDOMINIO_PADRAO,
  adminEmail,
}) {
  const anoStr = String(ano);
  const prontos = mutiroes.map((m) => ({
    id: `${anoStr}-${m.id}`,
    ciclo: anoStr,
    janelaId: m.janelaId,
    janelaLabel: m.janelaLabel,
    participantes: m.participantes,
    passos: m.passos,
    maxRuaExtra: m.maxRuaExtra,
    novasConcluidas: m.novasConcluidas,
    confirmacoes: {},
    publicadoEm: new Date().toISOString(),
  }));

  const emailsEnfileirados = [];
  if (enviarEmails) {
    for (const m of prontos) {
      for (const apto of m.participantes) {
        const emailDestino = unidades[apto]?.email;
        if (!emailDestino) continue;
        const passosDoApto = m.passos
          .filter((p) => p.unidade === apto)
          .map((p) => {
            const h = descreverPassoHumano(p);
            return `Passo #${h.ordem} (${h.etiqueta}): ${h.instrucao}`;
          })
          .join('\n');
        emailsEnfileirados.push({
          ciclo: anoStr,
          mutiraoId: m.id,
          apto,
          para: emailDestino,
          assunto: `[${nomeCondominio}] Confirme sua troca de vaga — ${m.janelaLabel}`,
          corpo:
            `Olá, morador do Apto ${apto}!\n\n` +
            `Sua troca de vaga foi encaixada na janela: ${m.janelaLabel}.\n\n` +
            `Instruções:\n${passosDoApto}\n\n` +
            `Acesse o aplicativo OrganizaVaga para confirmar ou recusar com 1 toque.`,
          status: 'pendente',
          criadoEm: new Date().toISOString(),
        });
      }
    }
  }

  if (!firebaseConfigurado) {
    const local = lerLocal();
    local.ciclos[anoStr].mutiroes = prontos;
    local.outbox.push(...emailsEnfileirados);
    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: 'ADMIN',
      email: adminEmail,
      acao: 'publicou_mutiroes',
      antes: null,
      depois: `${prontos.length} mutirão(ões) publicado(s), ${emailsEnfileirados.length} e-mail(s) na fila`,
    });
    salvarLocal(local);
    return { ok: true, mutiroesPublicados: prontos.length, emailsNaFila: emailsEnfileirados.length };
  }

  for (const m of prontos) {
    await setDoc(doc(db, 'mutiroes', m.id), m);
  }
  for (const e of emailsEnfileirados) {
    await addDoc(collection(db, 'outbox'), e);
  }
  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'publicou_mutiroes',
    antes: null,
    depois: `${prontos.length} mutirão(ões) publicado(s), ${emailsEnfileirados.length} e-mail(s) na fila`,
  });
  return { ok: true, mutiroesPublicados: prontos.length, emailsNaFila: emailsEnfileirados.length };
}

export async function encerrarCiclo({ ano, adminEmail }) {
  const anoStr = String(ano);
  if (!firebaseConfigurado) {
    const local = lerLocal();
    if (local.ciclos[anoStr]) {
      local.ciclos[anoStr].status = 'encerrado';
      registrarHistoricoLocal(local, {
        ciclo: anoStr,
        apto: 'ADMIN',
        email: adminEmail,
        acao: 'encerrou_ciclo',
        antes: 'em_execucao',
        depois: 'encerrado',
      });
      salvarLocal(local);
    }
    return { ok: true };
  }

  await updateDoc(doc(db, 'ciclos', anoStr), { status: 'encerrado', encerradoEm: new Date().toISOString() });
  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'encerrou_ciclo',
    antes: 'em_execucao',
    depois: 'encerrado',
  });
  return { ok: true };
}

// ---------- Laboratório de Simulação (apenas no Modo Teste Local) ----------

export async function simularCenarioLocal({ ano = '2026', tipo = 'completo', adminEmail }) {
  if (firebaseConfigurado) {
    throw new Error('Simulação automática disponível apenas no modo de teste local.');
  }
  const local = lerLocal();
  const ciclo = local.ciclos[String(ano)];
  if (!ciclo) throw new Error(`Ciclo ${ano} não encontrado.`);

  const aptos = Object.keys(ciclo.situacoes).sort((a, b) => Number(a) - Number(b));
  let seed = tipo === 'com_ausentes' ? 101 : 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

  let qtdFora = 0;
  let qtdAusentes = 0;

  for (const apto of aptos) {
    const s = ciclo.situacoes[apto];
    if (s.vagaAtual === s.vagaDestino) {
      s.estado = 'concluido';
      continue;
    }
    const r = rnd();
    if (tipo === 'com_ausentes' && r < 0.05) {
      s.estado = 'ausente';
      s.janelas = [];
      s.carroForaJanelas = [];
      s.dataVolta = `${ano}-12-22`;
      s.podeContatar = true;
      local.unidades[apto] = {
        ...(local.unidades[apto] || {}),
        telefone: local.unidades[apto]?.telefone || `(11) 99000-${String(apto).padStart(4, '0')}`,
      };
      qtdAusentes++;
    } else if (r < 0.35) {
      s.estado = 'carro_fora';
      s.janelas = ['seg_noite', 'sab_manha'];
      s.carroForaJanelas = ['seg_noite', 'sab_manha'];
      s.horaChegada = '19h30';
      s.dataVolta = '';
      s.podeContatar = false;
      qtdFora++;
    } else if (r < 0.72) {
      s.estado = 'horarios';
      s.janelas = ['seg_noite', 'sab_manha', 'sab_tarde'];
      s.carroForaJanelas = [];
      s.dataVolta = '';
      s.podeContatar = false;
    } else {
      s.estado = 'em_casa';
      s.janelas = [];
      s.carroForaJanelas = [];
      s.dataVolta = '';
      s.podeContatar = false;
    }
  }

  // Vincula exemplo de vagas amigas (178 <-> 177 -> Aptos 302 e 1203, se existirem)
  if (ciclo.situacoes['302'] && ciclo.situacoes['1203']) {
    ciclo.situacoes['302'].vagasAmigas = ['177'];
    ciclo.situacoes['1203'].vagasAmigas = ['178'];
    if (ciclo.situacoes['302'].estado === 'ausente') ciclo.situacoes['302'].estado = 'horarios';
    if (ciclo.situacoes['1203'].estado === 'ausente') ciclo.situacoes['1203'].estado = 'horarios';
  }

  registrarHistoricoLocal(local, {
    ciclo: String(ano),
    apto: 'TESTE',
    email: adminEmail,
    acao: 'simulacao_local_carregada',
    antes: null,
    depois: `Cenário "${tipo}": ${qtdFora} carros fora por rotina, ${qtdAusentes} ausentes`,
  });
  salvarLocal(local);
  return { ok: true, qtdFora, qtdAusentes };
}

export async function gerarCicloTesteLocal({ anoBase = '2026', novoAno = '2027', adminEmail }) {
  if (firebaseConfigurado) {
    throw new Error('Geração de ciclo de teste disponível apenas no modo local.');
  }
  const local = lerLocal();
  const base = local.ciclos[String(anoBase)];
  if (!base) throw new Error(`Ciclo base ${anoBase} não encontrado.`);

  const aptos = Object.keys(base.situacoes);
  const partida = {};
  const destino = {};
  // Usa a posição final do ciclo anterior (vagaDestino se todos trocaram) como partida do novo ano
  for (const a of aptos) {
    partida[a] = base.situacoes[a].vagaDestino;
  }
  // Separa por tipo (carro, PcD, moto) para sortear um novo ciclo 100% válido
  const carros = aptos.filter((a) => /^\d+$/.test(String(partida[a])));
  const motos = aptos.filter((a) => String(partida[a]).startsWith('MT-'));
  const pcds = aptos.filter((a) => String(partida[a]).startsWith('PCD'));

  const embaralhar = (lista, seedInicial) => {
    const arr = lista.slice();
    let s = seedInicial;
    const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const vagasCarros = embaralhar(
    carros.map((a) => partida[a]),
    Number(novoAno) * 31
  );
  carros.forEach((a, i) => {
    destino[a] = vagasCarros[i];
  });

  const vagasMotos = embaralhar(
    motos.map((a) => partida[a]),
    Number(novoAno) * 17
  );
  motos.forEach((a, i) => {
    destino[a] = vagasMotos[i];
  });

  pcds.forEach((a, i) => {
    destino[a] = partida[pcds[(i + 1) % pcds.length]];
  });

  let seedDisp = Number(novoAno) * 53 + 7;
  const rndDisp = () => ((seedDisp = (seedDisp * 1664525 + 1013904223) % 4294967296) / 4294967296);

  const situacoes = {};
  for (const a of aptos) {
    const ja = partida[a] === destino[a];
    const r = rndDisp();
    let estado = 'em_casa';
    let janelas = [];
    let carroForaJanelas = [];
    let horaChegada = '';
    if (ja) {
      estado = 'concluido';
    } else if (r < 0.35) {
      estado = 'carro_fora';
      janelas = ['seg_noite', 'sab_manha'];
      carroForaJanelas = ['seg_noite', 'sab_manha'];
      horaChegada = '19h30';
    } else if (r < 0.72) {
      estado = 'horarios';
      janelas = ['seg_noite', 'sab_manha', 'sab_tarde'];
    }

    situacoes[a] = {
      apto: a,
      vagaPartida: partida[a],
      vagaAtual: partida[a],
      vagaDestino: destino[a],
      estado,
      janelas,
      carroForaJanelas,
      horaChegada,
      dataVolta: '',
      podeContatar: false,
      vagasAmigas: base.situacoes[a].vagasAmigas || [],
    };
  }

  local.ciclos[String(novoAno)] = {
    ano: String(novoAno),
    status: 'em_execucao',
    criadoEm: new Date().toISOString(),
    linkPlanilha: '',
    ruaMax: 0,
    cargaDescarga: false,
    grupos: base.grupos || GRUPOS_PADRAO,
    situacoes,
    mutiroes: [],
  };
  registrarHistoricoLocal(local, {
    ciclo: String(novoAno),
    apto: 'TESTE',
    email: adminEmail,
    acao: 'criou_ciclo_teste_local',
    antes: `Base: ciclo ${anoBase}`,
    depois: `Novo sorteio de teste (${aptos.length} unidades) criado para o ciclo ${novoAno}`,
  });
  salvarLocal(local);
  return { ok: true, ano: String(novoAno) };
}

export async function resetarBancoLocal({ adminEmail }) {
  if (firebaseConfigurado) return { ok: false };
  const atual = lerLocal();
  const novo = criarBancoLocalInicial();
  // Mantém o nome do condomínio personalizado se o usuário já trocou
  novo.nomeCondominio = atual.nomeCondominio || NOME_CONDOMINIO_PADRAO;
  registrarHistoricoLocal(novo, {
    ciclo: '2026',
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'resetou_dados_teste_local',
    antes: null,
    depois: 'Dados locais restaurados para o estado inicial de 2026',
  });
  salvarLocal(novo);
  return { ok: true };
}

/**
 * Gera texto CSV da situação atual (pode virar partida do próximo ciclo anual) e do histórico.
 */
export function gerarCsvSituacao(situacoes, unidades, nomeCondominio = '') {
  const linhas = [];
  if (nomeCondominio) {
    linhas.push(`condominio;${nomeCondominio}`);
  }
  linhas.push('unidade;vaga_atual;vaga_destino;status;vagas_amigas;porte_carro;placa;email_vinculado;telefone;data_volta');
  const aptos = Object.keys(situacoes || {}).sort((a, b) => Number(a) - Number(b));
  for (const a of aptos) {
    const s = situacoes[a];
    const u = unidades?.[a] || {};
    linhas.push(
      [
        a,
        s.vagaAtual,
        s.vagaDestino,
        s.estado,
        (s.vagasAmigas || []).join('|'),
        s.porteCarro || 'medio',
        s.placa || '',
        u.email || '',
        u.telefone || '',
        s.dataVolta || '',
      ].join(';')
    );
  }
  return linhas.join('\n');
}

export function gerarCsvHistorico(historico) {
  const linhas = ['data_hora;ciclo;apto;email;acao;antes;depois'];
  for (const h of historico || []) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    linhas.push(
      [h.criadoEm, h.ciclo || '', h.apto, h.email, h.acao, h.antes, h.depois].map(esc).join(';')
    );
  }
  return linhas.join('\n');
}

// ---------- Mapa Drag-and-Drop e Troca Pontual entre Vizinhos ----------

export async function salvarMapaCiclo({ ano = '2026', mapa, adminEmail }) {
  const anoStr = String(ano);
  const geo = extrairGeometriaDoMapa(mapa);
  if (!geo.ok) {
    return { ok: false, erros: geo.erros };
  }

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const ciclo = local.ciclos[anoStr];
    if (!ciclo) throw new Error(`Ciclo ${anoStr} não encontrado.`);
    ciclo.mapa = mapa;
    ciclo.vagasMeta = geo.vagasMeta;
    // Se o mapa desenhado já contém vagas, atualiza a geometria do Motor v3 quando cobre o ciclo
    const vagasCiclo = new Set(Object.values(ciclo.situacoes || {}).flatMap((s) => [s.vagaAtual, s.vagaDestino]));
    const vagasNoMapa = new Set(Object.keys(geo.vagasMeta));
    const cobreTodas = vagasCiclo.size > 0 && [...vagasCiclo].every((v) => vagasNoMapa.has(String(v)));
    if (cobreTodas || vagasCiclo.size === 0) {
      if (geo.grupos.length > 0) ciclo.grupos = geo.grupos;
    }
    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: 'ADMIN',
      email: adminEmail,
      acao: 'salvou_mapa_garagem',
      antes: null,
      depois: `${mapa.andares.length} andar(es), ${geo.totalVagas} vaga(s) desenhada(s)`,
    });
    salvarLocal(local);
    return { ok: true, totalVagas: geo.totalVagas, aplicouNoMotor: cobreTodas || vagasCiclo.size === 0 };
  }

  const cicloRef = doc(db, 'ciclos', anoStr);
  const sitSnaps = await getDocs(collection(db, 'ciclos', anoStr, 'situacao'));
  const vagasCiclo = new Set();
  sitSnaps.docs.forEach((d) => {
    const s = d.data();
    if (s.vagaAtual) vagasCiclo.add(String(s.vagaAtual));
    if (s.vagaDestino) vagasCiclo.add(String(s.vagaDestino));
  });
  const vagasNoMapa = new Set(Object.keys(geo.vagasMeta));
  const cobreTodas = vagasCiclo.size > 0 && [...vagasCiclo].every((v) => vagasNoMapa.has(v));

  // Firestore não permite arrays aninhados ([[...]]), por isso salvamos grupos como array de objetos { vagas: [...] }
  const payload = {
    mapa,
    vagasMeta: geo.vagasMeta,
    mapaAtualizadoEm: new Date().toISOString(),
  };
  if ((cobreTodas || vagasCiclo.size === 0) && geo.grupos.length > 0) {
    payload.gruposObj = geo.grupos.map((g) => ({ vagas: g }));
  }

  await setDoc(cicloRef, payload, { merge: true });
  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'salvou_mapa_garagem',
    antes: null,
    depois: `${mapa.andares.length} andar(es), ${geo.totalVagas} vaga(s) desenhada(s)`,
  });
  return { ok: true, totalVagas: geo.totalVagas, aplicouNoMotor: cobreTodas || vagasCiclo.size === 0 };
}

export async function solicitarTrocaVizinho({ ano = '2026', apto, email, aptoAlvo = '', motivo }) {
  const anoStr = String(ano);
  const aptoLimpo = String(apto).trim();
  const alvoLimpo = String(aptoAlvo || '').trim();
  const motivoLimpo = String(motivo || '').trim().slice(0, 240);
  if (!motivoLimpo) throw new Error('Informe o motivo da solicitação de troca.');

  const novoItem = {
    ciclo: anoStr,
    aptoSolicitante: aptoLimpo,
    emailSolicitante: String(email || '').toLowerCase(),
    aptoAlvo: alvoLimpo,
    motivo: motivoLimpo,
    status: 'pendente',
    criadoEm: new Date().toISOString(),
  };

  if (!firebaseConfigurado) {
    const local = lerLocal();
    local.solicitacoesTroca = local.solicitacoesTroca || [];
    const comId = { id: `sol-${Date.now()}`, ...novoItem };
    local.solicitacoesTroca.unshift(comId);
    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: aptoLimpo,
      email,
      acao: 'solicitou_troca_vizinho',
      antes: null,
      depois: `${alvoLimpo ? `Com Apto ${alvoLimpo} — ` : ''}${motivoLimpo}`,
    });
    salvarLocal(local);
    return { ok: true, solicitacao: comId };
  }

  const ref = await addDoc(collection(db, 'solicitacoesTroca'), novoItem);
  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: aptoLimpo,
    email,
    acao: 'solicitou_troca_vizinho',
    antes: null,
    depois: `${alvoLimpo ? `Com Apto ${alvoLimpo} — ` : ''}${motivoLimpo}`,
  });
  return { ok: true, solicitacao: { id: ref.id, ...novoItem } };
}

/**
 * Troca atomicamente o destino (vagaDestino) entre dois apartamentos,
 * refletindo automaticamente no Mapa, no Meu Plano de ambos e no Motor v3.
 */
export async function trocarDestinoEntreAptos({
  ano = '2026',
  aptoA,
  aptoB,
  motivo = 'Ajuste entre vizinhos',
  adminEmail,
  solicitacaoId = null,
}) {
  const anoStr = String(ano);
  const a = String(aptoA || '').trim();
  const b = String(aptoB || '').trim();
  if (!a || !b || a === b) {
    throw new Error('Escolha dois apartamentos diferentes para realizar a troca.');
  }

  if (!firebaseConfigurado) {
    const local = lerLocal();
    const sits = local.ciclos[anoStr]?.situacoes || {};
    const sA = sits[a];
    const sB = sits[b];
    if (!sA || !sB) throw new Error('Um dos apartamentos não foi encontrado neste ciclo.');

    const destA = sA.vagaDestino;
    const destB = sB.vagaDestino;
    sA.vagaDestino = destB;
    sB.vagaDestino = destA;

    // Se algum estava marcado como concluído na vaga antiga, reabre para o novo destino
    if (sA.vagaAtual !== sA.vagaDestino && sA.estado === 'concluido') sA.estado = 'em_casa';
    if (sB.vagaAtual !== sB.vagaDestino && sB.estado === 'concluido') sB.estado = 'em_casa';
    if (sA.vagaAtual === sA.vagaDestino) sA.estado = 'concluido';
    if (sB.vagaAtual === sB.vagaDestino) sB.estado = 'concluido';

    if (solicitacaoId && local.solicitacoesTroca) {
      const sol = local.solicitacoesTroca.find((x) => x.id === solicitacaoId);
      if (sol) {
        sol.status = 'aprovada';
        sol.aptoAlvo = b;
        sol.resolvidoEm = new Date().toISOString();
      }
    }

    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: `${a} ↔ ${b}`,
      email: adminEmail,
      acao: 'troca_pontual_vizinhos',
      antes: `Apto ${a}→${destA} | Apto ${b}→${destB}`,
      depois: `Apto ${a}→${destB} | Apto ${b}→${destA} (${motivo})`,
    });
    salvarLocal(local);
    return { ok: true, destA, destB };
  }

  // Modo Firestore com transação atômica
  let resumoAntes = '';
  let resumoDepois = '';
  await runTransaction(db, async (tx) => {
    const refA = doc(db, 'ciclos', anoStr, 'situacao', a);
    const refB = doc(db, 'ciclos', anoStr, 'situacao', b);
    const [snapA, snapB] = await Promise.all([tx.get(refA), tx.get(refB)]);
    if (!snapA.exists() || !snapB.exists()) {
      throw new Error('Um dos apartamentos não foi encontrado neste ciclo.');
    }
    const sA = snapA.data();
    const sB = snapB.data();
    const destA = sA.vagaDestino;
    const destB = sB.vagaDestino;

    const novoEstadoA =
      sA.vagaAtual === destB ? 'concluido' : sA.estado === 'concluido' ? 'em_casa' : sA.estado;
    const novoEstadoB =
      sB.vagaAtual === destA ? 'concluido' : sB.estado === 'concluido' ? 'em_casa' : sB.estado;

    tx.update(refA, { vagaDestino: destB, estado: novoEstadoA, atualizadoEm: new Date().toISOString() });
    tx.update(refB, { vagaDestino: destA, estado: novoEstadoB, atualizadoEm: new Date().toISOString() });

    if (solicitacaoId) {
      tx.update(doc(db, 'solicitacoesTroca', solicitacaoId), {
        status: 'aprovada',
        aptoAlvo: b,
        resolvidoEm: new Date().toISOString(),
      });
    }
    resumoAntes = `Apto ${a}→${destA} | Apto ${b}→${destB}`;
    resumoDepois = `Apto ${a}→${destB} | Apto ${b}→${destA} (${motivo})`;
  });

  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: `${a} ↔ ${b}`,
    email: adminEmail,
    acao: 'troca_pontual_vizinhos',
    antes: resumoAntes,
    depois: resumoDepois,
  });
  return { ok: true };
}

export async function recusarSolicitacaoTroca({ ano = '2026', solicitacaoId, respostaAdmin = '', adminEmail }) {
  const anoStr = String(ano);
  if (!firebaseConfigurado) {
    const local = lerLocal();
    const sol = (local.solicitacoesTroca || []).find((x) => x.id === solicitacaoId);
    if (sol) {
      sol.status = 'recusada';
      sol.respostaAdmin = respostaAdmin;
      sol.resolvidoEm = new Date().toISOString();
    }
    registrarHistoricoLocal(local, {
      ciclo: anoStr,
      apto: sol?.aptoSolicitante || 'ADMIN',
      email: adminEmail,
      acao: 'recusou_solicitacao_troca',
      antes: solicitacaoId,
      depois: respostaAdmin || 'Recusada pelo síndico',
    });
    salvarLocal(local);
    return { ok: true };
  }

  await updateDoc(doc(db, 'solicitacoesTroca', solicitacaoId), {
    status: 'recusada',
    respostaAdmin,
    resolvidoEm: new Date().toISOString(),
  });
  await addDoc(collection(db, 'historico'), {
    ciclo: anoStr,
    criadoEm: new Date().toISOString(),
    apto: 'ADMIN',
    email: adminEmail,
    acao: 'recusou_solicitacao_troca',
    antes: solicitacaoId,
    depois: respostaAdmin || 'Recusada pelo síndico',
  });
  return { ok: true };
}

