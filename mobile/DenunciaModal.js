import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CameraTela from './CameraTela';
import { TIPOS_LIXO } from './tiposLixo';

const COOLDOWN_SEGUNDOS = 50;
const CHAVE_ULTIMO_ENVIO = 'ultimaDenunciaTimestamp';
const VALIDADE_FOTO_MS = 10 * 60 * 1000; // foto com mais de 10 minutos precisa ser refeita

// Modal aberto pelo botão vermelho. O usuário escolhe entre denunciar falta de coleta
// (com foto tirada na hora) ou informar um ponto de coleta/reciclagem.
//  - Denúncia: a localização vem da foto, registrada no instante do clique.
//  - Ponto de coleta: usa a localização atual no momento do envio, sem foto.
export default function DenunciaModal({ visivel, onFechar, onEnviar }) {
  const [modo, setModo] = useState('denuncia'); // 'denuncia' | 'ponto'
  const [descricao, setDescricao] = useState('');
  const [tipoLixo, setTipoLixo] = useState(null);
  const [foto, setFoto] = useState(null); // { uri, base64, lat, lng, capturadaEm }
  const [cameraAberta, setCameraAberta] = useState(false);
  const [nomePonto, setNomePonto] = useState('');
  const [tipoPonto, setTipoPonto] = useState('ecoponto'); // 'ecoponto' | 'cooperativa'
  const [enviando, setEnviando] = useState(false);

  const limparEFechar = () => {
    setDescricao('');
    setTipoLixo(null);
    setFoto(null);
    setCameraAberta(false);
    setNomePonto('');
    setTipoPonto('ecoponto');
    setModo('denuncia');
    onFechar();
  };

  const handleEnviar = async () => {
    setEnviando(true);
    try {
      const ultimoEnvioStr = await AsyncStorage.getItem(CHAVE_ULTIMO_ENVIO);
      if (ultimoEnvioStr) {
        const segundosDesdeUltimoEnvio = (Date.now() - Number(ultimoEnvioStr)) / 1000;
        if (segundosDesdeUltimoEnvio < COOLDOWN_SEGUNDOS) {
          const restante = Math.ceil(COOLDOWN_SEGUNDOS - segundosDesdeUltimoEnvio);
          Alert.alert('Aguarde um pouco', `Você poderá enviar outra denúncia em ${restante}s.`);
          return;
        }
      }

      let dados;
      if (modo === 'denuncia') {
        if (!foto) {
          Alert.alert('Falta a foto', 'Tire uma foto do lixo para provar que ele existe.');
          return;
        }
        if (Date.now() - foto.capturadaEm > VALIDADE_FOTO_MS) {
          setFoto(null);
          Alert.alert('Foto antiga', 'Essa foto foi tirada há mais de 10 minutos. Tire outra para confirmar que o lixo ainda está lá.');
          return;
        }
        if (!tipoLixo) {
          Alert.alert('Falta o tipo', 'Escolha o tipo de lixo antes de enviar.');
          return;
        }
        dados = {
          tipo: 'denuncia',
          lat: foto.lat, // localização registrada no momento da foto
          lng: foto.lng,
          descricao,
          tipo_lixo: tipoLixo,
          foto_base64: foto.base64,
        };
      } else {
        if (!nomePonto.trim()) {
          Alert.alert('Falta o nome', 'Dê um nome pro ponto de coleta antes de enviar.');
          return;
        }
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permissão necessária', 'Precisamos da localização pra registrar isso no mapa.');
          return;
        }
        const posicao = await Location.getCurrentPositionAsync({});
        dados = {
          tipo: 'ponto',
          lat: posicao.coords.latitude,
          lng: posicao.coords.longitude,
          nome: nomePonto,
          tipoPonto,
        };
      }

      // O App.js envia ao servidor e devolve true (aceito) ou false (recusado ou falhou).
      // Só registramos a espera de 50 s e fechamos a janela se o servidor aceitou;
      // se falhou, a janela continua aberta para a pessoa não perder o que preencheu.
      const enviadoComSucesso = await onEnviar(dados);
      if (enviadoComSucesso) {
        await AsyncStorage.setItem(CHAVE_ULTIMO_ENVIO, Date.now().toString());
        limparEFechar();
      }
    } catch (erro) {
      Alert.alert('Não foi possível enviar', 'Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  const tipoEscolhido = TIPOS_LIXO.find((t) => t.id === tipoLixo);

  return (
    <Modal
      visible={visivel}
      animationType="slide"
      transparent
      onRequestClose={cameraAberta ? () => setCameraAberta(false) : limparEFechar}
    >
      <View style={styles.fundo}>
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.titulo}>O que você quer fazer?</Text>

            <View style={styles.abas}>
              <TouchableOpacity
                style={[styles.aba, modo === 'denuncia' && styles.abaAtiva]}
                onPress={() => setModo('denuncia')}
              >
                <Text style={[styles.abaTexto, modo === 'denuncia' && styles.abaTextoAtivo]}>
                  Denunciar falta de coleta
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.aba, modo === 'ponto' && styles.abaAtiva]}
                onPress={() => setModo('ponto')}
              >
                <Text style={[styles.abaTexto, modo === 'ponto' && styles.abaTextoAtivo]}>
                  Informar ponto de coleta
                </Text>
              </TouchableOpacity>
            </View>

            {modo === 'denuncia' ? (
              <>
                <Text style={styles.rotulo}>Foto do lixo</Text>
                {foto ? (
                  <View style={styles.fotoCaixa}>
                    <Image source={{ uri: foto.uri }} style={styles.fotoPreview} resizeMode="cover" />
                    <View style={styles.fotoRodape}>
                      <Ionicons name="location" size={14} color="#3e8e5a" />
                      <Text style={styles.fotoInfo}>Localização registrada na foto</Text>
                      <TouchableOpacity onPress={() => setCameraAberta(true)}>
                        <Text style={styles.fotoRefazer}>Tirar outra</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.fotoBotao} onPress={() => setCameraAberta(true)}>
                    <Ionicons name="camera-outline" size={22} color="#e14b3c" />
                    <Text style={styles.fotoBotaoTexto}>Tirar foto do lixo</Text>
                  </TouchableOpacity>
                )}

                <Text style={styles.rotulo}>Qual o tipo de lixo?</Text>
                <View style={styles.gradeCategorias}>
                  {TIPOS_LIXO.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.categoria, tipoLixo === item.id && styles.categoriaAtiva]}
                      onPress={() => setTipoLixo(item.id)}
                    >
                      <Text
                        style={[styles.categoriaTexto, tipoLixo === item.id && styles.categoriaTextoAtivo]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {tipoEscolhido && (
                  <View style={styles.previewCaminhao}>
                    {tipoEscolhido.imagem ? (
                      <Image source={tipoEscolhido.imagem} style={styles.imagemCaminhao} resizeMode="contain" />
                    ) : (
                      <View style={styles.imagemPlaceholder}>
                        <Ionicons name="car-outline" size={32} color="#999" />
                      </View>
                    )}
                    <Text style={styles.previewTexto}>Caminhão ideal: {tipoEscolhido.caminhao}</Text>
                  </View>
                )}

                <TextInput
                  style={styles.input}
                  placeholder="Descreva o problema (opcional)"
                  placeholderTextColor="#999"
                  value={descricao}
                  onChangeText={setDescricao}
                  multiline
                />
              </>
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Nome do ponto (ex: Ecoponto Boa Vista)"
                  placeholderTextColor="#999"
                  value={nomePonto}
                  onChangeText={setNomePonto}
                />
                <View style={styles.abas}>
                  <TouchableOpacity
                    style={[styles.aba, tipoPonto === 'ecoponto' && styles.abaAtiva]}
                    onPress={() => setTipoPonto('ecoponto')}
                  >
                    <Text style={[styles.abaTexto, tipoPonto === 'ecoponto' && styles.abaTextoAtivo]}>
                      Ecoponto
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.aba, tipoPonto === 'cooperativa' && styles.abaAtiva]}
                    onPress={() => setTipoPonto('cooperativa')}
                  >
                    <Text style={[styles.abaTexto, tipoPonto === 'cooperativa' && styles.abaTextoAtivo]}>
                      Cooperativa
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <Text style={styles.aviso}>
              {modo === 'denuncia'
                ? 'A foto precisa ser tirada agora, não é possível usar a galeria. O local no mapa é onde você estava ao tirar a foto.'
                : 'Usaremos sua localização atual pra marcar no mapa.'}
            </Text>

            <TouchableOpacity style={styles.botaoEnviar} onPress={handleEnviar} disabled={enviando}>
              {enviando ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.botaoEnviarTexto}>Enviar</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={limparEFechar}>
              <Text style={styles.cancelar}>Cancelar</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* A câmera cobre a janela inteira, dentro do mesmo Modal (evita Modal dentro de Modal) */}
        {cameraAberta && (
          <CameraTela
            onFechar={() => setCameraAberta(false)}
            onCapturar={(resultado) => {
              setFoto(resultado);
              setCameraAberta(false);
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fundo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '92%',
  },
  titulo: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
    color: '#222',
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
    fontSize: 12,
    fontWeight: '600',
    color: '#555',
  },
  abaTextoAtivo: {
    color: '#fff',
  },
  rotulo: {
    fontSize: 13,
    fontWeight: '600',
    color: '#444',
    marginBottom: 8,
  },
  fotoBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: '#e14b3c',
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 18,
    marginBottom: 14,
  },
  fotoBotaoTexto: {
    color: '#e14b3c',
    fontWeight: '700',
    fontSize: 14,
  },
  fotoCaixa: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f7f7f7',
    marginBottom: 14,
  },
  fotoPreview: {
    width: '100%',
    height: 150,
    backgroundColor: '#ddd',
  },
  fotoRodape: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    gap: 6,
  },
  fotoInfo: {
    flex: 1,
    fontSize: 12,
    color: '#3e8e5a',
  },
  fotoRefazer: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e14b3c',
  },
  gradeCategorias: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  categoria: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
  },
  categoriaAtiva: {
    backgroundColor: '#e14b3c',
  },
  categoriaTexto: {
    fontSize: 12,
    fontWeight: '600',
    color: '#555',
  },
  categoriaTextoAtivo: {
    color: '#fff',
  },
  previewCaminhao: {
    alignItems: 'center',
    backgroundColor: '#f7f7f7',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  imagemCaminhao: {
    width: '100%',
    height: 100,
    marginBottom: 6,
  },
  imagemPlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 10,
    backgroundColor: '#e5e5e5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  previewTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333',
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
  aviso: {
    fontSize: 12,
    color: '#888',
    marginBottom: 14,
  },
  botaoEnviar: {
    backgroundColor: '#e14b3c',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  botaoEnviarTexto: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  cancelar: {
    textAlign: 'center',
    color: '#888',
    fontSize: 13,
  },
});
