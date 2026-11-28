import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { entrar, registrar, sair, excluirConta, buscarPerfil } from './api';

const REGEX_USUARIO = /^[a-z0-9_]{3,20}$/;

// Janela aberta pelo ícone de perfil (canto superior direito do mapa).
// Sem login: abas "Entrar" e "Criar conta". Com login: resumo, sair e excluir conta.
export default function PerfilModal({ visivel, onFechar, usuario, onSessaoMudou, aviso }) {
  const [modo, setModo] = useState('entrar'); // 'entrar' | 'criar'
  const [campoUsuario, setCampoUsuario] = useState('');
  const [campoSenha, setCampoSenha] = useState('');
  const [campoConfirma, setCampoConfirma] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [perfil, setPerfil] = useState(null); // { usuario, denuncias, pontos }
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [senhaExclusao, setSenhaExclusao] = useState('');

  // Ao abrir logado, busca no servidor quantas denúncias e pontos a pessoa já enviou
  useEffect(() => {
    if (!visivel || !usuario) {
      setPerfil(null);
      return undefined;
    }
    let ativo = true;
    buscarPerfil()
      .then((dados) => {
        if (ativo) setPerfil(dados);
      })
      .catch((e) => {
        // 401 = sessão vencida; o api.js já apagou o token, então avisamos o App
        if (ativo && e.status === 401) onSessaoMudou(null);
      });
    return () => {
      ativo = false;
    };
  }, [visivel, usuario]);

  const limparCampos = () => {
    setCampoUsuario('');
    setCampoSenha('');
    setCampoConfirma('');
    setSenhaExclusao('');
    setConfirmandoExclusao(false);
    setErro('');
  };

  const fechar = () => {
    limparCampos();
    setModo('entrar');
    onFechar();
  };

  const handleEnviarFormulario = async () => {
    setErro('');
    const nome = campoUsuario.trim().toLowerCase();

    if (!REGEX_USUARIO.test(nome)) {
      setErro('Usuário: 3 a 20 caracteres, só letras, números ou _ (sem espaços).');
      return;
    }
    if (campoSenha.length < 8) {
      setErro('A senha precisa ter pelo menos 8 caracteres.');
      return;
    }
    if (modo === 'criar' && campoSenha !== campoConfirma) {
      setErro('As duas senhas não são iguais.');
      return;
    }

    setCarregando(true);
    try {
      const resposta =
        modo === 'entrar' ? await entrar(nome, campoSenha) : await registrar(nome, campoSenha);
      onSessaoMudou(resposta.usuario);
      fechar();
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  };

  const handleSair = async () => {
    await sair();
    onSessaoMudou(null);
    fechar();
  };

  const handleExcluirConta = async () => {
    setErro('');
    if (!senhaExclusao) {
      setErro('Digite sua senha para confirmar.');
      return;
    }
    setCarregando(true);
    try {
      await excluirConta(senhaExclusao);
      onSessaoMudou(null);
      fechar();
      Alert.alert('Conta excluída', 'Sua conta foi apagada com sucesso.');
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <Modal visible={visivel} animationType="fade" transparent onRequestClose={fechar}>
      <KeyboardAvoidingView
        style={styles.fundo}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <View style={styles.cabecalho}>
            <Text style={styles.titulo}>{usuario ? 'Meu perfil' : 'Entrar no Descarte Consciente'}</Text>
            <TouchableOpacity onPress={fechar} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {usuario ? (
              <>
                <View style={styles.usuarioLinha}>
                  <Ionicons name="person-circle" size={44} color="#e14b3c" />
                  <View style={{ marginLeft: 10 }}>
                    <Text style={styles.ola}>Olá, {usuario}</Text>
                    <Text style={styles.sub}>Você está conectado</Text>
                  </View>
                </View>

                <View style={styles.resumo}>
                  {perfil ? (
                    <>
                      <Text style={styles.resumoItem}>
                        Denúncias enviadas: <Text style={styles.resumoNum}>{perfil.denuncias}</Text>
                      </Text>
                      <Text style={styles.resumoItem}>
                        Pontos de coleta informados: <Text style={styles.resumoNum}>{perfil.pontos}</Text>
                      </Text>
                    </>
                  ) : (
                    <ActivityIndicator color="#e14b3c" />
                  )}
                </View>

                {confirmandoExclusao ? (
                  <View style={styles.perigo}>
                    <Text style={styles.perigoTitulo}>Excluir conta definitivamente?</Text>
                    <Text style={styles.perigoTexto}>
                      Sua conta será apagada e não há como desfazer. As denúncias (com as fotos) e os pontos
                      que você enviou continuam no mapa, mas sem nenhuma ligação com você.
                    </Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Digite sua senha para confirmar"
                      placeholderTextColor="#999"
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={senhaExclusao}
                      onChangeText={setSenhaExclusao}
                    />
                    {!!erro && <Text style={styles.erro}>{erro}</Text>}
                    <TouchableOpacity
                      style={[styles.botao, styles.botaoPerigo]}
                      onPress={handleExcluirConta}
                      disabled={carregando}
                    >
                      {carregando ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={styles.botaoTexto}>Excluir definitivamente</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setConfirmandoExclusao(false);
                        setSenhaExclusao('');
                        setErro('');
                      }}
                    >
                      <Text style={styles.link}>Cancelar</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <TouchableOpacity style={[styles.botao, styles.botaoContorno]} onPress={handleSair}>
                      <Text style={styles.botaoContornoTexto}>Sair da conta</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setConfirmandoExclusao(true)}>
                      <Text style={styles.linkPerigo}>Excluir minha conta</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            ) : (
              <>
                {!!aviso && <Text style={styles.aviso}>{aviso}</Text>}

                <View style={styles.abas}>
                  <TouchableOpacity
                    style={[styles.aba, modo === 'entrar' && styles.abaAtiva]}
                    onPress={() => {
                      setModo('entrar');
                      setErro('');
                    }}
                  >
                    <Text style={[styles.abaTexto, modo === 'entrar' && styles.abaTextoAtivo]}>Entrar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.aba, modo === 'criar' && styles.abaAtiva]}
                    onPress={() => {
                      setModo('criar');
                      setErro('');
                    }}
                  >
                    <Text style={[styles.abaTexto, modo === 'criar' && styles.abaTextoAtivo]}>
                      Criar conta
                    </Text>
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={styles.input}
                  placeholder="Nome de usuário"
                  placeholderTextColor="#999"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={campoUsuario}
                  onChangeText={setCampoUsuario}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Senha (mínimo 8 caracteres)"
                  placeholderTextColor="#999"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={campoSenha}
                  onChangeText={setCampoSenha}
                />
                {modo === 'criar' && (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder="Repita a senha"
                      placeholderTextColor="#999"
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={campoConfirma}
                      onChangeText={setCampoConfirma}
                    />
                    <Text style={styles.dica}>
                      Atenção: não há recuperação de senha, pois o cadastro não usa e-mail. Guarde a sua.
                    </Text>
                  </>
                )}

                {!!erro && <Text style={styles.erro}>{erro}</Text>}

                <TouchableOpacity style={styles.botao} onPress={handleEnviarFormulario} disabled={carregando}>
                  {carregando ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.botaoTexto}>{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</Text>
                  )}
                </TouchableOpacity>
                {carregando && (
                  <Text style={styles.dica}>
                    Conectando ao servidor... na primeira vez do dia isso pode levar cerca de 1 minuto.
                  </Text>
                )}
                <Text style={styles.dica}>
                  Você pode ver o mapa sem conta. A conta é necessária só para denunciar e informar pontos de
                  coleta.
                </Text>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fundo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    maxHeight: '90%',
  },
  cabecalho: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  titulo: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222',
    flex: 1,
    marginRight: 10,
  },
  aviso: {
    backgroundColor: '#fff4d6',
    color: '#7a5b00',
    padding: 10,
    borderRadius: 10,
    fontSize: 13,
    marginBottom: 12,
  },
  abas: {
    flexDirection: 'row',
    marginBottom: 12,
    gap: 8,
  },
  aba: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
  },
  abaAtiva: {
    backgroundColor: '#e14b3c',
  },
  abaTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: '#555',
  },
  abaTextoAtivo: {
    color: '#fff',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    fontSize: 14,
    minHeight: 44,
    color: '#222',
  },
  erro: {
    color: '#c0392b',
    fontSize: 13,
    marginBottom: 10,
  },
  dica: {
    fontSize: 12,
    color: '#888',
    marginBottom: 10,
  },
  botao: {
    backgroundColor: '#e14b3c',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  botaoTexto: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  botaoContorno: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#e14b3c',
  },
  botaoContornoTexto: {
    color: '#e14b3c',
    fontWeight: '700',
    fontSize: 15,
  },
  botaoPerigo: {
    backgroundColor: '#b71c1c',
  },
  usuarioLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  ola: {
    fontSize: 16,
    fontWeight: '700',
    color: '#222',
  },
  sub: {
    fontSize: 12,
    color: '#888',
  },
  resumo: {
    backgroundColor: '#f7f7f7',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    minHeight: 60,
    justifyContent: 'center',
  },
  resumoItem: {
    fontSize: 14,
    color: '#444',
    marginVertical: 2,
  },
  resumoNum: {
    fontWeight: '700',
    color: '#222',
  },
  link: {
    textAlign: 'center',
    color: '#888',
    fontSize: 13,
    marginTop: 4,
  },
  linkPerigo: {
    textAlign: 'center',
    color: '#b71c1c',
    fontSize: 13,
    marginTop: 4,
  },
  perigo: {
    backgroundColor: '#fdecea',
    borderRadius: 12,
    padding: 14,
  },
  perigoTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#b71c1c',
    marginBottom: 6,
  },
  perigoTexto: {
    fontSize: 13,
    color: '#7f1d1d',
    marginBottom: 12,
  },
});
