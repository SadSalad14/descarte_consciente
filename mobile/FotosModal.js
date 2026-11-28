import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { buscarFoto } from './api';
import { TIPOS_LIXO } from './tiposLixo';

const rotuloDoTipo = (id) => {
  const tipo = TIPOS_LIXO.find((t) => t.id === id);
  return tipo ? tipo.label : 'Tipo não informado';
};

// Janela aberta ao tocar numa mancha (ou círculo) do mapa: mostra as fotos
// das denúncias daquele local, da mais recente para a mais antiga.
// Cada foto é baixada pelo api.js (com o token) e exibida como imagem "data:".
export default function FotosModal({ visivel, onFechar, local }) {
  const [indice, setIndice] = useState(0);
  // id da denúncia -> { estado: 'carregando' | 'ok' | 'erro', uri?, mensagem? }
  const [imagens, setImagens] = useState({});

  const definirImagem = (id, valor) => setImagens((atual) => ({ ...atual, [id]: valor }));

  useEffect(() => {
    setIndice(0);
    setImagens({});
    if (!local || !local.fotos || local.fotos.length === 0) return undefined;

    let ativo = true;
    local.fotos.forEach((foto) => {
      definirImagem(foto.id, { estado: 'carregando' });
      buscarFoto(foto.id)
        .then((base64) => {
          if (ativo) definirImagem(foto.id, { estado: 'ok', uri: `data:image/jpeg;base64,${base64}` });
        })
        .catch((e) => {
          if (ativo) definirImagem(foto.id, { estado: 'erro', mensagem: e.message });
        });
    });
    return () => {
      ativo = false;
    };
  }, [local]);

  if (!local) return null;
  const fotos = local.fotos || [];
  if (fotos.length === 0) return null;

  const posicao = Math.min(indice, fotos.length - 1);
  const atual = fotos[posicao];
  const infoAtual = imagens[atual.id] || { estado: 'carregando' };

  return (
    <Modal visible={visivel} animationType="slide" transparent onRequestClose={onFechar}>
      <View style={styles.fundo}>
        <View style={styles.card}>
          <View style={styles.cabecalho}>
            <View style={{ flex: 1 }}>
              <Text style={styles.titulo}>
                {local.num_denuncias} {local.num_denuncias === 1 ? 'denúncia' : 'denúncias'} neste local
              </Text>
              <Text style={styles.sub}>
                {fotos.length} {fotos.length === 1 ? 'foto' : 'fotos'}
                {local.num_denuncias > fotos.length ? ` (mais recentes de ${local.num_denuncias} denúncias)` : ''}
              </Text>
            </View>
            <TouchableOpacity onPress={onFechar} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          <View style={styles.grandeCaixa}>
            {infoAtual.estado === 'ok' && (
              <Image
                source={{ uri: infoAtual.uri }}
                style={styles.grande}
                resizeMode="contain"
                onError={() =>
                  definirImagem(atual.id, { estado: 'erro', mensagem: 'A imagem recebida não pôde ser exibida.' })
                }
              />
            )}
            {infoAtual.estado === 'carregando' && <ActivityIndicator color="#e14b3c" size="large" />}
            {infoAtual.estado === 'erro' && (
              <View style={styles.erroCaixa}>
                <Ionicons name="image-outline" size={34} color="#aaa" />
                <Text style={styles.erroTitulo}>Não foi possível carregar esta foto</Text>
                {!!infoAtual.mensagem && <Text style={styles.erroDetalhe}>{infoAtual.mensagem}</Text>}
              </View>
            )}
          </View>

          <Text style={styles.legenda}>
            {rotuloDoTipo(atual.tipo_lixo)}  |  foto {posicao + 1} de {fotos.length}
          </Text>

          {fotos.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.miniaturas}>
              {fotos.map((foto, i) => {
                const info = imagens[foto.id];
                return (
                  <TouchableOpacity key={foto.id} onPress={() => setIndice(i)}>
                    {info && info.estado === 'ok' ? (
                      <Image
                        source={{ uri: info.uri }}
                        style={[styles.miniatura, i === posicao && styles.miniaturaAtiva]}
                      />
                    ) : (
                      <View style={[styles.miniatura, styles.miniaturaVazia, i === posicao && styles.miniaturaAtiva]}>
                        {info && info.estado === 'erro' ? (
                          <Ionicons name="alert-circle-outline" size={20} color="#aaa" />
                        ) : (
                          <ActivityIndicator size="small" color="#bbb" />
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>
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
  },
  cabecalho: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  titulo: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222',
  },
  sub: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  grandeCaixa: {
    width: '100%',
    height: 280,
    borderRadius: 12,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  grande: {
    width: '100%',
    height: '100%',
  },
  erroCaixa: {
    alignItems: 'center',
    padding: 20,
  },
  erroTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#555',
    marginTop: 8,
  },
  erroDetalhe: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
    textAlign: 'center',
  },
  legenda: {
    fontSize: 12,
    color: '#666',
    marginTop: 8,
    textAlign: 'center',
  },
  miniaturas: {
    marginTop: 12,
  },
  miniatura: {
    width: 64,
    height: 64,
    borderRadius: 8,
    marginRight: 8,
    backgroundColor: '#ddd',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  miniaturaVazia: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniaturaAtiva: {
    borderColor: '#e14b3c',
  },
});
