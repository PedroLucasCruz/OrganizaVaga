import React, { useState } from 'react';
import { Car, Eye, EyeOff, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import {
  adminLocalTemSenha,
  definirSenhaAdminLocal,
  entrarAdminComSenha,
  entrarComGoogle,
  entrarModoLocal,
} from '../servicos/repositorio.js';
import { firebaseConfigurado } from '../servicos/firebase.js';

export default function TelaLogin({ nomeCondominio, onErro }) {
  const [emailDemo, setEmailDemo] = useState('');
  const [mostrarAdmin, setMostrarAdmin] = useState(false);
  const [emailAdmin, setEmailAdmin] = useState('');
  const [senhaAdmin, setSenhaAdmin] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [verSenha, setVerSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);

  const precisaCriarSenhaLocal = !firebaseConfigurado && !adminLocalTemSenha();

  async function handleGoogle() {
    setCarregando(true);
    try {
      await entrarComGoogle();
    } catch (err) {
      onErro(err.message || 'Não foi possível entrar com o Google.');
    } finally {
      setCarregando(false);
    }
  }

  async function handleMoradorDemo(e) {
    e.preventDefault();
    setCarregando(true);
    try {
      await entrarModoLocal({ email: emailDemo, nome: '' });
    } catch (err) {
      onErro(err.message || 'Informe um e-mail válido.');
    } finally {
      setCarregando(false);
    }
  }

  async function handleAdminSubmit(e) {
    e.preventDefault();
    setCarregando(true);
    try {
      if (precisaCriarSenhaLocal) {
        if (senhaAdmin !== confirmarSenha) {
          throw new Error('As duas senhas não conferem.');
        }
        await definirSenhaAdminLocal({ email: emailAdmin, senha: senhaAdmin });
      } else {
        await entrarAdminComSenha({ email: emailAdmin, senha: senhaAdmin });
      }
      setSenhaAdmin('');
      setConfirmarSenha('');
    } catch (err) {
      const msg =
        err?.code === 'auth/invalid-credential' || err?.code === 'auth/wrong-password'
          ? 'E-mail ou senha incorretos.'
          : err?.code === 'auth/too-many-requests'
            ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
            : err.message || 'Não foi possível entrar como administrador.';
      onErro(msg);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="main-container">
      <div className="card" style={{ textAlign: 'center', padding: '28px 20px' }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 20,
            background: '#EFF6FF',
            color: '#1D4ED8',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 14,
          }}
        >
          <Car size={40} />
        </div>
        <h1 className="card-title" style={{ fontSize: 26 }}>
          Troca de Vagas
        </h1>
        <p className="card-subtitle" style={{ fontSize: 18 }}>
          <strong>{nomeCondominio}</strong> — simples, organizado e sem prejudicar nenhum vizinho.
        </p>

        {firebaseConfigurado ? (
          <button
            type="button"
            className="btn btn-primary btn-full"
            onClick={handleGoogle}
            disabled={carregando}
          >
            <LogIn size={22} />
            {carregando ? 'Entrando...' : 'Entrar com minha conta Google'}
          </button>
        ) : (
          <form onSubmit={handleMoradorDemo} className="stack-sm" style={{ textAlign: 'left', marginTop: 18 }}>
            <div className="status-box info" style={{ marginBottom: 4 }}>
              <strong>Modo de teste local ativo</strong>
              <div style={{ fontSize: 15, marginTop: 4 }}>
                Os dados reais do sorteio 2026 já estão carregados para teste. Em produção (com Firebase configurado),
                os moradores entram pelo botão do Google.
              </div>
            </div>

            <div className="field" style={{ marginBottom: 4 }}>
              <label htmlFor="email-demo">Acesso do Morador (digite um e-mail para testar):</label>
              <input
                id="email-demo"
                type="email"
                className="input"
                placeholder="exemplo: morador302@gmail.com"
                value={emailDemo}
                onChange={(e) => setEmailDemo(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={carregando || !emailDemo.trim()}
            >
              <LogIn size={20} />
              Entrar como Morador
            </button>
          </form>
        )}
      </div>

      {/* Acesso protegido do Administrador / Síndico (SEMPRE exige senha) */}
      <div className="card">
        <button
          type="button"
          className="btn btn-outline btn-full"
          style={{ justifyContent: 'space-between' }}
          onClick={() => setMostrarAdmin((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={22} color="#1D4ED8" />
            Acesso do Administrador / Síndico
          </span>
          <span style={{ fontSize: 14, color: '#475569' }}>{mostrarAdmin ? 'Ocultar' : 'Abrir'}</span>
        </button>

        {mostrarAdmin && (
          <form onSubmit={handleAdminSubmit} style={{ marginTop: 16 }}>
            {precisaCriarSenhaLocal ? (
              <div className="status-box warning" style={{ padding: 12, marginBottom: 14, fontSize: 15 }}>
                <strong>Primeiro acesso local:</strong> crie sua senha de administrador (mínimo 8 caracteres). Ela
                fica protegida com hash PBKDF2 apenas neste navegador e será exigida em todos os acessos.
              </div>
            ) : (
              <p className="card-subtitle" style={{ fontSize: 15, marginBottom: 14 }}>
                {firebaseConfigurado
                  ? 'Entre com o e-mail e a senha de administrador cadastrados no Firebase Authentication.'
                  : 'Digite o e-mail e a senha do administrador para abrir o painel.'}
              </p>
            )}

            <div className="field">
              <label htmlFor="email-admin">E-mail do administrador</label>
              <input
                id="email-admin"
                type="email"
                className="input"
                placeholder="Ex.: sindico@condominio.com"
                value={emailAdmin}
                onChange={(e) => setEmailAdmin(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="senha-admin">
                {precisaCriarSenhaLocal ? 'Crie a senha do administrador' : 'Senha'}
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="senha-admin"
                  type={verSenha ? 'text' : 'password'}
                  className="input"
                  autoComplete={precisaCriarSenhaLocal ? 'new-password' : 'current-password'}
                  placeholder="Mínimo 8 caracteres"
                  value={senhaAdmin}
                  onChange={(e) => setSenhaAdmin(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  aria-label="Mostrar ou ocultar senha"
                  onClick={() => setVerSenha((v) => !v)}
                >
                  {verSenha ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            {precisaCriarSenhaLocal && (
              <div className="field">
                <label htmlFor="conf-senha-admin">Repita a senha</label>
                <input
                  id="conf-senha-admin"
                  type={verSenha ? 'text' : 'password'}
                  className="input"
                  autoComplete="new-password"
                  placeholder="Digite a mesma senha"
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  required
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={carregando || !emailAdmin.trim() || !senhaAdmin}
            >
              <KeyRound size={20} />
              {carregando
                ? 'Validando...'
                : precisaCriarSenhaLocal
                  ? 'Criar senha e entrar no Painel'
                  : 'Entrar como Administrador'}
            </button>
          </form>
        )}
      </div>

      <div className="card" style={{ background: '#F8FAFC' }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 19 }}>Como funciona em 3 passos:</h2>
        <ol style={{ margin: 0, paddingLeft: 22, color: '#334155', fontSize: 16 }}>
          <li style={{ marginBottom: 6 }}>Você informa o número do seu apartamento (e sua vaga amiga, se tiver).</li>
          <li style={{ marginBottom: 6 }}>Diz em quais dias/horários está disponível ou se o carro fica fora.</li>
          <li>O aplicativo avisa exatamente quando mover seu carro — e só você mexe no seu carro.</li>
        </ol>
      </div>
    </div>
  );
}
